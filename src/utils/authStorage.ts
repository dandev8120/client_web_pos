import { STORAGE_KEYS } from '@/constants/storageKeys';

export const TOKEN_STORAGE_KEY = STORAGE_KEYS.AUTH_TOKEN;

export function getAccessTokenSid(token?: string): string {
  try {
    const payload = token?.split('.')[1];
    if (!payload) return '';
    const claims = JSON.parse(atob(payload.replaceAll('-', '+').replaceAll('_', '/')));
    return typeof claims.sid === 'string' ? claims.sid : '';
  } catch {
    return '';
  }
}

export const SESSION_CACHE_RESET_EVENT = 'session-cache-reset';
export interface SessionCacheResetDetail {
  preserveReferences: boolean;
}
let sessionCacheEpoch = 0;
let activeSessionKey: string | null = null;
export const getSessionCacheEpoch = () => sessionCacheEpoch;

/** Only server-derived session data; never delete audit outbox, OIDC state or printer settings. */
export function resetSessionCaches(preserveReferences = false): void {
  activeSessionKey = null;
  sessionCacheEpoch++;
  const keys = [
    STORAGE_KEYS.APP_CONFIG,
    STORAGE_KEYS.FUNCTION,
    'appPreferences',
    ...(!preserveReferences ? [
      STORAGE_KEYS.TENANT_BRANCHES, STORAGE_KEYS.STOCK_MAHH_BC, STORAGE_KEYS.STOCK_MAKHO,
      STORAGE_KEYS.VALUES_VUVIEC, STORAGE_KEYS.VALUES_LHKD, STORAGE_KEYS.VALUES_NHANVIEN,
      'STOCK_MAHH_BC',
    ] : []),
  ];
  try {
    for (const key of Object.keys(localStorage)) {
      if (
        (keys as readonly string[]).includes(key) ||
        key === STORAGE_KEYS.USER_PERMISSION_LIST ||
        key.startsWith(`${STORAGE_KEYS.USER_PERMISSION_LIST}:`) ||
        key.startsWith('USER_PERMISSION_LIST') ||
        key.startsWith('bitis.app-config.v1:')
      )
        localStorage.removeItem(key);
    }
  } catch {
    /* Storage can be unavailable. */
  }
  window.dispatchEvent(new CustomEvent<SessionCacheResetDetail>(SESSION_CACHE_RESET_EVENT, { detail: { preserveReferences } }));
}

export function beginSessionCache(key: string): boolean {
  if (activeSessionKey === key) return false;
  const restoringSession = activeSessionKey === null;
  resetSessionCaches(restoringSession);
  activeSessionKey = key;
  return true;
}
