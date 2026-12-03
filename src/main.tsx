import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { migrateStorageKeys } from "@/constants/storageKeys";
import 'goey-toast/styles.css';
import "@/index.css";

// Hướng dẫn không phụ thuộc đăng nhập/API; vẫn dùng template index.html duy nhất.
const isDocumentation = /^\/docs(?:\/|$)/.test(window.location.pathname);
// Service khởi tạo cache khi import App, nên migration phải hoàn tất trước đó.
if (!isDocumentation) migrateStorageKeys();
const { default: App } = isDocumentation
  ? await import("@/features/documentation/pages/DocumentationPage")
  : await import("@/app/App");
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
