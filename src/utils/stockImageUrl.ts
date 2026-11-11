import { trimTrailingSlashes } from './text';
/** Resolve opaque image paths through the configured POS API, including a gateway path base. */
export const resolveStockImageUrl = (imagePath: string, apiBaseUrl: string): string => {
  if (!/^\/api\/stock-center\/images\/[a-f0-9]{64}$/i.test(imagePath)) return '';
  return `${trimTrailingSlashes(apiBaseUrl)}${imagePath}`;
};
