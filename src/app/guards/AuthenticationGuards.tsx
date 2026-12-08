import React, { useEffect } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from 'react-oidc-context';
import { UserManager } from 'oidc-client-ts';
import { oidcConfig } from '@/utils/oidcConfig';
import { purgeOidcLoginState, claimBusyReload } from '@/utils/oidcRecovery';

import { FullScreenLoading } from '@/components/feedback/FullScreenLoading';
import { AUTH_RETURN_URL_KEY, normalizeReturnPath, getReturnPathFromLocation, type UserSession } from '@/utils/session';

export function RequireAuthenticatedLayout({
  user,
  children,
}: Readonly<{
  user: UserSession | null;
  children: React.ReactNode;
}>) {
  const location = useLocation();

  if (!user) {
    const returnPath = normalizeReturnPath(getReturnPathFromLocation(location));
    sessionStorage.setItem(AUTH_RETURN_URL_KEY, returnPath);
    return <Navigate to={`/login?returnUrl=${encodeURIComponent(returnPath)}`} replace />;
  }

  return <>{children}</>;
}

export function SigninSilentCallback() {
  useEffect(() => {
    // Trang iframe cho automaticSilentRenew: oidc-client-ts yêu cầu gọi
    // signinSilentCallback trong chính iframe. AuthContext không expose API này
    // nên dùng UserManager trực tiếp với cùng oidcConfig.
    const manager = new UserManager(oidcConfig as unknown as ConstructorParameters<typeof UserManager>[0]);
    manager.signinSilentCallback().catch(() => {
      // Silent renew fail (IdP chưa allowlist iframe URI / third-party cookie chặn)
      // -> để automaticSilentRenew tự fallback ở lần expiring tiếp theo.
    });
  }, []);
  return null;
}

export const PROVIDER_BUSY_WATCHDOG_MS = 8000;

export function ProviderBusyWatchdog({ auth }: Readonly<{ auth: ReturnType<typeof useAuth> }>) {
  useEffect(() => {
    // URL đang có params callback -> provider xử lý thật, không đụng.
    const params = new URLSearchParams(window.location.search);
    if (params.has('code') || params.has('error')) return;

    const timer = window.setTimeout(() => {
      const err = auth.error as unknown as { source?: unknown; name?: unknown; message?: unknown } | null;
      console.warn('[OIDC] Provider kẹt bận quá lâu ở', window.location.pathname, {
        isLoading: auth.isLoading,
        activeNavigator: auth.activeNavigator,
        error: err
          ? [err.source, err.name, err.message].filter((value): value is string => typeof value === 'string').join(': ')
          : null,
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
