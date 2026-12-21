import readerWasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';

type DecodeImage = (image: ImageData | Blob) => Promise<string[]>;

async function createJavaScriptReader(): Promise<DecodeImage> {
  const { BinaryBitmap, HybridBinarizer, MultiFormatReader, RGBLuminanceSource, NotFoundException } =
    await import('@zxing/library');
  const reader = new MultiFormatReader();
  return async (image) => {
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
    try {
      const source = new RGBLuminanceSource(luminance, pixels.width, pixels.height);
      return [reader.decode(new BinaryBitmap(new HybridBinarizer(source))).getText()];
    } catch (error) {
      if (error instanceof NotFoundException) return [];
      throw error;
    } finally {
      reader.reset();
    }
  };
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
      return async (image: ImageData | Blob) =>
        (await readBarcodes(image, { maxNumberOfSymbols: 8 })).map((result) => result.text).filter(Boolean);
    } catch {
      return createJavaScriptReader();
    }
  })().catch((error) => {
    readerPromise = undefined;
    throw error;
  });
  return readerPromise;
}
