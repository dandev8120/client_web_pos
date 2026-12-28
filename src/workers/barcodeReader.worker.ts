import { getBarcodeReader } from '../services/barcodeReader';

// Compile the local decoder while the camera is requesting access and focusing.
void getBarcodeReader().catch(() => {});

self.onmessage = async (event: MessageEvent<{ pixels: ArrayBuffer; width: number; height: number; thorough: boolean }>) => {
  try {
    const { pixels, width, height, thorough } = event.data;
    const image = new ImageData(new Uint8ClampedArray(pixels), width, height);
    const decode = await getBarcodeReader();
    self.postMessage({ results: await decode(image, thorough, 4) });
  } catch {
    self.postMessage({ failed: true });
  }
};
