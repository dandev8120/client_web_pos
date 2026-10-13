/**
 * Cổng VAT dùng chung cho trang Orders:
 * - Nút "Mở cổng VAT" trong OrderDetailView (quyền SALES_ORDERS_DETAIL_VAT_LINK)
 * - Action "Cho Xuất hóa đơn VAT" trong bảng Orders (quyền SALES_ORDERS_TABLE_EXPORT_VAT)
 * Cả hai cùng gọi 1 hàm ở đây, chỉ khác quyền gate ở UI.
 *
 * Song ngữ: mọi message nhận tham số lang ('vi' | 'en'), caller truyền
 * i18n.language hiện tại vào.
 */
import { cleanSiteCode } from '../components/orders/orderHelpers';
import type { DataType } from '../components/orders/orderTypes';
import { message } from './toastMessage';
import { vatRegistrationService } from './vatRegistrationService';

export interface VatPortalLinks {
  /** Link để mở (nội bộ '/...' hoặc http(s) tuyệt đối). */
  href: string;
  /** Link tuyệt đối để sao chép. */
  absolute: string;
}

type VatOrderInput = Pick<DataType, 'storeId' | 'id' | 'total'>;

const STR = {
  vi: {
    invalidLink: 'Liên kết VAT không hợp lệ.',
    copied: 'Đã sao chép liên kết VAT.',
    opened: 'Đã sao chép liên kết và mở cổng VAT.',
    failed: 'Không tạo được liên kết VAT.',
  },
  en: {
    invalidLink: 'Invalid VAT link.',
    copied: 'VAT link copied.',
    opened: 'VAT link copied and portal opened.',
    failed: 'Could not create VAT link.',
  },
} as const;

type VatPortalLang = keyof typeof STR;

function langOf(lang?: string): VatPortalLang {
  return String(lang || 'vi').split('-')[0].toLowerCase() === 'en' ? 'en' : 'vi';
}

function vatErrorMessage(lang: VatPortalLang, err: unknown): string {
  if (err instanceof Error && err.message && err.message !== STR.vi.failed && err.message !== STR.en.failed) {
    return err.message;
  }
  return STR[lang].failed;
}

// Link VAT ký bởi BE từ đúng 3 para gốc: site (Mã cửa hàng),
// receipt (Mã chứng từ = order.id), amount (Thực thu = order.total).
export function buildOrderVatUrl(order: VatOrderInput): Promise<string> {
  return vatRegistrationService.buildRegistrationUrl({
    site: cleanSiteCode(order.storeId),
    receipt: String(order.id || ''),
    amount: String(order.total ?? ''),
  });
}

// Chỉ chấp nhận link nội bộ do BE cấp hoặc http(s) tuyệt đối (chặn javascript:/URL lạ).
export function resolveVatHref(link: string, lang?: string): VatPortalLinks {
  const locale = langOf(lang);
  const trimmed = String(link || '').trim();
  if (!trimmed) {
    throw new Error(STR[locale].invalidLink);
  }
  if (trimmed.startsWith('/')) {
    return { href: trimmed, absolute: `${window.location.origin}${trimmed}` };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(STR[locale].invalidLink);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(STR[locale].invalidLink);
  }
  return { href: parsed.toString(), absolute: parsed.toString() };
}

async function copyTextWithFallback(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    return;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
    } finally {
      document.body.removeChild(ta);
    }
  }
}

/** Chỉ sao chép liên kết cổng VAT (chuột phải / giữ lâu trên nút). */
export async function copyVatPortalLink(order: VatOrderInput, lang?: string): Promise<string | null> {
  const locale = langOf(lang);
  try {
    const link = await buildOrderVatUrl(order);
    const { absolute } = resolveVatHref(link, lang);
    await copyTextWithFallback(absolute);
    message.success(STR[locale].copied);
    return absolute;
  } catch (err: unknown) {
    message.error(vatErrorMessage(locale, err));
    return null;
  }
}

/** Sao chép liên kết rồi mở cổng VAT tab mới. */
export async function openVatPortal(order: VatOrderInput, lang?: string): Promise<string | null> {
  const locale = langOf(lang);
  try {
    const link = await buildOrderVatUrl(order);
    const { href, absolute } = resolveVatHref(link, lang);
    try {
      await copyTextWithFallback(absolute);
    } catch {
      /* clipboard có thể bị chặn; vẫn mở cổng */
    }
    window.open(href, '_blank', 'noopener');
    message.success(STR[locale].opened);
    return absolute;
  } catch (err: unknown) {
    message.error(vatErrorMessage(locale, err));
    return null;
  }
}
