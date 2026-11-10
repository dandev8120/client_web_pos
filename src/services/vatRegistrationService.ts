/**
 * Admin-side VAT registration service (dùng trong trang quản trị:
 * VatConfig preview + OrderDetailView "lấy link VAT").
 *
 * Khác với `src/vat-invoice-portal/service.ts` (public, fetch độc lập):
 * file này ĐƯỢC PHÉP dùng chuỗi admin `src/api/endpoints` + DTO chung.
 */
import { VatRegistrationLinkRequest } from '../dtos/VatDto';
import { vatRegistrationEndpoints } from '../api/endpoints';

function beError(code: unknown, message: unknown, fallback: string): Error {
  const err: any = new Error(String(message || fallback));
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
  const payload = json.data !== undefined && json.data !== null ? json.data : json;
  const data = payload?.data !== undefined && payload?.data !== null ? payload.data : payload;
  const url = String(data?.url || '');
  if (!url) throw beError(data?.code, null, 'BE không trả về URL liên kết.');
  return url;
}

export const vatRegistrationService = {
  buildRegistrationUrl,
};
