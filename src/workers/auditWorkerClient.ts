/** Worker điều phối 5s, main gửi Bearer HTTP; dữ liệu pending luôn đọc từ IDB.
 * Nút Sync và timer dùng cùng single-flight trong auditService.
 * Worker lỗi thì timer main tiếp tục đồng bộ khi đang đăng nhập.
 */
import { auditService } from '../services/auditService';
import { auditEndpoints } from '../api/endpoints';

class AuditWorkerClient {
  private worker: Worker | null = null;
  private syncTimer: number | null = null;
  private lastSyncRequest: number | null = null;
  private checkingSyncRequest = false;
  private enabled = false;

  constructor() {
    if (typeof window === 'undefined') return;
    try {
      this.worker = new Worker(new URL('./audit.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e: MessageEvent) => this.onWorkerMessage(e.data);
      this.worker.onerror = () => {
        this.worker?.terminate();
        this.worker = null; // timer main tiếp tục đọc IDB khi worker lỗi
      };
    } catch (err) {
      console.warn('[audit] worker khởi tạo fail', err);
      this.worker = null;
    }
  }

  /** Request flush sớm (nút Sync) — worker gửi batch ngay. */
  public flush(): void {
    if (this.worker) this.worker.postMessage({ type: 'flushNow' });
    else void this.push();
  }

  /** Poll shared Redis generation so each online browser pushes its own IndexedDB outbox. */
  public setFleetSyncEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.worker?.postMessage({ type: 'setEnabled', enabled });
    if (this.syncTimer !== null) window.clearInterval(this.syncTimer);
    this.syncTimer = null;
    this.lastSyncRequest = null;
    if (!enabled || typeof window === 'undefined') return;
    void this.checkFleetSync();
    if (!this.worker) void this.push();
    this.syncTimer = window.setInterval(() => {
      void this.checkFleetSync();
      if (!this.worker) void this.push();
    }, 5000);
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
      this.flush();
      const result = await auditService.pushAll();
      if (!result.failed && !result.error) this.lastSyncRequest = requestId;
    } catch (error) {
      console.warn('checkFleetSync: Không kiểm tra được yêu cầu đồng bộ audit.', error);
    } finally {
      this.checkingSyncRequest = false;
    }
  }

  /** Nhận nhịp đồng bộ; worker không cần giữ bản sao hàng đợi. */
  private onWorkerMessage(msg: any): void {
    if (!msg) return;
    if (msg.type === 'flush') {
      void this.push(msg.batchId);
    }
  }

  /** Gửi pending từ IDB và phản hồi kết quả cho backoff của worker. */
  private async push(batchId?: string): Promise<void> {
    if (!this.enabled) return;
    try {
      const result = await auditService.pushAll();
      const ok = !result.failed && !result.error;
      this.worker?.postMessage({ type: ok ? 'pushed' : 'fail', batchId });
    } catch {
      this.worker?.postMessage({ type: 'fail', batchId });
    }
  }
}

export const auditWorker = new AuditWorkerClient();
