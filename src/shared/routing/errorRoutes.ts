export interface ForbiddenRecovery {
  identityKey: string;
  attemptedUrls: Set<string>;
}

export type ErrorCode = 401 | 403 | 404 | 500 | 503;

const BLOCKED_PREFIXES = [
  '/login',
  '/signin',
  '/signout',
  '/error',
  '/401',
  '/403',
  '/404',
  '/500',
  '/503',
];

export function isSafeReturnUrl(raw: string): boolean {
  if (!raw.startsWith('/') || raw.startsWith('//') || /[\\\u0000-\u001f]/.test(raw)) return false;
  const lower = new URL(raw, 'https://portal.invalid').pathname.toLowerCase();
  return !BLOCKED_PREFIXES.some(p => lower === p || lower.startsWith(`${p}/`) || lower.startsWith(`${p}?`));
}

export function currentReturnUrl(): string {
  if (typeof window === 'undefined') return '/';
  return `${window.location.pathname}${window.location.search}${window.location.hash}`;
}

export function errorPath(code: ErrorCode, returnUrl?: string): string {
  const raw = (returnUrl ?? currentReturnUrl()).trim();
  let target = isSafeReturnUrl(raw) ? raw : '/';
  if (/^\/error\/(401|403|404|500|503)(?:[?#]|$)/.test(raw)) {
    const nested = new URL(raw, 'https://portal.invalid').searchParams.get('returnUrl') || '';
    if (isSafeReturnUrl(nested)) target = nested;
  }
  return `/error/${code}?returnUrl=${encodeURIComponent(target)}`;
}
