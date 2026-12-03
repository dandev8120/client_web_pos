import type { BatchResult } from '@/types/batchOperations';

export async function runBatchOperations<T, R>(
  items: readonly T[],
  operation: (item: T) => Promise<R>,
  concurrency = 1,
): Promise<BatchResult<T, R>> {
  const outcomes: ({ item: T; value: R } | { item: T; error: unknown })[] = new Array(items.length);
  let nextIndex = 0;
  const worker = async () => {
    while (nextIndex < items.length) {
      const index = nextIndex++;
      const item = items[index];
      try {
        outcomes[index] = { item, value: await operation(item) };
      } catch (error) {
        outcomes[index] = { item, error };
      }
    }
  };
  const workerCount = Math.min(items.length, Math.max(1, Math.floor(concurrency) || 1));
  await Promise.all(Array.from({ length: workerCount }, worker));
  const result: BatchResult<T, R> = { succeeded: [], failed: [] };
  for (const outcome of outcomes) {
    if ('error' in outcome) result.failed.push(outcome);
    else result.succeeded.push(outcome);
  }
  return result;
}
