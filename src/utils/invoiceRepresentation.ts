import type { InvoiceRepresentationFile, InvoiceRepresentationResponseDto } from '@/types/invoiceContracts';
import { base64ToBlob } from './fileDownload';

const PDF_MIME_TYPE = 'application/pdf';

function contentDispositionFileName(disposition: string): string {
  const encoded = /filename\*\s*=\s*UTF-8'[^']*'([^;]+)/i.exec(disposition)?.[1];
  if (encoded) return decodeURIComponent(encoded.trim());
  const plain = /filename\s*=\s*(?:"([^"]*)"|([^;]+))/i.exec(disposition);
  return (plain?.[1] ?? plain?.[2] ?? '').trim();
}

export async function readInvoiceRepresentation(content: Blob, disposition = ''): Promise<InvoiceRepresentationFile> {
  if (content.size === 0) throw new Error('API hóa đơn trả về dữ liệu rỗng.');
  const prefix = (await content.slice(0, 64).text()).trimStart();
  if (content.type.includes('json') || prefix.startsWith('{')) {
    const response = JSON.parse(await content.text()) as Partial<InvoiceRepresentationResponseDto>;
    if (response.errorCode !== 200 || typeof response.fileToBytes !== 'string' || !response.fileToBytes) {
      throw new Error(response.description || 'API không trả về nội dung hóa đơn VAT hợp lệ.');
    }
    return { blob: base64ToBlob(response.fileToBytes, PDF_MIME_TYPE), fileName: response.fileName || '' };
  }
  if (!prefix.startsWith('%PDF-')) throw new Error('API không trả về tệp PDF hợp lệ.');
  return {
    blob: content.type === PDF_MIME_TYPE ? content : new Blob([content], { type: PDF_MIME_TYPE }),
    fileName: contentDispositionFileName(disposition),
  };
}

export function invoiceRepresentationFileName(fileName: string, siteNo: string, receiptNo: string): string {
  const original =
    fileName
      .split(/[\\/]/)
      .pop()
      ?.trim()
      .replace(/[\u0000-\u001f<>:"|?*]/g, '_') || 'invoice.pdf';
  const stem = original.replace(/\.pdf$/i, '');
  const suffix = `${siteNo}-${receiptNo}`.replace(/[\\/\u0000-\u001f<>:"|?*]/g, '_');
  return `${stem}-${suffix}.pdf`;
}