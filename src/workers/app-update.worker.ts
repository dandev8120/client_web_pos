/// <reference lib="webworker" />
export {};

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>;
};

// Vite inject hash các asset để trình duyệt nhận biết bản deploy mới.
// Không đăng ký fetch handler: API, đăng nhập và VAT giữ nguyên luồng mạng.
const buildAssets = self.__WB_MANIFEST;
self.addEventListener('install', (event) => {
  if (buildAssets.length) event.waitUntil(self.skipWaiting());
});
self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING' && buildAssets.length) void self.skipWaiting();
});
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
