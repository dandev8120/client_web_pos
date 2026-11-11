/**
 * vat-invoice-portal/toast.ts — wrapper goey-toast RIÊNG cho trang public.
 * Tách khỏi `src/services/toastMessage.ts` để bundle /vat không import
 * ngược lên `src/services/*` (dù file đó hiện tại là leaf, tách ra để
 *ropic cách ly tuyệt đối + sau này admin đổi toast cũng không ảnh hưởng public).
 */
import type { ReactNode } from 'react';
import {
  gooeyToast,
  type GooeyToastAction,
  type GooeyToastOptions,
  type GooeyToasterProps,
} from 'goey-toast';

const TOAST_TITLES = new Map<unknown, 'Thành công' | 'Có lỗi xảy ra' | 'Cảnh báo'>([
  ['success', 'Thành công'],
  ['error', 'Có lỗi xảy ra'],
  ['warning', 'Cảnh báo']
]);

const TOAST_DURATIONS = new Map<unknown, 6500 | 5500>([
  ['error', 6500],
  ['warning', 5500]
]);


export const goeyToasterConfig: GooeyToasterProps = {
  position: 'top-center',
  duration: 4000,
  gap: 12,
  offset: 24,
  theme: 'light',
  preset: 'smooth',
  spring: true,
  bounce: 0.18,
  closeOnEscape: true,
  closeButton: 'top-right',
  showProgress: true,
  showTimestamp: false,
  swipeToDismiss: true,
  maxQueue: 1,
  queueOverflow: 'drop-oldest',
};

type ToastInput = ReactNode | null | undefined;

function show(kind: 'success' | 'error' | 'info' | 'warning' | 'default', input?: ToastInput) {
  const description = typeof input === 'string' || input ? (input as ReactNode) : undefined;
  const title =
    (TOAST_TITLES.get(kind) ?? 'Thông báo');
  const options: GooeyToastOptions = {
    duration: (TOAST_DURATIONS.get(kind) ?? 3500),
    preset: kind === 'error' || kind === 'warning' ? 'snappy' : 'smooth',
    showProgress: true,
    ...(description !== undefined ? { description } : {}),
  };
  if (kind === 'success') return gooeyToast.success(title, options);
  if (kind === 'error') return gooeyToast.error(title, options);
  if (kind === 'warning') return gooeyToast.warning(title, options);
  if (kind === 'info') return gooeyToast.info(title, options);
  return gooeyToast(title, options);
}

export const message = {
  success: (description?: ToastInput, _action?: GooeyToastAction | null) => show('success', description),
  info: (description?: ToastInput, _action?: GooeyToastAction | null) => show('info', description),
  warning: (description?: ToastInput, _action?: GooeyToastAction | null) => show('warning', description),
  error: (description?: ToastInput, _action?: GooeyToastAction | null) => show('error', description),
  open: (description?: ToastInput) => show('default', description),
};

export { GooeyToaster } from 'goey-toast';
