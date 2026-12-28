/**
 * Data Transfer Objects (DTO) for Invoice Representation API (sf.bitisgroup.vn)
 */

export interface InvoiceRepresentationRequestDto {
  siteNo: string;
  receiptNo: string;
  invoiceNumber: string;
}

export interface InvoiceRepresentationResponseDto {
  errorCode: number;
  description: string | null;
  fileToBytes: string;
  paymentStatus: boolean;
  fileName: string;
}

export interface InvoiceRepresentationFile {
  blob: Blob;
  fileName: string;
}
