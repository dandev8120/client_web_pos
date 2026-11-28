import React, { useEffect } from 'react';
import { Button, Result, Layout } from 'antd';
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { accessControlService } from '../../services/accessControlService';

export interface ForbiddenRecovery {
  identityKey: string;
  attemptedUrls: Set<string>;
}

export type ErrorCode = 401 | 403 | 404 | 500 | 503;

const BLOCKED_PREFIXES = [
  '/login',
  '/signin',
  '/signout',
  '/error',
  '/401',
  '/403',
  '/404',
  '/500',
  '/503',
];

function isSafeReturnUrl(raw: string): boolean {
  if (!raw.startsWith('/') || raw.startsWith('//') || /[\\\u0000-\u001f]/.test(raw)) return false;
  const lower = new URL(raw, 'https://portal.invalid').pathname.toLowerCase();
  return !BLOCKED_PREFIXES.some(p => lower === p || lower.startsWith(`${p}/`) || lower.startsWith(`${p}?`));
}

/** Trang hiện tại (path + query) — dùng làm returnUrl khi điều hướng sang trang lỗi. */
export function currentReturnUrl(): string {
  if (typeof window === 'undefined') return '/';
  return `${window.location.pathname}${window.location.search}${window.location.hash}`;
}

/** Đường dẫn trang lỗi kèm returnUrl (nằm trong layout để giữ sidebar). */
export function errorPath(code: ErrorCode, returnUrl?: string): string {
  const raw = (returnUrl ?? currentReturnUrl()).trim();
  let target = isSafeReturnUrl(raw) ? raw : '/';
  if (/^\/error\/(401|403|404|500|503)(?:[?#]|$)/.test(raw)) {
    const nested = new URL(raw, 'https://portal.invalid').searchParams.get('returnUrl') || '';
    if (isSafeReturnUrl(nested)) target = nested;
  }
  return `/error/${code}?returnUrl=${encodeURIComponent(target)}`;
}

export const ErrorRouteGate: React.FC<{ bootstrapError?: ErrorCode; children: React.ReactNode }> = ({ bootstrapError, children }) => {
  const location = useLocation();
  const match = /^\/error\/(401|403|404|500|503)$/.exec(location.pathname);
  const code = bootstrapError ?? (match ? Number(match[1]) as ErrorCode : undefined);
  if (code) {
    const target = errorPath(code, `${location.pathname}${location.search}${location.hash}`);
    if (`${location.pathname}${location.search}${location.hash}` !== target) return <Navigate to={target} replace />;
  }
  return children;
};

/** Đọc returnUrl trên trang lỗi (đã kiểm tra, fallback '/'). */
function useSafeReturnUrl(): string {
  const [params] = useSearchParams();
  const raw = (params.get('returnUrl') || '').trim();
  return isSafeReturnUrl(raw) ? raw : '/';
}

interface ErrorShellProps {
  status: '403' | '404' | '500' | 'error' | 'info' | 'warning';
  titleKey: string;
  fallbackTitle: string;
  subtitleKey: string;
  fallbackSubtitle: string;
  /** 401 hết phiên: nút 2 là Đăng nhập lại (giữ returnUrl) thay vì Làm mới. */
  loginMode?: boolean;
}

const ErrorShell: React.FC<ErrorShellProps> = ({
  status,
  titleKey,
  fallbackTitle,
  subtitleKey,
  fallbackSubtitle,
  loginMode = false,
}) => {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const returnUrl = useSafeReturnUrl();

  const goHome = () => navigate('/');
  // Làm mới = tải lại đúng trang returnUrl (full reload để lấy dữ liệu mới).
  const goRefresh = () => {
    window.location.href = returnUrl;
  };
  const goLogin = () => {
    window.location.href = `/login?returnUrl=${encodeURIComponent(returnUrl)}`;
  };

  return (
    <div className="min-h-[60vh] flex items-center justify-center p-4">
      <Result
        status={status}
        title={t(titleKey, fallbackTitle)}
        subTitle={t(subtitleKey, fallbackSubtitle)}
        extra={[
          <Button type="primary" key="home" onClick={goHome} className="bg-blue-600 font-bold px-6">
            {t('back_home', 'Về trang chủ')}
          </Button>,
          loginMode ? (
            <Button key="login" onClick={goLogin}>
              {t('error_login_button', 'Đăng nhập lại')}
            </Button>
          ) : (
            <Button key="refresh" onClick={goRefresh}>
              {t('error_refresh_button', 'Làm mới')}
            </Button>
          ),
        ]}
      />
    </div>
  );
};

export const Error401: React.FC = () => (
  <ErrorShell
    status="403"
    titleKey="error_401_title"
    fallbackTitle="401 - Phiên đăng nhập đã hết hạn"
    subtitleKey="error_401_subtitle"
    fallbackSubtitle="Phiên làm việc đã hết hạn. Vui lòng đăng nhập lại để tiếp tục."
    loginMode
  />
);

export const Error403: React.FC<{ recovery?: ForbiddenRecovery; userRoles?: string[] }> = ({ recovery, userRoles }) => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const returnUrl = (params.get('returnUrl') || '').trim();

  useEffect(() => {
    // Recovery is supplied only after authorization for the current account succeeds.
    if (!recovery || !isSafeReturnUrl(returnUrl) || recovery.attemptedUrls.has(returnUrl)) return;
    const pathname = new URL(returnUrl, 'https://portal.invalid').pathname;
    if (accessControlService.resolveRouteAccess(pathname, userRoles) !== 'allowed') return;
    recovery.attemptedUrls.add(returnUrl);
    void navigate(returnUrl, { replace: true });
  }, [recovery, returnUrl, userRoles, navigate]);

  return (
  <ErrorShell
    status="403"
    titleKey="error_403_title"
    fallbackTitle="403 - Không có quyền truy cập"
    subtitleKey="error_403_subtitle"
    fallbackSubtitle="Tài khoản của bạn không có quyền truy cập hoặc thao tác trên tính năng này."
  />
  );
};

export const Error404: React.FC = () => {
  const navigate = useNavigate();
  const { t } = useTranslation();
  return (
    <Result
      status="404"
      title={t('error_404_title', '404 - Không tìm thấy trang')}
      subTitle={t('error_404_subtitle', 'Xin lỗi, trang bạn truy cập không tồn tại.')}
      extra={<Button type="primary" onClick={() => navigate('/')}>{t('back_home', 'Về trang chủ')}</Button>}
    />
  );
};

export const Error500: React.FC = () => (
  <ErrorShell
    status="500"
    titleKey="error_500_title"
    fallbackTitle="500 - Lỗi máy chủ"
    subtitleKey="error_500_subtitle"
    fallbackSubtitle="Xin lỗi, có lỗi xảy ra từ phía máy chủ."
  />
);

export const Error503: React.FC = () => (
  <ErrorShell
    status="500" // Result doesn't have 503 status, using 500
    titleKey="error_503_title"
    fallbackTitle="503 - Hệ thống quá tải"
    subtitleKey="error_503_subtitle"
    fallbackSubtitle="Hệ thống đang quá tải hoặc đang bảo trì."
  />
);

export const Maintenance: React.FC = () => {
  const { t } = useTranslation();
  return (
    <Layout style={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#fff' }}>
      <Result
        status="info"
        title={t('maintenance_title', 'Hệ thống đang bảo trì')}
        subTitle={t('maintenance_subtitle', 'Chúng tôi đang nâng cấp hệ thống để phục vụ bạn tốt hơn. Vui lòng quay lại sau.')}
      />
    </Layout>
  );
};

export const Upgrading: React.FC = () => {
  const { t } = useTranslation();
  return (
    <Layout style={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#fff' }}>
      <Result
        status="warning"
        title={t('upgrading_title', 'Đang nâng cấp hệ thống')}
        subTitle={t('upgrading_subtitle', 'Vui lòng không tắt trình duyệt trong quá trình nâng cấp.')}
      />
    </Layout>
  );
};

// Trang chờ tạm thời cho module chưa mở (VD: Khách hàng).
// Route trỏ vào đây thay vì page thật; mở lại chỉ cần đổi route.
export const ComingSoon: React.FC = () => {
  const navigate = useNavigate();
  const { t } = useTranslation();
  return (
    <div className="min-h-[60vh] flex items-center justify-center px-4">
      <Result
        status="info"
        title={t('coming_soon_title', 'Sắp ra mắt')}
        subTitle={t('coming_soon_subtitle', 'Tính năng đang được hoàn thiện và sẽ sớm khả dụng. Vui lòng quay lại sau.')}
        extra={<Button type="primary" onClick={() => navigate('/')}>{t('back_home', 'Về trang chủ')}</Button>}
      />
    </div>
  );
};
