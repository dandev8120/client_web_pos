/**
 * IndexedDB outbox: append bền trước khi gửi, worker/nút Sync dùng chung pushAll.
 * Mỗi lần đồng bộ chỉ xử lý số pending tại thời điểm bắt đầu, chia <=100 log/4MB.
 * Chỉ cập nhật pending=0 sau BE ack đủ batch và transaction IDB hoàn tất.
 * Beacon không có phản hồi nên không đánh dấu đã gửi; BE dedup theo event ID.
 */
import { openDB, unwrap, IDBPDatabase } from 'idb';
import { STORAGE_KEYS } from '../constants/storageKeys';
import { AuditLog } from '../dtos/AuditLogDto';
import { auditEndpoints } from '../api/endpoints';

const DB_NAME = 'pos-audit';
const STORE = 'logs';
const MAX_IDB_RECORDS = 5000;
const BEACON_MAX_BYTES = 55 * 1024; // sendBeacon ~64KB/limit, chừa hệ số an toàn
const BEACON_MAX_CHUNKS = 6;
const HTTP_BATCH_MAX_BYTES = 4 * 1024 * 1024; // dưới RequestSizeLimit 5 MB của BE

export interface AuditSyncResult {
  sent: number;
  failed: number;
  error?: string;
}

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
  private syncing: Promise<AuditSyncResult> | null = null;
  private lastPushError: string | undefined;
  /** Giữ bản RAM khi ghi IDB lỗi; lần đồng bộ sau thử lưu lại. */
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
            const request = unwrap(store).openCursor();
            request.onsuccess = () => {
              const cursor = request.result;
              if (!cursor) return;
              const record = cursor.value as StoredRecord;
              cursor.update({ ...record, pending: record.pushed ? 0 : 1 });
              cursor.continue();
            };
          }
        },
      }).then(async db => {
        // Khôi phục record v2 cũ thiếu pending do migration trước đọc Promise như IDBRequest.
        if (await db.count(STORE) !== await db.countFromIndex(STORE, 'by_pending')) {
          const tx = db.transaction(STORE, 'readwrite');
          let cursor = await tx.store.openCursor();
          while (cursor) {
            const record = cursor.value as StoredRecord;
            if (record.pending !== 0 && record.pending !== 1)
              await cursor.update({ ...record, pending: record.pushed ? 0 : 1 });
            cursor = await cursor.continue();
          }
          await tx.done;
        }
        return db;
      }).catch(error => { this.db = null; throw error; });
    }
    return this.db;
  }

  /** Ghi full log vào IDB; lỗi lưu không làm sập nghiệp vụ đang thao tác. */
  public async append(log: AuditLog): Promise<void> {
    this.inflightLogs.set(log.id, log);
    if (this.inflightLogs.size > MAX_IDB_RECORDS) {
      this.inflightLogs.delete(this.inflightLogs.keys().next().value!);
    }
    try {
      const db = await this.open();
      await db.put(STORE, { id: log.id, ts: Date.now(), pushed: false, pending: 1, log: log.toJSON() } satisfies StoredRecord);
      this.inflightLogs.delete(log.id);
      if (++this.writesSincePrune >= 100) {
        this.writesSincePrune = 0;
        const total = await db.count(STORE);
        if (total <= MAX_IDB_RECORDS) return;
        const tx = db.transaction(STORE, 'readwrite');
        let excess = total - MAX_IDB_RECORDS;
        let cursor = await tx.store.index('by_ts').openCursor();
        while (cursor && excess > 0) {
          if (cursor.value.pushed) { await cursor.delete(); excess--; }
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
    const db = await this.open();
    const tx = db.transaction(STORE, 'readwrite');
    for (const id of ids) {
      const record = await tx.store.get(id) as StoredRecord | undefined;
      if (record) await tx.store.put({ ...record, pushed: true, pending: 0 });
    }
    await tx.done;
    ids.forEach(id => this.inflightLogs.delete(id));
  }

  /**
   * Nút "Đồng bộ": gửi TOÀN BỘ log chưa được BE ack (kể cả cũ).
   * Trả về {sent, failed} để UI báo cáo.
   */
  public pushAll(): Promise<AuditSyncResult> {
    if (this.syncing) return this.syncing;
    this.syncing = this.drainPending().finally(() => { this.syncing = null; });
    return this.syncing;
  }

  private async drainPending(): Promise<AuditSyncResult> {
    let sent = 0;
    try {
      const db = await this.open();
      // Lần ghi IDB trước lỗi: giữ bản RAM và khôi phục khi storage hoạt động lại.
      for (const log of this.inflightLogs.values()) {
        if (!await db.getKey(STORE, log.id))
          await db.put(STORE, { id: log.id, ts: Date.now(), pushed: false, pending: 1, log: log.toJSON() } satisfies StoredRecord);
        this.inflightLogs.delete(log.id);
      }
      const range = IDBKeyRange.only(1);
      let remaining = await db.countFromIndex(STORE, 'by_pending', range);
      while (remaining > 0) {
        const records = await db.getAllFromIndex(STORE, 'by_pending', range, Math.min(100, remaining)) as StoredRecord[];
        if (!records.length) break;
        const chunk: AuditLog[] = [];
        let bytes = 2;
        for (const record of records) {
          const log = AuditLog.fromJSON(record.log);
          const size = new TextEncoder().encode(JSON.stringify(log.toJSON())).byteLength + 1;
          if (chunk.length && bytes + size > HTTP_BATCH_MAX_BYTES) break;
          chunk.push(log);
          bytes += size;
        }
        if (!await this.push(chunk)) {
          return { sent, failed: await db.countFromIndex(STORE, 'by_pending', range), error: this.lastPushError };
        }
        sent += chunk.length;
        remaining -= chunk.length;
      }
      return { sent, failed: 0 };
    } catch (error) {
      console.warn('drainPending: Không đọc hoặc cập nhật được hàng đợi audit.', error);
      return { sent, failed: 0, error: 'Unable to synchronize the local audit outbox.' };
    }
  }

  /** sendBeacon toàn bộ log chưa gửi — gọi lúc pagehide, chống mất log. */
  public async beaconPending(): Promise<void> {
    if (typeof navigator === 'undefined' || typeof navigator.sendBeacon !== 'function') return;
    try {
      const db = await this.open();
      const pending = await db.getAllFromIndex(STORE, 'by_pending', 1) as StoredRecord[];
      let chunksSent = 0;
      let bytes = 2;
      let chunk: string[] = [];
      const flushChunk = () => {
        if (!chunk.length) return;
        chunksSent++;
        navigator.sendBeacon(
          `${auditEndpoints.BEACON_URL}?id=${auditEndpoints.BEACON_ID}`,
          new Blob([`[${chunk.join(',')}]`], { type: 'application/json' })
        );
        // Browser xếp gửi beacon chưa phải BE ack, nên giữ pending để HTTP xác nhận sau reload.
        chunk = [];
        bytes = 2;
      };
      for (const r of pending) {
        let s = JSON.stringify(r.log);
        let size = new TextEncoder().encode(s).byteLength;
        if (size > BEACON_MAX_BYTES) {
          s = JSON.stringify(this.shrinkForBeacon(r.log)); // Bản full vẫn còn trong IDB.
          size = new TextEncoder().encode(s).byteLength;
        }
        if (size + 2 > BEACON_MAX_BYTES) continue;
        if (bytes + size + 1 > BEACON_MAX_BYTES || chunksSent >= BEACON_MAX_CHUNKS) {
          flushChunk();
          if (chunksSent >= BEACON_MAX_CHUNKS) break; // đủ an toàn; phần còn lại Đồng bộ lo
        }
        chunk.push(s);
        bytes += size + 1;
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
    // dọn luôn cache localStorage cũ (nếu còn từ phiên bản trước)
    try {
      localStorage.removeItem(STORAGE_KEYS.AUDIT_LOG);
    } catch {}
  }

  /** Gọi API push + mark pushed. true = BE ack. ApiClient không throw -> check success. */
  private async push(logs: AuditLog[]): Promise<boolean> {
    try {
      const result = await auditEndpoints.pushAuditLogs(logs.map(l => l.toJSON()));
      this.lastPushError = undefined;
      if (!result.success || result.data !== logs.length) {
        this.lastPushError = result.success ? `Only ${result.data} of ${logs.length} events were accepted.` : result.message;
        return false;
      }
      await this.markPushed(logs.map(l => l.id));
      return true;
    } catch {
      return false;
    }
  }
}

export const auditService = new AuditService();
