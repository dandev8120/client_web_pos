import type { DataScopesDto, DataScopeCatalogDto } from '../dtos/DataScopeDto';
/**
 * POS CENTER - Biti's API Endpoints
 *
 * Mỗi group endpoint gọi đúng ApiClient của module (host tương ứng).
 * Chỉ chứa path + DTO, KHÔNG import host, KHÔNG xử lý response.
 * Thêm module mới: xem comment template ở cuối file.
 */

import { apiPos, apiSap, apiSf } from './apiClient';
import { ApiResponse } from './response';
import type { AxiosRequestConfig } from 'axios';
import { TOKEN_STORAGE_KEY } from '../services/authStorage';

import { OrderResponseDto, OrderRequestDto, OrderSearchPayloadDto } from '../dtos/OrderDto';
import { ReceiptReportPayload, InvoiceReportPayload, PaymentReportPayload, VoucherReportPayload } from '../dtos/ReportDto';
import { InboxMessageDto, InboxNotificationDto } from '../dtos/InboxDto';
import {
  RoleResponseDto,
  RoleRequestDto,
  RoleOwnerUpgradeRequestDto,
  RoleOwnerUpgradeResponseDto,
  RoleOwnerDowngradeResponseDto,
  PermissionNodeDto,
  MeAuthorizationResponseDto,
  FunctionNodeDto,
  RoleSearchPayload,
  UserGrantSearchPayload,
  SearchPage,
  UserGrantRowDto,
} from '../dtos/AccessControlDto';
import type { ApplicationLogEntryDto, AuditLogExportResponseDto, AuditLogResponseDto } from '../dtos/AuditLogDto';
import { InvoiceRepresentationRequestDto } from '../dtos/InvoiceDto';
import { VatFormConfigDto } from '../dtos/VatDto';
import type { RuntimeSettingsAdminDto, RuntimeSettingsRequestDto, AppConfigAdminDto, AppConfigDto, AppConfigRequestDto, AppPreferencesDto, UserAppearanceDto, UserAppearanceRequest } from '../dtos/AppConfigDto';
import { StockDetailPayload, StockSearchPayload } from '../dtos/ProductDto';
import {
  EmailServerDto,
  EmailServerRequestDto,
  EmailTemplateDto,
  EmailTemplateRequestDto,
  EmailMessageDto,
  EmailPreviewRequestDto,
  EmailPreviewResultDto,
  EmailTestSendRequestDto,
} from '../dtos/EmailDto';

// ---------------------------------------------------------------------------
// Receipts Center (POS host / proxy)
// ---------------------------------------------------------------------------
export const appConfigEndpoints = {
  getRuntime: (): Promise<ApiResponse<RuntimeSettingsAdminDto>> => apiPos.get<RuntimeSettingsAdminDto>('/api/v1/app-config/admin/runtime'),
  saveRuntime: (value: RuntimeSettingsRequestDto): Promise<ApiResponse<RuntimeSettingsAdminDto>> =>
    apiPos.put<RuntimeSettingsAdminDto, RuntimeSettingsRequestDto>('/api/v1/app-config/admin/runtime', value),
  get: (): Promise<ApiResponse<AppConfigDto>> => apiPos.get<AppConfigDto>('/api/v1/app-config', {
    platform: 'web',
  }),
  getAdmin: (): Promise<ApiResponse<AppConfigAdminDto>> =>
    apiPos.get<AppConfigAdminDto>('/api/v1/app-config/admin'),
  saveAdmin: (value: AppConfigRequestDto): Promise<ApiResponse<AppConfigDto>> =>
    apiPos.put<AppConfigDto, AppConfigRequestDto>('/api/v1/app-config', value),
  resetAdmin: (): Promise<ApiResponse<AppConfigDto>> => apiPos.delete<AppConfigDto>('/api/v1/app-config'),
  saveAppearance: (value: AppPreferencesDto): Promise<ApiResponse<AppConfigDto>> =>
    apiPos.put<AppConfigDto, typeof value>('/api/v1/app-config/appearance', value, { params: { platform: 'web' } }),
  searchUsers: (value: { keyword?: string; pageIndex: number; pageSize: number }): Promise<ApiResponse<SearchPage<UserAppearanceDto>>> =>
    apiPos.post('/api/v1/app-config/users/search', value),
  saveUserAppearance: (value: UserAppearanceRequest): Promise<ApiResponse<unknown>> =>
    apiPos.put('/api/v1/app-config/users/appearance', value),
  deleteUserAppearance: (key: string): Promise<ApiResponse<unknown>> =>
    apiPos.delete(`/api/v1/app-config/users/appearance/${encodeURIComponent(key)}`),
};

export const receiptEndpoints = {
  search: (payload: OrderSearchPayloadDto): Promise<ApiResponse<any>> => {
    return apiPos.post<any, OrderSearchPayloadDto>('/api/receipts-center/summary-search', payload);
  },
  getDetail: (site: string, receipt: string, forceRefresh: boolean): Promise<ApiResponse<any>> => {
    return apiPos.get<any>(
      `/api/receipts-center/detail/${encodeURIComponent(site)}/${encodeURIComponent(receipt)}`,
      { forceRefresh: Boolean(forceRefresh) }
    );
  },
};

// ---------------------------------------------------------------------------
// Orders (POS host / proxy) — placeholder cho các flow Orders sau này
// ---------------------------------------------------------------------------
export const orderEndpoints = {
  getOrders: (params?: Record<string, any>): Promise<ApiResponse<OrderResponseDto[]>> => {
    return apiPos.get<OrderResponseDto[]>('/api/v1/orders', params);
  },
  createOrder: (payload: OrderRequestDto): Promise<ApiResponse<OrderResponseDto>> => {
    return apiPos.post<OrderResponseDto, OrderRequestDto>('/api/v1/orders', payload);
  },
  cancelOrder: (receiptNumber: string, payload?: { reason?: string }): Promise<ApiResponse<boolean>> => {
    return apiPos.post<boolean, { reason?: string } | undefined>(`/api/v1/orders/${receiptNumber}/cancel`, payload);
  },
  syncSap: (receiptNumber: string): Promise<ApiResponse<boolean>> => {
    return apiSap.post<boolean, { receiptNumber: string }>('/api/v1/sap/sync', { receiptNumber });
  },
};

// ---------------------------------------------------------------------------
// Invoice (SF host) — VAT representation file
// ---------------------------------------------------------------------------
export const invoiceEndpoints = {
  getRepresentationFile: (payload: InvoiceRepresentationRequestDto): Promise<ApiResponse<any>> => {
    return apiSf.post<any, InvoiceRepresentationRequestDto>(
      '/api/v2/invoice/getinvoicerepresentationtofile',
      payload,
      { responseType: 'blob' }
    );
  },
};

// ---------------------------------------------------------------------------
// VAT Config (POS host / proxy) — JSONB form config
//   GET /api/v1/vat-config : đọc toàn bộ JSONB cấu hình form VAT
//   PUT /api/v1/vat-config : lưu toàn bộ JSONB (ghi đè)
// ---------------------------------------------------------------------------
export const vatConfigEndpoints = {
  getConfig: (): Promise<ApiResponse<VatFormConfigDto>> => {
    return apiPos.get<VatFormConfigDto>('/api/v1/vat-config', { _ts: Date.now() });
  },
  saveConfig: (payload: VatFormConfigDto): Promise<ApiResponse<VatFormConfigDto>> => {
    return apiPos.put<VatFormConfigDto, VatFormConfigDto>('/api/v1/vat-config', payload);
  },
};

// ---------------------------------------------------------------------------
// Stock Center (POS host / proxy) — tồn kho
//   POST /api/stock-center/search : tìm kiếm đa dòng (PageResult<StockDto>)
//   POST /api/stock-center/stock  : chi tiết 1 dòng (MaSite/MaKho/MaHH/MaBC)
// ---------------------------------------------------------------------------
export const stockEndpoints = {
  getImage: (imageId: string, signal?: AbortSignal): Promise<ApiResponse<Blob>> =>
    apiPos.get<Blob>(`/api/stock-center/images/${imageId}`, undefined, { responseType: 'blob', signal }),
  search: (payload: StockSearchPayload): Promise<ApiResponse<any>> => {
    return apiPos.post<any, StockSearchPayload>('/api/stock-center/search', payload);
  },
  getStock: (payload: StockDetailPayload): Promise<ApiResponse<any>> => {
    return apiPos.post<any, StockDetailPayload>('/api/stock-center/stock', payload);
  },
  getMaHHBC: (): Promise<ApiResponse<any>> => {
    return apiPos.get<any>('/api/stock-center/mahh-bc');
  },
  getMaKho: (): Promise<ApiResponse<any>> => {
    return apiPos.get<any>('/api/stock-center/makho');
  },
};

// ---------------------------------------------------------------------------
// VAT Registration (POS host / proxy, KHÔNG auth) — nghiệp vụ đăng ký
// hóa đơn VAT cho chứng từ bán lẻ:
//   POST /api/vat-registration/registration-links         : cấp link có ký
//   GET  /api/vat-registration/registration-links/verify  : validate + trả JSONB
//   POST /api/vat-registration/submissions                : nộp đơn kèm MAC
// ---------------------------------------------------------------------------
export const vatRegistrationEndpoints = {
  requestRegistrationLink: (params: { site: string; receipt: string; amount: string }): Promise<ApiResponse<any>> => {
    return apiPos.get<any>('/api/vat-registration/registration-links', params);
  },
  verifyRegistrationLink: (params: { site: string; receipt: string; amount: string; o: string; sig: string; v?: string }): Promise<ApiResponse<any>> => {
    return apiPos.get<any>('/api/vat-registration/registration-links/verify', params);
  },
  submitRegistration: (payload: Record<string, any>): Promise<ApiResponse<any>> => {
    return apiPos.post<any, Record<string, any>>('/api/vat-registration/submissions', payload);
  },
};

// ---------------------------------------------------------------------------
// Access Control (POS host / proxy)
// Token đi 2 đường song song: header Authorization (httpClient tự gắn) +
// query ?access_token= (dự phòng khi proxy/strip header, BE đọc cả 2).
// ---------------------------------------------------------------------------
function accessTokenParam(): Record<string, string> {
  try {
    const t = localStorage.getItem(TOKEN_STORAGE_KEY) || '';
    return t ? { access_token: t } : {};
  } catch {
    return {};
  }
}

export const accessControlEndpoints = {
  getDataScopeCatalog: () => apiPos.get<DataScopeCatalogDto>('/api/v1/authorization/data-scopes/catalog'),
  getRoleDataScopes: (code: string) => apiPos.get<DataScopesDto>(`/api/v1/authorization/roles/${encodeURIComponent(code)}/data-scopes`),
  saveRoleDataScopes: (code: string, payload: DataScopesDto) => apiPos.put<DataScopesDto, DataScopesDto>(`/api/v1/authorization/roles/${encodeURIComponent(code)}/data-scopes`, payload),
  getUserDataScopes: (username: string) => apiPos.get<DataScopesDto>(`/api/v1/authorization/users/${encodeURIComponent(username)}/data-scopes`),
  saveUserDataScopes: (username: string, payload: DataScopesDto) => apiPos.put<DataScopesDto, DataScopesDto>(`/api/v1/authorization/users/${encodeURIComponent(username)}/data-scopes`, payload),
  // API gọn mới: chỉ USER_PERMISSION_LIST (BE dedup+sort, admin ["*"]).
  // Không _ts/_access_token query (giống siteService: header Bearer + cookie
  // qua proxy là đủ) để không lộ token vào log và cho phép cache.
  getMyFunctionCodes: (): Promise<ApiResponse<{ functionCodes: string[] } | string[]>> => {
    return apiPos.get<{ functionCodes: string[] } | string[]>('/api/v1/me/function-codes');
  },
  // Legacy (giữ tương thích): nay BE cũng chỉ trả functionCodes gọn.
  getMeAuthorization: (): Promise<ApiResponse<MeAuthorizationResponseDto>> => {
    return apiPos.get<MeAuthorizationResponseDto>('/api/v1/me/authorization');
  },
  getRoles: (): Promise<ApiResponse<RoleResponseDto[]>> => {
    return apiPos.get<RoleResponseDto[]>('/api/v1/authorization/roles', { _ts: Date.now(), ...accessTokenParam() });
  },
  getRoleByCode: (roleCode: string): Promise<ApiResponse<RoleResponseDto>> => {
    return apiPos.get<RoleResponseDto>(`/api/v1/authorization/roles/${roleCode}`, { _ts: Date.now(), ...accessTokenParam() });
  },
  // FUNCTIONS (dùng chung mọi user): cache localStorage, chỉ gọi khi trống
  // kiểu siteService — không gắn _ts để không phá cache.
  getFunctionTree: (): Promise<ApiResponse<FunctionNodeDto[]>> => {
    return apiPos.get<FunctionNodeDto[]>('/api/v1/authorization/functions/tree');
  },
  getFunctionNodeByCode: (functionCode: string): Promise<ApiResponse<FunctionNodeDto>> => {
    return apiPos.get<FunctionNodeDto>(`/api/v1/authorization/functions/${functionCode}`, { _ts: Date.now(), ...accessTokenParam() });
  },
  getPermissionTree: (): Promise<ApiResponse<PermissionNodeDto[]>> => {
    return apiPos.get<PermissionNodeDto[]>('/api/v1/authorization/tree', { _ts: Date.now(), ...accessTokenParam() });
  },
  createRole: (payload: RoleRequestDto): Promise<ApiResponse<RoleResponseDto>> => {
    return apiPos.post<RoleResponseDto, RoleRequestDto>('/api/v1/authorization/roles', payload, { params: accessTokenParam() });
  },
  updateRole: (roleCode: string, payload: Partial<RoleRequestDto>): Promise<ApiResponse<RoleResponseDto>> => {
    return apiPos.put<RoleResponseDto, Partial<RoleRequestDto>>(`/api/v1/authorization/roles/${roleCode}`, payload, { params: accessTokenParam() });
  },
  deleteRole: (roleCode: string): Promise<ApiResponse<boolean>> => {
    return apiPos.delete<boolean>(`/api/v1/authorization/roles/${roleCode}`, { params: accessTokenParam() });
  },
  upgradeRolesToOwner: (payload: RoleOwnerUpgradeRequestDto): Promise<ApiResponse<RoleOwnerUpgradeResponseDto>> =>
    apiPos.put<RoleOwnerUpgradeResponseDto, RoleOwnerUpgradeRequestDto>('/api/v1/authorization/roles/upgrade-owner', payload),
  downgradeRolesFromOwner: (payload: RoleOwnerUpgradeRequestDto): Promise<ApiResponse<RoleOwnerDowngradeResponseDto>> =>
    apiPos.put<RoleOwnerDowngradeResponseDto, RoleOwnerUpgradeRequestDto>('/api/v1/authorization/roles/downgrade-owner', payload),
  createFunctionNode: (payload: Partial<FunctionNodeDto>): Promise<ApiResponse<FunctionNodeDto>> => {
    return apiPos.post<FunctionNodeDto, Partial<FunctionNodeDto>>('/api/v1/authorization/functions', payload, { params: accessTokenParam() });
  },
  updateFunctionNode: (functionCode: string, payload: Partial<FunctionNodeDto>): Promise<ApiResponse<FunctionNodeDto>> => {
    return apiPos.put<FunctionNodeDto, Partial<FunctionNodeDto>>(`/api/v1/authorization/functions/${functionCode}`, payload, { params: accessTokenParam() });
  },
  deleteFunctionNode: (functionCode: string): Promise<ApiResponse<boolean>> => {
    return apiPos.delete<boolean>(`/api/v1/authorization/functions/${functionCode}`, { params: accessTokenParam() });
  },
  deleteFunctionNodes: (functionCodes: string[]): Promise<ApiResponse<boolean>> => {
    return apiPos.delete<boolean>('/api/v1/authorization/functions/bulk', {
      params: accessTokenParam(),
      data: functionCodes,
    });
  },
  // Export trả IResult JSON { data: { content: base64, fileName } } (giống
  // reports) — KHÔNG dùng responseType:'blob' vì BE không trả file thô.
  exportFunctionTree: (): Promise<ApiResponse<any>> => {
    return apiPos.get<any>('/api/v1/authorization/functions/export', {
      params: accessTokenParam(),
    });
  },
  exportRoles: (): Promise<ApiResponse<any>> => {
    return apiPos.get<any>('/api/v1/authorization/roles/export', {
      params: accessTokenParam(),
    });
  },
  importFunctionTree: (file: File): Promise<ApiResponse<any>> => {
    const formData = new FormData();
    formData.append('file', file);
    return apiPos.post<any, FormData>('/api/v1/authorization/functions/import', formData, {
      params: accessTokenParam(),
    });
  },
  updateRolePermissions: (
    roleCode: string,
    payload: { functionCodes?: string[] }
  ): Promise<ApiResponse<RoleResponseDto>> => {
    return apiPos.put<RoleResponseDto, { functionCodes?: string[] }>(
      `/api/v1/authorization/roles/${roleCode}`,
      payload
    );
  },
  // Tìm kiếm phân trang (POST body linh hoạt, mẫu stock-center/search):
  //   POST /api/v1/authorization/roles/search { keyword, status, codes, hasGrants, pageIndex, pageSize }
  //   POST /api/v1/authorization/users/search { keyword, usernames, hasGrants, pageIndex, pageSize }
  // POST không cần ?access_token=: header Authorization (httpClient) + session
  // proxy đã đủ, gắn query chỉ lộ token vào log.
  searchRoles: (payload: RoleSearchPayload): Promise<ApiResponse<SearchPage<RoleResponseDto>>> => {
    return apiPos.post<SearchPage<RoleResponseDto>, RoleSearchPayload>('/api/v1/authorization/roles/search', payload);
  },
  searchUsers: (payload: UserGrantSearchPayload): Promise<ApiResponse<SearchPage<UserGrantRowDto>>> => {
    return apiPos.post<SearchPage<UserGrantRowDto>, UserGrantSearchPayload>('/api/v1/authorization/users/search', payload);
  },
  // Grants riêng theo user (cộng thêm ngoài vai trò) — đọc/ghi qua BE:
  //   GET  /api/v1/authorization/users/{subject}/grants -> string[]
  //   PUT  /api/v1/authorization/users/{subject}/grants { functionCodes: string[] }
  //   GET  /api/v1/authorization/users -> string[] | { users: ... } | [{ subject|username|sub|code }]
  getUserGrants: (subject: string): Promise<ApiResponse<string[]>> => {
    return apiPos.get<string[]>(`/api/v1/authorization/users/${encodeURIComponent(subject)}/grants`, { _ts: Date.now(), ...accessTokenParam() });
  },
  updateUserGrants: (subject: string, payload: { functionCodes: string[] }): Promise<ApiResponse<string[]>> => {
    return apiPos.put<string[], { functionCodes: string[] }>(`/api/v1/authorization/users/${encodeURIComponent(subject)}/grants`, payload, { params: accessTokenParam() });
  },
  getUsers: (): Promise<ApiResponse<any>> => {
    return apiPos.get<any>('/api/v1/authorization/users', { _ts: Date.now(), ...accessTokenParam() });
  },
};

// ---------------------------------------------------------------------------
// Audit Logs (POS host / proxy)
//   POST /api/v1/audit-logs       : push 1 batch (array) lên BE
//   GET  /api/v1/audit-logs       : đọc danh sách (page dùng)
// Response của BE hiện tại chưa có -> ApiResponse<any> để không gãy type.
// ---------------------------------------------------------------------------
function auditLogPage<T>(response: ApiResponse<any>): ApiResponse<T[]> {
    const page = response.data?.data ? response.data : null;
    return new ApiResponse<T[]>(response.success, (page?.data ?? response.data ?? []) as T[], response.message, response.code, page ? {
      pageIndex: Number(page.pageIndex) || 1,
      pageSize: Number(page.pageSize) || 50,
      totalPages: Number(page.totalPages) || 0,
      totalItems: Number(page.totalItems) || 0,
    } : undefined);
}

export const auditEndpoints = {
  /** Đẩy batch log lên BE. Payload là mảng JSON của AuditLog. */
  pushAuditLogs: async (batch: Record<string, unknown>[]): Promise<ApiResponse<number>> => {
    const response = await apiPos.post<any, Record<string, unknown>[]>('/api/v1/audit-logs/batch', batch);
    const payload = response.data?.data ?? response.data;
    const accepted = typeof payload === 'number' ? payload : Number(payload?.accepted);
    return new ApiResponse(response.success, Number.isFinite(accepted) ? accepted : 0, response.message, response.code);
  },
  getAuditLogs: async (params?: Record<string, any>): Promise<ApiResponse<AuditLogResponseDto[]>> =>
    auditLogPage<AuditLogResponseDto>(await apiPos.get<any>('/api/v1/audit-logs', params)),
  getApplicationLogs: async (params?: Record<string, unknown>): Promise<ApiResponse<ApplicationLogEntryDto[]>> =>
    auditLogPage<ApplicationLogEntryDto>(await apiPos.get<any>('/api/v1/audit-logs/application', params)),
  exportAuditLogs: (params?: Record<string, any>, eventIds?: string[]): Promise<ApiResponse<AuditLogExportResponseDto>> => apiPos.get<AuditLogExportResponseDto>('/api/v1/audit-logs/export', { ...params, eventIds }),
  exportTextLogs: (params: { fromUtc: string; toUtc: string; eventName?: string; keyword?: string }): Promise<ApiResponse<Blob>> =>
    apiPos.get<Blob>('/api/v1/audit-logs/export-text', params, { responseType: 'blob' }),
  deleteAuditLogs: async (params: Record<string, any>, eventIds?: string[]): Promise<ApiResponse<number>> => {
    const response = await apiPos.delete<any>('/api/v1/audit-logs', {
      params: { ...params, eventIds },
      paramsSerializer: values => {
      const query = new URLSearchParams();
      Object.entries(values || {}).forEach(([key, value]) => {
        if (value === undefined || value === null) return;
        (Array.isArray(value) ? value : [value]).forEach(item => query.append(key, String(item)));
      });
      return query.toString();
      },
    });
    const payload = response.data as number | { data?: number } | null;
    const count = typeof payload === 'number' ? payload : Number(payload?.data);
    return new ApiResponse(response.success, Number.isFinite(count) ? count : 0, response.message, response.code);
  },
  getAuditSyncRequest: async (): Promise<ApiResponse<number>> => {
    const response = await apiPos.get<any>('/api/v1/audit-logs/sync-request');
    const value = typeof response.data === 'number' ? response.data : Number(response.data?.data);
    return new ApiResponse(response.success, Number.isFinite(value) ? value : 0, response.message, response.code);
  },
  requestAuditSyncAll: async (): Promise<ApiResponse<number>> => {
    const response = await apiPos.post<any, Record<string, never>>('/api/v1/audit-logs/sync-request', {});
    const value = typeof response.data === 'number' ? response.data : Number(response.data?.data);
    return new ApiResponse(response.success, Number.isFinite(value) ? value : 0, response.message, response.code);
  },
};

export const healthEndpoints = {
  getSummary: () => apiPos.get<HealthCheckResult>('/api/health-checks'),
  getLive: () => apiPos.get<HealthCheckResult>('/api/health-checks/live'),
  getReady: () => apiPos.get<HealthCheckResult>('/api/health-checks/ready'),
  getMetrics: () => apiPos.get<string>('/metrics', undefined, { responseType: 'text' }),
};

export interface HealthCheckResult {
  status?: string;
  totalDuration?: string;
  checkedAt?: string;
  entries?: Record<string, {
    status?: string;
    description?: string;
    duration?: string;
    exception?: string;
    tags?: string[];
    data?: Record<string, unknown>;
  }>;
}

// ---------------------------------------------------------------------------
// Inbox (POS host / proxy) — Messages / Notifications cho header DashboardLayout
//   GET /api/v1/inbox/messages      : danh sách tin nhắn (seed BE)
//   GET /api/v1/inbox/notifications : danh sách thông báo (seed BE)
// ---------------------------------------------------------------------------
export const inboxEndpoints = {
  getMessages: (): Promise<ApiResponse<InboxMessageDto[]>> => {
    return apiPos.get<InboxMessageDto[]>('/api/v1/inbox/messages');
  },
  getNotifications: (): Promise<ApiResponse<InboxNotificationDto[]>> => {
    return apiPos.get<InboxNotificationDto[]>('/api/v1/inbox/notifications');
  },
};

// ---------------------------------------------------------------------------
// Values (POS host / proxy) — danh mục dùng chung cho filter:
//   GET /api/values/vuviec    : danh sách vụ việc (VuViec)
//   GET /api/values/lhtd      : danh sách loại hình (LHKD)
//   GET /api/values/nhanvien  : danh sách nhân viên (HRW_NhanVien)
// ---------------------------------------------------------------------------
export const valuesEndpoints = {
  getVuViecs: (): Promise<ApiResponse<any>> => {
    return apiPos.get<any>('/api/values/vuviec');
  },
  getLHKDs: (): Promise<ApiResponse<any>> => {
    return apiPos.get<any>('/api/values/lhtd');
  },
  getNhanViens: (): Promise<ApiResponse<any>> => {
    return apiPos.get<any>('/api/values/nhanvien');
  },
};

// ---------------------------------------------------------------------------
// Reports (POS host / proxy) — báo cáo tổng hợp
//   POST /api/v1/reports/receipt  : biên nhận (ReceiptReportRequest)
//   POST /api/v1/reports/invoice  : hóa đơn (InvoiceReportRequest)
//   POST /api/v1/reports/payment  : giao dịch (PaymentReportRequest)
// ReportType Jsonb (0) -> JSON { success, data: [...] } -> hứng vào Table.
// ReportType Excel (1) -> file .xlsx (blob) -> tải trực tiếp.
// ---------------------------------------------------------------------------
export const reportEndpoints = {
  receipt: (payload: ReceiptReportPayload, config?: AxiosRequestConfig): Promise<ApiResponse<any>> => {
    return apiPos.post<any, ReceiptReportPayload>('/api/v1/reports/receipt', payload, config);
  },
  invoice: (payload: InvoiceReportPayload, config?: AxiosRequestConfig): Promise<ApiResponse<any>> => {
    return apiPos.post<any, InvoiceReportPayload>('/api/v1/reports/invoice', payload, config);
  },
  payment: (payload: PaymentReportPayload, config?: AxiosRequestConfig): Promise<ApiResponse<any>> => {
    return apiPos.post<any, PaymentReportPayload>('/api/v1/reports/payment', payload, config);
  },
  voucher: (payload: VoucherReportPayload, config?: AxiosRequestConfig): Promise<ApiResponse<any>> => {
    return apiPos.post<any, VoucherReportPayload>('/api/v1/reports/voucher', payload, config);
  },
};

// ---------------------------------------------------------------------------
// Email — cấu hình SMTP, mẫu gửi mail, lịch sử.
//   Mỗi mẫu gắn thẳng với một mã nghiệp vụ qua usageCode. Code nghiệp vụ chỉ
//   biết mã nghiệp vụ, không biết mẫu/SMTP nào.
// ---------------------------------------------------------------------------
export const emailEndpoints = {
  // ── Server ──
  getServers: (): Promise<ApiResponse<EmailServerDto[]>> => apiPos.get<EmailServerDto[]>('/api/v1/email/servers'),
  createServer: (payload: EmailServerRequestDto): Promise<ApiResponse<EmailServerDto>> =>
    apiPos.post<EmailServerDto, EmailServerRequestDto>('/api/v1/email/servers', payload),
  updateServer: (id: string, payload: EmailServerRequestDto): Promise<ApiResponse<EmailServerDto>> =>
    apiPos.put<EmailServerDto, EmailServerRequestDto>(`/api/v1/email/servers/${id}`, payload),
  deleteServer: (id: string): Promise<ApiResponse<boolean>> => apiPos.delete<boolean>(`/api/v1/email/servers/${id}`),

  // ── Mẫu ──
  getTemplates: (): Promise<ApiResponse<EmailTemplateDto[]>> =>
    apiPos.get<EmailTemplateDto[]>('/api/v1/email/templates'),
  createTemplate: (payload: EmailTemplateRequestDto): Promise<ApiResponse<EmailTemplateDto>> =>
    apiPos.post<EmailTemplateDto, EmailTemplateRequestDto>('/api/v1/email/templates', payload),
  updateTemplate: (id: string, payload: EmailTemplateRequestDto): Promise<ApiResponse<EmailTemplateDto>> =>
    apiPos.put<EmailTemplateDto, EmailTemplateRequestDto>(`/api/v1/email/templates/${id}`, payload),
  deleteTemplate: (id: string): Promise<ApiResponse<boolean>> => apiPos.delete<boolean>(`/api/v1/email/templates/${id}`),

  // ── Xem trước & gửi thử ──
  preview: (payload: EmailPreviewRequestDto): Promise<ApiResponse<EmailPreviewResultDto>> =>
    apiPos.post<EmailPreviewResultDto, EmailPreviewRequestDto>('/api/v1/email/preview', payload),
  sendTest: (payload: EmailTestSendRequestDto): Promise<ApiResponse<any>> =>
    apiPos.post<any, EmailTestSendRequestDto>('/api/v1/email/test-send', payload),

  // ── Lịch sử gửi ──
  searchMessages: (params?: Record<string, any>): Promise<ApiResponse<EmailMessageDto[]>> =>
    apiPos.get<EmailMessageDto[]>('/api/v1/email/messages', params),
  getMessage: (id: string): Promise<ApiResponse<any>> => apiPos.get<any>(`/api/v1/email/messages/${id}`),
  getMessageAttachment: (id: string, index: number): Promise<ApiResponse<any>> => apiPos.get<any>(`/api/v1/email/messages/${id}/attachments/${index}`),
  retryMessage: (id: string): Promise<ApiResponse<any>> => apiPos.post<any, undefined>(`/api/v1/email/messages/${id}/retry`, undefined),
  deleteMessage: (id: string): Promise<ApiResponse<boolean>> => apiPos.delete<boolean>(`/api/v1/email/messages/${id}`),
};

// ---------------------------------------------------------------------------
// MẪU THÊM MODULE MỚI (ví dụ Products trên host POS):
//
//   // src/api/endpoints.ts
//   export const productEndpoints = {
//     getProducts: (params?: Record<string, any>): Promise<ApiResponse<ProductResponseDto[]>> =>
//       apiPos.get<ProductResponseDto[]>('/api/v1/products', params),
//     createProduct: (payload: ProductRequestDto): Promise<ApiResponse<ProductResponseDto>> =>
//       apiPos.post<ProductResponseDto, ProductRequestDto>('/api/v1/products', payload),
//   };
//
//   // hoặc nếu host khác, dùng client tương ứng: apiCatalog / apiAuth / apiSap / apiSf
//
//   // service
//   const r = await productEndpoints.getProducts();
//   if (!r.success) { throw new Error(r.message); }
//   return r.data;
// ---------------------------------------------------------------------------
