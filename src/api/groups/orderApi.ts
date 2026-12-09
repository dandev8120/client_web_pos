import { apiPosPortal, apiSap, apiSf } from '@/api/apiClient';
import { ApiResponse } from '@/api/apiResponse';
import { OrderResponseDto, OrderRequestDto, OrderSearchPayloadDto } from '@/types/orderContracts';
import type { InvoiceRepresentationFile, InvoiceRepresentationRequestDto } from '@/types/invoiceContracts';
import { readInvoiceRepresentation } from '@/utils/invoiceRepresentation';
import type { ReceiptSearchWireResponse } from '@/types/receiptSearchResponse';

const RECEIPTS_API_PATH = '/api/receipts-center';
const ORDERS_API_PATH = '/api/v1/orders';
const INVOICE_REPRESENTATION_PATH = '/api/v2/invoice/getinvoicerepresentation';

export const receiptEndpoints = {
  search: (payload: OrderSearchPayloadDto): Promise<ApiResponse<ReceiptSearchWireResponse>> => {
    return apiPosPortal.post<ReceiptSearchWireResponse, OrderSearchPayloadDto>(
      `${RECEIPTS_API_PATH}/summary-search`,
      payload,
    );
  },
  getDetail: (site: string, receipt: string, forceRefresh: boolean): Promise<ApiResponse<any>> => {
    return apiPosPortal.get<any>(`${RECEIPTS_API_PATH}/detail/${encodeURIComponent(site)}/${encodeURIComponent(receipt)}`, {
      forceRefresh: Boolean(forceRefresh),
    });
  },
};

export const orderEndpoints = {
  getOrders: (params?: Record<string, any>): Promise<ApiResponse<OrderResponseDto[]>> => {
    return apiPosPortal.get<OrderResponseDto[]>(ORDERS_API_PATH, params);
  },
  createOrder: (payload: OrderRequestDto): Promise<ApiResponse<OrderResponseDto>> => {
    return apiPosPortal.post<OrderResponseDto, OrderRequestDto>(ORDERS_API_PATH, payload);
  },
  cancelOrder: (receiptNumber: string, payload?: { reason?: string }): Promise<ApiResponse<boolean>> => {
    return apiPosPortal.post<boolean, { reason?: string } | undefined>(`${ORDERS_API_PATH}/${receiptNumber}/cancel`, payload);
  },
  syncSap: (receiptNumber: string): Promise<ApiResponse<boolean>> => {
    return apiSap.post<boolean, { receiptNumber: string }>('/api/v1/sap/sync', { receiptNumber });
  },
};

export const invoiceEndpoints = {
  getRepresentationFile: async (
    payload: InvoiceRepresentationRequestDto,
  ): Promise<ApiResponse<InvoiceRepresentationFile>> => {
    let disposition = '';
    const result = await apiSf.post<Blob, InvoiceRepresentationRequestDto>(INVOICE_REPRESENTATION_PATH, payload, {
      responseType: 'blob',
      transformResponse: [
        (content: Blob, headers) => {
          disposition = String(headers['content-disposition'] || '');
          return content;
        },
      ],
    });
    if (!result.success) return ApiResponse.error(result.message, result.code);
    return ApiResponse.success(await readInvoiceRepresentation(result.data, disposition));
  },
};
