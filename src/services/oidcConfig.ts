import { trimTrailingSlashes } from '../utils/text';
import type { AuthProviderProps } from 'react-oidc-context';
import { WebStorageStateStore, type User } from 'oidc-client-ts';

const configuredAuthority = import.meta.env.VITE_OIDC_AUTHORITY?.trim();
export const oidcAuthority = configuredAuthority && trimTrailingSlashes(configuredAuthority);
if (!oidcAuthority) throw new Error('VITE_OIDC_AUTHORITY must be configured.');
const clientId = import.meta.env.VITE_OIDC_CLIENT_ID || "sso_portal_v2_web_client_client_id_prod";
// Refresh-token flow: xin offline_access để IdP cấp refresh_token.
// oidc-client-ts tự dùng refresh_token qua XHR (token_endpoint qua
// /oidc-proxy) thay vì iframe prompt=none -> không phụ thuộc cookie
// third-party, IdP hết session vẫn renew được tới khi refresh hết hạn.
// Yêu cầu: client bật offline_access trên IdP, nếu không authorize sẽ lỗi.
const baseScope = import.meta.env.VITE_OIDC_SCOPE || "openid email profile roles";
const scope = baseScope.split(/\s+/).filter(Boolean).includes('offline_access')
  ? baseScope
  : `${baseScope} offline_access`;
const responseType = import.meta.env.VITE_OIDC_RESPONSE_TYPE || "code";
const callbackPath = import.meta.env.VITE_OIDC_CALLBACK_PATH || "/signin-oidc";
const signoutCallbackPath = import.meta.env.VITE_OIDC_SIGNOUT_CALLBACK_PATH || "/signout-callback-oidc";
const silentCallbackPath = "/signin-silent-oidc";

// Dynamic origin calculation for smooth execution in both localhost:44374 and Cloud environment
const getOrigin = () => {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return import.meta.env.VITE_APP_ORIGIN;
};

/**
 * Env đang hardcode https://localhost:44374/... ở mọi môi trường.
 * Nếu origin của env khác origin runtime (deploy domain khác) thì dùng
 * dynamic origin để IdP callback khớp — tránh lỗi redirect_uri_mismatch.
 */
function resolveCallbackUri(envValue: unknown, path: string) {
  const fallback = `${getOrigin()}${path}`;
  if (typeof envValue !== 'string' || !envValue) return fallback;
  try {
    if (typeof window !== 'undefined' && window.location?.origin) {
      if (new URL(envValue).origin !== window.location.origin) return fallback;
    }
    return envValue;
  } catch {
    return fallback;
  }
}

function getLocalStore() {
  return typeof window !== 'undefined' ? window.localStorage : undefined;
}

function getSessionStore() {
  return typeof window !== 'undefined' ? window.sessionStorage : undefined;
}

export const oidcConfig: AuthProviderProps = {
  authority: oidcAuthority,
  client_id: clientId,
  redirect_uri: resolveCallbackUri(import.meta.env.VITE_OIDC_REDIRECT_URI, callbackPath),
  post_logout_redirect_uri: resolveCallbackUri(import.meta.env.VITE_OIDC_POST_LOGOUT_REDIRECT_URI, signoutCallbackPath),
  silent_redirect_uri: `${getOrigin()}${silentCallbackPath}`,
  scope,
  response_type: responseType,
  // Tự renew token trong iframe — hết hạn không văng app, không bắt user click lại.
  automaticSilentRenew: true,
  // Báo trước 60s để kịp renew trước khi access_token chết.
  accessTokenExpiringNotificationTimeInSeconds: 60,
  loadUserInfo: true,
  monitorSession: false,
  // oidc.user giữ ở localStorage theo nhu cầu (đa tab + tồn tại sau F5).
  // state login (oidc.state:*) giữ ở sessionStorage theo tab -> tab này state cũ
  // không làm hỏng tab kia, F5 là có state sạch.
  userStore: new WebStorageStateStore({ store: getLocalStore() }),
  stateStore: new WebStorageStateStore({ store: getSessionStore() }),
  metadata: {
    issuer: oidcAuthority,
    authorization_endpoint: `${oidcAuthority}/connect/authorize`,
    token_endpoint: `${getOrigin()}/oidc-proxy/connect/token`,
    userinfo_endpoint: `${getOrigin()}/oidc-proxy/connect/userinfo`,
    end_session_endpoint: `${oidcAuthority}/connect/endsession`,
    jwks_uri: `${getOrigin()}/oidc-proxy/.well-known/openid-configuration/jwks`,
    revocation_endpoint: `${getOrigin()}/oidc-proxy/connect/revocation`,
  }
};

export function extractOidcUser(oidcUser: User | null | undefined) {
  if (!oidcUser || oidcUser.expired) return null;

  const profile = (oidcUser.profile || {}) as Record<string, any>;
  const nameClaim = import.meta.env.VITE_OIDC_NAME_CLAIM || 'name';
  const roleClaim = import.meta.env.VITE_OIDC_ROLE_CLAIM || 'role';

  const name = String(profile[nameClaim] || profile.preferred_username || profile.nickname || profile.email || 'OIDC User');
  const email = String(profile.email || '');
  
  let roles: string[] = [];
  const rawRole = profile[roleClaim] || profile.roles;
  if (Array.isArray(rawRole)) {
    roles = rawRole.map(String);
  } else if (typeof rawRole === 'string') {
    roles = [rawRole];
  } else {
    roles = ['USER'];
  }

  return {
    name,
    email,
    sub: String(profile.sub || ''),
    role: roles[0] || 'USER',
    roles,
    token: oidcUser.access_token,
    isExpired: oidcUser.expired
  };
}
