import { getAxiosErrorMessage } from '@/api/httpClient';
import {
  OrderDraft,
  OrderRow,
  OrderMapper,
  AdvancedCrossSearchRequestModel,
  AdvancedCrossSearchRequest,
} from '@/types/orderContracts';
import { OrderSummaryRow } from '@/types/orderModels';
import { OrderMapper as OrderHelperMapper, cleanSiteCode } from '@/utils/orderMapping';
import { cleanPayload } from '@/utils/cleanPayload';
import type { InvoiceRepresentationFile, InvoiceRepresentationRequestDto } from '@/types/invoiceContracts';
import { parseInvoiceReference } from '@/utils/invoiceReference';
import { invoiceRepresentationFileName } from '@/utils/invoiceRepresentation';
import { extractErrorMessage, toApiResponseError } from '@/api/apiResponse';
import { receiptEndpoints, invoiceEndpoints } from '@/api/endpoints';
import { accessControlService } from './accessControlService';
import { refreshReceiptRow } from './refreshReceiptRow';
import { readReceiptSearchPage, type ReceiptSearchWireResponse } from '@/types/receiptSearchResponse';
import {
  SALES_ORDERS_LIST,
  SALES_ORDERS_DETAIL,
  SALES_ORDERS_TABLE_VAT_DOWNLOAD,
  SALES_ORDERS_DETAIL_VAT_DOWNLOAD,
  SALES_ORDERS_TABLE_RECEIPT_SYNC,
  SALES_ORDERS_TABLE_SAP_SYNC,
} from '@/constants/functionCodes';

export interface ReceiptSearchResponse {
  items: OrderSummaryRow[];
  total: number;
  rawResponse: ReceiptSearchWireResponse;
}

export class OrderService {
  public async refreshReceiptSummary(
    record: OrderSummaryRow,
    payload: AdvancedCrossSearchRequest,
    permission: typeof SALES_ORDERS_TABLE_RECEIPT_SYNC | typeof SALES_ORDERS_TABLE_SAP_SYNC,
  ): Promise<OrderSummaryRow | null> {
    accessControlService.requireAccess(permission);
    return refreshReceiptRow(record, payload, {
      refreshDetail: async (site, receipt) => {
        const result = await receiptEndpoints.getDetail(site, receipt, true);
        const envelope = result.data;
        if (!result.success || envelope?.success === false || envelope?.isSuccess === false)
          throw toApiResponseError({
            ...result,
            success: false,
            message: extractErrorMessage(envelope) ?? result.message ?? 'Unable to refresh receipt.',
          });
        if (!this.extractReceiptDetailPayload(envelope, receipt))
          throw new Error('Unable to read refreshed receipt detail.');
      },
      search: async (searchPayload) => (await this.searchReceipts(searchPayload)).items,
    });
  }

  /**
   * Flow 1: POST /api/receipts-center/summary-search
   */
  public async searchReceipts(payloadDto: AdvancedCrossSearchRequest): Promise<ReceiptSearchResponse> {
    accessControlService.requireAccess(SALES_ORDERS_LIST);
    const cleanedPayload = cleanPayload(payloadDto as Record<string, unknown>);

    const result = await receiptEndpoints.search(cleanedPayload);
    const json = result.data;

    if (!result.success || (json && (json.success === false || json.isSuccess === false))) {
      const message = extractErrorMessage(json) ?? result.message ?? 'Tìm kiếm chứng từ thất bại';
      throw toApiResponseError({ ...result, success: false, data: json, message });
    }

    const page = readReceiptSearchPage(json);
    const rawItems = page.data;
    const totalCount = page.totalItems;

    const items: OrderSummaryRow[] = rawItems.map((item, idx) =>
      OrderHelperMapper.fromBackendJsonb(item, String(idx + 1)),
    );

    return {
      items,
      total: totalCount,
      rawResponse: page,
    };
  }

  private readonly pendingDetailRequests = new Map<string, Promise<OrderSummaryRow>>();

  private isReceiptDetailShape(raw: any): boolean {
    return Boolean(
      raw &&
      typeof raw === 'object' &&
      !Array.isArray(raw) &&
      (raw.receiptInfo || raw.sellerInfo || raw.invoiceInfo || raw.lineItems || raw.receiptTotals || raw.payments),
    );
  }

  private matchesReceipt(raw: any, receipt: string): boolean {
    if (!raw || !receipt) return false;

    const receiptCandidates = [
      raw.receiptInfo?.receiptNumber,
      raw.receiptInfo?.uuid,
      raw.receiptNumber,
      raw.uuid,
      raw.id,
    ]
      .filter(Boolean)
      .map((value: any) => String(value).trim());

    return receiptCandidates.some((value) => value === receipt || value.endsWith(`-${receipt}`));
  }

  private extractReceiptDetailPayload(json: any, receipt: string): any {
    if (!json) return null;

    const payload = json.data ?? json;
    const candidates = Array.isArray(payload) ? payload : [payload];
    const detailCandidates = candidates.filter((candidate) => this.isReceiptDetailShape(candidate));

    if (detailCandidates.length === 0) return null;

    return detailCandidates.find((candidate) => this.matchesReceipt(candidate, receipt)) || detailCandidates[0];
  }

  /**
   * Flow 2: GET /api/receipts-center/detail/{maSite}/{soCTu}?forceRefresh={forceRefresh}
   */
  public async getReceiptDetail(
    site: string,
    receipt: string,
    forceRefresh: boolean = false,
  ): Promise<OrderSummaryRow> {
    accessControlService.requireAccess(SALES_ORDERS_DETAIL);
    const safeDecode = (val: string): string => {
      if (!val) return '';
      try {
        return decodeURIComponent(val).trim();
      } catch {
        return val.trim();
      }
    };

    const decodedSite = safeDecode(site);
    const decodedReceipt = safeDecode(receipt);
    const normalizedSite = cleanSiteCode(decodedSite);
    const normalizedReceipt = decodedReceipt;

    const cacheKey = `${normalizedSite}::${normalizedReceipt}::${Boolean(forceRefresh)}`;
    if (this.pendingDetailRequests.has(cacheKey)) {
      return this.pendingDetailRequests.get(cacheKey)!;
    }

    const promise = (async () => {
      const cleanReceipt = encodeURIComponent(normalizedReceipt);

      const result = await receiptEndpoints.getDetail(normalizedSite, normalizedReceipt, forceRefresh);
      const json: any = result.data ?? null;
      const httpError: string | null = result.success ? null : result.message;

      const errReason =
        json?.message || json?.error || json?.code || httpError || `Không tìm thấy biên nhận ${normalizedReceipt}`;
      if (!result.success || json?.success === false || json?.isSuccess === false) {
        throw new Error(String(errReason));
      }
      const rawDetail = this.extractReceiptDetailPayload(json, normalizedReceipt);
      if (!rawDetail) throw new Error(String(errReason));
      return OrderHelperMapper.fromBackendJsonb(rawDetail, `detail-${cleanReceipt}`);
    })();

    const trackedPromise = promise.finally(() => {
      this.pendingDetailRequests.delete(cacheKey);
    });

    this.pendingDetailRequests.set(cacheKey, trackedPromise);
    return trackedPromise;
  }

  /**
   * Search method compatible with OrderSearchPayloadRequest
   */
  public async searchOrdersPost(payloadReq: AdvancedCrossSearchRequestModel): Promise<{
    items: OrderSummaryRow[];
    total: number;
    allFilteredCount: number;
    payload: AdvancedCrossSearchRequest;
  }> {
    const payload = payloadReq.toApiPayload ? payloadReq.toApiPayload() : (payloadReq as AdvancedCrossSearchRequest);
    const result = await this.searchReceipts(payload);
    return {
      items: result.items,
      total: result.total,
      allFilteredCount: result.total,
      payload,
    };
  }

  public createOrder(requestDto: OrderDraft): OrderRow {
    return OrderMapper.fromRequestDto(requestDto);
  }

  /**
   * Invoice API group normalizes JSON/Base64 and direct PDF responses.
   */
  public async downLoadVAT(
    siteNo: string,
    receiptNo: string,
    invoiceNumber: string,
    permission:
      | typeof SALES_ORDERS_TABLE_VAT_DOWNLOAD
      | typeof SALES_ORDERS_DETAIL_VAT_DOWNLOAD = SALES_ORDERS_TABLE_VAT_DOWNLOAD,
  ): Promise<InvoiceRepresentationFile> {
    accessControlService.requireAccess(permission);
    const payload: InvoiceRepresentationRequestDto = { siteNo, receiptNo, invoiceNumber };
    try {
      const result = await invoiceEndpoints.getRepresentationFile(payload);
      if (!result.success || !result.data) {
        throw new Error(result.message || 'Không tải được hóa đơn VAT');
      }
      const fileName = invoiceRepresentationFileName(result.data.fileName, siteNo, receiptNo);
      return { blob: result.data.blob, fileName };
    } catch (err: any) {
      const axiosError = getAxiosErrorMessage(err, 'Lỗi kết nối hóa đơn VAT');
      throw new Error(axiosError.message || 'Tải hóa đơn VAT thất bại');
    }
  }

  public async downloadVatByReference(reference: string, invoiceNumber: string): Promise<InvoiceRepresentationFile> {
    const payload = parseInvoiceReference(reference);
    if (!payload) throw new Error('Mã chứng từ hóa đơn không hợp lệ.');
    return this.downLoadVAT(payload.siteNo, payload.receiptNo, invoiceNumber, SALES_ORDERS_DETAIL_VAT_DOWNLOAD);
  }

  public getOrders(): OrderRow[] {
    return [];
  }

  public getOrderByReceiptNo(_receiptNo: string): OrderRow | undefined {
    return undefined;
  }

  public deleteOrder(_receiptNo: string): boolean {
    return true;
  }

  public resetToSeed(): OrderRow[] {
    return [];
  }
}

export const orderService = new OrderService();
