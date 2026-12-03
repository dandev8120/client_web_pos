import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import metadata from '../../metadata.json';

const BASE_TITLE = (metadata as any)?.title || 'Biti\'s Software - POS CENTER';

/**
 * Ánh xạ pathname hoặc prefix sang key dịch thuật trong i18n
 */
function getPageTitle(pathname: string, t: TFunction): string {
  const cleanPath = pathname.split('?')[0].split('#')[0].replace(/\/+$/, '') || '/';

  if (cleanPath === '/' || cleanPath === '/home') {
    return t('home', 'Trang chủ');
  }
  if (cleanPath === '/dashboard') {
    return t('dashboard', 'Bảng điều khiển');
  }
  if (cleanPath.startsWith('/sales/orders')) {
    return t('orders', 'Đơn hàng');
  }
  if (cleanPath.startsWith('/sales/products')) {
    return t('products', 'Sản phẩm');
  }
  if (cleanPath.startsWith('/sales/customers')) {
    return t('customers', 'Khách hàng');
  }
  if (cleanPath.startsWith('/sales/promotions')) {
    return t('promotions', 'Khuyến mãi');
  }
  if (cleanPath.startsWith('/reports/schedules')) {
    return t('reports_schedules', 'Lịch báo cáo');
  }
  if (cleanPath.startsWith('/reports') || cleanPath.startsWith('/sales/reports')) {
    return t('reports_summary', t('reports', 'Báo cáo'));
  }
  if (cleanPath.startsWith('/system/access-control')) {
    return t('access_control', 'Phân quyền');
  }
  if (cleanPath.startsWith('/system/app-config')) {
    return t('app_config', 'Cấu hình hệ thống');
  }
  if (cleanPath.startsWith('/system/vat-config')) {
    return t('vat_config', 'Cấu hình VAT');
  }
  if (cleanPath.startsWith('/system/audit-logs')) {
    return t('audit_logs', 'Nhật ký hệ thống');
  }
  if (cleanPath.startsWith('/system/email')) {
    return t('email_config', 'Cấu hình Email');
  }
  if (cleanPath.startsWith('/library/forms')) {
    return t('forms', 'Biểu mẫu');
  }
  if (cleanPath.startsWith('/library/icons')) {
    return t('icons', 'Biểu tượng');
  }
  if (cleanPath === '/login') {
    return t('login', 'Đăng nhập');
  }
  if (cleanPath.startsWith('/error/401') || cleanPath === '/401') {
    return t('error_401_title', '401 - Phiên đăng nhập đã hết hạn');
  }
  if (cleanPath.startsWith('/error/403') || cleanPath === '/403') {
    return t('error_403_title', '403 - Không có quyền truy cập');
  }
  if (cleanPath.startsWith('/error/404') || cleanPath === '/404') {
    return t('error_404_title', '404 - Không tìm thấy trang');
  }
  if (cleanPath.startsWith('/error/500') || cleanPath === '/500') {
    return t('error_500_title', '500 - Lỗi máy chủ');
  }
  if (cleanPath.startsWith('/error/503') || cleanPath === '/503') {
    return t('error_503_title', '503 - Hệ thống quá tải');
  }
  if (cleanPath === '/maintenance') {
    return t('maintenance_title', 'Hệ thống đang bảo trì');
  }
  if (cleanPath === '/upgrading') {
    return t('upgrading_title', 'Đang nâng cấp hệ thống');
  }

  // Fallback: Lấy đoạn cuối cùng của URL và viết hoa chữ cái đầu
  const segments = cleanPath.split('/').filter(Boolean);
  if (segments.length > 0) {
    const last = segments[segments.length - 1];
    return last.charAt(0).toUpperCase() + last.slice(1);
  }

  return '';
}

/**
 * Hook tự động cập nhật document.title theo trang và ngôn ngữ (Việt / Anh)
 * Định dạng: "[Tên trang] - [META_TITLE]" hoặc "[META_TITLE]"
 */
export function useDocumentTitle() {
  const location = useLocation();
  const { t, i18n } = useTranslation();

  useEffect(() => {
    const pageTitle = getPageTitle(location.pathname, t);
    if (pageTitle) {
      document.title = `${pageTitle} | ${BASE_TITLE}`;
    } else {
      document.title = BASE_TITLE;
    }
  }, [location.pathname, t, i18n.language]);
}
