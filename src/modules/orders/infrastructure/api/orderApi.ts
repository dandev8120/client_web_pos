import { apiPos, apiSap, apiSf } from '@/shared/http/apiClient';
import { ApiResponse } from '@/shared/http/apiResponse';
import { OrderResponseDto, OrderRequestDto, OrderSearchPayloadDto } from '../../domain/orderContracts';
import { InvoiceRepresentationRequestDto } from '../../domain/invoiceContracts';
import type { ReceiptSearchWireResponse } from '../receiptSearchResponse';

const RECEIPTS_API_PATH = '/api/receipts-center';
const ORDERS_API_PATH = '/api/v1/orders';

export const receiptEndpoints = {
  search: (payload: OrderSearchPayloadDto): Promise<ApiResponse<ReceiptSearchWireResponse>> => {
    return apiPos.post<ReceiptSearchWireResponse, OrderSearchPayloadDto>(`${RECEIPTS_API_PATH}/summary-search`, payload);
  },
  getDetail: (site: string, receipt: string, forceRefresh: boolean): Promise<ApiResponse<any>> => {
    return apiPos.get<any>(
      `${RECEIPTS_API_PATH}/detail/${encodeURIComponent(site)}/${encodeURIComponent(receipt)}`,
      { forceRefresh: Boolean(forceRefresh) }
    );
  },
};

export const orderEndpoints = {
  getOrders: (params?: Record<string, any>): Promise<ApiResponse<OrderResponseDto[]>> => {
    return apiPos.get<OrderResponseDto[]>(ORDERS_API_PATH, params);
  },
  createOrder: (payload: OrderRequestDto): Promise<ApiResponse<OrderResponseDto>> => {
    return apiPos.post<OrderResponseDto, OrderRequestDto>(ORDERS_API_PATH, payload);
  },
  cancelOrder: (receiptNumber: string, payload?: { reason?: string }): Promise<ApiResponse<boolean>> => {
    return apiPos.post<boolean, { reason?: string } | undefined>(`${ORDERS_API_PATH}/${receiptNumber}/cancel`, payload);
  },
  syncSap: (receiptNumber: string): Promise<ApiResponse<boolean>> => {
    return apiSap.post<boolean, { receiptNumber: string }>('/api/v1/sap/sync', { receiptNumber });
  },
};

export const invoiceEndpoints = {
  getRepresentationFile: (payload: InvoiceRepresentationRequestDto): Promise<ApiResponse<any>> => {
    return apiSf.post<any, InvoiceRepresentationRequestDto>(
      '/api/v2/invoice/getinvoicerepresentationtofile',
      payload,
      { responseType: 'blob' }
    );
  },
};
