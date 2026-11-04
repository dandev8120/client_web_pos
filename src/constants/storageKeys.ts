/**
 * Kho local của portal:
 *   USER_PERMISSION_LIST : string[] codes hiệu lực của user đang đăng nhập.
 *     Nguồn duy nhất: BE trả về ở GET /api/v1/me/authorization
 *     (role ∪ riêng; role "*" = full control).
 *   FUNCTION             : cache cây chức năng JSON đầy đủ (không lọc quyền).
 *     Nguồn duy nhất: BE (functions/tree, me/authorization). Seed JSON chỉ
 *     để làm mẫu đối chiếu, không bao giờ nạp vào cache.
 * Token đăng nhập nằm riêng @POS-PORTAL:TOKEN@ (credential, không phải quyền).
 */
export const STORAGE_KEYS = {
  AUTH_TOKEN: '@POS-PORTAL:TOKEN@',
  USER_PERMISSION_LIST: 'USER_PERMISSION_LIST',
  FUNCTION: 'FUNCTION',
  APP_CONFIG: 'appConfig',
  TENANT_BRANCHES: 'TENANT_BRANCHS',
  STOCK_MAHH_BC: 'STOCK_MAHH_BC',
  STOCK_MAKHO: 'STOCK_MAKHO',
  REPORT_SCHEDULES: 'REPORT_SCHEDULES',
  VALUES_VUVIEC: 'VALUES_VUVIEC',
  VALUES_LHKD: 'VALUES_LHKD',
  VALUES_NHANVIEN: 'VALUES_NHANVIEN',
  CUSTOMERS: '@@SEED_CUSTOMERS_DATA',
  AUDIT_LOG: 'WEB_POS_AUDIT_LOG',
  PROMO_PRESETS: 'pos_promo_presets',
  POS_CONSOLE_MENUS: 'pos_console_menus',
  POS_PROMOTIONS: 'pos_promotions',
  PROMOTIONS_LIST: 'pos_promotions_list',
  PRINTER_CONFIG: 'k80_printer_config',
} as const;

/**
 * Migrate 1 lần key cũ sang schema mới (giữ USER_PERMISSION_LIST đã có,
 * xóa toàn bộ cache cấu hình local/seed cũ — giờ đọc qua BE API).
 * Gọi 1 lần lúc boot (main.tsx).
 */
export function migrateStorageKeys(): void {
  try {
    // 1. Blob session cũ -> chỉ giữ lại codes hiệu lực.
    if (localStorage.getItem(STORAGE_KEYS.USER_PERMISSION_LIST) === null) {
      const raw =
        localStorage.getItem('@@AUTH_SESSION') || localStorage.getItem('@@WEB_POS_PORTAL');
      if (raw !== null) {
        try {
          const parsed = JSON.parse(raw);
          const codes = Array.isArray(parsed)
            ? parsed
            : Array.isArray(parsed?.functionCodes)
              ? parsed.functionCodes
              : null;
          if (codes) {
            localStorage.setItem(
              STORAGE_KEYS.USER_PERMISSION_LIST,
              JSON.stringify(codes.map((c: unknown) => String(c)))
            );
          }
        } catch { /* blob hỏng -> bỏ, fetchMe dựng lại */ }
      }
    }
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
    ]) localStorage.removeItem(dead);
  } catch {
    // private mode / storage bị chặn -> bỏ qua, app chạy với login mới.
  }
}

export const STORAGE_KEY_PREFIXES = {
  OIDC_USER: 'oidc.user:',
} as const;

export type StorageKey = typeof STORAGE_KEYS[keyof typeof STORAGE_KEYS];
