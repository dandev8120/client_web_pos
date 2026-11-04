import { STORAGE_KEYS } from '../constants/storageKeys';
import { stockEndpoints } from '../api/endpoints';
import { accessControlService } from './accessControlService';
import { SALES_PRODUCTS_LIST } from '../constants/accessControl';

export const STOCK_MAHHBC_STORAGE_KEY = STORAGE_KEYS.STOCK_MAHH_BC;
export const STOCK_MAKHO_STORAGE_KEY = STORAGE_KEYS.STOCK_MAKHO;
export const STOCK_MAHHBC_UPDATED_EVENT = 'stock-mahhbc-updated';
export const STOCK_MAKHO_UPDATED_EVENT = 'stock-makho-updated';

let maHHBCRefresh: Promise<StockMaHHBC[]> | null = null;
let maKhoRefresh: Promise<string[]> | null = null;

export interface StockMaHHBC {
  maHH: string;
  maBC: string;
}

type RawRecord = Record<string, unknown>;

function textValue(value: unknown) {
  return value === undefined || value === null ? '' : String(value).trim();
}

function isRecord(value: unknown): value is RawRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function normalizeMaHHBC(raw: unknown): StockMaHHBC | null {
  if (!isRecord(raw)) return null;
  const maHH = textValue(raw.maHH ?? raw.MaHH);
  const maBC = textValue(raw.maBC ?? raw.MaBC);
  if (!maHH && !maBC) return null;
  return { maHH, maBC };
}

function normalizeMaHHBCList(data: unknown): StockMaHHBC[] {
  const source = Array.isArray(data)
    ? data
    : isRecord(data) && Array.isArray(data.data)
      ? data.data
      : [];
  const seen = new Set<string>();
  const list = source
    .map(normalizeMaHHBC)
    .filter((item): item is StockMaHHBC => Boolean(item))
    .filter(item => {
      const k = `${item.maHH}|${item.maBC}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  return list.sort((a, b) => a.maHH.localeCompare(b.maHH, 'vi'));
}

function normalizeMaKhoList(data: unknown): string[] {
  const source = Array.isArray(data)
    ? data
    : isRecord(data) && Array.isArray(data.data)
      ? data.data
      : [];
  const seen = new Set<string>();
  const list = source
    .map(v => (typeof v === 'string' || typeof v === 'number' ? String(v).trim() : ''))
    .filter(Boolean)
    .filter(v => {
      if (seen.has(v)) return false;
      seen.add(v);
      return true;
    });
  return list.sort((a, b) => a.localeCompare(b, 'vi'));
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

export function getStockMaHHBC(): StockMaHHBC[] {
  return readCache(STOCK_MAHHBC_STORAGE_KEY, normalizeMaHHBCList, []);
}

export function saveStockMaHHBC(list: StockMaHHBC[]) {
  writeCache(STOCK_MAHHBC_STORAGE_KEY, STOCK_MAHHBC_UPDATED_EVENT, list);
}

export async function refreshStockMaHHBC() {
  if (maHHBCRefresh) return maHHBCRefresh;
  maHHBCRefresh = (async () => {
    accessControlService.requireAccess(SALES_PRODUCTS_LIST);
    const response = await stockEndpoints.getMaHHBC();
    if (!response.success) {
      throw new Error(response.message || 'Không thể tải danh sách mã hàng');
    }
    const list = normalizeMaHHBCList(response.data);
    saveStockMaHHBC(list);
    return list;
  })();
  try { return await maHHBCRefresh; } finally { maHHBCRefresh = null; }
}

export function getStockMaKho(): string[] {
  return readCache(STOCK_MAKHO_STORAGE_KEY, normalizeMaKhoList, []);
}

export function saveStockMaKho(list: string[]) {
  writeCache(STOCK_MAKHO_STORAGE_KEY, STOCK_MAKHO_UPDATED_EVENT, list);
}

export async function refreshStockMaKho() {
  if (maKhoRefresh) return maKhoRefresh;
  maKhoRefresh = (async () => {
    accessControlService.requireAccess(SALES_PRODUCTS_LIST);
    const response = await stockEndpoints.getMaKho();
    if (!response.success) {
      throw new Error(response.message || 'Không thể tải danh sách kho');
    }
    const list = normalizeMaKhoList(response.data);
    saveStockMaKho(list);
    return list;
  })();
  try { return await maKhoRefresh; } finally { maKhoRefresh = null; }
}

export const stockMetaService = {
  getStockMaHHBC,
  saveStockMaHHBC,
  refreshStockMaHHBC,
  getStockMaKho,
  saveStockMaKho,
  refreshStockMaKho,
};
