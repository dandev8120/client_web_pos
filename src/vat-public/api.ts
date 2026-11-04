/**
 * vat-public/api.ts — HTTP client RIÊNG cho trang VAT public.
 *
 * KHÔNG import từ `src/api/*` (apiClient/httpClient/endpoints/config/response)
 * vì chuỗi đó kéo theo authStorage, axios interceptor, toàn bộ DTO quản trị
 * (OrderDto/AccessControlDto/AuditLogDto/...) → rò rỉ vào bundle public.
 *
 * Chỉ dùng `fetch` có sẵn của browser + `import.meta.env` (Vite inline lúc build).
 * Host rỗng ('') = URL tương đối → đi qua proxy server.ts (khuyên dùng).
 */

export interface VatPublicApiResult {
  success: boolean;
  /** Body JSON nguyên gốc của BE (để service tự bóc `data`). */
  data: any;
  message: string;
  code: number;
}

function envVar(key: string): string {
  // PHẢI dùng import.meta.env[...] trần (không optional-chaining):
  // Vite chỉ thay thế/inject env với pattern này (xem src/api/config.ts).
  // Dùng import.meta?.env?.X khiến env undefined → base rỗng →
  // fetch rơi về relative URL → dev/prod server trả HTML thay vì JSON.
  try {
    return (import.meta.env[key] as string) || '';
  } catch {
    return '';
  }
}

function posBase(): string {
  const raw =
    envVar('VITE_POS_CENTER_API_URL') ||
    envVar('VITE_API_POS_HOST') ||
    envVar('VITE_API_BASE_URL') ||
    '';
  return String(raw || '').replace(/\/+$/, '');
}

function withQuery(path: string, params?: Record<string, any>): string {
  if (!params) return path;
  const q = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') q.append(k, String(v));
  });
  const s = q.toString();
  return s ? `${path}?${s}` : path;
}

function toResult(json: any): VatPublicApiResult {
  if (!json || typeof json !== 'object') {
    return { success: true, data: json, message: 'Success', code: 200 };
  }
  if (json.success === false || json.isSuccess === false) {
    const rawCode = Number((json as any).code);
    return {
      success: false,
      data: json,
      message: String((json as any).message || (json as any).error || 'Request failed'),
      code: Number.isFinite(rawCode) ? rawCode : 200,
    };
  }
  return { success: true, data: json, message: String((json as any).message || 'Success'), code: 200 };
}

function toNetworkError(err: unknown): VatPublicApiResult {
  return {
    success: false,
    data: null,
    message: err instanceof Error ? err.message : 'Network Request Failed',
    code: 500,
  };
}

const BASE_HEADERS: Record<string, string> = {
  Accept: 'application/json',
  'Content-Type': 'application/json',
  'X-Requested-With': 'XMLHttpRequest',
  'X-Client-App': 'VAT-PUBLIC',
};

async function getPublic<T = any>(path: string, params?: Record<string, any>): Promise<VatPublicApiResult> {
  try {
    const url = `${posBase()}${withQuery(path, params)}`;
    const res = await fetch(url, {
      method: 'GET',
      credentials: 'include',
      headers: { ...BASE_HEADERS },
    });
    const code = res.status;
    // BE lỗi HTTP nhưng vẫn trả envelope JSON {success:false,...} → bóc message.
    let json: any = null;
    try {
      json = await res.json();
    } catch {
      json = null;
    }
    if (!res.ok && !json) {
      return { success: false, data: null, message: `Request failed (${code})`, code };
    }
    const out = toResult(json);
    if (!res.ok && out.success) {
      return { ...out, success: false, code };
    }
    return { ...out, code: out.success ? code : out.code || code };
  } catch (err) {
    return toNetworkError(err);
  }
}

async function postPublic<T = any>(path: string, body: unknown): Promise<VatPublicApiResult> {
  try {
    // CSRF: đọc cookie csrf_token (nếu có) và gắn header cho POST same-origin.
    let csrf = '';
    try {
      csrf =
        document.cookie
          .split(';')
          .map(p => p.trim())
          .find(p => p.startsWith('csrf_token='))
          ?.slice('csrf_token='.length) || '';
      if (csrf) csrf = decodeURIComponent(csrf);
    } catch { /* không cookie thì thôi */ }
    const url = `${posBase()}${path}`;
    const res = await fetch(url, {
      method: 'POST',
      credentials: 'include',
      headers: { ...BASE_HEADERS, ...(csrf ? { 'X-CSRF-Token': csrf } : {}) },
      body: JSON.stringify(body ?? {}),
    });
    const code = res.status;
    let json: any = null;
    try {
      json = await res.json();
    } catch {
      json = null;
    }
    if (!res.ok && !json) {
      return { success: false, data: null, message: `Request failed (${code})`, code };
    }
    const out = toResult(json);
    if (!res.ok && out.success) {
      return { ...out, success: false, code };
    }
    return { ...out, code: out.success ? code : out.code || code };
  } catch (err) {
    return toNetworkError(err);
  }
}

/**
 * 3 endpoint public duy nhất trang VAT được phép gọi.
 * Path giữ nguyên như backend cũ để không phải sửa BE.
 */
export const vatPublicApi = {
  requestRegistrationLink: (params: { site: string; receipt: string; amount: string }) =>
    getPublic('/api/vat-registration/registration-links', params),
  verifyRegistrationLink: (params: { site: string; receipt: string; amount: string; o: string; sig: string; v?: string }) =>
    getPublic('/api/vat-registration/registration-links/verify', params),
  submitRegistration: (payload: Record<string, any>) =>
    postPublic('/api/vat-registration/submissions', payload),
};
