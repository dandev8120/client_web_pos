import { getAxiosErrorMessage } from '../api/httpClient';
import { OrderRequestDto, OrderResponseDto, OrderMapper, OrderSearchPayloadRequest, OrderSearchPayloadDto } from '../dtos/OrderDto';
import { DataType } from '../components/orders/orderTypes';
import { OrderMapper as OrderHelperMapper, cleanSiteCode } from '../components/orders/orderHelpers';
import { cleanPayload } from '../utils/cleanPayload';
import { InvoiceRepresentationRequestDto } from '../dtos/InvoiceDto';
import { extractErrorMessage, toApiResponseError } from '../api/response';
import { receiptEndpoints, invoiceEndpoints } from '../api/endpoints';
import { accessControlService } from './accessControlService';
import {
  SALES_ORDERS_LIST,
  SALES_ORDERS_DETAIL,
  SALES_ORDERS_TABLE_VAT_DOWNLOAD,
  SALES_ORDERS_TABLE_RECEIPT_SYNC,
  SALES_ORDERS_TABLE_SAP_SYNC,
} from '../constants/accessControl';

export interface ReceiptSearchResponse {
  items: DataType[];
  total: number;
  rawResponse: any;
}

export class OrderService {
  public async refreshReceiptSummary(record: DataType, payload: OrderSearchPayloadDto,
    permission: typeof SALES_ORDERS_TABLE_RECEIPT_SYNC | typeof SALES_ORDERS_TABLE_SAP_SYNC): Promise<DataType | null> {
    accessControlService.requireAccess(permission);
    const site = cleanSiteCode(record.storeId);
    const receipt = String(record.id ?? '').trim();
    if (site === 'null' || !receipt) throw new Error('Missing receipt identity.');
    const result = await receiptEndpoints.getDetail(site, receipt, true);
    const envelope = result.data;
    if (!result.success || envelope?.success === false || envelope?.isSuccess === false)
      throw toApiResponseError({ ...result, success: false,
        message: extractErrorMessage(envelope) ?? result.message ?? 'Unable to refresh receipt.' });
    if (!this.extractReceiptDetailPayload(envelope, receipt)) throw new Error('Unable to read refreshed receipt detail.');
    const refreshed = await this.searchReceipts({ ...payload, maSites: [site], soCTus: [receipt],
      pageIndex: 1, pageSize: 1, forceRefresh: true });
    if (!refreshed.items.length) return null;
    const row = refreshed.items.find(item => cleanSiteCode(String(item.storeId)) === site && String(item.id) === receipt);
    if (!row) throw new Error('The refreshed receipt does not match the requested row.');
    return { ...row, key: record.key };
  }

  /**
   * Flow 1: POST /api/receipts-center/summary-search
   */
  public async searchReceipts(payloadDto: OrderSearchPayloadDto): Promise<ReceiptSearchResponse> {
    accessControlService.requireAccess(SALES_ORDERS_LIST);
    const cleanedPayload = cleanPayload(payloadDto as Record<string, unknown>);

    const result = await receiptEndpoints.search(cleanedPayload);
    const json: any = result.data;

    if (!result.success || (json && (json.success === false || json.isSuccess === false))) {
      const message = extractErrorMessage(json) ?? result.message ?? 'Tìm kiếm chứng từ thất bại từ máy chủ';
      throw toApiResponseError({ ...result, success: false, data: json, message });
    }

    let rawItems: any[] = [];
    let totalCount = 0;
    rawItems = json.data;
    totalCount = json.totalItems;

    const items: DataType[] = rawItems.map((item, idx) => OrderHelperMapper.fromBackendJsonb(item, String(idx + 1)));

    return {
      items,
      total: totalCount,
      rawResponse: json,
    };
  }

  private readonly pendingDetailRequests = new Map<string, Promise<DataType>>();

  private isReceiptDetailShape(raw: any): boolean {
    return Boolean(
      raw &&
      typeof raw === 'object' &&
      !Array.isArray(raw) &&
      (raw.receiptInfo || raw.sellerInfo || raw.invoiceInfo || raw.lineItems || raw.receiptTotals || raw.payments)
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

    return receiptCandidates.some(value => value === receipt || value.endsWith(`-${receipt}`));
  }

  private extractReceiptDetailPayload(json: any, receipt: string): any {
    if (!json) return null;

    const payload = (json.data ?? json);
    const candidates = Array.isArray(payload) ? payload : [payload];
    const detailCandidates = candidates.filter(candidate => this.isReceiptDetailShape(candidate));

    if (detailCandidates.length === 0) return null;

    return detailCandidates.find(candidate => this.matchesReceipt(candidate, receipt)) || detailCandidates[0];
  }

  /**
   * Flow 2: GET /api/receipts-center/detail/{soCTu}/{maSite}?forceRefresh={forceRefresh}
   */
  public async getReceiptDetail(site: string, receipt: string, forceRefresh: boolean = false): Promise<DataType> {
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

      const errReason = json?.message || json?.error || json?.code || httpError || `Không tìm thấy biên nhận ${normalizedReceipt}`;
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
  public async searchOrdersPost(payloadReq: OrderSearchPayloadRequest): Promise<{
    items: DataType[];
    total: number;
    allFilteredCount: number;
    payload: OrderSearchPayloadDto;
  }> {
    const payload = payloadReq.toApiPayload ? payloadReq.toApiPayload() : (payloadReq as OrderSearchPayloadDto);
    const result = await this.searchReceipts(payload);
    return {
      items: result.items,
      total: result.total,
      allFilteredCount: result.total,
      payload,
    };
  }

  public createOrder(requestDto: OrderRequestDto): OrderResponseDto {
    return OrderMapper.fromRequestDto(requestDto);
  }

  /**
   * Flow: POST {sfHost}/api/v2/invoice/getinvoicerepresentationtofile
   * Response: File (PDF binary) with Content-Disposition header
   */
  public async downLoadVAT(siteNo: string, receiptNo: string): Promise<{ blob: Blob; fileName: string }> {
    accessControlService.requireAccess(SALES_ORDERS_TABLE_VAT_DOWNLOAD);
    const payload: InvoiceRepresentationRequestDto = { siteNo, receiptNo };
    try {
      const result = await invoiceEndpoints.getRepresentationFile(payload);
      if (!result.success || !result.data) {
        throw new Error(result.message || 'Không tải được hóa đơn VAT');
      }
      const fileName = `invoice_${siteNo}_${receiptNo}.pdf`; // ponytail: original had broken single-quote template literal; fixed to real template
      return { blob: result.data as Blob, fileName };
    } catch (err: any) {
      const axiosError = getAxiosErrorMessage(err, 'Lỗi kết nối API lấy hóa đơn VAT');
      throw new Error(axiosError.message || 'Tải hóa đơn VAT thất bại');
    }
  }

  public getOrders(): OrderResponseDto[] {
    return [];
  }

  public getOrderByReceiptNo(receiptNo: string): OrderResponseDto | undefined {
    return undefined;
  }

  public deleteOrder(receiptNo: string): boolean {
    return true;
  }

  public resetToSeed(): OrderResponseDto[] {
    return [];
  }
}

export const orderService = new OrderService();
