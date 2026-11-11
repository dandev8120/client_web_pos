import { useEffect, useRef } from 'react';
import { Spin } from 'antd';
import { useAuth } from 'react-oidc-context';
import { useNavigate } from 'react-router-dom';
import { purgeOidcLoginState, recordOidcFailure } from '../services/oidcRecovery';

const REDIRECT_LOCK_KEY = '@@WEB_POS_OIDC_REDIRECTING';
const AUTH_RETURN_URL_KEY = '@@WEB_POS_AUTH_RETURN_URL';
// Provider treo quá lâu không xong callback -> tự thoát lấy state mới.
const CALLBACK_SAFETY_MS = 12_000;
// Lỗi dồn dập -> đỗ lại chậm hơn thay vì redirect dồn vào IdP.
const FRESH_REDIRECT_PARK_MS = 10_000;
// Trần chờ signinRedirect resolve (wrapper lib nuốt lỗi nên luôn resolve;
// quá hạn mà chưa navigate -> fallback /login).
const REDIRECT_SETTLE_MS = 8_000;

function normalizeReturnPath(value: string | null | undefined) {
  if (!value || !value.startsWith('/') || value.startsWith('//')) return '/';
  const lower = value.toLowerCase();
  if (
    lower.startsWith('/login')
    || lower.startsWith('/signin-oidc')
    || lower.startsWith('/signin-silent')
    || lower.startsWith('/signout-callback-oidc')
  ) {
    return '/';
  }
  return value;
}

/**
 * Trang /signin-oidc — FULL TỰ ĐỘNG, không nút bấm.
 * `AuthProvider` tự gọi `userManager.signinCallback()` khi URL có code/state.
 *
 * Case cùng 1 state login nhiều nơi:
 * - Tab gốc (giữ state): callback khớp -> đổi code lấy token -> vào app.
 * - Tab lạ (không giữ state): "No matching state" / code đã dùng rồi ->
 *   purge state hỏng + authorize lại lấy state+challenge mới. Nếu IdP đã có
 *   session thì vòng này liền mạch, user không thao tác gì.
 * Đây chính là việc "load lại để sinh state mới" nhưng app tự làm.
 */
export function SigninCallback() {
  const auth = useAuth();
  const navigate = useNavigate();
  const handedOffRef = useRef(false);
  const timerRef = useRef<number | undefined>(undefined);

  const goLogin = () => {
    if (handedOffRef.current) return;
    handedOffRef.current = true;
    try {
      sessionStorage.removeItem(REDIRECT_LOCK_KEY);
    } catch {
      /* ignore */
    }
    void navigate('/login', { replace: true });
  };

  // Xin state+challenge mới và redirect SSO ngay, khỏi qua /login trung gian.
  const freshAuthorize = () => {
    if (handedOffRef.current || auth.isAuthenticated) return;
    handedOffRef.current = true;

    const cycling = recordOidcFailure();
    purgeOidcLoginState();
    // clearStaleState chỉ dọn state hết hạn của lib, không đụng oidc.user.
    auth.clearStaleState().catch(() => undefined);

    const doRedirect = async () => {
      try {
        await Promise.race([
          auth.signinRedirect(),
          new Promise((resolve) => window.setTimeout(resolve, REDIRECT_SETTLE_MS)),
        ]);
      } catch {
        /* wrapper lib nuốt lỗi -> resolve null, không throw */
      }
      // Còn ở đây nghĩa là chưa navigate được -> về /login để Login retry.
      if (!auth.isAuthenticated) void navigate('/login', { replace: true });
    };

    if (cycling) {
      timerRef.current = window.setTimeout(() => {
        void doRedirect();
      }, FRESH_REDIRECT_PARK_MS);
    } else {
      void doRedirect();
    }
  };

  // Vào thẳng /signin-oidc không có params (F5 / gõ tay) -> về /login auto SSO.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (!params.has('code') && !params.has('error') && !params.has('state')) {
      goLogin();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Success -> về trang đích.
  useEffect(() => {
    if (handedOffRef.current || !auth.isAuthenticated || auth.isLoading) return;
    handedOffRef.current = true;
    const returnPath = normalizeReturnPath(sessionStorage.getItem(AUTH_RETURN_URL_KEY));
    try {
      sessionStorage.removeItem(REDIRECT_LOCK_KEY);
      sessionStorage.removeItem(AUTH_RETURN_URL_KEY);
    } catch {
      /* ignore */
    }
    void navigate(returnPath, { replace: true });
  }, [auth.isAuthenticated, auth.isLoading, navigate]);

  // Lỗi callback (cùng state đã dùng ở nơi khác / code cũ) -> tự lấy state mới.
  useEffect(() => {
    if (handedOffRef.current || !auth.error) return;
    freshAuthorize();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth.error]);

  // Lưới an toàn: provider treo (isLoading mãi) -> tự thoát lấy state mới.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (!handedOffRef.current && !auth.isAuthenticated) freshAuthorize();
    }, CALLBACK_SAFETY_MS);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4 text-slate-700">
      <div className="flex items-center gap-3 text-sm font-medium text-slate-700">
        <Spin size="small" />
        <span>Đang xác thực phiên đăng nhập SSO...</span>
      </div>
    </div>
  );
}

export default SigninCallback;
