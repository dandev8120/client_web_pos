export interface ForbiddenRecovery {
  identityKey: string;
  attemptedUrls: Set<string>;
}

export type ErrorCode = 401 | 403 | 404 | 500 | 503;

/** Only a blocking page/bootstrap failure chooses an error route; action errors stay with their caller. */
export function errorPageCode(status: number): ErrorCode | undefined {
  switch (status) {
    case 401:
    case 403:
    case 404:
    case 500:
    case 503:
      return status;
    default:
      return status === 0 || status >= 500 ? 500 : undefined;
  }
}

const BLOCKED_PREFIXES = ['/login', '/signin', '/signin-oidc', '/signin-silent-oidc', '/signout', '/signout-callback-oidc', '/error', '/401', '/403', '/404', '/500', '/503'];

export function isSafeReturnUrl(raw: string): boolean {
  if (!raw.startsWith('/') || raw.startsWith('//') || /[\\\u0000-\u001f]/.test(raw)) return false;
  const lower = new URL(raw, 'https://portal.invalid').pathname.toLowerCase();
  return !BLOCKED_PREFIXES.some((p) => lower === p || lower.startsWith(`${p}/`) || lower.startsWith(`${p}?`));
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
