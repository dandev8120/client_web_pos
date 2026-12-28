import type { InvoiceRepresentationRequestDto } from '@/types/invoiceContracts';

export function parseInvoiceReference(
  reference: string,
): Pick<InvoiceRepresentationRequestDto, 'siteNo' | 'receiptNo'> | null {
  const [siteNo, ...receiptParts] = reference.trim().split('-');
  const receiptNo = receiptParts.join('');
  return siteNo && receiptNo ? { siteNo, receiptNo } : null;
}
