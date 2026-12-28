import readerWasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';

export interface BarcodeDetection {
  text: string;
  points: { x: number; y: number }[];
}

type DecodeImage = (image: ImageData | Blob, thorough?: boolean, maxSymbols?: number) => Promise<BarcodeDetection[]>;

async function createJavaScriptReader(): Promise<DecodeImage> {
  const module = await import('@zxing/library');
  const library = (module as unknown as { default?: typeof module }).default ?? module;
  const { BinaryBitmap, HybridBinarizer, RGBLuminanceSource, NotFoundException, ChecksumException,
    FormatException, DecodeHintType, QRCodeReader, MultiFormatOneDReader, DataMatrixReader, AztecCodeReader, PDF417Reader } = library;
  const readers = [new MultiFormatOneDReader(), new QRCodeReader(), new DataMatrixReader(), new AztecCodeReader(), new PDF417Reader()];
  const thoroughHints = new Map([[DecodeHintType.TRY_HARDER, true]]);
  return async (image, thorough = false) => {
    let pixels: ImageData;
    if (image instanceof Blob) {
      const bitmap = await createImageBitmap(image);
      try {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height));
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        const context = canvas.getContext('2d', { willReadFrequently: true });
        if (!context) throw new Error('Canvas unavailable');
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        pixels = context.getImageData(0, 0, canvas.width, canvas.height);
      } finally {
        bitmap.close();
      }
    } else {
      pixels = image;
    }
    const luminance = new Uint8ClampedArray(pixels.width * pixels.height);
    for (let i = 0; i < luminance.length; i++) {
      const offset = i * 4;
      luminance[i] = (pixels.data[offset] + 2 * pixels.data[offset + 1] + pixels.data[offset + 2]) / 4;
    }
    const source = new RGBLuminanceSource(luminance, pixels.width, pixels.height);
    const bitmap = new BinaryBitmap(new HybridBinarizer(source));
    for (const reader of readers) {
      try {
        const result = reader.decode(bitmap, thorough ? thoroughHints : undefined);
        const points = (result.getResultPoints() ?? []).map((point) => ({ x: point.getX(), y: point.getY() }));
        // QR finder centers arrive as bottom-left, top-left, top-right.
        if (points.length === 3) {
          const [bl, tl, tr] = points;
          points.splice(0, 3, tl, tr, { x: tr.x + bl.x - tl.x, y: tr.y + bl.y - tl.y }, bl);
        } else if (points.length === 2) {
          const [a, b] = points;
          const dx = (b.y - a.y) * 0.08;
          const dy = (a.x - b.x) * 0.08;
          points.splice(0, 2, { x: a.x + dx, y: a.y + dy }, { x: b.x + dx, y: b.y + dy },
            { x: b.x - dx, y: b.y - dy }, { x: a.x - dx, y: a.y - dy });
        }
        return [{ text: result.getText(), points }];
      } catch (error) {
        if (!(error instanceof NotFoundException || error instanceof ChecksumException || error instanceof FormatException)) throw error;
      } finally {
        reader.reset();
      }
    }
    return [];
  };
}

let javascriptReaderPromise: Promise<DecodeImage> | undefined;

export function getJavaScriptBarcodeReader(): Promise<DecodeImage> {
  javascriptReaderPromise ??= createJavaScriptReader().catch((error) => {
    javascriptReaderPromise = undefined;
    throw error;
  });
  return javascriptReaderPromise;
}

let readerPromise: Promise<DecodeImage> | undefined;

/** Load the decoder only when the scanner is opened. */
export function getBarcodeReader(): Promise<DecodeImage> {
  readerPromise ??= (async () => {
    try {
      await prepareZXingModule({
        overrides: { locateFile: (path, prefix) => (path.endsWith('.wasm') ? readerWasmUrl : prefix + path) },
        fireImmediately: true,
      });
      let fallback: Promise<DecodeImage> | undefined;
      return async (image: ImageData | Blob, thorough = false, maxSymbols = 32) => {
        if (fallback) return (await fallback)(image, thorough);
        try {
          return (await readBarcodes(image, {
            maxNumberOfSymbols: maxSymbols,
            tryHarder: thorough,
            tryRotate: true,
            tryInvert: thorough,
            tryDownscale: true,
            tryDenoise: thorough,
            textMode: 'Plain',
          }))
            .filter((result) => result.isValid && result.text)
            .map((result) => ({
              text: result.text,
              points: [result.position.topLeft, result.position.topRight, result.position.bottomRight, result.position.bottomLeft],
            }));
        } catch {
          fallback = getJavaScriptBarcodeReader();
          return (await fallback)(image, thorough);
        }
      };
    } catch {
      return getJavaScriptBarcodeReader();
    }
  })().catch((error) => {
    readerPromise = undefined;
    throw error;
  });
  return readerPromise;
}

interface WorkerResponse {
  results?: BarcodeDetection[];
  failed?: boolean;
}

const WORKER_START_TIMEOUT_MS = 6000;
const WORKER_FRAME_TIMEOUT_MS = 3000;

/** Decode camera frames off the UI thread, falling back to the local decoder if the worker is unavailable. */
export function createLiveBarcodeReader(createWorker: () => Worker) {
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
    worker = createWorker();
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
            const pixels = image.data.buffer as ArrayBuffer;
            worker?.postMessage({ pixels, width: image.width, height: image.height, thorough }, [pixels]);
          } catch {
            stopWorker();
          }
        });
        // A transferred buffer belongs to the worker. Use a fresh frame after a worker failure.
        if (results !== null || !image.data.byteLength) return results ?? [];
      }
      if (disposed) return [];
      return (await getBarcodeReader())(image, thorough, 4);
    },
    dispose() {
      disposed = true;
      stopWorker();
    },
  };
}
