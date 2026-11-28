/// <reference lib="webworker" />
export {};

// Worker chỉ điều phối thời điểm gửi; IndexedDB là hàng đợi bền qua reload.
const FLUSH_INTERVAL_MS = 5000;
const RETRY_BACKOFF_MS = 10000;
let timer: ReturnType<typeof setInterval> | null = null;
let enabled = false;
let inflight: string | null = null;
let nextBatchId = 0;
let consecutiveFails = 0;
let lastFailAt = 0;

function flush(force = false) {
  if (!enabled || inflight) return;
  const backoff = Math.min(300000, RETRY_BACKOFF_MS * 2 ** Math.min(consecutiveFails, 5));
  if (!force && consecutiveFails && Date.now() - lastFailAt < backoff) return;
  inflight = `b${++nextBatchId}`;
  self.postMessage({ type: 'flush', batchId: inflight });
}

self.onmessage = ({ data }) => {
  switch (data.type) {
    case 'setEnabled':
      enabled = Boolean(data.enabled);
      if (!enabled) inflight = null;
      if (timer !== null) clearInterval(timer);
      timer = enabled ? setInterval(() => flush(), FLUSH_INTERVAL_MS) : null;
      if (enabled) flush(true);
      break;
    case 'flushNow':
      flush(true);
      break;
    case 'pushed':
    case 'fail':
      if (data.batchId !== inflight) return;
      inflight = null;
      if (data.type === 'pushed') consecutiveFails = 0;
      else {
        consecutiveFails++;
        lastFailAt = Date.now();
      }
      break;
  }
};
