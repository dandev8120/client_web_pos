export const EXCEL_MIME_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export const DOWNLOAD_REVOKE_DELAY_MS = {
  TEXT: 1000,
  DOCUMENT: 5000,
} as const;

interface BlobDownloadOptions {
  revokeDelayMs?: number;
}

export function base64ToBlob(content: string, mimeType: string): Blob {
  const bytes = Uint8Array.from(atob(content), (character) => character.codePointAt(0) ?? 0);
  return new Blob([bytes], { type: mimeType });
}

export function downloadBlob(blob: Blob, fileName: string, { revokeDelayMs = 0 }: BlobDownloadOptions = {}): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.hidden = true;
  try {
    document.body.appendChild(anchor);
    anchor.click();
  } finally {
    anchor.remove();
    if (revokeDelayMs > 0) window.setTimeout(() => URL.revokeObjectURL(url), revokeDelayMs);
    else URL.revokeObjectURL(url);
  }
}
