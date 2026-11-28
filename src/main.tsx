import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { migrateStorageKeys } from "@/constants/storageKeys";
import 'goey-toast/styles.css';
import "@/index.css";

// Migrate key cache cũ sang tên mới 1 lần trước khi app đọc storage.
migrateStorageKeys();

// Service khởi tạo cache khi import App, nên migration phải hoàn tất trước đó.
const { default: App } = await import("@/app/App");
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
