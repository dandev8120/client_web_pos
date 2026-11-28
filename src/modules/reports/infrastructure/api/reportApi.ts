import { apiPos } from '@/shared/http/apiClient';
import { ApiResponse } from '@/shared/http/apiResponse';
import type { AxiosRequestConfig } from 'axios';
import { ReceiptReportPayload, InvoiceReportPayload, PaymentReportPayload, VoucherReportPayload } from '../../domain/reportContracts';

const REPORTS_API_PATH = '/api/v1/reports';

export const reportEndpoints = {
  receipt: (payload: ReceiptReportPayload, config?: AxiosRequestConfig): Promise<ApiResponse<any>> => {
    return apiPos.post<any, ReceiptReportPayload>(`${REPORTS_API_PATH}/receipt`, payload, config);
  },
  invoice: (payload: InvoiceReportPayload, config?: AxiosRequestConfig): Promise<ApiResponse<any>> => {
    return apiPos.post<any, InvoiceReportPayload>(`${REPORTS_API_PATH}/invoice`, payload, config);
  },
  payment: (payload: PaymentReportPayload, config?: AxiosRequestConfig): Promise<ApiResponse<any>> => {
    return apiPos.post<any, PaymentReportPayload>(`${REPORTS_API_PATH}/payment`, payload, config);
  },
  voucher: (payload: VoucherReportPayload, config?: AxiosRequestConfig): Promise<ApiResponse<any>> => {
    return apiPos.post<any, VoucherReportPayload>(`${REPORTS_API_PATH}/voucher`, payload, config);
  },
};
