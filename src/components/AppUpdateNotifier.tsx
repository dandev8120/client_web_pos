import { useEffect, useRef, useState } from 'react';
import { Modal, Spin } from 'antd';
import { useTranslation } from 'react-i18next';
import { useRegisterSW } from 'virtual:pwa-register/react';

export function AppUpdateNotifier() {
  const { i18n } = useTranslation();
  const english = i18n.resolvedLanguage?.startsWith('en');
  const [updating, setUpdating] = useState(false);
  const registrationRef = useRef<ServiceWorkerRegistration | undefined>(undefined);
  const checkingRef = useRef(false);
  const reloadingRef = useRef(false);

  const reload = () => {
    if (reloadingRef.current) return;
    reloadingRef.current = true;
    setUpdating(true);
    // Cho React hiển thị thông báo trước khi tải trang mới, không chờ người dùng xác nhận.
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => window.location.reload());
    });
  };

  useRegisterSW({
    immediate: true,
    onRegisteredSW(_url, registration) { registrationRef.current = registration; },
    onNeedReload: reload,
    onRegisterError(error) { console.warn('AppUpdateNotifier: Không đăng ký được service worker.', error); },
  });

  useEffect(() => {
    if (!import.meta.env.PROD) return;
    const checkForUpdate = async () => {
      const registration = registrationRef.current;
      if (!registration || checkingRef.current || !navigator.onLine || document.visibilityState === 'hidden' || reloadingRef.current) return;
      checkingRef.current = true;
      try {
        await registration.update();
      } catch (error) {
        console.warn('checkForUpdate: Chưa kiểm tra được bản web mới; sẽ thử lại khi trở lại tab hoặc có mạng.', error);
      } finally { checkingRef.current = false; }
    };
    const check = () => { void checkForUpdate(); };
    window.addEventListener('online', check);
    window.addEventListener('focus', check);
    window.addEventListener('pageshow', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.removeEventListener('online', check);
      window.removeEventListener('focus', check);
      window.removeEventListener('pageshow', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);

  return <Modal open={updating} title={english ? 'Updating application' : 'Đang cập nhật ứng dụng'} footer={null} closable={false} mask={{ closable: false }} keyboard={false}>
    <Spin size="small" /> {english ? 'A new version is available. The page will reload automatically.' : 'Đã có phiên bản mới. Trang sẽ tự động tải lại.'}
  </Modal>;
}
