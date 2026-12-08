import { useCallback, useEffect, useRef } from 'react';
import { message } from '@/components/feedback/toastMessage';
import { useTranslation } from 'react-i18next';
import { useRegisterSW } from 'virtual:pwa-register/react';

const UPDATE_NOTICE_MS = 3000;

export function AppUpdateNotifier() {
  const { i18n } = useTranslation();
  const languageRef = useRef(i18n.resolvedLanguage);
  languageRef.current = i18n.resolvedLanguage;
  const registrationRef = useRef<ServiceWorkerRegistration | undefined>(undefined);
  const controllerRef = useRef(navigator.serviceWorker?.controller);
  const checkingRef = useRef(false);
  const pendingRef = useRef(false);
  const mountedRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const showUpdate = useCallback(() => {
    pendingRef.current = true;
    if (!mountedRef.current || document.visibilityState === 'hidden' || timerRef.current !== undefined) return;
    const english = languageRef.current?.startsWith('en');
    message.info({
      title: english ? 'Application update' : 'Cập nhật ứng dụng',
      description: english
        ? 'A new version is ready. The page will update shortly.'
        : 'Đã có phiên bản mới. Trang sẽ tự động cập nhật trong giây lát.',
      key: 'app-update',
      duration: UPDATE_NOTICE_MS / 1000 + 1,
    });
    timerRef.current = setTimeout(() => {
      timerRef.current = undefined;
      if (document.visibilityState !== 'hidden') window.location.reload();
    }, UPDATE_NOTICE_MS);
  }, []);

  const checkForUpdate = useCallback(async () => {
    const registration = registrationRef.current;
    if (
      !registration ||
      checkingRef.current ||
      !navigator.onLine ||
      document.visibilityState === 'hidden' ||
      pendingRef.current
    )
      return;
    checkingRef.current = true;
    try {
      await registration.update();
    } catch (error) {
      console.warn(
        'AppUpdateNotifier: Chưa kiểm tra được bản web mới; sẽ thử lại khi trở lại tab hoặc có mạng.',
        error,
      );
    } finally {
      checkingRef.current = false;
    }
  }, []);

  useRegisterSW({
    immediate: true,
    onRegisteredSW(_url, registration) {
      registrationRef.current = registration;
      void checkForUpdate();
    },
    onNeedReload: showUpdate,
    onRegisterError(error) {
      console.warn('AppUpdateNotifier: Không đăng ký được service worker.', error);
    },
  });

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    mountedRef.current = true;
    const resume = () => {
      const current = navigator.serviceWorker.controller;
      if (controllerRef.current && current && controllerRef.current !== current) pendingRef.current = true;
      controllerRef.current = current;
      if (document.visibilityState === 'hidden') {
        clearTimeout(timerRef.current);
        timerRef.current = undefined;
      } else if (pendingRef.current) showUpdate();
      else void checkForUpdate();
    };
    window.addEventListener('online', resume);
    window.addEventListener('focus', resume);
    window.addEventListener('pageshow', resume);
    document.addEventListener('visibilitychange', resume);
    navigator.serviceWorker.addEventListener('controllerchange', resume);
    resume();
    return () => {
      mountedRef.current = false;
      clearTimeout(timerRef.current);
      timerRef.current = undefined;
      window.removeEventListener('online', resume);
      window.removeEventListener('focus', resume);
      window.removeEventListener('pageshow', resume);
      document.removeEventListener('visibilitychange', resume);
      navigator.serviceWorker.removeEventListener('controllerchange', resume);
      message.destroy('app-update');
    };
  }, [checkForUpdate, showUpdate]);

  return null;
}
