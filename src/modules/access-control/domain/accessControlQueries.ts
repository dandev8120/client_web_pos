import { WILDCARD_GRANT } from '@/shared/authorization/functionCodes';
import type { FunctionNodeDto, RoleResponseDto } from './accessControlContracts';
type FunctionTreeNode = FunctionNodeDto;

export function isOwnerRole(role?: string | Pick<RoleResponseDto, 'grantsAll' | 'functionCodes'>): boolean {
  return typeof role !== 'string' && Boolean(role?.grantsAll || role?.functionCodes?.includes(WILDCARD_GRANT));
}

export function countFunctionsByType(nodes: FunctionTreeNode[]) {
  let modules = 0;
  let menus = 0;
  let actions = 0;
  let total = 0;

  const walk = (items: FunctionTreeNode[]) => {
    items.forEach(node => {
      if (node.status !== 1) return;
      total++;
      if (node.type === 'MODULE') modules++;
      else if (node.type === 'MENU' || node.type === 'PAGE' || node.type === 'ROUTE') menus++;
      else if (node.type === 'ACTION') actions++;
      if (node.children) walk(node.children);
    });
  };

  walk(nodes);
  return { modules, menus, actions, total };
}

export function getActiveTreeKeys(nodes: FunctionTreeNode[]): string[] {
  const keys: string[] = [];
  const walk = (items: FunctionTreeNode[]) => {
    items.forEach(item => {
      if (item.status === 1) {
        keys.push(item.functionCode);
        if (item.children) walk(item.children);
      }
    });
  };
  walk(nodes);
  return keys;
}

export function filterTreeForDisplay(nodes: FunctionTreeNode[], type: string, status: string): FunctionTreeNode[] {
  const wantType = (type || '').trim().toUpperCase();
  const typeActive = !!wantType && wantType !== 'ALL';
  const wantStatus = (status || '').trim().toLowerCase();
  const statusActive = wantStatus === '1' || wantStatus === '0';
  if (!typeActive && !statusActive) return nodes;
  const walk = (items: FunctionTreeNode[]): FunctionTreeNode[] => {
    const out: FunctionTreeNode[] = [];
    for (const n of items) {
      const kids = n.children ? walk(n.children) : [];
      const typeOk = !typeActive || n.type === wantType;
      const statusOk = !statusActive || String(n.status) === wantStatus;
      if ((typeOk && statusOk) || kids.length > 0) {
        out.push({ ...n, children: kids.length > 0 ? kids : n.children });
      }
    }
    return out;
  };
  return walk(nodes);
}
