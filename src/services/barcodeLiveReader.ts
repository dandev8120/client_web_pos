import { getJavaScriptBarcodeReader, type BarcodeDetection } from './barcodeReader';

interface WorkerResponse {
  results?: BarcodeDetection[];
  failed?: boolean;
}

const WORKER_START_TIMEOUT_MS = 6000;
const WORKER_FRAME_TIMEOUT_MS = 3000;

/** Decode live frames in a worker, with a recoverable JavaScript fallback. */
export function createLiveBarcodeReader() {
  let worker: Worker | undefined;
  let pending: ((results: BarcodeDetection[] | null) => void) | undefined;
  let watchdog: ReturnType<typeof setTimeout> | undefined;
  let ready = false;
  let disposed = false;

  const finish = (results: BarcodeDetection[] | null) => {
    clearTimeout(watchdog);
    watchdog = undefined;
    const resolve = pending;
    pending = undefined;
    resolve?.(results);
  };
  const stopWorker = () => {
    worker?.terminate();
    worker = undefined;
    finish(null);
  };

  try {
    worker = new Worker(new URL('./barcodeReader.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      if (event.data.failed) {
        stopWorker();
        return;
      }
      ready = true;
      finish(event.data.results ?? []);
    };
    worker.onerror = stopWorker;
    worker.onmessageerror = stopWorker;
  } catch {
    stopWorker();
  }

  return {
    async decode(image: ImageData, thorough: boolean): Promise<BarcodeDetection[]> {
      if (disposed || pending) return [];
      if (worker) {
        const results = await new Promise<BarcodeDetection[] | null>((resolve) => {
          pending = resolve;
          watchdog = setTimeout(stopWorker, ready ? WORKER_FRAME_TIMEOUT_MS : WORKER_START_TIMEOUT_MS);
          try {
            // Keep the original frame available if the worker fails on this device.
            const pixels = image.data.slice().buffer;
            worker?.postMessage({ pixels, width: image.width, height: image.height, thorough }, [pixels]);
          } catch {
            stopWorker();
          }
        });
        if (results !== null) return results;
      }
      if (disposed) return [];
      return (await getJavaScriptBarcodeReader())(image, true, 4);
    },
    dispose() {
      disposed = true;
      stopWorker();
    },
  };
}
