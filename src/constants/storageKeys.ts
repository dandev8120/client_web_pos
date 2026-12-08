export const DATA_SCOPE_UPDATED_EVENT = 'data-scope-updated';
/**
 * Kho local của portal:
 *   userPermissionList : string[] codes hiệu lực của user đang đăng nhập.
 *     Chỉ giữ một key; xóa toàn bộ quyền cũ khi đổi phiên/tài khoản.
 *     Nguồn duy nhất: BE trả về ở GET /api/v1/me/authorization
 *     (role ∪ riêng; role "*" = full control).
 *   functionTree : cache cây chức năng JSON đầy đủ (không lọc quyền).
 *     Nguồn duy nhất: BE (functions/tree, me/authorization). Seed JSON chỉ
 *     để làm mẫu đối chiếu, không bao giờ nạp vào cache.
 * Token đăng nhập nằm riêng @POS-PORTAL:TOKEN@ (credential, không phải quyền).
 */
export const STORAGE_KEYS = {
  AUTH_TOKEN: '@POS-PORTAL:TOKEN@',
  USER_PERMISSION_LIST: 'userPermissionList',
  FUNCTION: 'functionTree',
  APP_CONFIG: 'appConfig',
  TENANT_BRANCHES: 'tenantBranches',
  STOCK_MAHH_BC: 'stockMaHhBc',
  STOCK_MAKHO: 'stockMaKho',
  REPORT_RECIPIENTS: 'reportRecipients',
  REPORT_SCHEDULES: 'reportSchedules',
  VALUES_VUVIEC: 'valuesVuViec',
  VALUES_LHKD: 'valuesLhkd',
  VALUES_NHANVIEN: 'valuesNhanVien',
  CUSTOMERS: 'customers',
  AUDIT_LOG: 'auditLog',
  PROMO_PRESETS: 'promoPresets',
  POS_CONSOLE_MENUS: 'posConsoleMenus',
  POS_PROMOTIONS: 'posPromotions',
  PROMOTIONS_LIST: 'promotionsList',
  PRINTER_CONFIG: 'printerConfig',
} as const;

/**
 * Tên lưu trữ dùng camelCase; tên hằng vẫn UPPER_SNAKE_CASE theo TypeScript.
 * Chỉ xóa key cũ sau khi ghi thành công. Cache danh mục lớn được stockMetaService
 * chuyển trong IndexedDB, không nhân đôi JSON lớn vào localStorage.
 */
export function migrateStorageKeys(): void {
  try {
    const renamed: Record<string, string> = {
      USER_PERMISSION_LIST: STORAGE_KEYS.USER_PERMISSION_LIST,
      FUNCTION: STORAGE_KEYS.FUNCTION,
      TENANT_BRANCHS: STORAGE_KEYS.TENANT_BRANCHES,
      STOCK_MAKHO: STORAGE_KEYS.STOCK_MAKHO,
      REPORT_SCHEDULES: STORAGE_KEYS.REPORT_SCHEDULES,
      VALUES_VUVIEC: STORAGE_KEYS.VALUES_VUVIEC,
      VALUES_LHKD: STORAGE_KEYS.VALUES_LHKD,
      VALUES_NHANVIEN: STORAGE_KEYS.VALUES_NHANVIEN,
      '@@SEED_CUSTOMERS_DATA': STORAGE_KEYS.CUSTOMERS,
      WEB_POS_AUDIT_LOG: STORAGE_KEYS.AUDIT_LOG,
      pos_promo_presets: STORAGE_KEYS.PROMO_PRESETS,
      pos_console_menus: STORAGE_KEYS.POS_CONSOLE_MENUS,
      pos_promotions: STORAGE_KEYS.POS_PROMOTIONS,
      pos_promotions_list: STORAGE_KEYS.PROMOTIONS_LIST,
      k80_printer_config: STORAGE_KEYS.PRINTER_CONFIG,
    };
    for (const [oldKey, newKey] of Object.entries(renamed)) {
      moveStorageKey(oldKey, newKey);
    }
    // Quyền vẫn cách ly theo sub; không chuyển quyền không có sub sang account hiện tại.
    const scopedKeys = Object.keys(localStorage).filter((key) => key.startsWith('USER_PERMISSION_LIST:'));
    for (const oldKey of scopedKeys) {
      moveStorageKey(oldKey, `${STORAGE_KEYS.USER_PERMISSION_LIST}${oldKey.slice('USER_PERMISSION_LIST'.length)}`);
    }
    migrateLegacyPermissionSession();
    invalidateLegacyFunctionCodes();
    // 2. Xóa cache cấu hình local cũ (roles/grants local) — giờ đọc qua BE.
    // Giữ FUNCTION: cache cây BE (nạp lại từ API khi login/refresh).
    for (const dead of [
      '@@WEB_POS_PORTAL',
      '@@AUTH_SESSION',
      '@@ACL_TREE',
      '@@ACCESS_CONTROL_FUNCTION_TREE',
      '@@ACCESS_CONTROL_ME',
      '@@ACCESS_CONTROL_TREE',
      '@@ACL_ROLES',
      '@@ACL_USER_GRANTS',
      'access_token',
      'themeMode',
      'layout',
      'i18nextLng',
      'appPreferences',
      'workspaceTabs',
    ])
      localStorage.removeItem(dead);
  } catch {
    // private mode / storage bị chặn -> bỏ qua, app chạy với login mới.
  }
}

function moveStorageKey(oldKey: string, newKey: string): void {
  try {
    const value = localStorage.getItem(oldKey);
    if (value === null) return;
    if (localStorage.getItem(newKey) === null) localStorage.setItem(newKey, value);
    localStorage.removeItem(oldKey);
  } catch {
    // Quota/private mode: giữ bản cũ, thử lại lần boot sau.
  }
}

export const STORAGE_KEY_PREFIXES = {
  OIDC_USER: 'oidc.user:',
} as const;

export type StorageKey = (typeof STORAGE_KEYS)[keyof typeof STORAGE_KEYS];

function migrateLegacyPermissionSession(): void {
  // 1. Blob session cũ -> chỉ giữ lại codes hiệu lực.
  if (localStorage.getItem(STORAGE_KEYS.USER_PERMISSION_LIST) === null) {
    const raw = localStorage.getItem('@@AUTH_SESSION') || localStorage.getItem('@@WEB_POS_PORTAL');
    if (raw !== null) {
      try {
        const parsed = JSON.parse(raw);
        let codes: any;
        if (Array.isArray(parsed)) {
          codes = parsed;
        } else if (Array.isArray(parsed?.functionCodes)) {
          codes = parsed.functionCodes;
        } else {
          codes = null;
        }
        if (codes) {
          localStorage.setItem(STORAGE_KEYS.USER_PERMISSION_LIST, JSON.stringify(codes.map(String)));
        }
      } catch {
        /* blob hỏng -> bỏ, fetchMe dựng lại */
      }
    }
  }
}

/** Cache cây/quyền phải nạp lại từ BE sau đợt chuẩn hóa mã; không tự suy diễn grant mới. */
function invalidateLegacyFunctionCodes(): void {
  const legacyCode =
    /"(?:SYSTEM_ACCESS_CONTROL_(?:CREATE_ROLE|EDIT_TREE)|SYSTEM_VAT_CONFIG_TAB_(?:ENTERPRISE|PERSONAL)|SALES_ORDERS_TABLE_COL\d+|DASHBOARD(?:_(?:VIEW|FILTER|EXPORT))?|(?:SYSTEM_)?NOTIFICATIONS(?:_(?:VIEW|CREATE|EDIT|DELETE))?|NOTIFICATION_CENTER(?:_(?:VIEW|CREATE|EDIT|DELETE|RESEND|RESET_VIEWER))?|LAYOUT_(?:MESSAGE|NOTIFICATION))"/;
  const tree = localStorage.getItem(STORAGE_KEYS.FUNCTION) ?? '';
  const grants = localStorage.getItem(STORAGE_KEYS.USER_PERMISSION_LIST) ?? '';
  if (!legacyCode.test(tree) && !legacyCode.test(grants)) return;
  localStorage.removeItem(STORAGE_KEYS.FUNCTION);
  localStorage.removeItem(STORAGE_KEYS.USER_PERMISSION_LIST);
}
