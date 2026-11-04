let serverEpochMs = 0;
let sampledAt = 0;

export function syncServerClock(epochMs: number, requestStartedAt: number, responseReceivedAt: number) {
  if (!Number.isFinite(epochMs)) return;
  serverEpochMs = epochMs;
  sampledAt = (requestStartedAt + responseReceivedAt) / 2;
}

export function getServerNow(): number {
  return serverEpochMs ? serverEpochMs + performance.now() - sampledAt : Number.NaN;
}
