import { getBarcodeReader, type BarcodeDetection } from './barcodeReader';

interface WorkerResponse {
  results?: BarcodeDetection[];
  failed?: boolean;
}

/** Decode camera frames off the UI thread when module workers are available. */
export function createLiveBarcodeReader() {
  let worker: Worker | undefined;
  let pending: ((results: BarcodeDetection[]) => void) | undefined;
  let disposed = false;
  try {
    worker = new Worker(new URL('./barcodeReader.worker.ts', import.meta.url), { type: 'module' });
  } catch {
    // The main-thread decoder remains available on older browsers.
  }

  const stopWorker = () => {
    worker?.terminate();
    worker = undefined;
    pending?.([]);
    pending = undefined;
  };
  if (worker) {
    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      if (event.data.failed) {
        stopWorker();
        return;
      }
      pending?.(event.data.results ?? []);
      pending = undefined;
    };
    worker.onerror = stopWorker;
  }

  return {
    async decode(image: ImageData, thorough: boolean): Promise<BarcodeDetection[]> {
      if (disposed) return [];
      if (!worker) return (await getBarcodeReader())(image, thorough, 4);
      if (pending) return [];
      return new Promise((resolve) => {
        pending = resolve;
        try {
          worker?.postMessage({ image, thorough }, [image.data.buffer as ArrayBuffer]);
        } catch {
          stopWorker();
        }
      });
    },
    dispose() {
      disposed = true;
      stopWorker();
    },
  };
}
