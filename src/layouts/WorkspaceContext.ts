import { createContext, useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { TenantBranch } from '@/services/siteService';
import type { UserSession } from '@/utils/session';

interface Workspace {
  user: UserSession;
  branch?: TenantBranch;
  select: (maSite: string) => void;
}

interface WorkspaceCache {
  user: Pick<UserSession, 'sub' | 'name' | 'email'>;
  site: TenantBranch;
  workspace?: Pick<TenantBranch, 'maSite' | 'maNhomSite'>;
}

export const WorkspaceContext = createContext<Workspace | null>(null);

export function useWorkspaceSelection(user: UserSession, branches: TenantBranch[]): Workspace {
  const location = useLocation();
  const navigate = useNavigate();
  const cacheKey = user.sub ? `workspace:${user.sub}` : undefined;
  const [selection, setSelection] = useState<{ sub: string | undefined; maSite: string }>();

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (!params.has('workspace')) return;
    params.delete('workspace');
    const search = params.toString();
    void navigate({ pathname: location.pathname, search: search ? `?${search}` : '', hash: location.hash }, { replace: true });
  }, [location.hash, location.pathname, location.search, navigate]);

  useEffect(() => {
    if (!branches.length) return;
    let cached: WorkspaceCache | null = null;
    try {
      cached = cacheKey ? JSON.parse(localStorage.getItem(cacheKey) || 'null') as WorkspaceCache | null : null;
    } catch { /* Storage may be unavailable. */ }

    const savedSite = cached?.site ?? cached?.workspace;
    const savedBranch = cached?.user?.sub === user.sub && savedSite?.maSite
      ? branches.find(item => item.maSite === savedSite.maSite &&
          (item.maNhomSite ?? null) === (savedSite.maNhomSite ?? null))
      : undefined;

    setSelection(current => {
      const currentBranch = current?.sub === user.sub
        ? branches.find(item => item.maSite === current.maSite)
        : undefined;
      const maSite = currentBranch?.maSite ?? savedBranch?.maSite ?? (branches.length === 1 ? branches[0].maSite : undefined);
      return maSite ? { sub: user.sub, maSite } : undefined;
    });
  }, [branches, cacheKey, user.sub]);

  const select = useCallback((maSite: string) => {
    const branch = branches.find(item => item.maSite === maSite);
    if (!branch) return;
    setSelection({ sub: user.sub, maSite: branch.maSite });
    if (!cacheKey) return;
    const cache: WorkspaceCache = {
      user: { sub: user.sub, name: user.name, email: user.email },
      site: branch,
    };
    try {
      localStorage.setItem(cacheKey, JSON.stringify(cache));
    } catch { /* Storage may be unavailable. */ }
  }, [branches, cacheKey, user.email, user.name, user.sub]);

  const branch = selection?.sub === user.sub
    ? branches.find(item => item.maSite === selection.maSite)
    : undefined;
  return useMemo(() => ({ user, branch, select }), [user, branch, select]);
}
