import type { FunctionNodeDto } from '../domain/accessControlContracts';
import { WILDCARD_GRANT } from '@/shared/authorization/functionCodes';
import { accessControlService } from '../infrastructure/accessControlService';
import i18n from '@/shared/i18n/index';
import { useTranslation } from 'react-i18next';
import { compactActionTitle } from '@/shared/lib/uiLabels';

export type { LocalizedTitleName } from '../domain/accessControlContracts';

export interface FunctionTreeNode extends Omit<FunctionNodeDto, 'children'> {
  requiresPermission?: boolean;
  children?: FunctionTreeNode[];
}

// Cờ bypass khẩn cấp cho dev/test (mở toàn bộ gate). Mặc định false —
// bật qua env VITE_ACCESS_CONTROL_BYPASS=true. KHÔNG bật ở production.
export const _BYPASS_FOR_TESTING = false;

export function isAccessControlBypassEnabled(): boolean {
  return _BYPASS_FOR_TESTING || String(import.meta.env.VITE_ACCESS_CONTROL_BYPASS || '').toLowerCase() === 'true';
}

/**
 * Cửa duy nhất để hỏi "user có quyền code này không":
 * - Bypass dev → true.
 * - explicitCodes (preview/staging) → check trực tiếp + node phải active.
 * - Mặc định → AccessControlService (USER_PERMISSION_LIST do BE cấp).
 */
export function hasFunctionPermission(
  functionCode: string,
  userRoles?: string[] | string,
  explicitCodes?: string[]
): boolean {
  if (isAccessControlBypassEnabled()) return true;
  if (Array.isArray(explicitCodes) && explicitCodes.length > 0) {
    const node = accessControlService.findNodeByCodeFast(functionCode);
    if (node && node.status !== 1) return false;
    if (explicitCodes.includes(WILDCARD_GRANT)) return !node || node.status === 1;
    return explicitCodes.includes(functionCode);
  }
  return accessControlService.hasGrantedFunctionCode(functionCode, userRoles);
}

export function getLocalizedFunctionTitle(
  node: Pick<FunctionTreeNode, 'functionCode' | 'titleKey' | 'titleName'> & { code?: string; title?: string },
  language?: string
): string {
  const lang = String(language || currentAppLanguage() || 'vi').split('-')[0].toLowerCase();
  const titleName = node.titleName;
  const explicitTitle = node.title;
  const code = node.functionCode || node.code || '';
  const key = node.titleKey || '';

  return titleName?.[lang]
    || titleName?.vi
    || titleName?.en
    || explicitTitle
    || String(key || code)
      .replace(/^accessControl\./, '')
      .replace(/[._-]+/g, ' ')
      .replace(/\b\w/g, char => char.toUpperCase())
    || String(code);
}

/**
 * Resolve a UI label for a node whose functionCode we already know.
 * Used to make business-page buttons/labels data-driven from the functionTree
 * titleName (so editing a title in the Access Control console updates the
 * button text everywhere) while keeping a hardcoded fallback for safety.
 *
 * Priority: titleName[lang] → titleName.vi → titleName.en → fallback.
 * The fallback MUST stay literal text (not a code/key) so a missing/invalid
 * tree node never blanks a button.
 */
export function getFunctionTitleByCode(
  functionCode: string,
  fallback: string,
  language?: string
): string {
  const node = accessControlService.findNodeByCodeFast(functionCode);
  if (!node) return compactActionTitle(fallback);
  // Only titleName counts here — getLocalizedFunctionTitle's code-derived
  // fallback ("FN Order Print") must NOT leak into a button label.
  const lang = String(language || currentAppLanguage() || 'vi').split('-')[0].toLowerCase();
  const title = node.titleName?.[lang] || node.titleName?.vi || node.titleName?.en || fallback;
  return node.type === 'ACTION' && !functionCode.startsWith('SYSTEM_ACCESS_CONTROL') ? compactActionTitle(title) : title;
}

/**
 * Ngôn ngữ hiện tại của app (đọc live từ i18next, không hardcode 'vi').
 */
export function currentAppLanguage(): string {
  try {
    return i18n.language || 'vi';
  } catch {
    return 'vi';
  }
}

/**
 * Hook reactive: đổi ngôn ngữ là component re-render và title cập nhật ngay,
 * không cần reload trang. Dùng thay cho getFunctionTitleByCode trực tiếp
 * trong JSX khi component chưa subscribe i18n.
 */
export function useFunctionTitle(functionCode: string, fallback: string): string {
  const { i18n } = useTranslation();
  return getFunctionTitleByCode(functionCode, fallback, i18n?.language);
}

