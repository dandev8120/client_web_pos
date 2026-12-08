import { SESSION_CACHE_RESET_EVENT, getSessionCacheEpoch } from '@/utils/authStorage';
import { scalarText } from '@/utils/text';
import { STORAGE_KEYS } from '@/constants/storageKeys';
import { valuesEndpoints } from '@/api/endpoints';

export const VALUES_VUVIEC_STORAGE_KEY = STORAGE_KEYS.VALUES_VUVIEC;
export const VALUES_LHKD_STORAGE_KEY = STORAGE_KEYS.VALUES_LHKD;
export const VALUES_NHANVIEN_STORAGE_KEY = STORAGE_KEYS.VALUES_NHANVIEN;
export const VALUES_VUVIEC_UPDATED_EVENT = 'values-vuviec-updated';
export const VALUES_LHKD_UPDATED_EVENT = 'values-lhkd-updated';
export const VALUES_NHANVIEN_UPDATED_EVENT = 'values-nhanvien-updated';

let vuViecRefresh: Promise<ValuesVuViec[]> | null = null;
let lhkdRefresh: Promise<ValuesLHKD[]> | null = null;
let nhanVienRefresh: Promise<ValuesNhanVien[]> | null = null;

export interface ValuesVuViec {
  maVV: string;
  tenVV?: string | null;
}

export interface ValuesLHKD {
  maLH: string;
  tenLH?: string | null;
}

export interface ValuesNhanVien {
  manv: string;
  tenNV?: string | null;
}

type RawRecord = Record<string, unknown>;

function textValue(value: unknown) {
  return scalarText(value).trim();
}

function isRecord(value: unknown): value is RawRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function normalizeVuViec(raw: unknown): ValuesVuViec | null {
  if (!isRecord(raw)) return null;
  const maVV = textValue(raw.maVV ?? raw.MaVV);
  if (!maVV) return null;
  return { maVV, tenVV: textValue(raw.tenVV ?? raw.TenVV) || null };
}

function normalizeLHKD(raw: unknown): ValuesLHKD | null {
  if (!isRecord(raw)) return null;
  const maLH = textValue(raw.maLH ?? raw.MaLH);
  if (!maLH) return null;
  return { maLH, tenLH: textValue(raw.tenLH ?? raw.TenLH) || null };
}

function normalizeNhanVien(raw: unknown): ValuesNhanVien | null {
  if (!isRecord(raw)) return null;
  const manv = textValue(raw.manv ?? raw.Manv ?? raw.maNV ?? raw.MaNV);
  if (!manv) return null;
  return { manv, tenNV: textValue(raw.tenNV ?? raw.TenNV) || null };
}

function normalizeList<T>(data: unknown, normalize: (raw: unknown) => T | null, sortKey: (item: T) => string): T[] {
  let source: any[];
  if (Array.isArray(data)) {
    source = data;
  } else if (isRecord(data) && Array.isArray(data.data)) {
    source = data.data;
  } else {
    source = [];
  }
  const seen = new Set<string>();
  const list = source
    .map(normalize)
    .filter((item): item is T => Boolean(item))
    .filter((item) => {
      const k = sortKey(item);
      if (!k || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  return list.sort((a, b) => sortKey(a).localeCompare(sortKey(b), 'vi'));
}

function readCache<T>(key: string, normalize: (data: unknown) => T, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    return normalize(raw ? JSON.parse(raw) : []);
  } catch {
    return fallback;
  }
}

function writeCache(key: string, eventName: string, value: unknown) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(key, JSON.stringify(value));
  window.dispatchEvent(new CustomEvent(eventName, { detail: value }));
}

export function getValuesVuViecs(): ValuesVuViec[] {
  return readCache(VALUES_VUVIEC_STORAGE_KEY, (data) => normalizeList(data, normalizeVuViec, (item) => item.maVV), []);
}

export function saveValuesVuViecs(list: ValuesVuViec[]) {
  writeCache(VALUES_VUVIEC_STORAGE_KEY, VALUES_VUVIEC_UPDATED_EVENT, list);
}

export async function refreshValuesVuViecs() {
  const epoch = getSessionCacheEpoch();
  if (vuViecRefresh) return vuViecRefresh;
  vuViecRefresh = (async () => {
    const response = await valuesEndpoints.getVuViecs();
    if (epoch !== getSessionCacheEpoch()) return [];
    if (!response.success) {
      throw new Error(response.message || 'Không thể tải danh sách vụ việc');
    }
    const list = normalizeList(response.data, normalizeVuViec, (item) => item.maVV);
    saveValuesVuViecs(list);
    return list;
  })();
  try {
    return await vuViecRefresh;
  } finally {
    if (epoch === getSessionCacheEpoch()) vuViecRefresh = null;
  }
}

export function getValuesLHKDs(): ValuesLHKD[] {
  return readCache(VALUES_LHKD_STORAGE_KEY, (data) => normalizeList(data, normalizeLHKD, (item) => item.maLH), []);
}

export function saveValuesLHKDs(list: ValuesLHKD[]) {
  writeCache(VALUES_LHKD_STORAGE_KEY, VALUES_LHKD_UPDATED_EVENT, list);
}

export async function refreshValuesLHKDs() {
  const epoch = getSessionCacheEpoch();
  if (lhkdRefresh) return lhkdRefresh;
  lhkdRefresh = (async () => {
    const response = await valuesEndpoints.getLHKDs();
    if (epoch !== getSessionCacheEpoch()) return [];
    if (!response.success) {
      throw new Error(response.message || 'Không thể tải danh sách loại hình');
    }
    const list = normalizeList(response.data, normalizeLHKD, (item) => item.maLH);
    saveValuesLHKDs(list);
    return list;
  })();
  try {
    return await lhkdRefresh;
  } finally {
    if (epoch === getSessionCacheEpoch()) lhkdRefresh = null;
  }
}

export function getValuesNhanViens(): ValuesNhanVien[] {
  return readCache(
    VALUES_NHANVIEN_STORAGE_KEY,
    (data) => normalizeList(data, normalizeNhanVien, (item) => item.manv),
    [],
  );
}

export function saveValuesNhanViens(list: ValuesNhanVien[]) {
  writeCache(VALUES_NHANVIEN_STORAGE_KEY, VALUES_NHANVIEN_UPDATED_EVENT, list);
}

export async function refreshValuesNhanViens() {
  const epoch = getSessionCacheEpoch();
  if (nhanVienRefresh) return nhanVienRefresh;
  nhanVienRefresh = (async () => {
    const response = await valuesEndpoints.getNhanViens();
    if (epoch !== getSessionCacheEpoch()) return [];
    if (!response.success) {
      throw new Error(response.message || 'Không thể tải danh sách nhân viên');
    }
    const list = normalizeList(response.data, normalizeNhanVien, (item) => item.manv);
    saveValuesNhanViens(list);
    return list;
  })();
  try {
    return await nhanVienRefresh;
  } finally {
    if (epoch === getSessionCacheEpoch()) nhanVienRefresh = null;
  }
}

export const valuesService = {
  getValuesVuViecs,
  saveValuesVuViecs,
  refreshValuesVuViecs,
  getValuesLHKDs,
  saveValuesLHKDs,
  refreshValuesLHKDs,
  getValuesNhanViens,
  saveValuesNhanViens,
  refreshValuesNhanViens,
};

if (typeof window !== 'undefined') {
  window.addEventListener(SESSION_CACHE_RESET_EVENT, () => {
    vuViecRefresh = null;
    lhkdRefresh = null;
    nhanVienRefresh = null;
  });
}
