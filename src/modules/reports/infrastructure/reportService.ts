import { base64ToBlob, downloadBlob, DOWNLOAD_REVOKE_DELAY_MS, EXCEL_MIME_TYPE } from '@/shared/browser/fileDownload';
import { ApiResponse, extractErrorMessage, toApiResponseError } from '@/shared/http/apiResponse';
import { reportEndpoints } from './api/reportApi';
import { accessControlService } from '@/modules/access-control/infrastructure/accessControlService';
import {
  REPORTS_SUMMARY_EXPORT,
  REPORTS_SUMMARY_RECEIPT,
  REPORTS_SUMMARY_INVOICE,
  REPORTS_SUMMARY_PAYMENT,
  REPORTS_SUMMARY_VOUCHER,
} from '@/shared/authorization/functionCodes';
import {
  ReceiptReportPayload,
  InvoiceReportPayload,
  PaymentReportPayload,
  VoucherReportPayload,
  ReportResponseType,
  cleanReportPayload,
} from '../domain/reportContracts';

function ensureJsonSuccess(result: ApiResponse<any>, fallback: string): any {
  const json: any = result.data;
  if (!result.success || (json && (json.success === false || json.isSuccess === false))) {
    const message = extractErrorMessage(json) ?? result.message ?? fallback;
    throw toApiResponseError({ ...result, success: false, data: json, message });
  }
  return json;
}

function stampName(prefix: string): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  return `${prefix}-${stamp}.xlsx`;
}

const REPORT_REQUEST_TIMEOUT = 180000;

/** Bóc file Excel từ envelope IResult: data = { content: base64, fileName } */
function extractReportFile(json: any, fallbackPrefix: string): { blob: Blob; fileName: string } {
  const file = json?.data as { content?: string; fileName?: string } | undefined;
  if (!file?.content) {
    throw new Error('BE không trả về nội dung file Excel');
  }
  return {
    blob: base64ToBlob(file.content, EXCEL_MIME_TYPE),
    fileName: file.fileName || stampName(fallbackPrefix),
  };
}

class ReportService {
  public async downloadReceiptExcel(payload: ReceiptReportPayload): Promise<void> {
    accessControlService.requireAccess(REPORTS_SUMMARY_RECEIPT);
    accessControlService.requireAccess(REPORTS_SUMMARY_EXPORT);
    const cleaned = cleanReportPayload({ ...payload, reportType: ReportResponseType.Excel });
    const result = await reportEndpoints.receipt(cleaned, { timeout: REPORT_REQUEST_TIMEOUT });
    const json = ensureJsonSuccess(result, 'Xuất Excel biên nhận thất bại');
    const file = extractReportFile(json, 'receipt-report');
    downloadBlob(file.blob, file.fileName, { revokeDelayMs: DOWNLOAD_REVOKE_DELAY_MS.DOCUMENT });
  }

  public async downloadInvoiceExcel(payload: InvoiceReportPayload): Promise<void> {
    accessControlService.requireAccess(REPORTS_SUMMARY_INVOICE);
    accessControlService.requireAccess(REPORTS_SUMMARY_EXPORT);
    const cleaned = cleanReportPayload({ ...payload, reportType: ReportResponseType.Excel });
    const result = await reportEndpoints.invoice(cleaned, { timeout: REPORT_REQUEST_TIMEOUT });
    const json = ensureJsonSuccess(result, 'Xuất Excel hóa đơn thất bại');
    const file = extractReportFile(json, 'invoice-report');
    downloadBlob(file.blob, file.fileName, { revokeDelayMs: DOWNLOAD_REVOKE_DELAY_MS.DOCUMENT });
  }

  public async downloadPaymentExcel(payload: PaymentReportPayload): Promise<void> {
    accessControlService.requireAccess(REPORTS_SUMMARY_PAYMENT);
    accessControlService.requireAccess(REPORTS_SUMMARY_EXPORT);
    const cleaned = cleanReportPayload({ ...payload, reportType: ReportResponseType.Excel });
    const result = await reportEndpoints.payment(cleaned, { timeout: REPORT_REQUEST_TIMEOUT });
    const json = ensureJsonSuccess(result, 'Xuất Excel giao dịch thất bại');
    const file = extractReportFile(json, 'payment-report');
    downloadBlob(file.blob, file.fileName, { revokeDelayMs: DOWNLOAD_REVOKE_DELAY_MS.DOCUMENT });
  }

  public async downloadVoucherExcel(payload: VoucherReportPayload): Promise<void> {
    accessControlService.requireAccess(REPORTS_SUMMARY_VOUCHER);
    accessControlService.requireAccess(REPORTS_SUMMARY_EXPORT);
    const cleaned = cleanReportPayload({ ...payload, reportType: ReportResponseType.Excel });
    const result = await reportEndpoints.voucher(cleaned, { timeout: REPORT_REQUEST_TIMEOUT });
    const json = ensureJsonSuccess(result, 'Xuất Excel khuyến mãi thất bại');
    const file = extractReportFile(json, 'voucher-report');
    downloadBlob(file.blob, file.fileName, { revokeDelayMs: DOWNLOAD_REVOKE_DELAY_MS.DOCUMENT });
  }
}

export const reportService = new ReportService();
