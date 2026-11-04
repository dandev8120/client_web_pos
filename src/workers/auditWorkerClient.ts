/**
 * auditWorkerClient — proxy main thread cho audit worker.
 *
 * Phân công:
 *   worker : buffer log mới (trong RAM) + timer 5s + quyết định batch in-flight.
 *   main   : nhận batch -> auditService.pushBatch() (axios, có token/CSRF)
 *            -> ack 'pushed'/'fail' về worker.
 *
 * Nút "Đồng bộ": flush() (đẩy buffer ngay) + auditService.pushAll() (gửi mọi log
 * chưa được BE ack từ đầu phiên).
 *
 * Buffer worker là RAM — mất khi tab đóng; bản bền là IndexedDB (append ngay
 * từ collector), pagehide có sendBeacon kéo nốt về BE.
 */
import { AuditLog } from '../dtos/AuditLogDto';
import { auditService } from '../services/auditService';
import { auditEndpoints } from '../api/endpoints';

class AuditWorkerClient {
  private worker: Worker | null = null;
  private syncTimer: number | null = null;
  private lastSyncRequest: number | null = null;
  private checkingSyncRequest = false;

  constructor() {
    if (typeof window === 'undefined') return;
    try {
      this.worker = new Worker(new URL('./audit.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e: MessageEvent) => this.onWorkerMessage(e.data);
      this.worker.onerror = () => {
        this.worker?.terminate();
        this.worker = null; // worker chết -> flush() im lặng, IDB + beacon vẫn ghi
      };
    } catch (err) {
      console.warn('[audit] worker khởi tạo fail', err);
      this.worker = null;
    }
  }

  public enqueue(log: AuditLog): void {
    this.worker?.postMessage({ type: 'enqueue', id: log.id });
  }

  /** Request flush sớm (nút Sync) — worker gửi batch ngay. */
  public flush(): void {
    this.worker?.postMessage({ type: 'flushNow' });
  }

  /** Poll shared Redis generation so each online browser pushes its own IndexedDB outbox. */
  public setFleetSyncEnabled(enabled: boolean): void {
    if (this.syncTimer !== null) window.clearInterval(this.syncTimer);
    this.syncTimer = null;
    this.lastSyncRequest = null;
    if (!enabled || typeof window === 'undefined') return;
    void this.checkFleetSync();
    this.syncTimer = window.setInterval(() => void this.checkFleetSync(), 5000);
  }

  private async checkFleetSync(): Promise<void> {
    if (this.checkingSyncRequest) return;
    this.checkingSyncRequest = true;
    try {
      const response = await auditEndpoints.getAuditSyncRequest();
      if (!response.success) return;
      const requestId = response.data;
      if (this.lastSyncRequest === null) {
        this.lastSyncRequest = requestId;
        return;
      }
      if (requestId <= this.lastSyncRequest) return;
      this.lastSyncRequest = requestId;
      this.flush();
      await auditService.pushAll();
    } finally {
      this.checkingSyncRequest = false;
    }
  }

  /** Lắng nghe batch worker đẩy xuống (chỉ chứa id) -> main thread gửi HTTP. */
  private onWorkerMessage(msg: any): void {
    if (!msg) return;
    if (msg.type === 'flush') {
      void this.push(msg.batch, msg.batchId);
    }
  }

  /** Worker gửi id; service tự lấy bản đầy đủ từ map in-memory để push. */
  private async push(ids: string[], batchId?: string): Promise<void> {
    try {
      const ok = await auditService.pushBatchByIds(ids);
      this.worker?.postMessage({ type: ok ? 'pushed' : 'fail', batchId });
    } catch {
      this.worker?.postMessage({ type: 'fail', batchId });
    }
  }
}

export const auditWorker = new AuditWorkerClient();
