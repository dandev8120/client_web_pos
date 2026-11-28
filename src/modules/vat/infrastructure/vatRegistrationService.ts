import { scalarText } from '@/shared/lib/text';
/**
 * Admin-side VAT registration service (dùng trong trang quản trị:
 * VatConfig preview + OrderDetailView "lấy link VAT").
 *
 * Khác với `src/vat-invoice-portal/service.ts` (public, fetch độc lập):
 * file này ĐƯỢC PHÉP dùng API adapter quản trị `./api/vatApi` và contract dùng chung.
 */
import { VatRegistrationLinkRequest } from '@/shared/contracts/vatContracts';
import { vatRegistrationEndpoints } from './api/vatApi';

function beError(code: unknown, message: unknown, fallback: string): Error {
  const err: any = new Error(scalarText(message) || fallback);
  if (code !== undefined && code !== null && code !== '') err.code = code;
  return err;
}

export async function buildRegistrationUrl(req: VatRegistrationLinkRequest): Promise<string> {
  const result = await vatRegistrationEndpoints.requestRegistrationLink(req);
  const json: any = (result as any)?.data ?? null;
  const ok = (result as any)?.success && json && json.success !== false;
  if (!ok) {
    throw beError(json?.code, json?.message || (result as any)?.message, 'Không tạo được liên kết đăng ký VAT.');
  }
  const payload = (json.data ?? json);
  const data = payload?.data ?? payload;
  const url = String(data?.url || '');
  if (!url) throw beError(data?.code, null, 'BE không trả về URL liên kết.');
  return url;
}

export const vatRegistrationService = {
  buildRegistrationUrl,
};
