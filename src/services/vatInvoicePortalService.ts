import { scalarText } from '@/utils/text';
import {
  VatInvoiceMapper,
  VatLinkSessionCache,
  VatLinkVerifyResult,
  VatRegistrationLinkParams,
  VatRegistrationLinkRequest,
  VatRegistrationSubmitEnvelope,
} from '@/types/vatContracts';
import { vatInvoicePortalApi } from './vatInvoicePortalApi';

/**
 * vatInvoicePortalService.ts — nghiệp vụ VAT public, dùng types/vatContracts và vatInvoicePortalApi.
 * Tách khỏi service quản trị `src/services/vatRegistrationService.ts` (vốn dùng API client quản trị
 * → kéo cả Order/Authorization/Audit DTO + apiClient/httpClient vào bundle).
 */

// Không import từ src/generated/version để tránh lộ file TS khác trong devtools.
// BE chỉ dùng `v` để log/telemetry, không validate nghiệp vụ.
const VAT_INVOICE_PORTAL_CLIENT_VERSION = 'vat-public-1.0';

const LINK_SESSION_KEY = 'vatLinkSession';
const LEGACY_LINK_SESSION_KEY = '@@VAT_LINK_SESSION';
const FALLBACK_PUBLIC_KEY = 'hmac-2026-01';

function linkKeyOf(site: string, receipt: string, o: string) {
  return `${site}|${receipt}|${o}`;
}

function saveLinkSession(session: VatLinkSessionCache) {
  try {
    localStorage.setItem(LINK_SESSION_KEY, JSON.stringify(session));
    localStorage.removeItem(LEGACY_LINK_SESSION_KEY);
  } catch {
    /* private mode → vẫn cho đi tiếp */
  }
}

function beError(code: unknown, message: unknown, fallback: string): Error {
  const err: any = new Error(scalarText(message) || fallback);
  if (code !== undefined && code !== null && code !== '') err.code = code;
  return err;
}

function readPayload(result: any): { ok: boolean; json: any; payload: any } {
  const json: any = result?.data ?? null;
  if (!result?.success || !json || json.success === false) {
    return { ok: false, json, payload: null };
  }
  const payload = json.data ?? json;
  return { ok: true, json, payload };
}

async function sha256Hex(input: string): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    /* môi trường không secure-context → tính tay */
  }
  let h1 = 0xdeadbeef,
    h2 = 0x41c6ce57;
  for (const character of input.split('')) {
    const ch = character.codePointAt(0) ?? 0;
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

export async function buildRegistrationUrl(req: VatRegistrationLinkRequest): Promise<string> {
  const result = await vatInvoicePortalApi.requestRegistrationLink(req);
  const { ok, json, payload } = readPayload(result);
  if (!ok || !payload || payload.success === false) {
    throw beError(json?.code, json?.message || result.message, 'Không tạo được liên kết đăng ký VAT.');
  }
  const data = payload.data ?? payload;
  const url = String(data?.url || '');
  if (!url) throw beError(data?.code, null, 'BE không trả về URL liên kết.');
  return url;
}

export async function verifyRegistrationLink(params: Partial<VatRegistrationLinkParams>): Promise<VatLinkVerifyResult> {
  const site = (params.site || '').trim();
  const receipt = (params.receipt || '').trim();
  const amount = (params.amount || '').trim();
  const o = (params.o || '').trim();
  const sig = (params.sig || '').trim();

  if (!site || !receipt || !amount || !o || !sig) {
    return { status: 'invalid', reason: 'missing-params' };
  }

  const result = await vatInvoicePortalApi.verifyRegistrationLink({
    site,
    receipt,
    amount,
    o,
    sig,
    v: VAT_INVOICE_PORTAL_CLIENT_VERSION,
  });
  const { ok, json, payload } = readPayload(result);
  if (!ok || !payload || typeof payload !== 'object' || !payload.status) {
    throw beError(
      json?.code || payload?.code,
      json?.message || payload?.message || result.message,
      'Không kiểm tra được liên kết.',
    );
  }
  if (payload.status !== 'invalid') {
    const session: VatLinkSessionCache = {
      linkKey: linkKeyOf(site, receipt, o),
      version: String(payload.version || VAT_INVOICE_PORTAL_CLIENT_VERSION),
      lang: 'vi',
      pkceVerifier: String(payload.security?.pkceVerifier || ''),
      publicKey: String(payload.security?.publicKey || FALLBACK_PUBLIC_KEY),
      verifiedAt: new Date().toISOString(),
    };
    saveLinkSession(session);
  }
  return {
    status: payload.status,
    reason: payload.reason,
    code: payload.code,
    message: payload.message,
    store: payload.store,
    bill: payload.bill,
    formConfig: payload.formConfig ? VatInvoiceMapper.toFormConfigDto(payload.formConfig) : undefined,
    version: payload.version,
    security: payload.security,
    issued: payload.issued,
    downloadUrl: payload.downloadUrl,
  };
}

export function getLinkSessionCache(): VatLinkSessionCache | null {
  try {
    let raw = localStorage.getItem(LINK_SESSION_KEY);
    if (raw === null) {
      raw = localStorage.getItem(LEGACY_LINK_SESSION_KEY);
      if (raw !== null) {
        // Chỉ dọn key cũ sau khi lưu thành công, vẫn đọc được khi hết quota.
        try {
          localStorage.setItem(LINK_SESSION_KEY, raw);
          localStorage.removeItem(LEGACY_LINK_SESSION_KEY);
        } catch {
          /* giữ key cũ để lần sau thử lại */
        }
      }
    }
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export async function submitVatRegistration(input: {
  bill: { site: string; receipt: string; amount: string; orderId: string };
  sig: string;
  invoiceType: string;
  values: Record<string, any>;
  linkKey: string;
}): Promise<{ message: string; code?: string; downloadUrl?: string; issuedAt: string }> {
  const session = getLinkSessionCache();
  // MAC keys use UTF-16 ordinal ordering, independent of the browser language.
  const keys = Object.keys(input.values).sort((left, right) => {
    if (left === right) return 0;
    return left < right ? -1 : 1;
  });
  const canonical = JSON.stringify(input.values, keys);
  const mac = await sha256Hex(
    [canonical, session?.publicKey || FALLBACK_PUBLIC_KEY, session?.pkceVerifier || ''].join('|'),
  );
  const envelope = {
    bill: input.bill,
    sig: input.sig,
    invoiceType: input.invoiceType,
    formData: input.values,
    mac,
  } as VatRegistrationSubmitEnvelope;

  const result = await vatInvoicePortalApi.submitRegistration({
    ...envelope,
    pkceVerifier: session?.pkceVerifier,
    linkKey: input.linkKey,
  } as Record<string, any>);
  const { ok, json, payload } = readPayload(result);
  if (!ok || !payload || typeof payload !== 'object') {
    throw beError(json?.code, json?.message || result.message, 'Gửi đăng ký thất bại.');
  }
  return {
    message: String(payload?.message || 'OK'),
    code: payload?.code,
    downloadUrl: payload?.downloadUrl,
    issuedAt: String(payload?.issuedAt || new Date().toISOString()),
  };
}

export const vatInvoicePortalService = {
  buildRegistrationUrl,
  verifyRegistrationLink,
  getLinkSessionCache,
  submitVatRegistration,
};
