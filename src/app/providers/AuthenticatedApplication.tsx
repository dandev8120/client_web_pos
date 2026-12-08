import { beginSessionCache, resetSessionCaches, getAccessTokenSid, TOKEN_STORAGE_KEY } from '@/utils/authStorage';
import { useEffect, useMemo, useState } from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { Alert, Button, Result } from 'antd';
import { useAuth } from 'react-oidc-context';
import { extractOidcUser } from '@/utils/oidcConfig';
import i18n from '@/i18n/index';
import { Error401 } from '@/app/routes/ErrorPages';
import { ApiResponseError } from '@/api/apiResponse';
import { errorPageCode, type ErrorCode, type ForbiddenRecovery } from '@/utils/errorRoutes';
import { initAuditLogger } from '@/services/auditLogger';
import { auditWorker } from '@/workers/auditWorkerClient';
import { siteService } from '@/services/siteService';
import { message } from '@/components/feedback/toastMessage';
import { accessControlService } from '@/services/accessControlService';
import { stockMetaService } from '@/services/stockMetaService';
import { valuesService } from '@/services/valuesService';
import { appConfigService } from '@/services/appConfigService';
import { APP_VERSION } from '@/generated/version';
import { AppRoutes, CallbackRoutes } from '@/app/routes/AppRoutes';
import { ProviderBusyWatchdog } from '@/app/guards/AuthenticationGuards';
import { FullScreenLoading } from '@/components/feedback/FullScreenLoading';
import {
  buildUserSession,
  isOidcCallbackPath,
  normalizeReturnPath,
  REDIRECT_LOCK_KEY,
  AUTH_RETURN_URL_KEY,
  SSO_RELOGIN_FLAG,
} from '@/utils/session';
import type { AppPreferencesContext } from '@/types/appPreferences';

export function AuthenticatedApplication({
  themeMode,
  setThemeMode,
  layout,
  setLayout,
  setLanguage,
  applyPreferences,
}: Readonly<AppPreferencesContext>) {
  const auth = useAuth();
  const [updateRequired, setUpdateRequired] = useState(false);

  const user = useMemo(() => {
    if (!auth.isAuthenticated || !auth.user) return null;
    return buildUserSession(extractOidcUser(auth.user));
  }, [auth.isAuthenticated, auth.user]);

  const sessionKey = user
    ? `${user.sub}||${getAccessTokenSid(auth.user?.access_token) || auth.user?.session_state || auth.user?.access_token || ''}`
    : null;

  useEffect(() => {
    if (!auth.isAuthenticated || !user?.sub) {
      if (!auth.isLoading && !auth.activeNavigator) appConfigService.clear();
      setUpdateRequired(false);
      return;
    }
    if (auth.user?.access_token) localStorage.setItem(TOKEN_STORAGE_KEY, auth.user.access_token);
    if (sessionKey && beginSessionCache(sessionKey)) {
      accessControlService.clearPermissionList();
      accessControlService.clearConfigCache();
    }
    appConfigService.setIdentity(user.sub ?? null, sessionKey);
    let active = true;
    const cached = appConfigService.getCached();
    if (cached) {
      applyPreferences({ themeMode: cached.themeMode, layout: cached.layout, language: cached.defaultLanguage });
      setUpdateRequired(appConfigService.isUpdateRequired(cached));
    }
    void appConfigService
      .load()
      .then((config) => {
        if (!active) return;
        const latestConfig = appConfigService.getCached() ?? config;
        if (latestConfig) {
          applyPreferences({
            themeMode: latestConfig.themeMode,
            layout: latestConfig.layout,
            language: latestConfig.defaultLanguage,
          });
          setUpdateRequired(appConfigService.isUpdateRequired(latestConfig));
        }
      })
      .catch((error) => console.warn('AppContent: Không tải được cấu hình giao diện.', error));
    return () => {
      active = false;
    };
  }, [
    auth.isAuthenticated,
    user?.sub,
    sessionKey,
    auth.user?.access_token,
    auth.isLoading,
    auth.activeNavigator,
    applyPreferences,
  ]);

  useEffect(
    () =>
      appConfigService.subscribe((config) => {
        if (config)
          applyPreferences({ themeMode: config.themeMode, layout: config.layout, language: config.defaultLanguage });
        setUpdateRequired(config ? appConfigService.isUpdateRequired(config) : false);
      }),
    [applyPreferences],
  );

  // Gate chống race login: chỉ vẽ layout khi fetchMe của đúng identity hiện
  // tại đã xong (FUNCTIONS + USER_PERMISSION_LIST đã có). Renew token cùng
  // sid không gate lại (key giữ nguyên), phiên/tài khoản mới thì gate lại.
  const authzKey = user ? `${sessionKey}||${(user.roles || []).join(',')}` : null;
  const [authzReadyFor, setAuthzReadyFor] = useState<string | null>(null);
  const [authzFailure, setAuthzFailure] = useState<{ identityKey: string; code?: ErrorCode; message: string }>();
  const [authzAttempt, setAuthzAttempt] = useState(0);
  const [forbiddenRecovery, setForbiddenRecovery] = useState<ForbiddenRecovery>();

  useEffect(() => {
    const cleanup = initAuditLogger();
    return cleanup;
  }, []);

  useEffect(() => {
    auditWorker.setFleetSyncEnabled(auth.isAuthenticated);
    return () => auditWorker.setFleetSyncEnabled(false);
  }, [auth.isAuthenticated]);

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
      } catch {
        /* toast chưa mount */
      }
      try {
        const here = `${window.location.pathname}${window.location.search}${window.location.hash}`;
        sessionStorage.setItem(AUTH_RETURN_URL_KEY, normalizeReturnPath(here));
        sessionStorage.setItem(SSO_RELOGIN_FLAG, '1');
      } catch {
        /* private mode */
      }
      window.setTimeout(() => {
        window.location.assign('/login');
      }, 800);
    });
    return () => {
      remove();
    };
  }, [auth.events]);

  useEffect(() => {
    // AuthProvider user is null until OIDC storage restoration completes.
    // Clearing shared permission/token storage during that window breaks every tab.
    if (auth.isLoading || auth.activeNavigator) return;

    if (auth.user?.access_token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, auth.user.access_token);
      // KHÔNG xóa quyền/cache ở đây: silent-renew cùng user mà xóa trước khi
      // fetchMe xong sẽ gây chớp 403 oan. Đổi tài khoản đã có gate authzKey
      // chặn render tới khi fetchMe xong; logout (nhánh else) mới xóa.
    } else {
      // Another tab may still be restoring the same OIDC user from shared storage.
      if (accessControlService.getMyIdentity()?.sub) return;
      resetSessionCaches();
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      accessControlService.clearPermissionList();
      accessControlService.clearConfigCache();
      setAuthzReadyFor(null);
    }
  }, [auth.isLoading, auth.activeNavigator, auth.user?.access_token]);

  useEffect(() => {
    if (!auth.isAuthenticated || !user || !authzKey) return;

    const key = authzKey;
    setForbiddenRecovery(undefined);
    setAuthzReadyFor(null);
    setAuthzFailure(undefined);
    let active = true;

    // Session setup above clears caches and installs the current token before this load.
    appConfigService
      .load()
      .then(() =>
        active
          ? Promise.all([accessControlService.fetchMeAuthorization(), accessControlService.ensureFunctionTreeLoaded()])
          : undefined,
      )
      .then(() => {
        if (!active) return;
        setAuthzFailure(undefined);
        setForbiddenRecovery({ identityKey: key, attemptedUrls: new Set() });
        setAuthzReadyFor(key);
        window.dispatchEvent(new Event('access-control-update'));
        // Prefetch independent filter catalogs in parallel after permissions load.
        // New sessions always reload catalogs, even when the previous account populated them.
        const warmups = [
          siteService.refreshTenantBranches(),
          stockMetaService.refreshStockMaKho(),
          stockMetaService.refreshStockMaHHBC(true),
          valuesService.refreshValuesVuViecs(),
          valuesService.refreshValuesLHKDs(),
          valuesService.refreshValuesNhanViens(),
        ];
        void Promise.allSettled(warmups);
      })
      .catch((err) => {
        if (!active) return;
        console.warn('Cannot sync authorization function codes', err);
        const code = errorPageCode(err instanceof ApiResponseError ? err.code : 500);
        const failureMessage = err instanceof Error ? err.message : i18n.t('error_500_subtitle');
        if (code === undefined) message.error(failureMessage);
        setAuthzFailure({ identityKey: key, code, message: failureMessage });
        setAuthzReadyFor(key);
      });
    return () => {
      active = false;
    };
  }, [auth.isAuthenticated, authzKey, authzAttempt, user]);

  const handleLogout = async () => {
    resetSessionCaches();
    accessControlService.clearPermissionList();
    accessControlService.clearConfigCache();
    appConfigService.clear();
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    sessionStorage.removeItem(REDIRECT_LOCK_KEY);
    sessionStorage.setItem(
      AUTH_RETURN_URL_KEY,
      normalizeReturnPath(`${window.location.pathname}${window.location.search}${window.location.hash}`),
    );

    try {
      await auth.signoutRedirect({
        id_token_hint: auth.user?.id_token,
        post_logout_redirect_uri:
          import.meta.env.VITE_OIDC_POST_LOGOUT_REDIRECT_URI || `${window.location.origin}/signout-callback-oidc`,
      });
    } catch (err) {
      console.warn('OIDC signout error:', err);
      await auth.removeUser();
      window.location.replace('/login');
    }
  };

  // Callback OIDC phải bypass loading-block: nếu chặn ở isLoading/activeNavigator
  // thì SigninCallback không bao giờ mount -> treo spinner vĩnh viễn khi state cũ.
  if (isOidcCallbackPath()) return <CallbackRoutes />;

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

  // Version enforcement chỉ áp dụng sau khi OIDC xác thực thành công.
  // Login/ callback cần truy cập trước để tránh khóa người dùng ngoài phiên.
  if (auth.isAuthenticated && updateRequired) {
    return (
      <Result
        status="warning"
        title="Cần cập nhật ứng dụng"
        subTitle={`Phiên bản ${APP_VERSION.display} không còn được hỗ trợ. Hãy tải bản mới để tiếp tục.`}
      />
    );
  }

  // Login xong nhưng fetchMe chưa xong -> spinner thay vì vẽ layout thiếu quyền.
  if (user && authzKey && authzReadyFor !== authzKey) {
    return <FullScreenLoading />;
  }

  if (user && authzFailure?.identityKey === authzKey && authzFailure.code === undefined) {
    return (
      <div className="p-4">
        <Alert
          type="error"
          showIcon
          title={authzFailure.message}
          action={
            <Button onClick={() => setAuthzAttempt((attempt) => attempt + 1)}>
              {i18n.t('error_refresh_button', 'Làm mới')}
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <AppRoutes
      user={user}
      onLogout={handleLogout}
      authorizationError={authzFailure?.identityKey === authzKey ? authzFailure.code : undefined}
      forbiddenRecovery={forbiddenRecovery?.identityKey === authzKey ? forbiddenRecovery : undefined}
      themeMode={themeMode}
      setThemeMode={setThemeMode}
      layout={layout}
      setLayout={setLayout}
      setLanguage={setLanguage}
    />
  );
}
