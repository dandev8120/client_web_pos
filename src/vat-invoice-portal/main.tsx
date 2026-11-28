/**
 * vat-invoice-portal/main.tsx — entry DUY NHẤT của trang VAT public (/vat).
 * Chỉ boot cây VatInvoicePortalPage, không AuthProvider/SSO/dashboard/layout/audit.
 */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { ConfigProvider, App as AntdApp } from 'antd';
import VatInvoicePortalPage from "./pages/VatInvoicePortalPage";
import { GooeyToaster, goeyToasterConfig } from "./components/toast";
import 'goey-toast/styles.css';
import "@/index.css";

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <ConfigProvider
        theme={{
          token: {
            colorPrimary: '#1677ff',
            borderRadius: 6,
          },
        }}
      >
        <AntdApp>
          <Routes>
            <Route path="*" element={<VatInvoicePortalPage />} />
          </Routes>
          <GooeyToaster {...goeyToasterConfig} />
        </AntdApp>
      </ConfigProvider>
    </BrowserRouter>
  </StrictMode>,
);
