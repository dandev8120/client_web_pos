import { Activity, Suspense, type ReactNode } from 'react';
import { Tabs, Typography } from 'antd';
import { useWorkspaceTabs } from '@/hooks/useWorkspaceTabs';
import ErrorBoundary from './ErrorBoundary';
import { workspaceTab } from '@/utils/workspaceTabs';

interface WorkspaceTabsProps {
  owner: string;
  canOpen: (pathname: string) => boolean;
  getTitle: (href: string) => string;
  renderPage: (href: string) => ReactNode;
  fallback: ReactNode;
}

export function WorkspaceTabs({ owner, canOpen, getTitle, renderPage, fallback }: Readonly<WorkspaceTabsProps>) {
  const workspace = useWorkspaceTabs(owner, canOpen);
  return <>
    {workspace.tabs.length > 0 && <Tabs type="editable-card" hideAdd size="small" activeKey={workspace.activeKey ?? ''}
      onChange={workspace.selectTab} onEdit={(key, action) => { if (action === 'remove' && typeof key === 'string') workspace.closeTab(key); }}
      items={workspace.tabs.map(tab => ({ key: tab.key, closable: true,
        label: <Typography.Text ellipsis style={{ maxWidth: 240 }} title={getTitle(tab.href)}>{getTitle(tab.href)}</Typography.Text>,
      }))} />}
    {workspace.tabs.map(tab => (tab.key === workspace.activeKey || workspace.visited.has(tab.key)) &&
      <Activity key={tab.key} mode={tab.key === workspace.activeKey ? 'visible' : 'hidden'}>
        <div data-workspace-page={tab.key} style={{ minWidth: 0 }}>
          <ErrorBoundary><Suspense fallback={fallback}>{renderPage(tab.key === workspace.activeKey ? workspace.href : tab.href)}</Suspense></ErrorBoundary>
        </div>
      </Activity>)}
    {!workspaceTab(workspace.href) && <ErrorBoundary key={workspace.href}><Suspense fallback={fallback}>{renderPage(workspace.href)}</Suspense></ErrorBoundary>}
  </>;
}
