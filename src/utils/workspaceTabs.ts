import { STORAGE_KEYS } from '@/constants/storageKeys';
import type { WorkspaceTab, WorkspaceTabsState } from '@/types/workspaceTabs';

export function workspaceTab(href: unknown): WorkspaceTab | null {
  if (typeof href !== 'string' || !href.startsWith('/') || href.startsWith('//') || href.includes('\\')) return null;
  const url = new URL(href, 'https://portal.invalid');
  if (url.origin !== 'https://portal.invalid' || /^\/(?:error|login|signin[^/]*|signout[^/]*|maintenance|upgrading|api|oidc-proxy|vat)(?:\/|$)/.test(url.pathname)) return null;
  const pathname = url.pathname.replace(/\/+$/, '') || '/';
  if (pathname === '/' || pathname === '/home' || pathname === '/dashboard') return null;
  return { key: pathname, href: `${url.pathname}${url.search}${url.hash}` };
}

export function updateWorkspaceTab(state: WorkspaceTabsState, href: string): WorkspaceTabsState {
  const tab = workspaceTab(href);
  if (!tab) return state;
  const existing = state.tabs.find(item => item.key === tab.key);
  if (state.activeKey === tab.key && existing?.href === tab.href) return state;
  return { activeKey: tab.key, tabs: existing ? state.tabs.map(item => item.key === tab.key ? tab : item) : [...state.tabs, tab] };
}

export function closeWorkspaceTab(state: WorkspaceTabsState, key: string): WorkspaceTabsState {
  const index = state.tabs.findIndex(tab => tab.key === key);
  if (index < 0) return state;
  const tabs = state.tabs.filter(tab => tab.key !== key);
  return { tabs, activeKey: state.activeKey === key ? (tabs[Math.min(index, tabs.length - 1)]?.key ?? '/') : state.activeKey };
}

export function readWorkspaceTabs(owner: string): WorkspaceTabsState | null {
  if (!owner) return null;
  try {
    const cached: unknown = JSON.parse(localStorage.getItem(STORAGE_KEYS.WORKSPACE_TABS) || 'null');
    if (!cached || typeof cached !== 'object' || !('owner' in cached) || cached.owner !== owner
      || !('tabs' in cached) || !Array.isArray(cached.tabs)) return null;
    const tabs: WorkspaceTab[] = [];
    for (const item of cached.tabs) {
      const tab = workspaceTab(item && typeof item === 'object' && 'href' in item ? item.href : undefined);
      if (tab && !tabs.some(existing => existing.key === tab.key)) tabs.push(tab);
    }
    const activeKey = 'activeKey' in cached && typeof cached.activeKey === 'string' && tabs.some(tab => tab.key === cached.activeKey)
      ? cached.activeKey : (tabs[0]?.key ?? '/');
    return { tabs, activeKey };
  } catch (error) {
    console.warn('readWorkspaceTabs: Không đọc được danh sách tab.', error);
    return null;
  }
}

export function saveWorkspaceTabs(owner: string, state: WorkspaceTabsState): void {
  if (!owner) return;
  try { localStorage.setItem(STORAGE_KEYS.WORKSPACE_TABS, JSON.stringify({ owner, ...state })); }
  catch (error) { console.warn('saveWorkspaceTabs: Không lưu được danh sách tab.', error); }
}

export function clearWorkspaceTabs(): void {
  try { localStorage.removeItem(STORAGE_KEYS.WORKSPACE_TABS); }
  catch (error) { console.warn('clearWorkspaceTabs: Không xóa được danh sách tab.', error); }
}
