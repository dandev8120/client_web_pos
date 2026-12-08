/**
 * FunctionCode convention: MODULE_FEATURE_[RESOURCE/UI]_ACTION (UPPER_SNAKE_CASE).
 * CREATE = Thêm; EDIT = Sửa; SAVE = Lưu; DELETE = Xóa; EXPORT = Xuất;
 * PRINT = In; SEND = Gửi; APPROVE = Duyệt; REJECT = Từ chối;
 * RESPOND = Phản hồi; RETURN = Trả lại; REVOKE = Thu hồi; CANCEL = Hủy;
 * CONFIRM = Xác nhận; COMPLETE = Hoàn tất; UPDATE = Cập nhật.
 * Container/section/column codes describe content, not an action.
 * Codes mirror BE AclSeedData; do not invent permissions for absent operations.
 *
 * Access Control constants — single source of truth for the functionTree JSONB
 * (UI config) + roleFunctionCodes JSONB (role grants) flow.
 *
 * The UI is configured entirely from functionTree.json. Rendering must obey:
 *   - status:   1 = active (hiển thị), 0 = vô hiệu (ẩn + ẩn toàn bộ subtree)
 *   - sortOrder: thứ tự node con (đã có sortFunctionTree trong service)
 *   - type:     node thuộc MODULE/MENU/PAGE/ROUTE mới hiển thị trên nav
 *   - icon:     tên icon string → resolve thành Ant icon ở OverviewLayout
 *
 * roleFunctionCodes map: roleCode -> functionCode[] (hoặc ['*'] = full quyền).
 */

/** JSONB status field values (1 = active, 0 = disabled). */
export const FUNCTION_STATUS = {
  ACTIVE: 1,
  DISABLED: 0,
} as const;

/** Loại node được phép hiển thị trên menu/sidebar navigation.
 * TAB/TABLE/CARD là node định vị UI bên trong trang — KHÔNG lên sidebar. */
export const NAV_TYPES: ReadonlySet<string> = new Set(['MODULE', 'MENU', 'PAGE', 'ROUTE']);

/**
 * Loại node cấp quyền duy nhất: UI node tự mang functionCode, grant trực tiếp.
 * Tick cha cascade toàn bộ con active (Module/MENU/Card → con) — không cần
 * singleton FUNCTION riêng, không có mapFunctionCode.
 */

/** Wildcard grant = toàn quyền (từ roleFunctionCodes.json: ['*']). */
export const WILDCARD_GRANT = '*';
// Persisted grant codes remain stable; Overview replaces the display name and route.
export const COMMUNICATION = 'COMMUNICATION';
export const COMMUNICATION_MESSAGE = 'COMMUNICATION_MESSAGE';
export const COMMUNICATION_MESSAGE_PATH = '/communication/message';
export const COMMUNICATION_NOTIFICATION = 'COMMUNICATION_NOTIFICATION';
export const COMMUNICATION_NOTIFICATION_PATH = '/communication/notification';
export const COMMUNICATION_INBOX_PATH = COMMUNICATION_NOTIFICATION_PATH + '?scope=inbox';
export const COMMUNICATION_NOTIFICATION_VIEW = 'COMMUNICATION_NOTIFICATION_VIEW';
export const COMMUNICATION_NOTIFICATION_CREATE = 'COMMUNICATION_NOTIFICATION_CREATE';
export const COMMUNICATION_NOTIFICATION_EDIT = 'COMMUNICATION_NOTIFICATION_EDIT';
export const COMMUNICATION_NOTIFICATION_VISIBILITY = 'COMMUNICATION_NOTIFICATION_VISIBILITY';
export const COMMUNICATION_NOTIFICATION_DELETE = 'COMMUNICATION_NOTIFICATION_DELETE';
export const COMMUNICATION_NOTIFICATION_RESEND = 'COMMUNICATION_NOTIFICATION_RESEND';
export const COMMUNICATION_NOTIFICATION_RESET_VIEWER = 'COMMUNICATION_NOTIFICATION_RESET_VIEWER';
export const COMMUNICATION_NOTIFICATION_INBOX = 'COMMUNICATION_NOTIFICATION_INBOX';
export const COMMUNICATION_NOTIFICATION_OPEN = 'COMMUNICATION_NOTIFICATION_OPEN';
export const COMMUNICATION_NOTIFICATION_STATE = 'COMMUNICATION_NOTIFICATION_STATE';

export const OVERVIEW = 'OVERVIEW';
export const OVERVIEW_PATH = '/overview';
export const LEGACY_OVERVIEW_PATH = '/dashboard';

/**
 * Icon registry: tên icon (string lưu trong functionTree.json) → không map ở đây
 * vì React node phải nằm trong file .tsx. Layout import map này và cung cấp
 * component tương ứng. Danh sách này lấy đủ từ JSON mới.
 */
export const ICON_NAMES: ReadonlySet<string> = new Set([
  'home',
  'dashboard',
  'overview',
  'rise',
  'shopping-cart',
  'appstore',
  'team',
  'gift',
  'desktop',
  'safety',
  'setting',
  'history',
  'layout',
  'message',
  'bell',
  'eye',
  'filter',
  'export',
  'dollar',
  'edit',
  'delete',
  'printer',
  'save',
  'sync',
  'check',
  'close',
  'plus',
  'search',
  'FileTextOutlined',
  'key',
  'table',
  'book',
  'desktop',
]);

/** Icon mặc định nếu tên không tìm thấy trong registry. */
export const DEFAULT_ICON = 'appstore';

// Mã UI Trang chủ (path / và /home).
export const HOME_VIEW = 'HOME_VIEW';

// Mã chức năng Đơn hàng — giờ grant trực tiếp bằng UI node codes (không còn FN_*).
// Các hằng UI Orders phía dưới (_TABLE_*, _DETAIL_*, _SEARCH_*, _LIST_TAB_* etc.)
// chính là grant targets. Không cần FN_ layer.

// ============================================================
// Mã UI Đơn hàng — màn hình / vị trí hiển thị (grant target trực tiếp)
// Cấp cha SALES_ORDERS_VIEW / SALES_ORDERS_UI đã bỏ 2026-09-13 (không còn chia nhánh).
// ============================================================
export const SALES_ORDERS_STATS = 'SALES_ORDERS_STATS';
export const SALES_ORDERS_STATS_TOTAL = 'SALES_ORDERS_STATS_TOTAL';
export const SALES_ORDERS_STATS_SAP = 'SALES_ORDERS_STATS_SAP';
export const SALES_ORDERS_STATS_PRODUCTS = 'SALES_ORDERS_STATS_PRODUCTS';
export const SALES_ORDERS_STATS_DISCOUNTS = 'SALES_ORDERS_STATS_DISCOUNTS';
export const SALES_ORDERS_SEARCH_PANEL = 'SALES_ORDERS_SEARCH_PANEL';
export const SALES_ORDERS_SEARCH_KEYWORD = 'SALES_ORDERS_SEARCH_KEYWORD';
export const SALES_ORDERS_SEARCH_VAT_KEYWORD = 'SALES_ORDERS_SEARCH_VAT_KEYWORD';
export const SALES_ORDERS_SEARCH_ADVANCED = 'SALES_ORDERS_SEARCH_ADVANCED';
export const SALES_ORDERS_SEARCH_RESET = 'SALES_ORDERS_SEARCH_RESET';
export const SALES_ORDERS_SEARCH_SUBMIT = 'SALES_ORDERS_SEARCH_SUBMIT';
export const SALES_ORDERS_CREATE = 'SALES_ORDERS_CREATE';
export const SALES_ORDERS_LIST = 'SALES_ORDERS_LIST';
// SALES_ORDERS_DETAIL [ACTION]: quyền xem chi tiết đơn hàng — mở qua hành động ở
// cột Table, không đi MENU. Node CARD *_DETAIL_ACTIONS đã gộp vào đây 2026-09-14.
export const SALES_ORDERS_DETAIL = 'SALES_ORDERS_DETAIL';
export const SALES_ORDERS_DETAIL_SYNC = 'SALES_ORDERS_DETAIL_SYNC';
export const SALES_ORDERS_DETAIL_PRINT = 'SALES_ORDERS_DETAIL_PRINT';
export const SALES_ORDERS_DETAIL_VAT_DOWNLOAD = 'SALES_ORDERS_DETAIL_VAT_DOWNLOAD';
export const SALES_ORDERS_DETAIL_VAT_PORTAL_OPEN = 'SALES_ORDERS_DETAIL_VAT_PORTAL_OPEN';
export const SALES_ORDERS_DETAIL_INVOICE_INFO = 'SALES_ORDERS_DETAIL_INVOICE_INFO';
export const SALES_ORDERS_DETAIL_PRODUCTS = 'SALES_ORDERS_DETAIL_PRODUCTS';
export const SALES_ORDERS_DETAIL_SHIFT_INFO = 'SALES_ORDERS_DETAIL_SHIFT_INFO';
export const SALES_ORDERS_DETAIL_ACTIVITY_LOGS = 'SALES_ORDERS_DETAIL_ACTIVITY_LOGS';
export const SALES_ORDERS_DETAIL_DATA = 'SALES_ORDERS_DETAIL_DATA';

// Các mã UI Table Action (grant target cấp nút) — 1 node 1 code, cấp trực tiếp.
export const SALES_ORDERS_TABLE_VIEW = 'SALES_ORDERS_TABLE_VIEW';
export const SALES_ORDERS_TABLE_EDIT = 'SALES_ORDERS_TABLE_EDIT';
export const SALES_ORDERS_TABLE_DELETE = 'SALES_ORDERS_TABLE_DELETE';
export const SALES_ORDERS_TABLE_EXPORT = 'SALES_ORDERS_TABLE_EXPORT';
export const SALES_ORDERS_TABLE_PRINT = 'SALES_ORDERS_TABLE_PRINT';
export const SALES_ORDERS_TABLE_SAP_SYNC = 'SALES_ORDERS_TABLE_SAP_SYNC';
export const SALES_ORDERS_TABLE_RECEIPT_SYNC = 'SALES_ORDERS_TABLE_RECEIPT_SYNC';
export const SALES_ORDERS_TABLE_COPY = 'SALES_ORDERS_TABLE_COPY';
export const SALES_ORDERS_TABLE_VAT_DOWNLOAD = 'SALES_ORDERS_TABLE_VAT_DOWNLOAD';
export const SALES_ORDERS_TABLE_VAT_PORTAL_OPEN = 'SALES_ORDERS_TABLE_VAT_PORTAL_OPEN';
// Mã tiêu đề cột bảng Orders (tiêu đề song ngữ lấy từ functionTree titleName).
export const SALES_ORDERS_TABLE_COLUMN_INVOICE = 'SALES_ORDERS_TABLE_COLUMN_INVOICE';
export const SALES_ORDERS_TABLE_COLUMN_QR_TRANSACTION = 'SALES_ORDERS_TABLE_COLUMN_QR_TRANSACTION';
export const SALES_ORDERS_TABLE_COLUMN_CUSTOMER = 'SALES_ORDERS_TABLE_COLUMN_CUSTOMER';
export const SALES_ORDERS_TABLE_COLUMN_EMPLOYEE = 'SALES_ORDERS_TABLE_COLUMN_EMPLOYEE';
export const SALES_ORDERS_TABLE_COLUMN_QUANTITY = 'SALES_ORDERS_TABLE_COLUMN_QUANTITY';
export const SALES_ORDERS_TABLE_COLUMN_DISCOUNT = 'SALES_ORDERS_TABLE_COLUMN_DISCOUNT';
export const SALES_ORDERS_TABLE_COLUMN_PROMOTION = 'SALES_ORDERS_TABLE_COLUMN_PROMOTION';
export const SALES_ORDERS_TABLE_COLUMN_NET_AMOUNT = 'SALES_ORDERS_TABLE_COLUMN_NET_AMOUNT';
export const SALES_ORDERS_TABLE_COLUMN_SHIFT = 'SALES_ORDERS_TABLE_COLUMN_SHIFT';
export const SALES_ORDERS_TABLE_COLUMN_CASE = 'SALES_ORDERS_TABLE_COLUMN_CASE';

// Mã UI cũ trang Tồn kho (giữ lại cho tương thích console phân quyền legacy;
// UI mới chỉ dùng DETAIL/SYNC_SAP/DELETE nằm trong SALES_PRODUCTS_LIST)
export const SALES_PRODUCTS_DELETE = 'SALES_PRODUCTS_DELETE';
export const SALES_PRODUCTS_SAP_SYNC = 'SALES_PRODUCTS_SAP_SYNC';
// ============================================================
// Mã UI trang Tồn kho (sales/products) — mirror cấu trúc Orders:
// STATS CARD + 4 WIDGET, SEARCH_PANEL CARD, LIST CARD, DETAIL + TABLE actions.
// Code cũ VIEW/CREATE/EDIT/DELETE/SYNC_SAP/VIEW_COST giữ nguyên tái dùng.
// ============================================================
export const SALES_PRODUCTS_STATS = 'SALES_PRODUCTS_STATS';
export const SALES_PRODUCTS_STATS_ITEMS = 'SALES_PRODUCTS_STATS_ITEMS';
export const SALES_PRODUCTS_STATS_STOCK = 'SALES_PRODUCTS_STATS_STOCK';
export const SALES_PRODUCTS_STATS_VALUE = 'SALES_PRODUCTS_STATS_VALUE';
export const SALES_PRODUCTS_STATS_SAP = 'SALES_PRODUCTS_STATS_SAP';
export const SALES_PRODUCTS_SEARCH_PANEL = 'SALES_PRODUCTS_SEARCH_PANEL';
export const SALES_PRODUCTS_SEARCH_ADVANCED = 'SALES_PRODUCTS_SEARCH_ADVANCED';
export const SALES_PRODUCTS_SEARCH_SUBMIT = 'SALES_PRODUCTS_SEARCH_SUBMIT';
export const SALES_PRODUCTS_SEARCH_RESET = 'SALES_PRODUCTS_SEARCH_RESET';
export const SALES_PRODUCTS_LIST = 'SALES_PRODUCTS_LIST';
export const SALES_PRODUCTS_DETAIL = 'SALES_PRODUCTS_DETAIL';
export const SALES_PRODUCTS_TABLE_EXPORT = 'SALES_PRODUCTS_TABLE_EXPORT';
export const SALES_PRODUCTS_TABLE_COPY = 'SALES_PRODUCTS_TABLE_COPY';

// ============================================================
// Mã UI trang Phân quyền (system/access-control) — grant target trực tiếp
// Nhánh Chức năng (FN_*) đã bỏ 2026-09-12: mỗi nút UI = 1 functionCode.
// ============================================================
// Cấp cha SYSTEM_ACCESS_CONTROL_UI (SECTION) đã bỏ 2026-09-13 — 12 ACTION là con trực tiếp của MENU.
export const SYSTEM_ACCESS_CONTROL_VIEW = 'SYSTEM_ACCESS_CONTROL_VIEW';
export const SYSTEM_ACCESS_CONTROL_ROLE_CREATE = 'SYSTEM_ACCESS_CONTROL_ROLE_CREATE';
export const SYSTEM_ACCESS_CONTROL_ROLE_EDIT = 'SYSTEM_ACCESS_CONTROL_ROLE_EDIT';
export const SYSTEM_ACCESS_CONTROL_ROLE_DELETE = 'SYSTEM_ACCESS_CONTROL_ROLE_DELETE';
export const SYSTEM_ACCESS_CONTROL_ROLE_OWNER_UPDATE = 'SYSTEM_ACCESS_CONTROL_ROLE_OWNER_UPDATE';
export const SYSTEM_ACCESS_CONTROL_USER_GRANTS_CREATE = 'SYSTEM_ACCESS_CONTROL_USER_GRANTS_CREATE';
export const SYSTEM_ACCESS_CONTROL_USER_GRANTS_DELETE = 'SYSTEM_ACCESS_CONTROL_USER_GRANTS_DELETE';
export const SYSTEM_ACCESS_CONTROL_USER_GRANTS_SAVE = 'SYSTEM_ACCESS_CONTROL_USER_GRANTS_SAVE';
export const SYSTEM_ACCESS_CONTROL_ROLE_GRANTS_SAVE = 'SYSTEM_ACCESS_CONTROL_ROLE_GRANTS_SAVE';
export const SYSTEM_ACCESS_CONTROL_FUNCTION_EDIT = 'SYSTEM_ACCESS_CONTROL_FUNCTION_EDIT';
export const SYSTEM_ACCESS_CONTROL_FUNCTION_CREATE = 'SYSTEM_ACCESS_CONTROL_FUNCTION_CREATE';
export const SYSTEM_ACCESS_CONTROL_FUNCTION_REORDER = 'SYSTEM_ACCESS_CONTROL_FUNCTION_REORDER';
export const SYSTEM_ACCESS_CONTROL_FUNCTION_TOGGLE = 'SYSTEM_ACCESS_CONTROL_FUNCTION_TOGGLE';
export const SYSTEM_ACCESS_CONTROL_FUNCTION_DELETE = 'SYSTEM_ACCESS_CONTROL_FUNCTION_DELETE';
export const SYSTEM_ACCESS_CONTROL_FUNCTION_DELETE_MANY = 'SYSTEM_ACCESS_CONTROL_FUNCTION_DELETE_MANY';
export const SYSTEM_ACCESS_CONTROL_FUNCTION_EXPORT = 'SYSTEM_ACCESS_CONTROL_FUNCTION_EXPORT';
export const SYSTEM_ACCESS_CONTROL_FUNCTION_IMPORT = 'SYSTEM_ACCESS_CONTROL_FUNCTION_IMPORT';
export const SYSTEM_ACCESS_CONTROL_CONFIG_IMPORT = 'SYSTEM_ACCESS_CONTROL_CONFIG_IMPORT';
export const SYSTEM_ACCESS_CONTROL_CONFIG_EXPORT = 'SYSTEM_ACCESS_CONTROL_CONFIG_EXPORT';
export const SYSTEM_ACCESS_CONTROL_SEARCH = 'SYSTEM_ACCESS_CONTROL_SEARCH';
export const SYSTEM_ACCESS_CONTROL_REFRESH = 'SYSTEM_ACCESS_CONTROL_REFRESH';
export const SYSTEM_ACCESS_CONTROL_FILTER_RESET = 'SYSTEM_ACCESS_CONTROL_FILTER_RESET';

// ============================================================
// Mã UI trang Cấu hình VAT (system/vat-config) — grant target trực tiếp
// Tab lấy từ cấu hình BE; quyền thao tác độc lập với loại hóa đơn.
// ============================================================
export const SYSTEM_VAT_CONFIG_VIEW = 'SYSTEM_VAT_CONFIG_VIEW';
export const SYSTEM_VAT_CONFIG_SAVE = 'SYSTEM_VAT_CONFIG_SAVE';
export const SYSTEM_VAT_CONFIG_CREATE = 'SYSTEM_VAT_CONFIG_CREATE';
export const SYSTEM_VAT_CONFIG_EDIT = 'SYSTEM_VAT_CONFIG_EDIT';
export const SYSTEM_VAT_CONFIG_DELETE = 'SYSTEM_VAT_CONFIG_DELETE';
export const SYSTEM_VAT_CONFIG_PREVIEW = 'SYSTEM_VAT_CONFIG_PREVIEW';

export const SYSTEM_APP_CONFIG_VIEW = 'SYSTEM_APP_CONFIG_VIEW';
export const SYSTEM_APP_CONFIG_CREATE = 'SYSTEM_APP_CONFIG_CREATE';
export const SYSTEM_APP_CONFIG_DELETE = 'SYSTEM_APP_CONFIG_DELETE';
export const SYSTEM_APP_CONFIG_EDIT = 'SYSTEM_APP_CONFIG_EDIT';

// ============================================================
// Mã UI Layout (header widgets) — gate bật/tắt từng control ở
// header: Theme / Settings / User (Communication widgets are grouped above).
// ============================================================
export const LAYOUT_THEME = 'LAYOUT_THEME';
export const LAYOUT_SETTING = 'LAYOUT_SETTING';
export const LAYOUT_USER = 'LAYOUT_USER';

// ============================================================
// Mã UI module Báo cáo (/reports) — MODULE REPORTS > MENU REPORTS_SUMMARY
// VIEW: xem + xuất JSON; EXPORT: tải file Excel.
// Menu sidebar lấy từ functionTree BE — cần cấu hình cây quyền BE để cấp.
// ============================================================
export const REPORTS_SUMMARY_VIEW = 'REPORTS_SUMMARY_VIEW';
export const REPORTS_SUMMARY_EXPORT = 'REPORTS_SUMMARY_EXPORT';
export const REPORTS_SUMMARY_RECEIPT = 'REPORTS_SUMMARY_RECEIPT';
export const REPORTS_SUMMARY_INVOICE = 'REPORTS_SUMMARY_INVOICE';
export const REPORTS_SUMMARY_PAYMENT = 'REPORTS_SUMMARY_PAYMENT';
export const REPORTS_SUMMARY_VOUCHER = 'REPORTS_SUMMARY_VOUCHER';
export const REPORTS_SCHEDULES = 'REPORTS_SCHEDULES';
export const REPORTS_SCHEDULES_VIEW = 'REPORTS_SCHEDULES_VIEW';

// ============================================================
// Mã UI trang Khách hàng (sales/customers)
// ============================================================
export const SALES_CUSTOMERS_VIEW = 'SALES_CUSTOMERS_VIEW';
export const SALES_CUSTOMERS_CREATE = 'SALES_CUSTOMERS_CREATE';
export const SALES_CUSTOMERS_EDIT = 'SALES_CUSTOMERS_EDIT';
export const SALES_CUSTOMERS_EXPORT = 'SALES_CUSTOMERS_EXPORT';

// ============================================================
// Mã UI trang Khuyến mãi (sales/promotions)
// ============================================================
export const SALES_PROMOTIONS_VIEW = 'SALES_PROMOTIONS_VIEW';
export const SALES_PROMOTIONS_CREATE = 'SALES_PROMOTIONS_CREATE';
export const SALES_PROMOTIONS_APPROVE = 'SALES_PROMOTIONS_APPROVE';

// ============================================================
// Mã UI trang Audit Logs (system/audit-logs)
// ============================================================
export const SYSTEM_AUDIT_LOGS_VIEW = 'SYSTEM_AUDIT_LOGS_VIEW';
export const SYSTEM_AUDIT_LOGS_EXPORT = 'SYSTEM_AUDIT_LOGS_EXPORT';
export const SYSTEM_AUDIT_LOGS_DELETE = 'SYSTEM_AUDIT_LOGS_DELETE';
export const SYSTEM_AUDIT_LOGS_SYNC = 'SYSTEM_AUDIT_LOGS_SYNC';
export const SYSTEM_AUDIT_LOGS_DELETE_ALL = 'SYSTEM_AUDIT_LOGS_DELETE_ALL';

// ============================================================
// Mã phân quyền trang Cấu hình Email (system/email)
// Chỉ 4 mã nghiệp vụ cơ bản: Xem, Thêm, Sửa, Xóa — không tách thừa.
// Khớp 1-1 với node SYSTEM_EMAIL trong AclSeedData của BE.
// ============================================================
export const SYSTEM_EMAIL_VIEW = 'SYSTEM_EMAIL_VIEW';
export const SYSTEM_EMAIL_CREATE = 'SYSTEM_EMAIL_CREATE';
export const SYSTEM_EMAIL_EDIT = 'SYSTEM_EMAIL_EDIT';
export const SYSTEM_EMAIL_DELETE = 'SYSTEM_EMAIL_DELETE';
export const SYSTEM_EMAIL_SEND_TEST = 'SYSTEM_EMAIL_SEND_TEST';

// ============================================================
// Mã UI Overview. Giá trị lưu DB được giữ để bảo toàn các quyền đã cấp.
// ============================================================
export const OVERVIEW_VIEW = 'OVERVIEW_VIEW';
export const OVERVIEW_FILTER = 'OVERVIEW_FILTER';
export const OVERVIEW_EXPORT = 'OVERVIEW_EXPORT';

export const SYSTEM_ACCESS_CONTROL_ROLE_VIEW = 'SYSTEM_ACCESS_CONTROL_ROLE_VIEW';
export const SYSTEM_ACCESS_CONTROL_USER_VIEW = 'SYSTEM_ACCESS_CONTROL_USER_VIEW';
export const SYSTEM_ACCESS_CONTROL_FUNCTION_VIEW = 'SYSTEM_ACCESS_CONTROL_FUNCTION_VIEW';
export const SYSTEM_ACCESS_CONTROL_SCOPE_ROLE_VIEW = 'SYSTEM_ACCESS_CONTROL_SCOPE_ROLE_VIEW';
export const SYSTEM_ACCESS_CONTROL_SCOPE_ROLE_SAVE = 'SYSTEM_ACCESS_CONTROL_SCOPE_ROLE_SAVE';
export const SYSTEM_ACCESS_CONTROL_SCOPE_USER_VIEW = 'SYSTEM_ACCESS_CONTROL_SCOPE_USER_VIEW';
export const SYSTEM_ACCESS_CONTROL_SCOPE_USER_SAVE = 'SYSTEM_ACCESS_CONTROL_SCOPE_USER_SAVE';
