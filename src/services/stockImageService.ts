import { stockEndpoints } from '@/api/endpoints';
import { getStockImageId } from '@/utils/stockImageUrl';

export async function loadStockImage(path: string, signal: AbortSignal): Promise<Blob> {
  const imageId = getStockImageId(path);
  if (!imageId) throw new Error('Invalid product image reference.');
  const response = await stockEndpoints.getImage(imageId, signal);
  if (
    !response.success ||
    !(response.data instanceof Blob) ||
    !/^image\/(jpeg|png|webp|gif|avif)$/i.test(response.data.type)
  )
    throw new Error(response.message || 'Unable to load the product image.');
  return response.data;
}
