import { REDIRECT_LOCK_KEY, AUTH_RETURN_URL_KEY, normalizeReturnPath } from '@/utils/session';
import React, { useEffect, useRef, useCallback } from 'react';
import { Spin } from 'antd';
import { useAuth } from 'react-oidc-context';
import { useSearchParams } from 'react-router-dom';
import { message } from '@/components/feedback/toastMessage';
import { useTranslation } from 'react-i18next';

export const LoginPage: React.FC = () => {
  const auth = useAuth();
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const redirectStartedRef = useRef(false);

  const canRedirect = !auth.isAuthenticated && !auth.isLoading && !auth.activeNavigator;

  const signin = useCallback(async () => {
    if (redirectStartedRef.current) return;

    const returnPath = normalizeReturnPath(searchParams.get('returnUrl') || sessionStorage.getItem(AUTH_RETURN_URL_KEY));

    redirectStartedRef.current = true;
    sessionStorage.setItem(REDIRECT_LOCK_KEY, '1');
    sessionStorage.setItem(AUTH_RETURN_URL_KEY, returnPath);

    try {
      await auth.signinRedirect();
    } catch (err) {
      console.error('OIDC redirect error:', err);
      redirectStartedRef.current = false;
      sessionStorage.removeItem(REDIRECT_LOCK_KEY);
      // goey-toast: báo lỗi + vẫn tự điều hướng, không bắt bấm nút
      message.error(t('login_sso_redirect_failed'));
    }
  }, [auth, searchParams, t]);

  useEffect(() => {
    if (!canRedirect) return;

    // Xóa khóa redirect lỗi thời rồi TỰ ĐIỀU HƯỚNG, không hiện nút để bấm.
    sessionStorage.removeItem(REDIRECT_LOCK_KEY);

    const timer = window.setTimeout(() => {
      void signin();
    }, 300);

    return () => window.clearTimeout(timer);
  }, [canRedirect, signin]);

  useEffect(() => {
    if (!auth.error) return;
    sessionStorage.removeItem(REDIRECT_LOCK_KEY);
    redirectStartedRef.current = false;
    // goey-toast thông báo lỗi; không bắt bấm thủ công
    message.error(auth.error?.message || t('login_sso_failed'));
  }, [auth.error, t]);

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="mx-auto flex max-w-xl flex-col items-center gap-3 text-center">
        <Spin size="small" />
        <span className="text-sm font-medium text-slate-700">{t('login_sso_redirecting')}</span>
      </div>
    </div>
  );
};

export default LoginPage;
