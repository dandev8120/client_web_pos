import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { migrateStorageKeys } from './constants/storageKeys';
import 'goey-toast/styles.css';
import './index.css';

// Migrate key cache cũ sang tên mới 1 lần trước khi app đọc storage.
migrateStorageKeys();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
