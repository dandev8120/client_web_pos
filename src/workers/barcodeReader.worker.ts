import { getBarcodeReader, getJavaScriptBarcodeReader } from '../services/barcodeReader';

self.onmessage = async (event: MessageEvent<{ pixels: ArrayBuffer; width: number; height: number; thorough: boolean }>) => {
  try {
    const decode = await getBarcodeReader();
    const { pixels, width, height, thorough } = event.data;
    const image = new ImageData(new Uint8ClampedArray(pixels), width, height);
    let results = await decode(image, thorough, 4);
    if (!results.length && thorough) {
      results = await (await getJavaScriptBarcodeReader())(image, true, 4);
    }
    self.postMessage({ results });
  } catch {
    self.postMessage({ failed: true });
  }
};
