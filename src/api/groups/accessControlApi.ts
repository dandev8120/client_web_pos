import type { SearchPage } from '@/types/pagination';
import type { DataScopesDto, DataScopeCatalogDto } from '@/types/dataScopeContracts';
import { apiPos } from '@/api/apiClient';
import { ApiResponse } from '@/api/apiResponse';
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
  UserGrantRowDto,
} from '@/types/accessControlContracts';

const AUTHORIZATION_API_PATH = '/api/v1/authorization';
const CURRENT_USER_API_PATH = '/api/v1/me';

export const accessControlEndpoints = {
  getDataScopeCatalog: () => apiPos.get<DataScopeCatalogDto>(`${AUTHORIZATION_API_PATH}/data-scopes/catalog`),
  getRoleDataScopes: (code: string) =>
    apiPos.get<DataScopesDto>(`${AUTHORIZATION_API_PATH}/roles/${encodeURIComponent(code)}/data-scopes`),
  saveRoleDataScopes: (code: string, payload: DataScopesDto) =>
    apiPos.put<DataScopesDto, DataScopesDto>(
      `${AUTHORIZATION_API_PATH}/roles/${encodeURIComponent(code)}/data-scopes`,
      payload,
    ),
  getUserDataScopes: (username: string) =>
    apiPos.get<DataScopesDto>(`${AUTHORIZATION_API_PATH}/users/${encodeURIComponent(username)}/data-scopes`),
  saveUserDataScopes: (username: string, payload: DataScopesDto) =>
    apiPos.put<DataScopesDto, DataScopesDto>(
      `${AUTHORIZATION_API_PATH}/users/${encodeURIComponent(username)}/data-scopes`,
      payload,
    ),
  // API gọn mới: chỉ USER_PERMISSION_LIST (BE dedup+sort, admin ["*"]).
  // Không _ts/_access_token query (giống siteService: header Bearer + cookie
  // qua proxy là đủ) để không lộ token vào log và cho phép cache.
  getMyFunctionCodes: (): Promise<ApiResponse<{ functionCodes: string[] } | string[]>> => {
    return apiPos.get<{ functionCodes: string[] } | string[]>(`${CURRENT_USER_API_PATH}/function-codes`);
  },
  // Legacy (giữ tương thích): nay BE cũng chỉ trả functionCodes gọn.
  getMeAuthorization: (): Promise<ApiResponse<MeAuthorizationResponseDto>> => {
    return apiPos.get<MeAuthorizationResponseDto>(`${CURRENT_USER_API_PATH}/authorization`);
  },
  getRoles: (): Promise<ApiResponse<RoleResponseDto[]>> => {
    return apiPos.get<RoleResponseDto[]>(`${AUTHORIZATION_API_PATH}/roles`, { _ts: Date.now() });
  },
  getRoleByCode: (roleCode: string): Promise<ApiResponse<RoleResponseDto>> => {
    return apiPos.get<RoleResponseDto>(`${AUTHORIZATION_API_PATH}/roles/${roleCode}`, { _ts: Date.now() });
  },
  // FUNCTIONS (dùng chung mọi user): cache localStorage, chỉ gọi khi trống
  // kiểu siteService — không gắn _ts để không phá cache.
  getFunctionTree: (): Promise<ApiResponse<FunctionNodeDto[]>> => {
    return apiPos.get<FunctionNodeDto[]>(`${AUTHORIZATION_API_PATH}/functions/tree`);
  },
  getFunctionNodeByCode: (functionCode: string): Promise<ApiResponse<FunctionNodeDto>> => {
    return apiPos.get<FunctionNodeDto>(`${AUTHORIZATION_API_PATH}/functions/${functionCode}`, { _ts: Date.now() });
  },
  getPermissionTree: (): Promise<ApiResponse<PermissionNodeDto[]>> => {
    return apiPos.get<PermissionNodeDto[]>(`${AUTHORIZATION_API_PATH}/tree`, { _ts: Date.now() });
  },
  createRole: (payload: RoleRequestDto): Promise<ApiResponse<RoleResponseDto>> => {
    return apiPos.post<RoleResponseDto, RoleRequestDto>(`${AUTHORIZATION_API_PATH}/roles`, payload, {});
  },
  updateRole: (roleCode: string, payload: Partial<RoleRequestDto>): Promise<ApiResponse<RoleResponseDto>> => {
    return apiPos.put<RoleResponseDto, Partial<RoleRequestDto>>(
      `${AUTHORIZATION_API_PATH}/roles/${roleCode}`,
      payload,
      {},
    );
  },
  deleteRole: (roleCode: string): Promise<ApiResponse<boolean>> => {
    return apiPos.delete<boolean>(`${AUTHORIZATION_API_PATH}/roles/${roleCode}`, {});
  },
  upgradeRolesToOwner: (payload: RoleOwnerUpgradeRequestDto): Promise<ApiResponse<RoleOwnerUpgradeResponseDto>> =>
    apiPos.put<RoleOwnerUpgradeResponseDto, RoleOwnerUpgradeRequestDto>(
      `${AUTHORIZATION_API_PATH}/roles/upgrade-owner`,
      payload,
    ),
  downgradeRolesFromOwner: (payload: RoleOwnerUpgradeRequestDto): Promise<ApiResponse<RoleOwnerDowngradeResponseDto>> =>
    apiPos.put<RoleOwnerDowngradeResponseDto, RoleOwnerUpgradeRequestDto>(
      `${AUTHORIZATION_API_PATH}/roles/downgrade-owner`,
      payload,
    ),
  createFunctionNode: (payload: Partial<FunctionNodeDto>): Promise<ApiResponse<FunctionNodeDto>> => {
    return apiPos.post<FunctionNodeDto, Partial<FunctionNodeDto>>(`${AUTHORIZATION_API_PATH}/functions`, payload, {});
  },
  updateFunctionNode: (
    functionCode: string,
    payload: Partial<FunctionNodeDto>,
  ): Promise<ApiResponse<FunctionNodeDto>> => {
    return apiPos.put<FunctionNodeDto, Partial<FunctionNodeDto>>(
      `${AUTHORIZATION_API_PATH}/functions/${functionCode}`,
      payload,
      {},
    );
  },
  deleteFunctionNode: (functionCode: string): Promise<ApiResponse<boolean>> => {
    return apiPos.delete<boolean>(`${AUTHORIZATION_API_PATH}/functions/${functionCode}`, {});
  },
  deleteFunctionNodes: (functionCodes: string[]): Promise<ApiResponse<boolean>> => {
    return apiPos.delete<boolean>(`${AUTHORIZATION_API_PATH}/functions/bulk`, {
      data: functionCodes,
    });
  },
  // Export trả IResult JSON { data: { content: base64, fileName } } (giống
  // reports) — KHÔNG dùng responseType:'blob' vì BE không trả file thô.
  exportFunctionTree: (): Promise<ApiResponse<any>> => {
    return apiPos.get<any>(`${AUTHORIZATION_API_PATH}/functions/export`, {});
  },
  exportRoles: (): Promise<ApiResponse<any>> => {
    return apiPos.get<any>(`${AUTHORIZATION_API_PATH}/roles/export`, {});
  },
  importFunctionTree: (file: File): Promise<ApiResponse<any>> => {
    const formData = new FormData();
    formData.append('file', file);
    return apiPos.post<any, FormData>(`${AUTHORIZATION_API_PATH}/functions/import`, formData, {});
  },
  updateRolePermissions: (
    roleCode: string,
    payload: { functionCodes?: string[] },
  ): Promise<ApiResponse<RoleResponseDto>> => {
    return apiPos.put<RoleResponseDto, { functionCodes?: string[] }>(
      `${AUTHORIZATION_API_PATH}/roles/${roleCode}`,
      payload,
    );
  },
  // Tìm kiếm phân trang (POST body linh hoạt, mẫu stock-center/search):
  //   POST /api/v1/authorization/roles/search { keyword, status, codes, hasGrants, pageIndex, pageSize }
  //   POST /api/v1/authorization/users/search { keyword, usernames, hasGrants, pageIndex, pageSize }
  // POST không cần ?access_token=: header Authorization (httpClient) + session
  // proxy đã đủ, gắn query chỉ lộ token vào log.
  searchRoles: (payload: RoleSearchPayload): Promise<ApiResponse<SearchPage<RoleResponseDto>>> => {
    return apiPos.post<SearchPage<RoleResponseDto>, RoleSearchPayload>(
      `${AUTHORIZATION_API_PATH}/roles/search`,
      payload,
    );
  },
  searchUsers: (payload: UserGrantSearchPayload): Promise<ApiResponse<SearchPage<UserGrantRowDto>>> => {
    return apiPos.post<SearchPage<UserGrantRowDto>, UserGrantSearchPayload>(
      `${AUTHORIZATION_API_PATH}/users/search`,
      payload,
    );
  },
  // Grants riêng theo user (cộng thêm ngoài vai trò) — đọc/ghi qua BE:
  //   GET  /api/v1/authorization/users/{subject}/grants -> string[]
  //   PUT  /api/v1/authorization/users/{subject}/grants { functionCodes: string[] }
  //   GET  /api/v1/authorization/users -> string[] | { users: ... } | [{ subject|username|sub|code }]
  getUserGrants: (subject: string): Promise<ApiResponse<string[]>> => {
    return apiPos.get<string[]>(`${AUTHORIZATION_API_PATH}/users/${encodeURIComponent(subject)}/grants`, {
      _ts: Date.now(),
    });
  },
  updateUserGrants: (subject: string, payload: { functionCodes: string[] }): Promise<ApiResponse<string[]>> => {
    return apiPos.put<string[], { functionCodes: string[] }>(
      `${AUTHORIZATION_API_PATH}/users/${encodeURIComponent(subject)}/grants`,
      payload,
      {},
    );
  },
  getUsers: (): Promise<ApiResponse<any>> => {
    return apiPos.get<any>(`${AUTHORIZATION_API_PATH}/users`, { _ts: Date.now() });
  },
};
