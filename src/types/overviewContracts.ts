/** OverviewController → OverviewRequest / OverviewResponse (Domain.Models). */
export interface OverviewRequest {
  fromDate?: string;
  toDate?: string;
  maSite?: string[];
}

export interface OverviewResponse {
  totalRows: number;
  totalReceipts: number;
  totalRevenue: number;
  totalRetail: number;
  retailRevenue: number;
  totalWholesale: number;
  wholesaleRevenue: number;
  totalExchange: number;
  exchangeRevenue: number;
  topStoreCode: string | null;
  topStoreReceipts: number;
  topStoreRevenue: number;
  topEmployeeCode: string | null;
  topEmployeeName: string | null;
  topEmployeeReceipts: number;
  topEmployeeRevenue: number;
  danhSachChungTu: string | null;
}

export interface OverviewDetailsRequest {
  danhSachChungTu: string;
}

export interface OverviewDetailsResponse {
  topProductCode: string | null;
  topProductBarcode: string | null;
  topProductName: string | null;
  topProductQuantity: number | null;
  topProductRevenue: number | null;
  totalInvoices: number;
  totalPaymentSuccess: number;
}

export interface OverviewDetailsApiResponse {
  success: boolean;
  isSuccess?: boolean;
  code: number;
  message: string | null;
  data: OverviewDetailsResponse;
}

export interface OverviewApiResponse {
  success: boolean;
  isSuccess?: boolean;
  code: number;
  message: string | null;
  data: OverviewResponse;
}
