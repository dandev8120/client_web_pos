import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { closeWorkspaceTab, readWorkspaceTabs, saveWorkspaceTabs, updateWorkspaceTab, workspaceTab } from '@/utils/workspaceTabs';
import type { WorkspaceTabsState } from '@/types/workspaceTabs';

export function useWorkspaceTabs(owner: string, canOpen: (pathname: string) => boolean) {
  const location = useLocation();
  const navigate = useNavigate();
  const href = `${location.pathname}${location.search}${location.hash}`;
  const [state, setState] = useState<WorkspaceTabsState>(() => {
    const cached = readWorkspaceTabs(owner);
    return href === '/' && cached?.tabs.length ? cached : updateWorkspaceTab(cached ?? { tabs: [], activeKey: '/' }, href);
  });
  const initialized = useRef(false);
  const visited = useRef(new Set<string>());
  const current = workspaceTab(href);

  useEffect(() => {
    if (!initialized.current) {
      initialized.current = true;
      const restored = state.tabs.find(tab => tab.key === state.activeKey);
      if (href === '/' && restored && restored.href !== '/' && canOpen(new URL(restored.href, 'https://portal.invalid').pathname)) {
        void navigate(restored.href, { replace: true });
        return;
      }
    }
    setState(previous => {
      const tabs = previous.tabs.filter(tab => canOpen(new URL(tab.href, 'https://portal.invalid').pathname));
      const cleaned = tabs.length === previous.tabs.length ? previous : { ...previous, tabs };
      return current && canOpen(location.pathname) ? updateWorkspaceTab(cleaned, href) : cleaned;
    });
  }, [href, canOpen, navigate]);

  useEffect(() => { if (current) visited.current.add(current.key); }, [current?.key]);
  useEffect(() => { saveWorkspaceTabs(owner, state); }, [owner, state]);

  const closeTab = (key: string) => {
    const closed = closeWorkspaceTab(state, key);
    const next = closed.tabs.length ? closed : updateWorkspaceTab(closed, '/');
    setState(next);
    if (key === current?.key) void navigate(next.tabs.find(tab => tab.key === next.activeKey)?.href ?? '/', { replace: true });
  };
  const tabs = state.tabs.filter(tab => canOpen(new URL(tab.href, 'https://portal.invalid').pathname));
  return {
    tabs, href, activeKey: current?.key,
    visited: visited.current,
    closeTab,
    selectTab: (key: string) => {
      const tab = tabs.find(item => item.key === key);
      if (tab) void navigate(tab.href);
    },
  };
}
