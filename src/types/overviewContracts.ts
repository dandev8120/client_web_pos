/** OverviewController → OverviewRequest / OverviewResponse (Domain.Models). */
export interface OverviewRequest {
  fromDate?: string;
  toDate?: string;
  maSite?: string[];
}

export interface ReceiptBreakdownResponse {
  totalCount: number;
  retailExportCount: number;
  wholesaleExportCount: number;
  exchangeImportCount: number;
}

export interface OverviewSummaryResponse {
  totalSellingStores: number;
  totalRevenue: number;
  receiptBreakdown: ReceiptBreakdownResponse;
  totalQuantitySold: number;
  totalDiscount: number;
  totalInvoices: number;
  totalPaymentSuccess: number;
}

export interface ReceiptDetailLineResponse {
  siteNo: string;
  receiptNo: string;
  storeDisplayName: string;
  productCode?: string | null;
  productDisplayName: string;
  barcode: string | null;
  unit: string | null;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  discountAmount: number;
  netAmount: number;
}

export interface HighestValueReceiptResponse {
  siteNo: string;
  receiptNo: string;
  storeDisplayName: string;
  employeeCode?: string | null;
  employeeDisplayName: string;
  businessCaseDisplayName: string;
  businessTypeDisplayName: string;
  receiptValue: number;
  totalDiscount: number;
  totalQuantity: number;
  details: ReceiptDetailLineResponse[];
}

export interface ProductRankingItemResponse {
  productCode?: string | null;
  productDisplayName: string;
  barcode: string | null;
  unit: string | null;
  totalQuantitySold: number;
  sellingPrice: number;
  totalLineAmount: number;
  totalDiscount: number;
  totalReceipts: number;
}

export interface OverviewProductResponse {
  top1BestSelling: ProductRankingItemResponse | null;
  top10NextSelling: ProductRankingItemResponse[];
}

export interface EmployeeRankingItemResponse {
  employeeCode?: string | null;
  employeeDisplayName: string;
  totalInvoices: number;
  totalRevenue: number;
  highestInvoiceValue: number;
  highestValueReceipt: HighestValueReceiptResponse | null;
}

export interface OverviewEmployeeResponse {
  top1MostInvoices: EmployeeRankingItemResponse | null;
  top10NextMostInvoices: EmployeeRankingItemResponse[];
  top1HighestRevenue: EmployeeRankingItemResponse | null;
  top10NextHighestRevenue: EmployeeRankingItemResponse[];
  top1HighestInvoiceValue: EmployeeRankingItemResponse | null;
  top10NextHighestInvoiceValue: EmployeeRankingItemResponse[];
}

export interface DailyStoreOverviewResponse {
  statDate: string;
  storeCode?: string | null;
  siteNo?: string | null;
  storeDisplayName: string;
  totalRevenue: number;
  receiptBreakdown: ReceiptBreakdownResponse;
  totalQuantitySold: number;
  totalDiscount: number;
}

export interface OverviewResponse {
  fromDate: string;
  toDate: string;
  summary: OverviewSummaryResponse;
  highestValueReceipt: HighestValueReceiptResponse | null;
  products: OverviewProductResponse;
  employees: OverviewEmployeeResponse;
  dailyStoreStats: DailyStoreOverviewResponse[];
}

export interface OverviewApiResponse {
  success: boolean;
  isSuccess?: boolean;
  code: number;
  message: string | null;
  data: OverviewResponse;
}
