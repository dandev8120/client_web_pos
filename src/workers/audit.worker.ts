/// <reference lib="webworker" />
/**
 * audit.worker — buffer id + scheduler push audit log lên BE.
 *
 * Chỉ giữ ID (RAM, gọn); bản đầy đủ nằm ở IndexedDB + map in-memory của service.
 *
 * Nhận:
 *   {type:'enqueue', id}     : id log mới
 *   {type:'flushNow'}        : đẩy ngay (nút Sync)
 *   {type:'pushed', batchId} : main báo thành công
 *   {type:'fail', batchId}   : main báo lỗi -> id về đầu buffer + backoff
 *
 * Gửi:
 *   {type:'flush', batchId, batch: ids} : main thread gọi HTTP push
 */

const FLUSH_INTERVAL_MS = 5000;
const BATCH_LIMIT = 100;
const MAX_BUFFER = 5000;
const RETRY_BACKOFF_MS = 10000;

let buffer: string[] = [];
let inflight: { id: string; ids: string[] } | null = null;
let nextBatchId = 0;
let lastFailAt = 0;
let consecutiveFails = 0;
let timer: ReturnType<typeof setInterval> | null = null;

self.onmessage = (e: MessageEvent) => {
  const msg = e.data;
  if (!msg) return;
  switch (msg.type) {
    case 'enqueue':
      buffer.push(msg.id);
      if (buffer.length > MAX_BUFFER) buffer.splice(0, buffer.length - MAX_BUFFER);
      break;
    case 'flushNow':
      flush();
      break;
    case 'pushed':
      if (inflight && inflight.id === msg.batchId) {
        inflight = null;
        consecutiveFails = 0;
      }
      break;
    case 'fail':
      if (inflight && inflight.id === msg.batchId) {
        buffer.unshift(...inflight.ids); // service giữ log trong map -> tick sau retry
        inflight = null;
        consecutiveFails++;
        lastFailAt = Date.now();
      }
      break;
  }
};

function flush(): void {
  if (inflight) return;                                      // chờ ack batch trước
  if (!buffer.length) return;
  const currentBackoff = Math.min(300000, RETRY_BACKOFF_MS * Math.pow(2, Math.min(consecutiveFails, 5)));
  if (Date.now() - lastFailAt < currentBackoff) return;    // exponential backoff khi BE chưa có endpoint hoặc lỗi

  const ids = buffer.splice(0, BATCH_LIMIT);
  const id = `b${++nextBatchId}`;
  inflight = { id, ids };
  (self as unknown as Worker).postMessage({ type: 'flush', batchId: id, batch: ids });
}

function start(): void {
  if (timer) return;
  timer = setInterval(flush, FLUSH_INTERVAL_MS);
}

start();
