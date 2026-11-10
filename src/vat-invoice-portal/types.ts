/**
 * vat-invoice-portal/types.ts — DTO + Mapper RIÊNG cho trang VAT public.
 *
 * Copy tách khỏi `src/dtos/VatDto.ts` để bundle /vat KHÔNG import ngược
 * lên `src/dtos/*`, `src/api/*`, `src/services/*`.
 * Quy tắc: thư mục này KHÔNG được import bất kỳ file TS nào ngoài chính nó
 * (chỉ được import package npm + file JSON tĩnh).
 */

export interface VatFormFieldDto {
  key: string;
  label: string;
  labelEn?: string;
  type: string;
  required: boolean;
  enabled: boolean;
  placeholder: string;
  placeholderEn?: string;
  validation?: string;
  defaultValue?: string;
  options?: { value: string; text: string; textEn?: string }[];
}

export interface VatTypeConfigDto {
  /** Slug loại đối tượng: enterprise | individual | household | ... */
  type: string;
  sortOrder: number;
  enabled: boolean;
  title: string;
  titleEn?: string;
  fields: VatFormFieldDto[];
}

export interface VatFormConfigDto {
  /** Danh sách động — nguồn duy nhất render tab + form. */
  types: VatTypeConfigDto[];
}

export interface VatRegistrationLinkRequest {
  site: string;
  receipt: string;
  amount: string;
}

export interface VatRegistrationLinkParams extends VatRegistrationLinkRequest {
  o: string;
  sig: string;
}

export interface VatLinkStoreInfo {
  maSite: string;
  tenSite: string;
}

export interface VatLinkBillInfo {
  receipt: string;
  amount: string;
  orderId: string;
}

export interface VatLinkSecurity {
  pkceVerifier: string;
  pkceChallenge: string;
  publicKey: string;
  redirect?: string;
}

export type VatLinkStatus = 'valid' | 'issued' | 'invalid';

export interface VatLinkIssuedInfo {
  invoiceType: string;
  formData: Record<string, any>;
  issuedAt: string;
}

export interface VatLinkVerifyResult {
  status: VatLinkStatus;
  reason?: string;
  code?: string;
  message?: string;
  downloadUrl?: string;
  store?: VatLinkStoreInfo;
  bill?: VatLinkBillInfo;
  formConfig?: VatFormConfigDto;
  version?: string;
  lang?: string;
  security?: VatLinkSecurity;
  issued?: VatLinkIssuedInfo;
}

export interface VatLinkSessionCache {
  linkKey: string;
  version: string;
  lang: string;
  pkceVerifier: string;
  publicKey: string;
  verifiedAt: string;
}

export interface VatRegistrationSubmitEnvelope {
  bill: {
    site: string;
    receipt: string;
    amount: string;
    orderId: string;
  };
  sig: string;
  invoiceType: string;
  formData: Record<string, any>;
  mac: string;
}

export class VatInvoiceMapper {
  static toFormConfigDto(raw: any): VatFormConfigDto {
    const sanitizeField = (f: any) => ({
      key: String(f.key || ''),
      label: String(f.label || ''),
      labelEn: f.labelEn ? String(f.labelEn) : undefined,
      type: String(f.type || 'text'),
      required: Boolean(f.required),
      enabled: f.enabled ?? true,
      placeholder: String(f.placeholder || ''),
      placeholderEn: f.placeholderEn ? String(f.placeholderEn) : undefined,
      validation: f.validation ? String(f.validation) : undefined,
      defaultValue: f.defaultValue ? String(f.defaultValue) : undefined,
      options: Array.isArray(f.options) ? f.options.map((o: any) => ({
        value: String(o.value || ''),
        text: String(o.text || ''),
        ...(o.textEn ? { textEn: String(o.textEn) } : {}),
      })) : undefined,
    });
    const sanitizeType = (rawType: any, fallbackKey: string, fallbackTitle: string, fallbackOrder: number): VatTypeConfigDto => ({
      type: String(rawType?.type || fallbackKey).trim().toLowerCase() || fallbackKey,
      sortOrder: Number.isFinite(Number(rawType?.sortOrder)) ? Number(rawType.sortOrder) : fallbackOrder,
      enabled: rawType?.enabled ?? true,
      title: String(rawType?.title || fallbackTitle),
      titleEn: rawType?.titleEn ? String(rawType.titleEn) : undefined,
      fields: Array.isArray(rawType?.fields) ? rawType.fields.map(sanitizeField) : [],
    });

    if (Array.isArray(raw?.types)) {
      const types = raw.types.map((t: any, i: number) =>
        sanitizeType(t, `type-${i + 1}`, 'Loại đối tượng VAT', i + 1));
      types.sort((a: VatTypeConfigDto, b: VatTypeConfigDto) =>
        (a.sortOrder - b.sortOrder) || a.type.localeCompare(b.type));
      return { types };
    }
    return {
      types: [
        sanitizeType(raw?.enterprise, 'enterprise', 'Doanh nghiệp', 1),
        sanitizeType(raw?.individual, 'individual', 'Cá nhân', 2),
      ],
    };
  }
}
