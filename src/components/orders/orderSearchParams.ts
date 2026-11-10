import type { Dayjs } from 'dayjs';

type SearchForm = Record<string, unknown> & { dateRange?: [Dayjs | null, Dayjs | null] };

function rawValue(value: unknown): string | undefined {
  const scalar = Array.isArray(value) ? value.join(',') : value;
  if (typeof scalar !== 'string' && typeof scalar !== 'number' && typeof scalar !== 'boolean') return undefined;
  const text = String(scalar);
  return text.trim() ? text : undefined;
}

function trimmedValue(value: unknown): string | undefined {
  return value ? rawValue(value)?.trim() : undefined;
}

function listValue(value: unknown): string | undefined {
  if (Array.isArray(value)) return value.length ? value.join(',') : undefined;
  return value ? rawValue(value) : undefined;
}

function trimmedListValue(value: unknown): string | undefined {
  return Array.isArray(value) ? listValue(value) : trimmedValue(value);
}

function keywordValue(value: unknown): string | undefined {
  if (Array.isArray(value)) return value.length ? value.filter(Boolean).join(',') : undefined;
  return trimmedValue(value);
}

function singleValue(value: unknown): string | undefined {
  const first = Array.isArray(value) ? value[0] : value;
  return first ? trimmedValue(first) : undefined;
}

export function buildOrderSearchParams(form: SearchForm, pageSize: string): Record<string, string> {
  const dates = form.dateRange;
  const hasDates = dates?.length === 2 && dates[0] && dates[1];
  const values = {
    keyword: trimmedValue(form.keyword),
    maSites: listValue(form.maSites),
    soCTus: listValue(form.soCTus),
    maKH: trimmedValue(form.maKH),
    fromDate: hasDates ? dates[0]?.format('YYYY-MM-DD') : undefined,
    toDate: hasDates ? dates[1]?.format('YYYY-MM-DD') : undefined,
    dienThoai: trimmedValue(form.dienThoai),
    maHH: trimmedListValue(form.maHH),
    maBC: trimmedListValue(form.maBC),
    loaiCK: form.loaiCK ? rawValue(form.loaiCK) : undefined,
    thucThuMin: rawValue(form.thucThuMin),
    thucThuMax: rawValue(form.thucThuMax),
    tienTheMin: rawValue(form.tienTheMin),
    tienPhieuMin: rawValue(form.tienPhieuMin),
    chietKhauMin: rawValue(form.chietKhauMin),
    chietKhauMax: rawValue(form.chietKhauMax),
    paymentKeyword: keywordValue(form.paymentKeyword),
    invoiceKeyword: keywordValue(form.invoiceKeyword),
    maLH: singleValue(form.maLH),
    maVV: singleValue(form.maVV),
    maNV: singleValue(form.maNV),
    mst: trimmedValue(form.mst),
  };
  const params: Record<string, string> = { page: '1', pageSize };
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined) params[key] = value;
  }
  return params;
}
