/**
 * Data Transfer Objects (DTO), Entities, and Mappers for VAT Invoice Domain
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
  /** Slug định danh loại đối tượng: enterprise | individual | household | ... (tự thêm ở Vat-config) */
  type: string;
  /** Thứ tự tab hiển thị (1, 2, 3...) */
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

export interface VatInvoiceSubmitRequestDto {
  oid: string;
  sid: string;
  rid: string;
  o?: string;
  sig: string;
  a?: string;
  ct?: string;
  formData: {
    invoiceType?: string;
    companyName?: string;
    fullName?: string;
    taxCode?: string;
    personalTaxCode?: string;
    email?: string;
    address?: string;
    province?: string;
    [key: string]: any;
  };
}

export interface VatInvoiceResponseDto {
  valid: boolean;
  status: 'pending' | 'issued';
  amount: string;
  orderId: string;
  downloadUrl?: string;
  issuedAt?: string;
  companyName?: string;
  taxCode?: string;
  formConfig?: VatFormConfigDto;
  error?: string;
}

/* ------------------------------------------------------------------
 * Luồng link đăng ký VAT có ký (FE -> BE xin link -> điều hướng -> BE verify)
 * FE gửi: site (mã cửa hàng), receipt (mã chứng từ), amount (tiền).
 * BE trả URL mã hóa chứa 3 para trên + o (orderId) + sig (chữ ký).
 * Truy cập URL -> BE validate -> trả store/bill/config + version/i18n +
 * security (pkce verifier, public key hash MAC) để toàn vẹn dữ liệu.
 * ------------------------------------------------------------------ */

export interface RequestRegistrationLinkDto {
  site: string;
  receipt: string;
  amount: string;
}

export interface VatRegistrationLinkParams extends RequestRegistrationLinkDto {
  o: string; // orderId do BE cấp
  sig: string; // chữ ký mã hóa toàn bộ para
}

export interface RegistrationStoreDto {
  maSite: string;
  tenSite: string;
}

export interface RegistrationBillDto {
  receipt: string;
  amount: string;
  orderId: string;
}

export interface RegistrationSecurityDto {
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

export interface VatLinkCompanyInfo {
  name: string;
  address: string;
  phone: string;
  email: string;
  taxCode: string;
}

export interface RegistrationVerifyDataDto {
  status: VatLinkStatus;
  reason?: string;
  /** Mã UPPER_SNAKE cho FE i18next (VD: INVOICE_ALREADY_CREATED) */
  code?: string;
  /** Message do BE quy định (hiển thẳng lên card) */
  message?: string;
  /** URL tải hóa đơn (case xuất thành công / đã xuất) */
  downloadUrl?: string;
  store?: RegistrationStoreDto;
  bill?: RegistrationBillDto;
  company?: VatLinkCompanyInfo;
  formConfig?: VatFormConfigDto;
  version?: string;
  lang?: string;
  security?: RegistrationSecurityDto;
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

export interface SubmitRegistrationDto {
  /** Phần bill CỐ ĐỊNH (định danh chứng từ + chữ ký link) */
  bill: {
    site: string;
    receipt: string;
    amount: string;
    orderId: string;
  };
  sig: string;
  invoiceType: string;
  /** Phần VAT info LINH HOẠT (map động theo cấu hình, không class cứng) */
  formData: Record<string, any>;
  mac: string; // hash toàn vẹn (formData + publicKey + pkce)
}

export class VatInvoiceMapper {
  /**
   * Sanitizes and transforms raw VAT Form Config into a validated DTO
   */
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
      options: Array.isArray(f.options)
        ? f.options.map((o: any) => ({
            value: String(o.value || ''),
            text: String(o.text || ''),
            ...(o.textEn ? { textEn: String(o.textEn) } : {}),
          }))
        : undefined,
    });
    const sanitizeType = (
      rawType: any,
      fallbackKey: string,
      fallbackTitle: string,
      fallbackOrder: number,
    ): VatTypeConfigDto => {
      return {
        type:
          String(rawType?.type || fallbackKey)
            .trim()
            .toLowerCase() || fallbackKey,
        sortOrder: Number.isFinite(Number(rawType?.sortOrder)) ? Number(rawType.sortOrder) : fallbackOrder,
        enabled: rawType?.enabled ?? true,
        title: String(rawType?.title || fallbackTitle),
        titleEn: rawType?.titleEn ? String(rawType.titleEn) : undefined,
        fields: Array.isArray(rawType?.fields) ? rawType.fields.map(sanitizeField) : [],
      };
    };

    // Shape mới: { types: [...] } — chuẩn hóa + sắp xếp theo sortOrder.
    if (Array.isArray(raw?.types)) {
      const types = raw.types.map((t: any, i: number) => sanitizeType(t, `type-${i + 1}`, 'Loại đối tượng VAT', i + 1));
      types.sort(
        (a: VatTypeConfigDto, b: VatTypeConfigDto) => a.sortOrder - b.sortOrder || a.type.localeCompare(b.type),
      );
      return { types };
    }
    // Shape legacy (BE cũ): { individual, enterprise } → quy về danh sách.
    return {
      types: [
        sanitizeType(raw?.enterprise, 'enterprise', 'Doanh nghiệp', 1),
        sanitizeType(raw?.individual, 'individual', 'Cá nhân', 2),
      ],
    };
  }

  /**
   * Formats issued VAT invoice data into a clean API response DTO
   */
  static toIssuedResponseDto(
    orderId: string,
    storeId: string,
    registerId: string,
    sig: string,
    amount: string,
    issuedData: any,
  ): VatInvoiceResponseDto {
    const formData = issuedData?.formData || {};
    const companyName = formData.companyName || formData.fullName || 'Khách hàng mua lẻ';
    const taxCode = formData.taxCode || formData.personalTaxCode || 'Chưa đăng ký';

    return {
      valid: true,
      status: 'issued',
      downloadUrl: `/api/vat/download?oid=${encodeURIComponent(orderId)}&sid=${encodeURIComponent(storeId)}&rid=${encodeURIComponent(registerId)}&sig=${encodeURIComponent(sig)}&a=${encodeURIComponent(amount)}`,
      issuedAt: issuedData?.issuedAt || new Date().toISOString(),
      companyName,
      taxCode,
      amount: amount || '0',
      orderId,
    };
  }
}
