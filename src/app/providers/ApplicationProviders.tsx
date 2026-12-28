import { resetSessionCaches, TOKEN_STORAGE_KEY } from '@/utils/authStorage';
import { useCallback, useEffect, useState } from 'react';
import { ConfigProvider, theme, Grid, App as AntdApp } from 'antd';
import viVN from 'antd/locale/vi_VN';
import enUS from 'antd/locale/en_US';
import { AuthProvider } from 'react-oidc-context';
import { oidcConfig } from '@/utils/oidcConfig';
import i18n from '@/i18n/index';
import { GooeyToaster, goeyToasterConfig, message } from '@/components/feedback/toastMessage';
import { AppUpdateNotifier } from '@/components/feedback/AppUpdateNotifier';
import { NetworkStatusNotifier } from '@/components/feedback/NetworkStatusNotifier';
import { accessControlService } from '@/services/accessControlService';
import { appConfigService } from '@/services/appConfigService';
import type { AppPreferencesRequest } from '@/types/appConfigContracts';
import { AuthenticatedApplication } from '@/app/providers/AuthenticatedApplication';
import { AppErrorBoundary } from '@/app/guards/AppErrorBoundary';
import { normalizeReturnPath, AUTH_RETURN_URL_KEY, REDIRECT_LOCK_KEY } from '@/utils/session';

export function ApplicationProviders() {
  const compact = Grid.useBreakpoint().lg === false;
  const [language, setLanguage] = useState<'vi' | 'en'>('vi');
  const [themeMode, setThemeMode] = useState<'light' | 'dark' | 'system'>('system');
  const [layout, setLayout] = useState<'sidebar' | 'top'>('sidebar');
  const [systemDark, setSystemDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches);
  const applyPreferences = useCallback((value: AppPreferencesRequest) => {
    setThemeMode(value.themeMode);
    setLayout(value.layout);
    setLanguage(value.language);
    if (i18n.resolvedLanguage !== value.language)
      void i18n.changeLanguage(value.language).catch((error) => {
        console.warn('applyPreferences: Không đổi được ngôn ngữ ứng dụng.', error);
      });
  }, []);

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const sync = () => setSystemDark(media.matches);
    media.addEventListener('change', sync);
    sync();
    return () => media.removeEventListener('change', sync);
  }, []);

  const updatePreferences = (patch: Partial<AppPreferencesRequest>) => {
    const next: AppPreferencesRequest = {
      themeMode: patch.themeMode ?? themeMode,
      layout: patch.layout ?? layout,
      language: patch.language ?? (i18n.language.startsWith('en') ? 'en' : 'vi'),
    };
    setThemeMode(next.themeMode);
    setLayout(next.layout);
    if (patch.language) {
      setLanguage(next.language);
      void i18n.changeLanguage(next.language).catch((error) => {
        console.warn('updatePreferences: Không đổi được ngôn ngữ ứng dụng.', error);
      });
    }
    void appConfigService.savePreferences(next).catch((error) => {
      const cached = appConfigService.getCached();
      if (cached)
        applyPreferences({ themeMode: cached.themeMode, layout: cached.layout, language: cached.defaultLanguage });
      console.warn('updatePreferences: Không lưu được giao diện người dùng.', error);
      message.error(i18n.t('appearance_save_failed'));
    });
  };

  const isDark = themeMode === 'dark' || (themeMode === 'system' && systemDark);

  useEffect(() => {
    if (isDark) {
      document.body.classList.add('dark-theme');
    } else {
      document.body.classList.remove('dark-theme');
    }
  }, [themeMode, isDark]);

  // Trang public /vat chạy entry riêng (vat.html + src/vat-invoice-portal/main.tsx),
  // không đi qua cây App này nữa.
  const onSigninCallback = () => {
    resetSessionCaches();
    appConfigService.clear();
    accessControlService.clearPermissionList();
    accessControlService.clearConfigCache();
    const returnPath = normalizeReturnPath(sessionStorage.getItem(AUTH_RETURN_URL_KEY));
    sessionStorage.removeItem(REDIRECT_LOCK_KEY);
    sessionStorage.removeItem(AUTH_RETURN_URL_KEY);
    window.history.replaceState({}, document.title, returnPath);
  };

  const onSignoutCallback = () => {
    resetSessionCaches();
    appConfigService.clear();
    accessControlService.clearConfigCache();
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    accessControlService.clearPermissionList();
    sessionStorage.removeItem(REDIRECT_LOCK_KEY);
    const returnPath = normalizeReturnPath(sessionStorage.getItem(AUTH_RETURN_URL_KEY));
    window.history.replaceState({}, document.title, `/login?returnUrl=${encodeURIComponent(returnPath)}`);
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
        return typeof postLogoutRedirectUri === 'string' && window.location.href.startsWith(postLogoutRedirectUri);
      }}
      onSignoutCallback={onSignoutCallback}
    >
      <ConfigProvider
        datePicker={{ styles: compact ? { popup: { root: {
          position: 'fixed', top: 'max(8px, env(safe-area-inset-top))', left: 8, bottom: 'auto',
        } } } : undefined }}
        locale={language === 'en' ? enUS : viVN}
        theme={{
          algorithm: isDark ? theme.darkAlgorithm : theme.defaultAlgorithm,
          token: {
            colorPrimary: '#1677ff',
            borderRadius: 6,
          },
          components: {
            Result: { colorTextDescription: isDark ? '#b8c8dd' : 'rgba(0, 0, 0, 0.75)' },
          },
        }}
      >
        <AntdApp>
          <AppErrorBoundary>
            <AuthenticatedApplication
              themeMode={themeMode}
              setThemeMode={(value: AppPreferencesRequest['themeMode']) => updatePreferences({ themeMode: value })}
              layout={layout}
              setLayout={(value: AppPreferencesRequest['layout']) => updatePreferences({ layout: value })}
              setLanguage={(value: AppPreferencesRequest['language']) => updatePreferences({ language: value })}
              applyPreferences={applyPreferences}
            />
          </AppErrorBoundary>
          <AppUpdateNotifier />
          <NetworkStatusNotifier />
          <GooeyToaster {...goeyToasterConfig} />
        </AntdApp>
      </ConfigProvider>
    </AuthProvider>
  );
}
