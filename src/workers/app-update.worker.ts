/// <reference lib="webworker" />
export {};

declare const self: ServiceWorkerGlobalScope;

// Không đăng ký fetch handler: API, đăng nhập và VAT giữ nguyên luồng mạng.
self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});
self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') void self.skipWaiting();
});
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
