/**
 * AuditService — repository dựa trên IndexedDB (outbox).
 *
 * Flow:
 *   collector (auditLogger) ─> append(): ghi IDB (pushed=false) + đưa vào batch worker
 *   worker 5s               ─> main thread push lô chưa gửi lên BE -> pushed=true
 *   đóng tab (pagehide)     ─> sendBeacon toàn bộ log chưa gửi (chống mất batch trong buffer)
 *   nút Đồng bộ (UI)        ─> pushAll(): gửi MỌI log chưa có ack từ đầu phiên
 *   trang AuditLogs         ─> CHỈ đọc từ API (BE là nguồn sự thật)
 *
 * IDB thay localStorage vì: quota lớn (không phá quota của OIDC), ghi bất đồng bộ,
 * record full body không cần cắt. BE dedup theo log.id (traceId) khi nhận lại batch.
 */
import { openDB, IDBPDatabase } from 'idb';
import { STORAGE_KEYS } from '../constants/storageKeys';
import { AuditLog } from '../dtos/AuditLogDto';
import { auditEndpoints } from '../api/endpoints';

const DB_NAME = 'pos-audit';
const STORE = 'logs';
const MAX_IDB_RECORDS = 5000;
const BEACON_MAX_BYTES = 55 * 1024; // sendBeacon ~64KB/limit, chừa hệ số an toàn
const BEACON_MAX_CHUNKS = 6;
const FRESH_LOG_WINDOW_MS = 60_000; // batch thường chỉ gửi log mới; log cũ chờ Đồng bộ/beacon

interface StoredRecord {
  id: string;
  ts: number;
  pushed: boolean;
  pending: 0 | 1;
  log: Record<string, unknown>;
}

export class AuditService {
  private db: Promise<IDBPDatabase> | null = null;
  private writesSincePrune = 0;
  /** log đã gửi ở đầu phiên (pagehide trước) — không spam lại mỗi 5s. */
  private beaconedIds = new Set<string>();
  /** bản sao in-memory các log chờ worker batch (worker chỉ giữ id). */
  private inflightLogs = new Map<string, AuditLog>();

  private open(): Promise<IDBPDatabase> {
    if (!this.db) {
      this.db = openDB(DB_NAME, 2, {
        upgrade(db, _oldVersion, _newVersion, transaction) {
          const store = db.objectStoreNames.contains(STORE)
            ? transaction.objectStore(STORE)
            : db.createObjectStore(STORE, { keyPath: 'id' });
          if (!store.indexNames.contains('by_ts')) store.createIndex('by_ts', 'ts');
          if (!store.indexNames.contains('by_pending')) {
            store.createIndex('by_pending', 'pending');
            const request = (store as unknown as IDBObjectStore).openCursor();
            request.onsuccess = () => {
              const cursor = request.result;
              if (!cursor) return;
              const record = cursor.value as StoredRecord;
              cursor.update({ ...record, pending: record.pushed ? 0 : 1 });
              cursor.continue();
            };
          }
        },
      });
    }
    return this.db;
  }

  /** Ghi log vào IDB (full body) + đặt vào map chờ worker. Lỗi IDB chỉ warn — không được làm sập luồng gọi. */
  public async append(log: AuditLog): Promise<void> {
    this.inflightLogs.set(log.id, log);
    if (this.inflightLogs.size > MAX_IDB_RECORDS) {
      this.inflightLogs.delete(this.inflightLogs.keys().next().value!);
    }
    try {
      const db = await this.open();
      await db.put(STORE, { id: log.id, ts: Date.now(), pushed: false, pending: 1, log: log.toJSON() } satisfies StoredRecord);
      if (++this.writesSincePrune >= 100) {
        this.writesSincePrune = 0;
        const total = await db.count(STORE);
        if (total <= MAX_IDB_RECORDS) return;
        const tx = db.transaction(STORE, 'readwrite');
        let excess = total - MAX_IDB_RECORDS;
        let cursor = await tx.store.index('by_ts').openCursor();
        while (cursor && excess-- > 0) {
          await cursor.delete();
          cursor = await cursor.continue();
        }
        await tx.done;
      }
    } catch (e) {
      console.warn('[audit] append IDB fail', e);
    }
  }

  /** Đọc toàn bộ log local, mới nhất trước. */
  public async readLocal(limit = 500): Promise<AuditLog[]> {
    try {
      const db = await this.open();
      const tx = db.transaction(STORE, 'readonly');
      const records: StoredRecord[] = [];
      const max = Math.max(0, limit);
      let cursor = await tx.store.index('by_ts').openCursor(null, 'prev');
      while (cursor && records.length < max) {
        records.push(cursor.value as StoredRecord);
        cursor = await cursor.continue();
      }
      await tx.done;
      return records.map(r => AuditLog.fromJSON(r.log));
    } catch (e) {
      console.warn('[audit] readLocal fail', e);
      return [];
    }
  }

  public async stats(): Promise<{ total: number; pending: number }> {
    try {
      const db = await this.open();
      const pendingRange = IDBKeyRange.only(1);
      const [total, pending] = await Promise.all([
        db.count(STORE),
        db.countFromIndex(STORE, 'by_pending', pendingRange),
      ]);
      return { total, pending };
    } catch {
      return { total: 0, pending: 0 };
    }
  }

  /** Đánh dấu đã gửi thành công theo traceId. */
  public async markPushed(ids: string[]): Promise<void> {
    if (!ids.length) return;
    try {
      const db = await this.open();
      const tx = db.transaction(STORE, 'readwrite');
      for (const id of ids) {
        const rec = (await tx.store.get(id)) as StoredRecord | undefined;
        if (rec) await tx.store.put({ ...rec, pushed: true, pending: 0 });
      }
      await tx.done;
    } catch (e) {
      console.warn('[audit] markPushed fail', e);
    }
  }

  /**
   * Worker gọi mỗi 5s: push các log (theo id) worker vừa buffer.
   * Chỉ gửi log MỚI (ts trong FRESH_WINDOW) — log cũ nằm lại cho Đồng bộ/beacon,
   * tránh mỗi tick lại retry cả đống cũ khi BE chưa có.
   * Nguồn log: map in-memory (append đặt vào) — đồng bộ, không race với IDB write.
   */
  public async pushBatchByIds(ids: string[]): Promise<boolean> {
    const now = Date.now();
    const fresh: AuditLog[] = [];
    const dropped: string[] = [];
    for (const id of ids) {
      const log = this.inflightLogs.get(id);
      if (log && !this.beaconedIds.has(id) && now - Date.parse(log.timestamp) < FRESH_LOG_WINDOW_MS) fresh.push(log);
      else dropped.push(id); // cũ/beacon rồi/không có trong map -> bỏ ở IDB, Đồng bộ lo
    }
    dropped.forEach(id => this.inflightLogs.delete(id));
    if (!fresh.length) return true; // không có gì mới -> ok để worker nhả inflight
    const ok = await this.push(fresh);
    if (ok) fresh.forEach(l => this.inflightLogs.delete(l.id)); // fail -> giữ lại map, tick sau retry
    return ok;
  }

  /**
   * Nút "Đồng bộ": gửi TOÀN BỘ log chưa được BE ack (kể cả cũ).
   * Trả về {sent, failed} để UI báo cáo.
   */
  public async pushAll(): Promise<{ sent: number; failed: number }> {
    let db: IDBPDatabase;
    try {
      db = await this.open();
    } catch {
      return { sent: 0, failed: 0 };
    }
    const CHUNK = 100;
    let sent = 0;
    let failed = 0;
    const range = IDBKeyRange.only(1);
    while (true) {
      const records = (await db.getAllFromIndex(STORE, 'by_pending', range, CHUNK + this.beaconedIds.size) as StoredRecord[])
        .filter(record => !this.beaconedIds.has(record.id))
        .slice(0, CHUNK);
      if (!records.length) break;
      const chunk = records.map(record => AuditLog.fromJSON(record.log));
      if (await this.push(chunk)) sent += chunk.length;
      else {
        failed = await db.countFromIndex(STORE, 'by_pending', range);
        break; // BE lỗi -> dừng, lần sau gửi tiếp
      }
    }
    return { sent, failed };
  }

  /** sendBeacon toàn bộ log chưa gửi — gọi lúc pagehide, chống mất log. */
  public async beaconPending(): Promise<void> {
    if (typeof navigator === 'undefined' || typeof navigator.sendBeacon !== 'function') return;
    try {
      const db = await this.open();
      const pending = (await db.getAllFromIndex(STORE, 'by_pending', 1) as StoredRecord[])
        .filter(r => !this.beaconedIds.has(r.id));
      let chunksSent = 0;
      let bytes = 2;
      let chunk: string[] = [];
      const flushChunk = () => {
        if (!chunk.length) return;
        chunksSent++;
        const ok = navigator.sendBeacon(
          `${auditEndpoints.BEACON_URL}?id=${auditEndpoints.BEACON_ID}`,
          new Blob([`[${chunk.join(',')}]`], { type: 'application/json' })
        );
        if (ok) chunk.forEach(id => this.beaconedIds.add(id));
        chunk = [];
        bytes = 2;
      };
      for (const r of pending) {
        let s = JSON.stringify(r.log);
        if (s.length > BEACON_MAX_BYTES) s = JSON.stringify(this.shrinkForBeacon(r.log)); // 1 record quá to: cắt body, bản full còn trong IDB
        if (bytes + s.length + 1 > BEACON_MAX_BYTES || chunksSent >= BEACON_MAX_CHUNKS) {
          flushChunk();
          if (chunksSent >= BEACON_MAX_CHUNKS) break; // đủ an toàn; phần còn lại Đồng bộ lo
        }
        chunk.push(s);
        bytes += s.length + 1;
      }
      flushChunk();
    } catch (e) {
      console.warn('[audit] beaconPending fail', e);
    }
  }

  private shrinkForBeacon(log: Record<string, unknown>): Record<string, unknown> {
    const clone = JSON.parse(JSON.stringify(log)) as any;
    for (const section of ['request', 'response']) {
      const body = clone?.[section]?.body;
      if (!body) continue;
      const s = typeof body.value === 'string' ? body.value : JSON.stringify(body.value) ?? '';
      if (s.length > 2048) body.value = `${s.slice(0, 256)}…[shrunk for beacon]`;
    }
    return clone;
  }

  public async clearLocal(): Promise<void> {
    try {
      const db = await this.open();
      await db.clear(STORE);
    } catch (e) {
      console.warn('[audit] clearLocal fail', e);
    }
    this.inflightLogs.clear();
    this.beaconedIds.clear();
    // dọn luôn cache localStorage cũ (nếu còn từ phiên bản trước)
    try {
      localStorage.removeItem(STORAGE_KEYS.AUDIT_LOG);
    } catch {}
  }

  /** Gọi API push + mark pushed. true = BE ack. ApiClient không throw -> check success. */
  private async push(logs: AuditLog[]): Promise<boolean> {
    try {
      const result = await auditEndpoints.pushAuditLogs(logs.map(l => l.toJSON()));
      if (!result.success) return false; // BE audit chưa làm -> giữ pushed=false, log nằm trong IDB (cache)
      await this.markPushed(logs.map(l => l.id));
      return true;
    } catch {
      return false;
    }
  }
}

export const auditService = new AuditService();
