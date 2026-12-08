import { useEffect, useState } from 'react';
import { loadStockImage } from '@/services/stockImageService';
import { getSessionCacheEpoch, SESSION_CACHE_RESET_EVENT } from '@/utils/authStorage';

export function useStockImages(paths: string[]) {
  const [epoch, setEpoch] = useState(getSessionCacheEpoch);
  const key = `${epoch}:${paths.join('|')}`;
  const [result, setResult] = useState({ key: '', images: [] as string[] });
  useEffect(() => {
    const reset = () => setEpoch(getSessionCacheEpoch());
    window.addEventListener(SESSION_CACHE_RESET_EVENT, reset);
    return () => window.removeEventListener(SESSION_CACHE_RESET_EVENT, reset);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const createdUrls: string[] = [];
    const uniquePaths = [...new Set(paths)];
    const load = async (path: string) => {
      const blob = await loadStockImage(path, controller.signal);
      if (controller.signal.aborted) return '';
      const url = URL.createObjectURL(blob);
      createdUrls.push(url);
      return url;
    };
    void Promise.allSettled(uniquePaths.map(load)).then((results) => {
      if (controller.signal.aborted) return;
      setResult({
        key,
        images: results.flatMap((value) => (value.status === 'fulfilled' && value.value ? [value.value] : [])),
      });
    });
    return () => {
      controller.abort();
      createdUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [key, paths]);
  const images = result.key === key ? result.images : [];
  return {
    images,
    loading: paths.length > 0 && result.key !== key,
    error: paths.length > 0 && result.key === key && images.length === 0,
  };
}
