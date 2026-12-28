/**
 * ReceiptsCenterController → ReceiptsCenterService.
 * POST summary-search: ReceiptSummary và ReceiptSummary*.
 * GET detail/{maSite}/{soCTu}: ReceiptDetail và ReceiptDetail*.
 * Tên theo Bitis.PosV2.Application/Models/ReceiptSummary.cs và ReceiptDetail.cs.
 * Giữ các trường tùy chọn/legacy để tương thích dữ liệu đã lưu trên FE.
 */

/* API summary-search: dữ liệu gốc và phân trang */

export interface ReceiptApiResponse<T = ReceiptSummary> {
  pageIndex?: number;
  pageSize?: number;
  totalPages?: number;
  totalItems?: number;
  data: T[] | T;
  success?: boolean;
  code?: string | number | null;
  message?: string | null;
}

export interface ReceiptSummary {
  siteCode?: string;
  receiptNumber?: string;
  invoiceNumber?: string;
  statusInvoice?: string | null;
  payment?: ReceiptSummaryPayment;
  customer?: ReceiptSummaryCustomer | string;
  employee?: ReceiptSummaryEmployee | string;
  quantity?: number;
  totalDiscount?: number;
  discountPercentage?: number;
  promotionNote?: string;
  totalAmount?: number;
  shiftName?: string | null;
  transactionType?: string;
  transactionDateTime?: string;
  statusSap?: boolean;
  statusVAT?: boolean;
  StatusVAT?: boolean;
  status?: 'pending' | 'completed' | 'cancelled' | null;
  [key: string]: any;
}

export interface ReceiptSummaryPayment {
  paymentMethod?: string;
  PaymentMethod?: string;
  bankCode?: string;
  BankCode?: string;
  transactionCode?: string;
  TransactionCode?: string;
  transactionStatus?: string;
  TransactionStatus?: string;
}

export interface ReceiptSummaryCustomer {
  customerCode?: string;
  customerName?: string;
  phoneNumber?: string;
}

export interface ReceiptSummaryEmployee {
  employeeCode?: string;
  employeeName?: string;
}

/* API detail: dữ liệu gốc theo từng nhóm trong response */

export interface ReceiptDetail {
  sellerInfo?: ReceiptDetailSellerInfo;
  receiptInfo?: ReceiptDetailReceiptInfo;
  customer?: ReceiptDetailCustomer;
  invoiceInfo?: ReceiptDetailInvoiceInfo;
  lineItems?: ReceiptDetailLineItem[];
  receiptTotals?: ReceiptDetailTotals;
  promotions?: ReceiptDetailPromotions;
  payments?: ReceiptDetailPayment[];
  employee?: ReceiptDetailEmployee;
  activityLog?: ReceiptDetailActivityLog;
}

export interface ReceiptDetailSellerInfo {
  sellerLegalName?: string | null;
  sellerTaxCode?: string | null;
  sellerAddressLine?: string | null;
  sellerWebsite?: string | null;
  storeName?: string | null;
  storeAddress?: string | null;
  invoiceSeries?: string | null;
}

export interface ReceiptDetailReceiptInfo {
  businessType?: string | null;
  transactionName?: string | null;
  receiptNumber?: string | null;
  uuid?: string | null;
  originalUuid?: string | null;
  originalInvoiceId?: string | null;
  statusOriginalInvoiceId?: string | null;
  invoiceNumber?: string | null;
  statusInvoice?: string | null;
  salesChannel?: string | null;
  receiptTime?: string | null;
}

export interface ReceiptDetailCustomer {
  customerCode?: string | null;
  phoneNumber?: string | null;
  customerName?: string | null;
  email?: string | null;
  district?: string | null;
  registrationDate?: string | null;
  membershipTier?: string | null;
}

export interface ReceiptDetailInvoiceInfo {
  buyerName?: string | null;
  buyerLegalName?: string | null;
  buyerTaxCode?: string | null;
  buyerAddressLine?: string | null;
  buyerPhoneNumber?: string | null;
  buyerEmail?: string | null;
  buyerCode?: string | null;
}

export interface ReceiptDetailLineItem {
  productCode?: string | null;
  barcode?: string | null;
  productName?: string | null;
  categoryCode?: string | null;
  categoryName?: string | null;
  unit?: string | null;
  quantity?: number | null;
  unitPrice?: number | null;
  discountPercentage?: number | null;
  discountAmount?: number | null;
  vatAmount?: number | null;
  totalAmount?: number | null;
}

export interface ReceiptDetailTotals {
  customerPaidAmount?: number | null;
  changeAmount?: number | null;
  cardAmount?: number | null;
  voucherAmount?: number | null;
  totalAmount?: number | null;
  totalAmountWithTaxInWords?: string | null;
  TotalItemAmount?: number | null;
  TotalDiscountAmount?: number | null;
  TotalVatAmount?: number | null;
  totalItemAmount?: number | null;
  totalDiscountAmount?: number | null;
  totalVatAmount?: number | null;
}

export interface ReceiptDetailPromotions {
  promotionNote?: string | null;
}

export interface ReceiptDetailPayment {
  paymentMethodCode?: string | null;
  paymentMethodName?: string | null;
  transactionCode?: string | null;
  amount?: number | null;
  bankCode?: string | null;
  status?: string | null;
}

export interface ReceiptDetailEmployee {
  employeeCode?: string | null;
  employeeName?: string | null;
  receiptDate?: string | null;
  shiftName?: string | null;
}

export interface ReceiptDetailActivityLog {
  receipt?: { createdAt?: string | null };
  payment?: { createdAt?: string | null; lastUpdatedAt?: string | null };
  invoice?: { entryDate?: string | null; createdAt?: string | null; lastUpdatedAt?: string | null };
  billPrinting?: { printedDate?: string | null };
  sapSync?: { status?: boolean | null; createdTime?: string | null };
}

