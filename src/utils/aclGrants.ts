import type { FunctionNodeDto } from '@/types/accessControlContracts';
import { FUNCTION_STATUS, WILDCARD_GRANT } from '@/constants/functionCodes';
import { urlMatchScore } from './aclTreeUtils';

/**
 * Tính grants hiệu lực của user = UNION(quyền theo vai trò, quyền riêng theo user).
 * Cộng dồn (additive): 2 user cùng role vẫn có thể khác nhau nhờ phần riêng.
 * Muốn thu hồi 1 quyền role của 1 user cụ thể → dùng deny-list (chưa làm, BE tính sau).
 */
export function unionCodes(...sets: (string[] | undefined)[]): string[] {
  const out = new Set<string>();
  for (const s of sets)
    for (const c of s || []) {
      const code = String(c || '').trim();
      if (code) out.add(code);
    }
  return Array.from(out);
}

export function deriveCodesFromRoles(roleMap: Record<string, string[]>, userRoles?: string[] | string): string[] {
  let roleCodes: string[];
  if (Array.isArray(userRoles)) {
    roleCodes = userRoles;
  } else if (userRoles) {
    roleCodes = [userRoles];
  } else {
    roleCodes = [];
  }
  const functionCodes = new Set<string>();
  roleCodes.forEach((roleCode) => {
    const grants = roleMap[roleCode] || roleMap[String(roleCode).trim()];
    if (Array.isArray(grants)) grants.forEach((code) => functionCodes.add(code));
  });
  return Array.from(functionCodes);
}

export function hasGrantedCode(grantedCodes: string[], code: string, nodeActive: boolean): boolean {
  const c = String(code || '').trim();
  if (!c) return false;
  if (!nodeActive) return false;
  if (grantedCodes.includes(WILDCARD_GRANT)) return true;
  return grantedCodes.includes(c);
}

export type RouteAccess = 'allowed' | 'forbidden' | 'notFound';

/**
 * Tri-state route guard (nguồn duy nhất cho router guard):
 * - Vô hiệu hóa (node hoặc cha bị disable) → 'notFound' (404).
 * - Bật nhưng role+user không có grant → 'forbidden' (403).
 * - Còn lại (có grant / URL không thuộc ACL) → 'allowed'.
 */
export function resolveRouteAccess(
  tree: FunctionNodeDto[],
  targetPath: string,
  isGranted: (functionCode: string) => boolean,
): RouteAccess {
  const cleanPath =
    String(targetPath || '')
      .split('?')[0]
      .split('#')[0] || '/';

  const holder: { best: { node: FunctionNodeDto; ancestorDisabled: boolean } | null } = { best: null };
  let bestScore = -1;
  const walk = (nodes: FunctionNodeDto[], ancestorDisabled: boolean) => {
    for (const node of nodes) {
      const nodeDisabled = ancestorDisabled || node.status !== FUNCTION_STATUS.ACTIVE;
      if (node.url) {
        const score = urlMatchScore(node.url, cleanPath);
        if (score > 0 && score > bestScore) {
          bestScore = score;
          holder.best = { node, ancestorDisabled };
        }
      }
      if (node.children) walk(node.children, nodeDisabled);
    }
  };
  walk(tree, false);

  if (!holder.best) return 'allowed';
  if (holder.best.ancestorDisabled || holder.best.node.status !== FUNCTION_STATUS.ACTIVE) {
    return 'notFound';
  }
  return isGranted(holder.best.node.functionCode) ? 'allowed' : 'forbidden';
}
