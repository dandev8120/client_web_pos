import { decodeCameraFrame } from '../services/barcodeReader';

self.onmessage = async (event: MessageEvent<{ pixels: ArrayBuffer; width: number; height: number; thorough: boolean; rotation: number }>) => {
  try {
    const { pixels, width, height, thorough, rotation } = event.data;
    const image = new ImageData(new Uint8ClampedArray(pixels), width, height);
    const results = await decodeCameraFrame(image, thorough, rotation);
    self.postMessage({ results });
  } catch {
    self.postMessage({ failed: true });
  }
};
