import { apiPosPortal } from '@/api/apiClient';
import { ApiResponse } from '@/api/apiResponse';
import type { AxiosRequestConfig } from 'axios';
import {
  ReceiptReportPayload,
  InvoiceReportPayload,
  PaymentReportPayload,
  VoucherReportPayload,
} from '@/types/reportContracts';

const REPORTS_API_PATH = '/api/v1/reports';

export const reportEndpoints = {
  receipt: (payload: ReceiptReportPayload, config?: AxiosRequestConfig): Promise<ApiResponse<any>> => {
    return apiPosPortal.post<any, ReceiptReportPayload>(`${REPORTS_API_PATH}/receipt`, payload, config);
  },
  invoice: (payload: InvoiceReportPayload, config?: AxiosRequestConfig): Promise<ApiResponse<any>> => {
    return apiPosPortal.post<any, InvoiceReportPayload>(`${REPORTS_API_PATH}/invoice`, payload, config);
  },
  payment: (payload: PaymentReportPayload, config?: AxiosRequestConfig): Promise<ApiResponse<any>> => {
    return apiPosPortal.post<any, PaymentReportPayload>(`${REPORTS_API_PATH}/payment`, payload, config);
  },
  voucher: (payload: VoucherReportPayload, config?: AxiosRequestConfig): Promise<ApiResponse<any>> => {
    return apiPosPortal.post<any, VoucherReportPayload>(`${REPORTS_API_PATH}/voucher`, payload, config);
  },
};
