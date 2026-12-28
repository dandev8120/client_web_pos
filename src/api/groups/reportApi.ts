import { apiPosPortal } from '@/api/apiClient';
import { ApiResponse } from '@/api/apiResponse';
import type { AxiosRequestConfig } from 'axios';
import {
  ReceiptReportRequest,
  InvoiceReportRequest,
  PaymentReportRequest,
  VoucherReportRequest,
} from '@/types/reportContracts';

const REPORTS_API_PATH = '/api/v1/reports';

export const reportEndpoints = {
  receipt: (payload: ReceiptReportRequest, config?: AxiosRequestConfig): Promise<ApiResponse<any>> => {
    return apiPosPortal.post<any, ReceiptReportRequest>(`${REPORTS_API_PATH}/receipt`, payload, config);
  },
  invoice: (payload: InvoiceReportRequest, config?: AxiosRequestConfig): Promise<ApiResponse<any>> => {
    return apiPosPortal.post<any, InvoiceReportRequest>(`${REPORTS_API_PATH}/invoice`, payload, config);
  },
  payment: (payload: PaymentReportRequest, config?: AxiosRequestConfig): Promise<ApiResponse<any>> => {
    return apiPosPortal.post<any, PaymentReportRequest>(`${REPORTS_API_PATH}/payment`, payload, config);
  },
  voucher: (payload: VoucherReportRequest, config?: AxiosRequestConfig): Promise<ApiResponse<any>> => {
    return apiPosPortal.post<any, VoucherReportRequest>(`${REPORTS_API_PATH}/voucher`, payload, config);
  },
};
