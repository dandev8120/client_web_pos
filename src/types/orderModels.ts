/**
 * Model hiển thị: bảng đơn hàng → trang chi tiết → thống kê.
 * Contract API: xem receiptContracts.ts (ReceiptSummary, ReceiptDetail).
 * Các nhóm Order*ViewModel là dữ liệu sau mapping, không phải response API.
 */

/* Dữ liệu bảng đơn hàng sau mapping */

export interface OrderSummaryRow extends ParsedPaymentInfo {
  // Định danh chứng từ và hóa đơn
  key: string;
  id: string; // Số chứng từ
  storeId: string; // Mã cửa hàng
  invoiceNo: string; // Số hóa đơn
  invoiceId: string; // Số hóa đơn gốc
  statusInvoice?: string; // Trạng thái hóa đơn do BE trả về
  statusOriginalInvoiceId?: string; // Trạng thái hóa đơn gốc do BE trả về
  caseCode: string; // Mã vụ việc
  // Khách hàng và nhân viên
  customer: string; // Tên khách hàng
  customerCode: string; // Mã khách hàng
  phone: string; // Số điện thoại
  email?: string;
  employee: string; // Tên nhân viên
  employeeCode?: string; // Mã nhân viên
  shiftName?: string | null; // Tên ca
  // Số lượng, thành tiền và khuyến mãi
  total: number; // Thực thu
  cardPayment?: number; // Tiền thẻ
  quantity: number; // Lượng hàng
  lineDiscount?: number; // Chiết khấu
  totalDiscount?: number; // Chiết khấu (từ field totalDiscount)
  discountPercentage?: number; // % chiết khấu
  discount: number; // Tổng giảm giá
  discountsList?: string[]; // Nhiều mã giảm giá
  discountType?: string; // Loại chiết khấu
  promotion?: string; // Khuyến mãi
  promotionNote?: string; // Mã giảm giá (từ field promotionNote)
  time: string; // Giờ chứng từ
  // Thanh toán
  paymentStatus?: string;
  qrTransactionId?: string; // Mã thanh toán QR
  qrDetails?: string[]; // Danh sách mã QR e.g. ["VNPay: 88492042", "ZaLoPay: 99402123"]
  paymentInfo?: ParsedPaymentInfo; // Chi tiết thông tin thanh toán đã parse
  // Hàng hóa, đồng bộ và dữ liệu nguồn
  sku?: string; // Mã hàng hóa
  barcode?: string; // Mã barcode
  sapStatus?: number | boolean | string; // 0/false (Chờ), 1/true (Đã đồng bộ)
  status?: 'pending' | 'completed' | 'cancelled' | null; // null -> Auto Hoàn thành
  statusVAT?: boolean; // Trạng thái VAT (True/False)
  rid?: string; // Mã yêu cầu cho VAT
  vatType?: 'Cá nhân' | 'Doanh nghiệp';
  enterpriseRelCode?: string; // Mã quan hệ doanh nghiệp
  rawJsonb?: any; // Dữ liệu JSONB gốc từ backend
  parsedPayment?: {
    paymentMethod: string;
    bankCode: string;
    transactionCode: string;
    transactionStatus: string;
    hasInfo: boolean;
    rawList: string[];
  };
}

export interface ParsedPaymentInfo {
  paymentMethod?: string;
  bankCode?: string;
  transactionCode?: string;
  transactionStatus?: string;
}

/* Dữ liệu trang chi tiết sau mapping */

export interface OrderDetailViewModel {
  store: OrderStoreViewModel;
  order: OrderInvoiceViewModel;
  customer: OrderCustomerViewModel;
  vat: OrderVatViewModel;
  discount: OrderDiscountViewModel;
  payment: OrderPaymentViewModel;
  items: OrderLineItemViewModel[];
  totals: OrderTotalsViewModel;
  delivery: OrderDeliveryViewModel;
  employees: OrderEmployeeViewModel;
  history: OrderHistoryViewModel;
  receiptVoucher: OrderReceiptVoucherViewModel;
  rawJsonb?: any;
  lastError: string;
}

export interface OrderStoreViewModel {
  name: string;
  code: string;
  site: string;
  branch: string;
  address: string;
  addressLine: string; // Địa chỉ công ty
  hotline: string;
  email: string;
  website: string;
  taxCode: string;
  invoiceCode: string; // Mã hóa đơn (C25MAC)
  vatPercentage: string;
  legalName: string; // Tên pháp lý
  logo: string;
  cashier: string;
  seller: string;
}

export interface OrderInvoiceViewModel {
  orderId: string;
  invoiceId: string;
  invoiceNo: string;
  statusInvoice?: string;
  statusOriginalInvoiceId?: string;
  createdAt: string;
  paidAt: string;
  status: string;
  orderType: string;
  salesChannel: string;
  creator: string;
  notes: string;
}

export interface OrderReceiptVoucherViewModel {
  voucherType: string;
  caseCode: string;
  documentNo: string;
  uuid: string;
  originalUuid: string;
  salesChannel: string;
  createdAt: string;
}

export interface OrderCustomerViewModel {
  customerId: string;
  fullName: string;
  phone: string;
  email: string;
  address: string;
  memberRank: string;
  taxCode: string;
}

export interface OrderVatViewModel {
  hasVat: string;
  companyName: string;
  taxCode: string;
  companyAddress: string;
  invoiceEmail: string;
  vatRate: string;
  vatAmount: string;
  formNo: string;
  serialNo: string;
  vatPercentage: string;
  eInvoiceNo: string;
  fullName: string;
  phone: string;
  vatType: 'Cá nhân' | 'Doanh nghiệp';
  enterpriseRelCode?: string;
}

export interface OrderDiscountViewModel {
  discountCode: string;
  voucher: string;
  coupon: string;
  promoProgram: string;
  percentageDiscount: string;
  amountDiscount: string;
  memberDiscount: string;
  staffDiscount: string;
  gift: string;
}

export interface OrderPaymentViewModel {
  method: string;
  transactionId: string;
  amountPaid: string;
  customerCash: string;
  changeAmount: string;
  paymentStatus: string;
  paymentTime: string;
  splits?: OrderPaymentSplit[];
}

export interface OrderPaymentSplit {
  method: string;
  amount: number;
  reference: string;
}

export interface OrderLineItemViewModel {
  productName: string;
  sku: string;
  barcode: string;
  category: string;
  unit: string;
  quantity: number;
  price: number;
  discountPercentage: number;
  discount: number;
  vat: number;
  total: number;
}

export interface OrderTotalsViewModel {
  subtotal: string;
  productDiscountTotal: string;
  orderDiscountTotal: string;
  voucherTotal: string;
  discountTotal: string;
  shippingFee: string;
  surcharge: string;
  vatTotal: string;
  totalAmount: string;
  amountPaid: string;
  amountDue: string;
  totalQuantity: string;
}

export interface OrderDeliveryViewModel {
  recipientName: string;
  recipientPhone: string;
  deliveryAddress: string;
  carrier: string;
  trackingNo: string;
  shippingFee: string;
  deliveryStatus: string;
}

export interface OrderEmployeeViewModel {
  cashier: string;
  salesStaff: string;
  consultant: string;
  approver: string;
  shipper: string;
  workShift: string;
}

export interface OrderHistoryViewModel {
  createdAt: string;
  updatedAt: string;
  creator: string;
  updater: string;
  canceller: string;
  cancelReason: string;
  refundInfo: string;
  operationLogs: OrderOperationLog[];
  systemLogs: OrderSystemLogs;
}

export interface OrderOperationLog {
  time: string;
  action: string;
  user: string;
}

export interface OrderSystemLogs {
  createdTime: string;
  paymentTime: string;
  qrCreatedTime: string;
  qrPaymentTime: string;
  eInvoiceSentTime: string;
  eInvoiceSuccessTime: string;
  sapSyncTime: string;
}

/* Thống kê đơn hàng */

export interface OrderStats {
  totalOrders: number;
  totalWithInvoice: number;
  invoiceRate: number;
  totalQrOrders: number;
  qrRate: number;
  totalCashOrders: number;
  cashRate: number;
  totalAtmCkOrders: number;
  atmCkRate: number;
  totalVoucherOrders?: number;
  voucherRate?: number;
  totalAmount: number;
  avgOrderValue: number;
  totalQuantity: number;
  totalDiscounts: number;
  discountedOrdersCount: number;
  syncedCount: number;
  pendingSapCount: number;
  pendingSapRate: number;
  syncRate: number;
}
