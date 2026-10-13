import React, { useEffect, useMemo, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { ConfigProvider, theme, App as AntdApp, Spin, Result, Button } from 'antd';
import viVN from 'antd/locale/vi_VN';
import { AuthProvider, useAuth } from 'react-oidc-context';
import { oidcConfig, extractOidcUser } from './services/oidcConfig';
import i18n from './i18n';
import { purgeOidcLoginState, claimBusyReload } from './services/oidcRecovery';
import { Error401, Error403, Error404, Error500, Error503, Maintenance, Upgrading, ComingSoon, errorPath } from './pages/error/ErrorPages';
import type { ErrorCode } from './pages/error/ErrorPages';
import DashboardLayout from './layouts/DashboardLayout';
import { initAuditLogger } from './utils/auditLogger';
import { TOKEN_STORAGE_KEY } from './services/authStorage';
import { clearAppSession, createAppSession } from './services/appSession';
import { siteService } from './services/siteService';
import { GooeyToaster, goeyToasterConfig, message } from './services/toastMessage';
import { NetworkStatusNotifier } from './components/NetworkStatusNotifier';
import { STORAGE_KEYS } from './constants/storageKeys';
import { accessControlService } from './services/accessControlService';

import { withSkeleton } from './utils/withSkeleton';
import { DashboardSkeleton } from './components/skeletons/DashboardSkeleton';
import {
  AuditLogsSkeleton,
  FormsSkeleton,
  IconsSkeleton,
  OrdersSkeleton,
  ProductsSkeleton,
  PromotionsSkeleton,
  AccessControlSkeleton,
  VatConfigSkeleton,
} from './components/skeletons/PageSkeletons';

const Dashboard = withSkeleton(React.lazy(() => import('./pages/Dashboard')), DashboardSkeleton);
const Home = React.lazy(() => import('./pages/Home'));
const Orders = withSkeleton(React.lazy(() => import('./pages/Orders')), OrdersSkeleton);
const Products = withSkeleton(React.lazy(() => import('./pages/Products')), ProductsSkeleton);
const Promotions = withSkeleton(React.lazy(() => import('./pages/Promotions')), PromotionsSkeleton);
// Tạm thời: module Khách hàng điều hướng qua trang chờ (mở lại thì trả route về Customers).
const Customers = ComingSoon;
const Forms = withSkeleton(React.lazy(() => import('./pages/Forms')), FormsSkeleton);
const Icons = withSkeleton(React.lazy(() => import('./pages/Icons')), IconsSkeleton);
const AccessControlManagement = withSkeleton(React.lazy(() => import('./pages/AccessControlManagement')), AccessControlSkeleton);
const AuditLogs = withSkeleton(React.lazy(() => import('./pages/AuditLogs')), AuditLogsSkeleton);
const Login = React.lazy(() => import('./pages/Login'));
const SigninCallback = React.lazy(() => import('./pages/SigninCallback'));
const VatConfig = withSkeleton(React.lazy(() => import('./pages/VatConfig')), VatConfigSkeleton);

const REDIRECT_LOCK_KEY = '@@WEB_POS_OIDC_REDIRECTING';
const AUTH_RETURN_URL_KEY = '@@WEB_POS_AUTH_RETURN_URL';
// Login đọc cờ này để báo "phiên SSO hết hạn" trước khi tự redirect sang IdP.
const SSO_RELOGIN_FLAG = '@@WEB_POS_SSO_RELOGIN';

export interface UserSession {
  name: string;
  email?: string;
  /** Định danh ổn định (OIDC sub) — key cho grants riêng theo user. */
  sub?: string;
  role?: string;
  roles?: string[];
  isExpired?: boolean;
}

function FullScreenLoading() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4 text-slate-700">
      <div className="flex items-center gap-3 text-sm font-medium text-slate-700">
        <Spin size="small" />
        <span>Đang xác thực phiên đăng nhập SSO...</span>
      </div>
    </div>
  );
}

function buildUserSession(authUser: ReturnType<typeof extractOidcUser>): UserSession | null {
  if (!authUser) return null;

  return {
    name: authUser.name,
    email: authUser.email,
    sub: authUser.sub || '',
    role: authUser.role,
    roles: authUser.roles,
    isExpired: false,
  };
}

function getReturnPathFromLocation(location: ReturnType<typeof useLocation>) {
  return `${location.pathname}${location.search}${location.hash}`;
}

function normalizeReturnPath(value: string | null | undefined) {
  if (!value || !value.startsWith('/') || value.startsWith('//')) return '/';

  const lowerValue = value.toLowerCase();
  if (
    lowerValue.startsWith('/login')
    || lowerValue.startsWith('/signin-oidc')
    || lowerValue.startsWith('/signin-silent')
    || lowerValue.startsWith('/signout-callback-oidc')
  ) {
    return '/';
  }

  return value;
}

function RequireAuthenticatedLayout({
  user,
  children,
}: {
  user: UserSession | null;
  children: React.ReactNode;
}) {
  const location = useLocation();

  if (!user) {
    const returnPath = normalizeReturnPath(getReturnPathFromLocation(location));
    sessionStorage.setItem(AUTH_RETURN_URL_KEY, returnPath);
    return <Navigate to={`/login?returnUrl=${encodeURIComponent(returnPath)}`} replace />;
  }

  return <>{children}</>;
}

// Điều hướng sang trang lỗi trong layout (giữ sidebar), kèm returnUrl hiện tại.
function ErrorRedirect({ code }: { code: ErrorCode }) {
  return <Navigate to={errorPath(code)} replace />;
}

function SigninSilentCallback() {
  useEffect(() => {
    // Trang iframe cho automaticSilentRenew: oidc-client-ts yêu cầu gọi
    // signinSilentCallback trong chính iframe. AuthContext không expose API này
    // nên dùng UserManager trực tiếp với cùng oidcConfig.
    import('oidc-client-ts').then(({ UserManager }) => {
      const manager = new UserManager(oidcConfig as unknown as ConstructorParameters<typeof UserManager>[0]);
      manager.signinSilentCallback().catch(() => {
        // Silent renew fail (IdP chưa allowlist iframe URI / third-party cookie chặn)
        // -> để automaticSilentRenew tự fallback ở lần expiring tiếp theo.
      });
    }).catch(() => undefined);
  }, []);
  return null;
}

function isOidcCallbackPath() {
  if (typeof window === 'undefined') return false;
  const p = window.location.pathname.toLowerCase();
  return p.startsWith('/signin-oidc') || p.startsWith('/signin-silent') || p.startsWith('/signout-callback-oidc');
}

// react-oidc-context đặt activeNavigator/isLoading rồi mới navigate sang IdP;
// nếu tab đó không unload (copy URL sang trình duyệt khác, close tab IdP, ...)
// phía còn lại có thể kẹt ở loading-block mà không effect nào chạy lại được
// (provider chỉ reset khi remount). Watchdog này tự reload có trần để thoát kẹt.
const PROVIDER_BUSY_WATCHDOG_MS = 8000;

function ProviderBusyWatchdog({ auth }: { auth: ReturnType<typeof useAuth> }) {
  useEffect(() => {
    // URL đang có params callback -> provider xử lý thật, không đụng.
    const params = new URLSearchParams(window.location.search);
    if (params.has('code') || params.has('error')) return;

    const timer = window.setTimeout(() => {
      const err = auth.error as unknown as { source?: unknown; name?: unknown; message?: unknown } | null;
      console.warn('[OIDC] Provider kẹt bận quá lâu ở', window.location.pathname, {
        isLoading: auth.isLoading,
        activeNavigator: auth.activeNavigator,
        error: err ? `${String(err.source || '')} ${String(err.name || '')}: ${String(err.message || '')}` : null,
      });
      if (claimBusyReload()) {
        purgeOidcLoginState();
        window.location.reload();
      }
    }, PROVIDER_BUSY_WATCHDOG_MS);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <FullScreenLoading />;
}

function AppContent({ themeMode, setThemeMode, layout, setLayout }: any) {
  const auth = useAuth();

  const user = useMemo(() => {
    if (!auth.isAuthenticated || !auth.user) return null;
    return buildUserSession(extractOidcUser(auth.user));
  }, [auth.isAuthenticated, auth.user]);

  // Gate chống race login: chỉ vẽ layout khi fetchMe của đúng identity hiện
  // tại đã xong (FUNCTIONS + USER_PERMISSION_LIST đã có). Renew token cùng
  // user không gate lại (key giữ nguyên), đổi tài khoản thì gate lại.
  const authzKey = user ? `${user.sub}||${(user.roles || []).join(',')}` : null;
  const [authzReadyFor, setAuthzReadyFor] = useState<string | null>(null);

  useEffect(() => {
    const cleanup = initAuditLogger();
    return cleanup;
  }, []);

  // Silent-renew fail (refresh hết hạn/thu hồi, hoặc iframe login_required với
  // session cũ chưa có refresh_token): báo rõ + chuyển chủ động về /login để
  // Login tự redirect SSO interactive, thay vì im lặng rồi đùng đá 401.
  useEffect(() => {
    const remove = auth.events.addSilentRenewError((err) => {
      console.warn('[OIDC] silent renew failed, redirecting to login', {
        error: err instanceof Error ? `${err.name}: ${err.message}` : String(err),
      });
      try {
        message.warning(i18n.t('sso_session_expired_redirecting'));
      } catch { /* toast chưa mount */ }
      try {
        const here = `${window.location.pathname}${window.location.search}${window.location.hash}`;
        sessionStorage.setItem(AUTH_RETURN_URL_KEY, normalizeReturnPath(here));
        sessionStorage.setItem(SSO_RELOGIN_FLAG, '1');
      } catch { /* private mode */ }
      window.setTimeout(() => {
        window.location.assign('/login');
      }, 800);
    });
    return () => { remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth.events]);

  useEffect(() => {
    if (auth.user?.access_token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, auth.user.access_token);
      // KHÔNG xóa quyền/cache ở đây: silent-renew cùng user mà xóa trước khi
      // fetchMe xong sẽ gây chớp 403 oan. Đổi tài khoản đã có gate authzKey
      // chặn render tới khi fetchMe xong; logout (nhánh else) mới xóa.
      createAppSession(auth.user).catch((err) => {
        console.warn('Create app session error:', err);
      });
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      accessControlService.clearPermissionList();
      accessControlService.clearConfigCache();
      setAuthzReadyFor(null);
    }
  }, [auth.user?.access_token]);

  useEffect(() => {
    if (!auth.isAuthenticated || !user) return;

    // Flow chuẩn: USER_PERMISSION_LIST (nhẹ, theo user) + FUNCTIONS (cache,
    // trống mới gọi — kiểu siteService) xong mới mở UI + nạp dữ liệu nghiệp vụ.
    const key = `${user.sub}||${(user.roles || []).join(',')}`;
    Promise.all([
      accessControlService.fetchMeAuthorization(user.roles || user.role),
      accessControlService.ensureFunctionTreeLoaded(),
    ]).then(() => {
      setAuthzReadyFor(key);
      window.dispatchEvent(new Event('access-control-update'));
      // Dữ liệu nghiệp vụ chỉ nạp sau khi đã có quyền.
      siteService.refreshTenantBranches().catch((err) => {
        console.warn('Refresh tenant branches error:', err);
      });
    }).catch((err) => {
      console.warn('Cannot sync authorization function codes', err);
      setAuthzReadyFor(key);
    });
  }, [auth.isAuthenticated, user]);

  const handleLogout = async () => {
    sessionStorage.removeItem(REDIRECT_LOCK_KEY);
    sessionStorage.setItem(
      AUTH_RETURN_URL_KEY,
      normalizeReturnPath(`${window.location.pathname}${window.location.search}${window.location.hash}`)
    );
    await clearAppSession();

    try {
      await auth.signoutRedirect({
        id_token_hint: auth.user?.id_token,
        post_logout_redirect_uri:
          import.meta.env.VITE_OIDC_POST_LOGOUT_REDIRECT_URI ||
          `${window.location.origin}/signout-callback-oidc`,
      });
    } catch (err) {
      console.warn('OIDC signout error:', err);
      await auth.removeUser();
      window.location.replace('/login');
    }
  };

  // Callback OIDC phải bypass loading-block: nếu chặn ở isLoading/activeNavigator
  // thì SigninCallback không bao giờ mount -> treo spinner vĩnh viễn khi state cũ.
  if (isOidcCallbackPath()) {
    return (
      <Router>
        <React.Suspense fallback={<FullScreenLoading />}>
          <Routes>
            <Route path="/signin-oidc" element={<SigninCallback />} />
            <Route path="/signin-silent-oidc" element={<SigninSilentCallback />} />
            <Route path="/signout-callback-oidc" element={<Navigate to="/login" replace />} />
            <Route path="*" element={<SigninCallback />} />
          </Routes>
        </React.Suspense>
      </Router>
    );
  }

  if (auth.isLoading || auth.activeNavigator) {
    return <ProviderBusyWatchdog auth={auth} />;
  }

  if (user?.isExpired) {
    return (
      <Router>
        <Routes>
          <Route path="*" element={<Error401 />} />
        </Routes>
      </Router>
    );
  }

  // Login xong nhưng fetchMe chưa xong -> spinner thay vì vẽ layout thiếu quyền.
  if (user && authzKey && authzReadyFor !== authzKey) {
    return <FullScreenLoading />;
  }

  return (
    <Router>
      <React.Suspense fallback={<FullScreenLoading />}>
        <Routes>
          <Route path="/login" element={user ? <Navigate to="/" replace /> : <Login />} />
          <Route path="/signin-oidc" element={<SigninCallback />} />
          <Route path="/signin-silent-oidc" element={<SigninSilentCallback />} />
          <Route path="/signout-callback-oidc" element={<Navigate to="/login" replace />} />

          <Route path="/401" element={<Navigate to={errorPath(401)} replace />} />
          <Route path="/403" element={<Navigate to={errorPath(403)} replace />} />
          <Route path="/404" element={<Navigate to={errorPath(404)} replace />} />
          <Route path="/500" element={<Navigate to={errorPath(500)} replace />} />
          <Route path="/503" element={<Navigate to={errorPath(503)} replace />} />
          <Route path="/maintenance" element={<Maintenance />} />
          <Route path="/upgrading" element={<Upgrading />} />

          <Route
            path="/"
            element={
              <RequireAuthenticatedLayout user={user}>
                <DashboardLayout
                    user={user!}
                    onLogout={handleLogout}
                    themeMode={themeMode}
                    setThemeMode={setThemeMode}
                    layout={layout}
                    setLayout={setLayout}
                  />
              </RequireAuthenticatedLayout>
            }
          >
            <Route index element={<Home />} />
            <Route path="home" element={<Home />} />
            <Route path="dashboard" element={<Dashboard />} />
            <Route path="sales">
              <Route path="orders" element={<Orders />} />
              <Route path="orders/detail/:site/:receipt" element={<Orders />} />
              <Route path="orders/detail/:site" element={<Orders />} />
              <Route path="orders/detail/*" element={<Orders />} />
              <Route path="products" element={<Products />} />
              <Route path="customers" element={<Customers />} />
              <Route path="promotions" element={<Promotions />} />
            </Route>
            <Route path="system">
              <Route path="access-control" element={<AccessControlManagement />} />
              <Route path="vat-config" element={<VatConfig />} />
              <Route path="audit-logs" element={<AuditLogs />} />
              <Route path="common-forms" element={<Navigate to="/system/forms" replace />} />
              <Route path="forms" element={<Forms />} />
              <Route path="icons" element={<Icons />} />
            </Route>
            {/* Trang lỗi nằm trong layout để giữ sidebar + header. */}
            <Route path="error">
              <Route path="401" element={<Error401 />} />
              <Route path="403" element={<Error403 />} />
              <Route path="404" element={<Error404 />} />
              <Route path="500" element={<Error500 />} />
              <Route path="503" element={<Error503 />} />
            </Route>
            <Route path="*" element={<ErrorRedirect code={404} />} />
          </Route>
        </Routes>
      </React.Suspense>
    </Router>
  );
}

class AppErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean; error: any }> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: any) {
    return { hasError: true, error };
  }

  componentDidCatch(error: any, errorInfo: any) {
    console.error('[AppErrorBoundary] Uncaught Error:', error, errorInfo);
  }

  render() {
    // Lỗi crash runtime (lỗi render/API không bắt) → mẫu Error500 chung.
    // Boundary nằm ngoài Router nên dùng window.location, không dùng navigate.
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
          <Result
            status="500"
            title="500"
            subTitle="Xin lỗi, có lỗi xảy ra từ phía máy chủ."
            extra={[
              <Button key="home" type="primary" onClick={() => { window.location.href = '/'; }}>
                Quay lại trang chủ
              </Button>,
              <Button key="retry" onClick={() => window.location.reload()}>
                Thử lại
              </Button>,
            ]}
          />
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [themeMode, setThemeMode] = useState<'light' | 'dark' | 'system'>(() => {
    return (localStorage.getItem(STORAGE_KEYS.THEME_MODE) as 'light' | 'dark' | 'system') || 'system';
  });
  const [layout, setLayout] = useState<'sidebar' | 'top'>(() => {
    return (localStorage.getItem(STORAGE_KEYS.LAYOUT) as 'sidebar' | 'top') || 'sidebar';
  });

  const isDark =
    themeMode === 'dark' ||
    (themeMode === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.THEME_MODE, themeMode);
    if (isDark) {
      document.body.classList.add('dark-theme');
    } else {
      document.body.classList.remove('dark-theme');
    }
  }, [themeMode, isDark]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.LAYOUT, layout);
  }, [layout]);

  // Trang public /vat chạy entry riêng (vat.html + main-vat.tsx),
  // không đi qua cây App này nữa.
  const onSigninCallback = () => {
    const returnPath = normalizeReturnPath(sessionStorage.getItem(AUTH_RETURN_URL_KEY));
    sessionStorage.removeItem(REDIRECT_LOCK_KEY);
    sessionStorage.removeItem(AUTH_RETURN_URL_KEY);
    window.history.replaceState({}, document.title, returnPath);
  };

  const onSignoutCallback = async () => {
    await clearAppSession();
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    accessControlService.clearPermissionList();
    sessionStorage.removeItem(REDIRECT_LOCK_KEY);
    const returnPath = normalizeReturnPath(sessionStorage.getItem(AUTH_RETURN_URL_KEY));
    window.history.replaceState(
      {},
      document.title,
      `/login?returnUrl=${encodeURIComponent(returnPath)}`
    );
  };

  return (
    <AuthProvider
      {...oidcConfig}
      onSigninCallback={onSigninCallback}
      // Iframe /signin-silent-oidc phải gọi signinSilentCallback (trong SigninSilentCallback),
      // không để provider gọi nhầm signinCallback chính.
      skipSigninCallback={
        typeof window !== 'undefined' && window.location.pathname.toLowerCase().startsWith('/signin-silent')
      }
      matchSignoutCallback={(settings) => {
        const postLogoutRedirectUri = settings.post_logout_redirect_uri;
        return typeof postLogoutRedirectUri === 'string'
          && window.location.href.startsWith(postLogoutRedirectUri);
      }}
      onSignoutCallback={onSignoutCallback}
    >
      <ConfigProvider
        locale={viVN}
        theme={{
          algorithm: isDark ? theme.darkAlgorithm : theme.defaultAlgorithm,
          token: {
            colorPrimary: '#1677ff',
            borderRadius: 6,
          },
        }}
      >
        <AntdApp>
          <AppErrorBoundary>
            <AppContent
              themeMode={themeMode}
              setThemeMode={setThemeMode}
              layout={layout}
              setLayout={setLayout}
            />
          </AppErrorBoundary>
          <NetworkStatusNotifier />
          <GooeyToaster {...goeyToasterConfig} />
        </AntdApp>
      </ConfigProvider>
    </AuthProvider>
  );
}
