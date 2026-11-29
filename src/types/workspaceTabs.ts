export interface WorkspaceTab {
  key: string;
  href: string;
}

export interface WorkspaceTabsState {
  tabs: WorkspaceTab[];
  activeKey: string;
}
