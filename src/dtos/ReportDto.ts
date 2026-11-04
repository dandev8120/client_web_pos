/**
 * Data Transfer Objects (DTO) for Reports (/reports).
 * BE: POST /api/v1/reports/{receipt,invoice,payment}
 *   - ReportType Jsonb (0) -> JSON { success, data: [...] }
 *   - ReportType Excel (1) -> IResult bọc file { content: base64, fileName } -> FE tải blob
 */

import { cleanPayload } from '../utils/cleanPayload';

export enum ReportResponseType {
  Jsonb = 0,
  Excel = 1,
}

export enum ReceiptReportType {
  All = 0,
  Receipt = 1,
  Detail = 2,
}

export enum InvoiceReportType {
  Receipt = 0,
  Detail = 1,
}

export type ReportTabKey = 'receipt' | 'invoice' | 'payment' | 'voucher';
// URL dùng tab số (?tab=1..4) cho gọn
export const REPORT_TAB_ORDER: ReportTabKey[] = ['receipt', 'invoice', 'payment', 'voucher'];

export interface BaseReportPayload {
  fromDate?: string;
  toDate?: string;
  maSites?: string[];
  recipientEmail?: string[];
  reportType?: ReportResponseType;
}

export interface ReceiptReportPayload extends BaseReportPayload {
  receiptReportType?: ReceiptReportType;
  maLH?: string;
  maVV?: string;
  thucThuMin?: number;
  thucThuMax?: number;
  maHH?: string;
  maBC?: string;
  chietKhauMin?: number;
  chietKhauMax?: number;
}

export interface InvoiceReportPayload extends BaseReportPayload {
  invoiceReportType?: InvoiceReportType;
}

export interface PaymentReportPayload extends BaseReportPayload {
  // PaymentReportRequest hiện chỉ có base fields (fromDate/toDate/maSites/recipientEmail/reportType)
}

export interface VoucherReportPayload extends BaseReportPayload {
  // VoucherReportRequest chỉ thêm List<string>? Codes so với BaseReportRequest
  codes?: string[];
}

export interface VoucherReportRow {
  soCTu: string;
  maSite: string;
  ngCtu?: string | null;
  maKH?: string | null;
  maNTe?: string | null;
  tyGia?: number | null;
  tienCK?: number | null;
  thucthu?: number | null;
  maLH?: string | null;
  maNV?: string | null;
  maKho?: string | null;
  tenCa?: string | null;
  maVV?: string | null;
  tienKhachTra?: number | null;
  tienThua?: number | null;
  ghiChuCTKM?: string | null;
  tienThe?: number | null;
  tienPhieu?: number | null;
  dienThoai?: string | null;
  phuongThucTT?: string | null;
  voucherCode?: string | null;
  voucherHoTen?: string | null;
}

export interface ReceiptReportRow {
  soCTu: string;
  maSite: string;
  ngCtu?: string | null;
  gioCtu?: string | null;
  maKH?: string | null;
  maNTe?: string | null;
  tyGia?: number | null;
  maLH?: string | null;
  maNV?: string | null;
  maKho?: string | null;
  tenCa?: string | null;
  maVV?: string | null;
  tienKhachTra?: number | null;
  tienThua?: number | null;
  ghiChuCTKM?: string | null;
  tienThe?: number | null;
  tienPhieu?: number | null;
  dienThoai?: string | null;
  thucthu?: number | null;
  tienCK?: number | null;
  mst?: string | null;
  loaiHD?: string | null;
  status?: number | null;
  details?: ReceiptReportDetailRow[];
}

export interface ReceiptReportDetailRow {
  soCTu: string;
  maSite: string;
  maHH: string;
  maBC?: string | null;
  maNhom?: string | null;
  luong?: number | null;
  donGia?: number | null;
  thanhTien?: number | null;
  chietKhau?: number | null;
  tienCK?: number | null;
  thucthu?: number | null;
  vat?: number | null;
  dvt?: string | null;
  loaiCK?: string | null;
  sapStatus?: boolean;
}

export interface InvoiceReceiptReportRow {
  receiptNo?: string | null;
  siteNo?: string | null;
  transactionID?: string | null;
  invoiceNumber?: string | null;
  invoiceIssuedDate?: string | null;
  phoneNumber?: string | null;
  refID?: string | null;
  status?: number | null;
  type?: number | null;
  vatPercentage?: string | null;
  vatRateName?: string | null;
  reservationCode?: string | null;
  saleType?: number | null;
  lastError?: string | null;
  createdDate?: string | null;
  modifiedDate?: string | null;
}

export interface InvoiceDetailReportRow {
  receiptNo?: string | null;
  siteNo?: string | null;
  invoiceNumber?: string | null;
  templateCode?: string | null;
  invoiceSeries?: string | null;
  invoiceIssuedDate?: string | null;
  entryDate?: string | null;
  createdDate?: string | null;
  modifiedDate?: string | null;
  currencyCode?: string | null;
  vatPercentage?: string | null;
  status?: number | null;
  type?: number | null;
  saleType?: number | null;
  transactionID?: string | null;
  phoneNumber?: string | null;
  refID?: string | null;
  reservationCode?: string | null;
  lastError?: string | null;
  buyerName?: string | null;
  buyerLegalName?: string | null;
  buyerTaxCode?: string | null;
  buyerAddressLine?: string | null;
  buyerPhoneNumber?: string | null;
  buyerEmail?: string | null;
  buyerCode?: string | null;
  lineNumber?: number | null;
  itemCode?: string | null;
  itemName?: string | null;
  unitName?: string | null;
  unitPrice?: number | null;
  quantity?: number | null;
  itemTotalAmountWithoutTax?: number | null;
  taxPercentage?: number | null;
  taxAmount?: number | null;
  itemTotalAmountWithTax?: number | null;
  isIncreaseItem?: boolean | null;
  totalAmountWithoutTax?: number | null;
  totalTaxAmount?: number | null;
  totalAmountWithTax?: number | null;
  totalAmountWithTaxInWords?: string | null;
}

export interface PaymentReportRow {
  mongoId?: string | null;
  transactionId?: string | null;
  transactionCode?: string | null;
  siteNo?: string | null;
  receiptNo?: string | null;
  amount?: number | null;
  typePaymentMethod?: string | null;
  bankCode?: string | null;
  transactionStatus?: string | null;
  lastError?: string | null;
  createdAt?: string | null;
  modifiedDate?: string | null;
}

function pickArray(json: any): any[] {
  if (!json) return [];
  const payload = json.data !== undefined && json.data !== null ? json.data : json;
  if (Array.isArray(payload)) return payload;
  if (payload && Array.isArray(payload.data)) return payload.data;
  return [];
}

export function cleanReportPayload<T extends Record<string, unknown>>(payload: T): T {
  return cleanPayload(payload) as T;
}

export function parseReceiptReport(json: any): ReceiptReportRow[] {
  return pickArray(json);
}

export function parseInvoiceReceiptReport(json: any): InvoiceReceiptReportRow[] {
  return pickArray(json);
}

export function parseInvoiceDetailReport(json: any): InvoiceDetailReportRow[] {
  return pickArray(json);
}

export function parsePaymentReport(json: any): PaymentReportRow[] {
  return pickArray(json);
}
