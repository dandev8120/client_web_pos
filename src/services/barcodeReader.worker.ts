import { getBarcodeReader } from './barcodeReader';

self.onmessage = async (event: MessageEvent<{ image: ImageData; thorough: boolean }>) => {
  try {
    const decode = await getBarcodeReader();
    const results = await decode(event.data.image, event.data.thorough, 4);
    self.postMessage({ results });
  } catch {
    self.postMessage({ failed: true });
  }
};
