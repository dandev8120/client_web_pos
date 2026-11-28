import { extractOidcUser } from '@/shared/auth/oidcConfig';


export const REDIRECT_LOCK_KEY = '@@WEB_POS_OIDC_REDIRECTING';

export const AUTH_RETURN_URL_KEY = '@@WEB_POS_AUTH_RETURN_URL';

export const SSO_RELOGIN_FLAG = '@@WEB_POS_SSO_RELOGIN';

export interface UserSession {
  name: string;
  email?: string;
  /** Định danh ổn định (OIDC sub) — key cho grants riêng theo user. */
  sub?: string;
  role?: string;
  roles?: string[];
  isExpired?: boolean;
}

export function buildUserSession(authUser: ReturnType<typeof extractOidcUser>): UserSession | null {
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

export function getReturnPathFromLocation(location: { pathname: string; search: string; hash: string }) {
  return `${location.pathname}${location.search}${location.hash}`;
}

export function normalizeReturnPath(value: string | null | undefined) {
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

export function isOidcCallbackPath() {
  if (typeof window === 'undefined') return false;
  const p = window.location.pathname.toLowerCase();
  return p.startsWith('/signin-oidc') || p.startsWith('/signin-silent') || p.startsWith('/signout-callback-oidc');
}
