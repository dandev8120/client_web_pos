import { createClientId } from '@/shared/lib/clientId';
import { auditPayload, auditHeaders } from '../domain/auditPayload';
import { installDevToolsDetection, installDevToolsShortcutGuard } from '@/shared/security/keyboard';
/**
 * auditLogger — collector (main thread).
 *
 * Nguyên tắc log (đầy đủ nhưng KHÔNG thừa): mỗi log trả lời
 *   AI làm   -> user (từ session/OIDC)
 *   Ở đâu    -> meta (browser/viewport/route/traceId) + path
 *   Thời gian-> timestamp
 *   Làm gì   -> action + element
 *   Gửi/nhận -> request/response (chỉ log API)
 * Trường text/value chỉ dùng cho log UI (nhãn điều khiển + giá trị nhập);
 * log API KHÔNG lặp lại chúng vì request/response đã chứa hết.
 *
 * Flow: append() -> IndexedDB (bền, full body); worker 5s đọc pending để gửi
 * bằng Bearer HTTP, kể cả log còn lại sau reload; các tab dùng chung khóa gửi.
 *
 * Credentials are masked; large/binary bodies remain bounded to keep audit usable.
 */
import { auditService } from './auditService';
import { AuditUser, AuditMeta, AuditRequest, AuditResponse, AuditRawBody, createAuditLog } from '../domain/auditLogContracts';
import { STORAGE_KEY_PREFIXES } from '@/shared/storage/storageKeys';

const AUDIT_PAGE_PREFIX = '/system/audit-logs';
const INTERNAL_AUDIT_API = '/api/audit/';
// KHÔNG audit luồng auth/infra: body token (access_token, id_token...) rất lớn và
// vô nghĩa với nghiệp vụ; chặn cả để tránh vòng lặp khi chính trang audit gọi BE.
const SKIP_FETCH_PATH_PREFIXES = ['/oidc-proxy/', '/connect/', '/.well-known/', '/api/v1/audit-logs'];
const SKIP_ROUTE_PREFIXES = ['/signin-oidc', '/signout-callback', '/signout-oidc'];

// ---------- context builders ----------

const createTraceId = createClientId;

const getBrowserInfo = () => {
  const ua = navigator.userAgent;
  const patterns: Array<[string, RegExp]> = [
    ['Microsoft Edge', /Edg\/([\d.]+)/],
    ['Google Chrome', /Chrome\/([\d.]+)/],
    ['Firefox', /Firefox\/([\d.]+)/],
    ['Safari', /Version\/([\d.]+)/],
  ];
  let matched: { browserName: string; browserVersion: string } | undefined;
  for (const [name, pattern] of patterns) {
    if (name === 'Safari' && !ua.includes('Safari')) continue;
    const match = pattern.exec(ua);
    if (match) {
      matched = { browserName: name, browserVersion: match[1] };
      break;
    }
  }
  return {
    browserName: matched?.browserName || 'Unknown',
    browserVersion: matched?.browserVersion,
    userAgent: ua,
    platform: navigator.platform,
    language: navigator.language,
  };
};

const getAuthUser = (): AuditUser => {
  try {
    // Identity đọc từ store oidc-client; một số IdP đặt username thay cho sub.
    const oidcKey = Object.keys(localStorage).find(k => k.startsWith(STORAGE_KEY_PREFIXES.OIDC_USER));
    const oidc = oidcKey ? JSON.parse(localStorage.getItem(oidcKey) || '{}') : null;
    const profile = oidc?.profile || {};
    return new AuditUser(profile.sub, profile.preferred_username);
  } catch {
    return new AuditUser();
  }
};

const buildMeta = (traceId?: string): AuditMeta => {
  const b = getBrowserInfo();
  return new AuditMeta(
    traceId || createTraceId(),
    undefined, // ip do BE gán khi nhận request; client không có
    undefined,
    b.browserName,
    b.browserVersion,
    b.userAgent,
    b.platform,
    b.language,
    Intl.DateTimeFormat().resolvedOptions().timeZone,
    `${window.innerWidth}x${window.innerHeight}`,
    `${window.screen.width}x${window.screen.height}`,
    undefined,
    document.referrer || undefined,
    window.location.href,
    window.location.origin,
    document.title,
  );
};

// ---------- ghi log ----------

export const logAction = (
  action: string,
  opts: { element?: string; path?: string; text?: string; value?: string; request?: AuditRequest | null; response?: AuditResponse | null; traceId?: string },
): void => {
  if (shouldSkipAudit(opts.path)) return;
  const log = createAuditLog({
    action,
    element: opts.element || 'Element',
    path: opts.path || window.location.pathname,
    text: opts.text,
    value: opts.value,
    user: getAuthUser(),
    meta: buildMeta(opts.traceId),
    request: opts.request ?? null,
    response: opts.response ?? null,
  });
  void auditService.append(log);
};

const captureAxiosEvent = (event: Event) => {
  const data = (event as CustomEvent<any>).detail;
  if (!data || shouldSkipFetchAudit(new URL(data.url, data.baseURL || window.location.origin).toString())) return;
  const url = new URL(data.url, data.baseURL || window.location.origin);
  const request = auditPayload(data.requestBody);
  const response = auditPayload(data.body);
  const method = String(data.method || 'GET').toUpperCase();
  logAction(`API_${method}${data.error ? '_ERROR' : ''}`, {
    element: `HTTP ${data.status || 'ERROR'}`,
    traceId: data.traceId,
    request: new AuditRequest(method, url.toString(), data.requestBody == null ? null : AuditRawBody.from(request.body, request.json, request.truncated), auditHeaders(data.requestHeaders)),
    response: new AuditResponse(data.status || 0, Math.max(0, Math.round(performance.now() - data.startedAt)), data.body == null ? null : AuditRawBody.from(response.body, response.json, response.truncated), data.error, auditHeaders(data.responseHeaders)),
  });
};

// ---------- skip rules ----------

const shouldSkipAudit = (path = window.location.pathname): boolean =>
  path.startsWith(AUDIT_PAGE_PREFIX) || SKIP_ROUTE_PREFIXES.some(p => path.startsWith(p));

const shouldSkipFetchAudit = (url: string): boolean => {
  if (shouldSkipAudit()) return true;
  try {
    const u = new URL(url, window.location.origin);
    return (
      u.pathname.startsWith(INTERNAL_AUDIT_API)
      || SKIP_FETCH_PATH_PREFIXES.some(p => u.pathname.startsWith(p))
    );
  } catch {
    return url.includes(INTERNAL_AUDIT_API) || SKIP_FETCH_PATH_PREFIXES.some(p => url.includes(p));
  }
};

const maskInputValue = (target: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement): string => {
  const inputType = target instanceof HTMLInputElement ? target.type : '';
  const name = target.getAttribute('name') || target.getAttribute('id') || '';
  if (inputType === 'password' || /(password|pass|token|secret)/i.test(name)) return '[MASKED]';
  return String(target.value || '').slice(0, 200);
};

const inputLabel = (el: HTMLElement): string =>
  el.getAttribute('name') || el.getAttribute('placeholder') || el.id || el.getAttribute('aria-label') || 'Input';

// ---------- bootstrap ----------

export const initAuditLogger = () => {
  const removeDevToolsGuard = installDevToolsShortcutGuard(import.meta.env.PROD, (shortcut, blocked) => {
    logAction(shortcut === 'ContextMenu' ? 'UI_CONTEXT_MENU' : 'SECURITY_DEVTOOLS_SHORTCUT', {
      element: shortcut === 'ContextMenu' ? 'ContextMenu' : 'DevTools',
      text: shortcut,
      value: blocked ? 'blocked' : 'allowed',
    });
  });
  const removeDevToolsDetection = import.meta.env.PROD ? installDevToolsDetection(open => {
    logAction(open ? 'SECURITY_DEVTOOLS_OPEN' : 'SECURITY_DEVTOOLS_CLOSE', { element: 'DevTools', text: open ? 'Opened' : 'Closed' });
  }) : () => {};
  window.addEventListener('pos:audit-http', captureAxiosEvent);
  // Nút bấm/links — "làm gì" ở tầng UI.
  const handleClick = (event: MouseEvent) => {
    if (shouldSkipAudit()) return;
    const target = event.target as HTMLElement;
    const btn = target.closest('button');
    const link = target.closest('a');
    if (btn) {
      logAction('UI_CLICK', {

        element: 'Button',
        text: btn.innerText?.trim() || btn.getAttribute('aria-label') || btn.title || 'Icon Button',
      });
    } else if (link) {
      logAction('UI_CLICK', { element: 'Link', text: link.innerText?.trim() || link.getAttribute('href') || 'Link' });
    }
  };

  // Input đổi giá trị (sự kiện change = commit, không spam mỗi keystroke) —
  // tách khỏi click để không ghi trùng 1 thao tác.
  const handleChange = (event: Event) => {
    if (shouldSkipAudit()) return;
    const el = event.target as HTMLElement | null;
    if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement)) return;
    logAction('UI_INPUT', { element: el.tagName.toLowerCase(), text: inputLabel(el), value: maskInputValue(el) });
  };

  // Đổi route (SPA): history API + popstate. react-router dùng pushState/replaceState.
  let lastPath = window.location.pathname;
  const logNavigate = (from: string, to: string) => {
    if (to === from) return;
    lastPath = to;
    if (shouldSkipAudit(to)) return;
    logAction('UI_NAVIGATE', { element: 'Route', path: to, text: `${from} -> ${to}` });
  };
  const patchHistory = (method: 'pushState' | 'replaceState') => {
    const original = history[method].bind(history);
    history[method] = function (this: History, ...args: Parameters<History['pushState']>) {
      const from = lastPath;
      const result = original(...args);
      logNavigate(from, window.location.pathname);
      return result;
    } as History['pushState'];
    return () => {
      history[method] = original;
    };
  };
  const restorePushState = patchHistory('pushState');
  const restoreReplaceState = patchHistory('replaceState');
  const handlePopState = () => logNavigate(lastPath, window.location.pathname);

  document.addEventListener('click', handleClick, true);
  document.addEventListener('change', handleChange, true);
  window.addEventListener('popstate', handlePopState);

  // Detect DevTools by viewport only; devtools-detector's built-in checkers call
  // console.clear() (and inject `debugger`), which destroys local debugging.
  let isDevToolsOpen = false;
  const checkDevTools = () => {
    const threshold = 160;
    const isOpen = window.outerWidth - window.innerWidth > threshold
      || window.outerHeight - window.innerHeight > threshold;
    if (isOpen !== isDevToolsOpen) {
      isDevToolsOpen = isOpen;
      if (isOpen) {
        logAction('SECURITY_DEVTOOLS_OPEN', {
          element: 'DevTools',
          text: 'User opened Developer Tools',
        });
      } else {
        logAction('SECURITY_DEVTOOLS_CLOSE', {
          element: 'DevTools',
          text: 'User closed Developer Tools',
        });
      }
    }
  };

  const devToolsTimer = import.meta.env.PROD ? undefined : window.setInterval(checkDevTools, 1500);
  if (!import.meta.env.PROD) checkDevTools();

  return () => {
    removeDevToolsGuard();
    removeDevToolsDetection();
    if (devToolsTimer !== undefined) window.clearInterval(devToolsTimer);
    document.removeEventListener('click', handleClick, true);
    window.removeEventListener('pos:audit-http', captureAxiosEvent);
    document.removeEventListener('change', handleChange, true);
    window.removeEventListener('popstate', handlePopState);
    restorePushState();
    restoreReplaceState();
  };
};
