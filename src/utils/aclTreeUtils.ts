import { scalarText } from './text';
import type { FunctionNodeDto, PermissionNodeDto } from '@/types/accessControlContracts';
import { FUNCTION_STATUS, NAV_TYPES, WILDCARD_GRANT } from '@/constants/functionCodes';
import { cloneJson } from './aclJson';

export { safeJsonParse, cloneJson } from './aclJson';

const titleKeyFallbacks: Record<string, string> = {
  overview: 'Tổng quan',
  sales: 'Bán hàng',
  orders: 'Đơn hàng',
  products: 'Sản phẩm',
  customers: 'Khách hàng',
  promotions: 'Khuyến mãi',
  system_settings: 'Hệ thống',
  access_control: 'Phân quyền',
  vat_config: 'Cấu hình VAT',
  audit_logs: 'Nhật ký hệ thống',
  forms: 'Biểu mẫu',
  icons: 'Biểu tượng',
};

function toReadableTitle(value: string): string {
  return String(value || '')
    .replace(/^accessControl\./, '')
    .replace(/[._-]+/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export function cloneTree(tree: FunctionNodeDto[]): FunctionNodeDto[] {
  return cloneJson(tree || []);
}

export function cloneFunctionNode(node: FunctionNodeDto | null): FunctionNodeDto | null {
  if (!node) return null;
  return cloneJson(node);
}

export function findNodeById(nodes: FunctionNodeDto[], id: string | null | undefined): FunctionNodeDto | null {
  if (id === null || id === undefined) return null;
  const key = String(id);
  for (const node of nodes) {
    if (String(node.id) === key) return node;
    if (node.children) {
      const found = findNodeById(node.children, key);
      if (found) return found;
    }
  }
  return null;
}

export function findNodeByCode(nodes: FunctionNodeDto[], functionCode: string): FunctionNodeDto | null {
  const normalizedCode = functionCode.toLowerCase();
  for (const node of nodes) {
    if (node.functionCode.toLowerCase() === normalizedCode) return node;
    if (node.children) {
      const found = findNodeByCode(node.children, functionCode);
      if (found) return found;
    }
  }
  return null;
}

/**
 * Validate cấu trúc cây: functionCode là định danh duy nhất của mỗi node —
 * 2 node trùng code sẽ phá Ant Tree checkedKeys + grant trượt đích.
 */
export function validateFunctionTree(tree: FunctionNodeDto[]): string[] {
  const seen = new Set<string>();
  const errors: string[] = [];

  const walk = (nodes: FunctionNodeDto[]) => {
    for (const node of nodes) {
      if (seen.has(node.functionCode)) {
        errors.push(`[DUPLICATE CODE] functionCode="${node.functionCode}" xuất hiện ở nhiều node (id=${node.id})`);
      }
      seen.add(node.functionCode);
      const legacyMap = (node as unknown as Record<string, unknown>).mapFunctionCode;
      if (legacyMap) {
        errors.push(
          `[LEGACY MAP] node id=${node.id} (${node.functionCode}) còn mapFunctionCode="${scalarText(legacyMap)}" — đã bỏ mô hình 2 tầng`,
        );
      }
      if (node.children?.length) walk(node.children);
    }
  };
  walk(tree || []);
  return errors;
}

export function sortFunctionTree(nodes: FunctionNodeDto[]): FunctionNodeDto[] {
  if (!Array.isArray(nodes) || nodes.length === 0) return [];
  return nodes
    .map((node, idx) => ({
      node,
      idx,
      sortOrder: Number(node.sortOrder ?? idx),
    }))
    .sort((a, b) => (a.sortOrder !== b.sortOrder ? a.sortOrder - b.sortOrder : a.idx - b.idx))
    .map(({ node }) => ({
      ...node,
      children: node.children ? sortFunctionTree(node.children) : node.children,
    }));
}

export function filterActiveNodes(nodes: FunctionNodeDto[]): FunctionNodeDto[] {
  if (!Array.isArray(nodes) || nodes.length === 0) return [];
  return nodes
    .filter((node) => node.status === FUNCTION_STATUS.ACTIVE)
    .map((node) => ({
      ...node,
      children: node.children ? filterActiveNodes(node.children) : undefined,
    }));
}

/**
 * Map functionTree với tập grant của role: giữ node được cấp (hoặc còn
 * nhánh con được cấp), ẩn node tắt. Thứ tự sortOrder được giữ.
 */
export function mapFunctionTreeByCodes(tree: FunctionNodeDto[], functionCodes: string[]): FunctionNodeDto[] {
  const grants = new Set(functionCodes || []);
  const wildcard = grants.has(WILDCARD_GRANT);
  const walk = (nodes: FunctionNodeDto[]): FunctionNodeDto[] => {
    const result: FunctionNodeDto[] = [];
    for (const node of sortFunctionTree(nodes)) {
      if (node.status !== FUNCTION_STATUS.ACTIVE) continue;
      const children = node.children?.length ? walk(node.children) : [];
      const granted = wildcard || grants.has(node.functionCode);
      // MODULE là container thuần túy: không cần quyền riêng —
      // vào được hay không tùy còn nhánh con được hiện hay không.
      if (node.type === 'MODULE') {
        if (children.length === 0) continue;
      } else if (!granted && children.length === 0) {
        continue;
      }
      result.push({
        ...node,
        children: children.length ? children : undefined,
      });
    }
    return result;
  };
  return walk(tree);
}

export function getVisibleNavTree(tree: FunctionNodeDto[], grantedCodes: string[]): FunctionNodeDto[] {
  const visible = mapFunctionTreeByCodes(tree, grantedCodes);
  const toNav = (nodes: FunctionNodeDto[]): FunctionNodeDto[] => {
    const result: FunctionNodeDto[] = [];
    for (const node of nodes) {
      const navChildren = node.children?.length ? toNav(node.children) : [];
      if (NAV_TYPES.has(node.type) && (String(node.url || '').trim() || navChildren.length)) {
        result.push({
          ...node,
          children: navChildren.length ? navChildren : undefined,
        });
      } else if (navChildren.length) {
        result.push(...navChildren);
      }
    }
    return result;
  };
  return toNav(visible);
}

export function buildPermissionTreeFromFunctionTree(nodes: FunctionNodeDto[]): PermissionNodeDto[] {
  const mapType = (type: FunctionNodeDto['type']): PermissionNodeDto['type'] => {
    if (type === 'MODULE') return 'module';
    if (type === 'MENU' || type === 'PAGE' || type === 'ROUTE') return 'menu';
    if (type === 'ACTION') return 'action';
    return 'ui_section';
  };

  return nodes
    .filter((node) => node.status === FUNCTION_STATUS.ACTIVE)
    .map((node) => ({
      key: node.functionCode,
      title:
        node.titleName?.vi ||
        node.titleName?.en ||
        titleKeyFallbacks[node.titleKey || ''] ||
        toReadableTitle(node.functionCode),
      titleName: node.titleName,
      type: mapType(node.type),
      code: node.functionCode,
      path: node.url || undefined,
      children: node.children?.length ? buildPermissionTreeFromFunctionTree(node.children) : undefined,
    }));
}

export function getSuggestedChildType(parentType?: FunctionNodeDto['type']): FunctionNodeDto['type'] {
  if (parentType === 'MODULE') return 'MENU';
  if (parentType === 'MENU') return 'ACTION';
  if (parentType === 'PAGE' || parentType === 'ROUTE') return 'ACTION';
  if (parentType === 'SECTION' || parentType === 'CARD' || parentType === 'WIDGET') return 'ACTION';
  return 'ACTION';
}

/** Điểm số khớp URL (exact > prefix) — dùng cho route guard. */
export function urlMatchScore(pattern: string, targetPath: string): number {
  if (!pattern || !targetPath) return 0;
  const cleanPattern = String(pattern).split('?')[0].split('#')[0] || '/';
  const cleanTarget = String(targetPath).split('?')[0].split('#')[0] || '/';
  if (cleanPattern === '*') return 1;
  if (cleanPattern === '/') {
    return cleanTarget === '/' || cleanTarget === '' ? 20000 : 0;
  }
  if (cleanPattern === cleanTarget) return 10000 + cleanPattern.length;
  if (cleanPattern.endsWith('/*')) {
    const prefix = cleanPattern.slice(0, -2);
    if (cleanTarget === prefix || cleanTarget.startsWith(prefix + '/')) {
      return 5000 + prefix.length;
    }
    return 0;
  }
  if (cleanPattern.endsWith('*')) {
    const prefix = cleanPattern.slice(0, -1);
    if (cleanTarget.startsWith(prefix)) return 4000 + prefix.length;
    return 0;
  }
  if (cleanTarget.startsWith(cleanPattern + '/')) return 3000 + cleanPattern.length;
  return 0;
}

/**
 * Mã các descendant đang bật của 1 node cha — cho tick-cascade ở panel:
 * tick CHA tự stage toàn bộ CON (trừ nhánh bị vô hiệu).
 */
export function collectActiveDescendantFunctionCodes(tree: FunctionNodeDto[], parentCode: string): string[] {
  const parent = findNodeByCode(tree, parentCode);
  if (!parent?.children?.length) return [];
  const codes: string[] = [];
  const walk = (nodes: FunctionNodeDto[]) => {
    for (const node of nodes) {
      if (node.status === FUNCTION_STATUS.ACTIVE) {
        codes.push(node.functionCode);
        if (node.children) walk(node.children);
      }
    }
  };
  walk(parent.children);
  return codes;
}
