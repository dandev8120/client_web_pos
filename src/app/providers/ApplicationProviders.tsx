import { resetSessionCaches, TOKEN_STORAGE_KEY } from '@/shared/auth/authStorage';
import { useCallback, useEffect, useState } from 'react';
import { ConfigProvider, theme, App as AntdApp } from 'antd';
import viVN from 'antd/locale/vi_VN';
import enUS from 'antd/locale/en_US';
import { AuthProvider } from 'react-oidc-context';
import { oidcConfig } from '@/shared/auth/oidcConfig';
import i18n from '@/shared/i18n/index';
import { GooeyToaster, goeyToasterConfig, message } from '@/shared/notifications/toastMessage';
import { AppUpdateNotifier } from '../notifications/AppUpdateNotifier';
import { NetworkStatusNotifier } from '../notifications/NetworkStatusNotifier';
import { accessControlService } from '@/modules/access-control/infrastructure/accessControlService';
import { appConfigService } from '@/modules/app-config/infrastructure/appConfigService';
import type { AppPreferencesDto } from '@/modules/app-config/domain/appConfigContracts';
import { AuthenticatedApplication } from '../bootstrap/AuthenticatedApplication';
import { AppErrorBoundary } from '../errors/AppErrorBoundary';
import { normalizeReturnPath, AUTH_RETURN_URL_KEY, REDIRECT_LOCK_KEY } from '@/shared/auth/session';

export function ApplicationProviders() {
  const [language, setLanguage] = useState<'vi' | 'en'>('vi');
  const [themeMode, setThemeMode] = useState<'light' | 'dark' | 'system'>('system');
  const [layout, setLayout] = useState<'sidebar' | 'top'>('sidebar');
  const [systemDark, setSystemDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches);
  const applyPreferences = useCallback((value: AppPreferencesDto) => {
    setThemeMode(value.themeMode);
    setLayout(value.layout);
    setLanguage(value.language);
    if (i18n.resolvedLanguage !== value.language) void i18n.changeLanguage(value.language).catch(error => {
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


  const updatePreferences = (patch: Partial<AppPreferencesDto>) => {
    const next: AppPreferencesDto = {
      themeMode: patch.themeMode ?? themeMode,
      layout: patch.layout ?? layout,
      language: patch.language ?? (i18n.language.startsWith('en') ? 'en' : 'vi'),
    };
    setThemeMode(next.themeMode);
    setLayout(next.layout);
    if (patch.language) {
      setLanguage(next.language);
      void i18n.changeLanguage(next.language).catch(error => {
        console.warn('updatePreferences: Không đổi được ngôn ngữ ứng dụng.', error);
      });
    }
    void appConfigService.savePreferences(next).catch((error) => {
      const cached = appConfigService.getCached();
      if (cached) applyPreferences({ themeMode: cached.themeMode, layout: cached.layout, language: cached.defaultLanguage });
      console.warn('updatePreferences: Không lưu được giao diện người dùng.', error);
      message.error(i18n.t('appearance_save_failed'));
    });
  };

  const isDark =
    themeMode === 'dark' ||
    (themeMode === 'system' && systemDark);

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
        locale={language === 'en' ? enUS : viVN}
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
            <AuthenticatedApplication
              themeMode={themeMode}
              setThemeMode={(value: AppPreferencesDto['themeMode']) => updatePreferences({ themeMode: value })}
              layout={layout}
              setLayout={(value: AppPreferencesDto['layout']) => updatePreferences({ layout: value })}
              setLanguage={(value: AppPreferencesDto['language']) => updatePreferences({ language: value })}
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
