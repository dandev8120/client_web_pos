import { DATA_SCOPE_UPDATED_EVENT, STORAGE_KEYS } from '@/constants/storageKeys';
import { SESSION_CACHE_RESET_EVENT, getSessionCacheEpoch, type SessionCacheResetDetail } from '@/utils/authStorage';
import { openDB, type IDBPDatabase } from 'idb';
import { stockEndpoints } from '@/api/endpoints';
import { accessControlService } from './accessControlService';
import { SALES_PRODUCTS_LIST } from '@/constants/functionCodes';

let scopeRevision = 0;
const getReferenceEpoch = () => `${getSessionCacheEpoch()}:${scopeRevision}`;

export const STOCK_MAHHBC_STORAGE_KEY = STORAGE_KEYS.STOCK_MAHH_BC;
export const STOCK_MAKHO_STORAGE_KEY = STORAGE_KEYS.STOCK_MAKHO;
export const STOCK_MAHHBC_UPDATED_EVENT = 'stock-mahhbc-updated';
export const STOCK_MAKHO_UPDATED_EVENT = 'stock-makho-updated';

let catalogReset: Promise<void> = Promise.resolve();
let catalogMemory: StockMaHHBC[] | null = null;
let maHHBCRefresh: Promise<StockMaHHBC[]> | null = null;
let maKhoRefresh: Promise<string[]> | null = null;

export interface StockMaHHBC {
  maHH: string;
  maBC: string;
  tenHH: string;
}

type RawRecord = Record<string, unknown>;

function textValue(value: unknown) {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  return String(value).trim();
}

function isRecord(value: unknown): value is RawRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function normalizeMaHHBC(raw: unknown): StockMaHHBC | null {
  if (!isRecord(raw)) return null;
  const maHH = textValue(raw.maHH ?? raw.MaHH);
  const maBC = textValue(raw.maBC ?? raw.MaBC);
  if (!maHH && !maBC) return null;
  return { maHH, maBC, tenHH: textValue(raw.tenHH ?? raw.TenHH) };
}

function normalizeMaHHBCList(data: unknown): StockMaHHBC[] {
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
    .map(normalizeMaHHBC)
    .filter((item): item is StockMaHHBC => Boolean(item))
    .filter((item) => {
      const k = `${item.maHH}|${item.maBC}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  return list.sort((a, b) => a.maHH.localeCompare(b.maHH, 'vi'));
}

function normalizeMaKhoList(data: unknown): string[] {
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
    .map((v) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim() : ''))
    .filter(Boolean)
    .filter((v) => {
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

// Danh mục lớn lưu riêng với pos-audit; localStorage chỉ giữ tín hiệu đồng bộ tab.
const CATALOG_DATABASE = 'pos-reference-cache';
const CATALOG_STORE = 'catalogs';
const LEGACY_CATALOG_KEY = 'STOCK_MAHH_BC';
let catalogDatabase: Promise<IDBPDatabase> | null = null;

function getCatalogDatabase() {
  catalogDatabase ??= openDB(CATALOG_DATABASE, 1, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(CATALOG_STORE)) db.createObjectStore(CATALOG_STORE);
    },
    blocking() {
      void catalogDatabase?.then((db) => db.close());
      catalogDatabase = null;
    },
    terminated() {
      catalogDatabase = null;
    },
  }).catch((error) => {
    catalogDatabase = null;
    throw error;
  });
  return catalogDatabase;
}

function publishCatalog(list: StockMaHHBC[]) {
  catalogMemory = list;
  window.dispatchEvent(new CustomEvent(STOCK_MAHHBC_UPDATED_EVENT, { detail: list }));
}

export function getStockMaHHBC(): StockMaHHBC[] {
  return catalogMemory ?? [];
}

async function loadCatalog(): Promise<StockMaHHBC[] | null> {
  const epoch = getReferenceEpoch();
  const db = await getCatalogDatabase();
  let stored: unknown = await db.get(CATALOG_STORE, STOCK_MAHHBC_STORAGE_KEY);
  if (!Array.isArray(stored)) {
    const tx = db.transaction(CATALOG_STORE, 'readwrite');
    // Tab khác có thể vừa chuyển key trong lúc đang chờ transaction.
    stored = await tx.store.get(STOCK_MAHHBC_STORAGE_KEY);
    const legacy: unknown = await tx.store.get(LEGACY_CATALOG_KEY);
    if (!Array.isArray(stored) && Array.isArray(legacy)) {
      stored = legacy;
      await tx.store.put(legacy, STOCK_MAHHBC_STORAGE_KEY);
    }
    if (Array.isArray(stored)) await tx.store.delete(LEGACY_CATALOG_KEY);
    await tx.done;
  }
  if (Array.isArray(stored) && epoch === getReferenceEpoch()) {
    migrateCatalogMarker();
  }
  return Array.isArray(stored) ? normalizeMaHHBCList(stored) : null;
}

function migrateCatalogMarker() {
  try {
    if (localStorage.getItem(STOCK_MAHHBC_STORAGE_KEY) === null) {
      localStorage.setItem(
        STOCK_MAHHBC_STORAGE_KEY,
        JSON.stringify({ storage: 'indexedDB', revision: crypto.randomUUID() }),
      );
    }
    localStorage.removeItem(LEGACY_CATALOG_KEY);
  } catch (error) {
    console.warn('migrateCatalogMarker: Không chuyển được tín hiệu cache; dữ liệu IndexedDB vẫn còn.', error);
  }
}

export async function saveStockMaHHBC(list: StockMaHHBC[]): Promise<void> {
  const epoch = getReferenceEpoch();
  publishCatalog(list);
  try {
    const db = await getCatalogDatabase();
    if (epoch !== getReferenceEpoch()) return;
    const tx = db.transaction(CATALOG_STORE, 'readwrite');
    await tx.store.put(list, STOCK_MAHHBC_STORAGE_KEY);
    await tx.store.delete(LEGACY_CATALOG_KEY);
    await tx.done;
    if (epoch !== getReferenceEpoch()) return;
    // Không serialize danh mục/base64 vào localStorage.
    localStorage.setItem(
      STOCK_MAHHBC_STORAGE_KEY,
      JSON.stringify({ storage: 'indexedDB', revision: crypto.randomUUID() }),
    );
    localStorage.removeItem(LEGACY_CATALOG_KEY);
  } catch (error) {
    console.warn('saveStockMaHHBC: Không thể lưu hoặc thông báo cache danh mục; dữ liệu vẫn có trong bộ nhớ.', error);
  }
}

async function readCachedCatalog(epoch: string): Promise<StockMaHHBC[] | null> {
  try {
    const cached = await loadCatalog();
    if (epoch !== getReferenceEpoch()) return [];
    if (cached) {
      publishCatalog(cached);
      return cached;
    }
    // Chuyển cache JSON cũ một lần; cache nén cũ được tải lại từ API.
    const legacy: unknown = JSON.parse(
      localStorage.getItem(STOCK_MAHHBC_STORAGE_KEY) || localStorage.getItem(LEGACY_CATALOG_KEY) || 'null',
    );
    if (Array.isArray(legacy)) {
      const list = normalizeMaHHBCList(legacy);
      await saveStockMaHHBC(list);
      return list;
    }
  } catch (error) {
    console.warn('refreshStockMaHHBC: Không đọc được IndexedDB; sẽ tải danh mục từ API.', error);
  }
  return null;
}

export async function refreshStockMaHHBC(force = true) {
  const epoch = getReferenceEpoch();
  if (maHHBCRefresh) return maHHBCRefresh;
  maHHBCRefresh = (async () => {
    await catalogReset;
    if (epoch !== getReferenceEpoch()) return [];
    if (!force) {
      if (catalogMemory) return catalogMemory;
      const cached = await readCachedCatalog(epoch);
      if (epoch !== getReferenceEpoch()) return [];
      if (cached) return cached;
    }
    const response = await stockEndpoints.getMaHHBC();
    if (epoch !== getReferenceEpoch()) return [];
    if (!response.success) throw new Error(response.message || 'Không thể tải danh sách mã hàng');
    const raw = response.data;
    if (!Array.isArray(raw) && !(isRecord(raw) && Array.isArray(raw.data)))
      throw new Error('Invalid product catalog response.');
    const list = normalizeMaHHBCList(raw);
    await saveStockMaHHBC(list);
    return list;
  })();
  try {
    return await maHHBCRefresh;
  } finally {
    if (epoch === getReferenceEpoch()) maHHBCRefresh = null;
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event: StorageEvent) => {
    if (event.storageArea && event.storageArea !== localStorage) return;
    if (event.key !== null && event.key !== STOCK_MAHHBC_STORAGE_KEY) return;
    catalogMemory = null;
    if (!localStorage.getItem(STOCK_MAHHBC_STORAGE_KEY)) {
      publishCatalog([]);
      return;
    }
    const epoch = getReferenceEpoch();
    // Đọc bản đã ghi, không gọi API và không phát lại tín hiệu gây vòng lặp giữa các tab.
    void loadCatalog()
      .then((list) => {
        if (epoch === getReferenceEpoch()) publishCatalog(list ?? []);
      })
      .catch((error) => {
        console.warn('storage: Không đồng bộ được danh mục từ IndexedDB.', error);
      });
  });
}

export function getStockMaKho(): string[] {
  return readCache(STOCK_MAKHO_STORAGE_KEY, normalizeMaKhoList, []);
}

export function saveStockMaKho(list: string[]) {
  writeCache(STOCK_MAKHO_STORAGE_KEY, STOCK_MAKHO_UPDATED_EVENT, list);
}

export async function refreshStockMaKho() {
  const epoch = getReferenceEpoch();
  if (maKhoRefresh) return maKhoRefresh;
  maKhoRefresh = (async () => {
    accessControlService.requireAccess(SALES_PRODUCTS_LIST);
    const response = await stockEndpoints.getMaKho();
    if (epoch !== getReferenceEpoch()) return [];
    if (!response.success) {
      throw new Error(response.message || 'Không thể tải danh sách kho');
    }
    const list = normalizeMaKhoList(response.data);
    saveStockMaKho(list);
    return list;
  })();
  try {
    return await maKhoRefresh;
  } finally {
    if (epoch === getReferenceEpoch()) maKhoRefresh = null;
  }
}

export const stockMetaService = {
  getStockMaHHBC,
  saveStockMaHHBC,
  refreshStockMaHHBC,
  getStockMaKho,
  saveStockMaKho,
  refreshStockMaKho,
};

if (typeof window !== 'undefined') {
  const resetReferences = () => {
    maHHBCRefresh = null;
    maKhoRefresh = null;

    publishCatalog([]);
    catalogReset = catalogReset
      .catch(() => {})
      .then(async () => {
        const db = await getCatalogDatabase();
        const tx = db.transaction(CATALOG_STORE, 'readwrite');
        await tx.store.delete(STOCK_MAHHBC_STORAGE_KEY);
        await tx.store.delete(LEGACY_CATALOG_KEY);
        await tx.done;
      })
      .catch((error) => console.warn('resetSessionCache: Không xóa được cache danh mục.', error));
  };
  window.addEventListener(SESSION_CACHE_RESET_EVENT, (event) => {
    const detail = (event as CustomEvent<SessionCacheResetDetail>).detail;
    if (detail?.preserveReferences) {
      maHHBCRefresh = null;
      maKhoRefresh = null;
      catalogMemory = null;
      return;
    }
    resetReferences();
  });
  window.addEventListener(DATA_SCOPE_UPDATED_EVENT, () => {
    scopeRevision++;
    try {
      localStorage.removeItem(STOCK_MAHHBC_STORAGE_KEY);
      localStorage.removeItem(STOCK_MAKHO_STORAGE_KEY);
    } catch {
      /* Storage may be unavailable. */
    }
    resetReferences();
    window.dispatchEvent(new CustomEvent(STOCK_MAKHO_UPDATED_EVENT, { detail: [] }));
  });
}
