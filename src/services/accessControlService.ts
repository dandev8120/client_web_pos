import { COMMUNICATION_NOTIFICATION, COMMUNICATION_NOTIFICATION_INBOX, COMMUNICATION_NOTIFICATION_VIEW } from '@/constants/functionCodes';
import type { SearchPage } from '@/types/pagination';
import { getAccessTokenSid, getSessionCacheEpoch, TOKEN_STORAGE_KEY } from '@/utils/authStorage';
import {
  AccessControlMapper,
  FunctionNodeDto,
  MeAuthorizationResponseDto,
  OidcIdentity,
  PermissionNodeDto,
  RoleResponseDto,
  RoleSearchPayload,
  UserGrantSearchPayload,
  UserGrantRowDto,
  UserGrantTransferRow,
  RoleOwnerUpgradeResponseDto,
  RoleOwnerDowngradeResponseDto,
} from '@/types/accessControlContracts';
import type { BatchResult } from '@/types/batchOperations';
import { runBatchOperations } from '@/utils/batchOperations';
import { UserGrantCsvError } from '@/utils/userGrantCsv';
import { STORAGE_KEYS, STORAGE_KEY_PREFIXES } from '@/constants/storageKeys';
import {
  FUNCTION_STATUS,
  OVERVIEW,
  OVERVIEW_PATH,
  LEGACY_OVERVIEW_PATH,
  SYSTEM_ACCESS_CONTROL_ROLE_VIEW,
  SYSTEM_ACCESS_CONTROL_USER_VIEW,
  SYSTEM_ACCESS_CONTROL_ROLE_CREATE,
  SYSTEM_ACCESS_CONTROL_ROLE_EDIT,
  SYSTEM_ACCESS_CONTROL_ROLE_DELETE,
  SYSTEM_ACCESS_CONTROL_ROLE_OWNER_UPDATE,
  SYSTEM_ACCESS_CONTROL_ROLE_GRANTS_SAVE,
  SYSTEM_ACCESS_CONTROL_USER_GRANTS_SAVE,
  SYSTEM_ACCESS_CONTROL_FUNCTION_EDIT,
  SYSTEM_ACCESS_CONTROL_FUNCTION_TOGGLE,
  SYSTEM_ACCESS_CONTROL_FUNCTION_REORDER,
  SYSTEM_ACCESS_CONTROL_FUNCTION_CREATE,
  SYSTEM_ACCESS_CONTROL_FUNCTION_DELETE,
  SYSTEM_ACCESS_CONTROL_FUNCTION_DELETE_MANY,
  SYSTEM_ACCESS_CONTROL_FUNCTION_EXPORT,
  SYSTEM_ACCESS_CONTROL_FUNCTION_IMPORT,
  SYSTEM_ACCESS_CONTROL_CONFIG_EXPORT,
  SYSTEM_ACCESS_CONTROL_CONFIG_IMPORT,
} from '@/constants/functionCodes';

import { accessControlEndpoints } from '@/api/endpoints';
import { ApiResponse, toApiResponseError } from '@/api/apiResponse';
import { cleanPayload } from '@/utils/cleanPayload';
import * as TreeUtils from '@/utils/aclTreeUtils';
import * as Grants from '@/utils/aclGrants';
import { FunctionNodeEntity, RoleEntity } from '@/utils/accessControlModels';

const USER_GRANT_EXPORT_PAGE_SIZE = 1000;
const USER_GRANT_READ_CONCURRENCY = 4;

export class AccessControlService {
  private authorizationGeneration = 0;
  private permissionRequest = 0;
  private verifiedPermissions: { sessionKey: string; codes: readonly string[] } | null = null;
  // OPTIMIZATION: Pre-built lookup maps for O(1) access instead of O(n) tree traversal
  private readonly functionCodeToNodeMap: Map<string, FunctionNodeDto> = new Map();
  private readonly urlToFunctionCodeMap: Map<string, string> = new Map();
  // Cache cây FUNCTIONS đầy đủ (không lọc quyền) — nguồn duy nhất là BE API
  // localStorage chỉ giữ bản sao; mỗi lần mở trang phải nạp từ BE.
  private cachedFunctionTree: FunctionNodeDto[] | null = null;
  private cachedRoles: RoleResponseDto[] | null = null;
  private readonly userGrantsCache: Map<string, string[]> = new Map();

  // ── Identity SSO + USER_PERMISSION_LIST (thay session blob cũ) ──────────
  // Identity đọc trực tiếp từ store oidc-client (key `oidc.user:...`).

  /** Identity SSO hiện tại (null khi chưa login). */
  public getMyIdentity(): OidcIdentity | null {
    try {
      const key = Object.keys(localStorage).find((k) => k.startsWith(STORAGE_KEY_PREFIXES.OIDC_USER));
      if (!key) return null;
      const stored = JSON.parse(localStorage.getItem(key) || 'null');
      const profile = stored?.profile || {};
      const roleClaim = (import.meta.env.VITE_OIDC_ROLE_CLAIM as string) || 'role';
      const nameClaim = (import.meta.env.VITE_OIDC_NAME_CLAIM as string) || 'name';
      const rawRole = profile[roleClaim] ?? profile.roles;
      let roles: string[];
      if (Array.isArray(rawRole)) {
        roles = rawRole.map(String);
      } else if (rawRole !== undefined && rawRole !== null) {
        roles = [String(rawRole)];
      } else {
        roles = [];
      }
      const name = String(profile[nameClaim] || profile.preferred_username || profile.nickname || profile.email || '');
      const email = String(profile.email || '');
      const sub = String(profile.sub || '').trim();
      const username = String(profile.preferred_username || sub || email || '').trim();
      if (!sub && !username && roles.length === 0 && !name && !email) return null;
      return { sub, username, roles, name, email };
    } catch {
      return null;
    }
  }

  private permissionSessionKey(): string | null {
    try {
      const subject = this.getMyIdentity()?.sub?.trim();
      const token = localStorage.getItem(TOKEN_STORAGE_KEY);
      if (!subject || !token) return null;
      // Silent renew cùng sid không làm mất quyền; đăng nhập mới phải nạp lại.
      return JSON.stringify([getSessionCacheEpoch(), subject, getAccessTokenSid(token) || token]);
    } catch {
      return null;
    }
  }

  private writePermissionList(codes: string[]): void {
    try {
      localStorage.setItem(STORAGE_KEYS.USER_PERMISSION_LIST, JSON.stringify(codes));
    } catch {
      /* Bản sao lưu trữ không quyết định quyền trong phiên. */
    }
  }

  /** Xóa list hiệu lực (logout / đổi tài khoản) — fetchMe dựng lại sau. */
  public clearPermissionList(): void {
    this.authorizationGeneration++;
    this.verifiedPermissions = null;
    try {
      for (const key of Object.keys(localStorage)) {
        if (
          key === STORAGE_KEYS.USER_PERMISSION_LIST ||
          key.startsWith(`${STORAGE_KEYS.USER_PERMISSION_LIST}:`) ||
          key.startsWith('USER_PERMISSION_LIST')
        )
          localStorage.removeItem(key);
      }
    } catch {
      /* private mode */
    }
  }

  /**
   * Build O(1) lookup maps from the function tree.
   * Called on initialization and whenever the tree is saved.
   * Maps are built once per tree update (O(n) build, then O(1) queries).
   */
  private buildLookupMaps(tree: FunctionNodeDto[]): void {
    this.functionCodeToNodeMap.clear();
    this.urlToFunctionCodeMap.clear();
    const walk = (nodes: FunctionNodeDto[]) => {
      for (const node of nodes) {
        this.functionCodeToNodeMap.set(node.functionCode, node);
        if (node.url) {
          this.urlToFunctionCodeMap.set(node.url, node.functionCode);
        }
        if (node.children) walk(node.children);
      }
    };
    walk(tree);
  }

  /**
   * Invalidate the in-memory function tree cache.
   * Call this after any mutation so subsequent getFunctionTree() reads fresh from BE.
   * This is the key fix for "UI không cập nhật sau khi sửa node mà không reload trang".
   */
  public invalidateFunctionTreeCache(): void {
    this.cachedFunctionTree = null;
    this.functionCodeToNodeMap.clear();
    this.urlToFunctionCodeMap.clear();
  }

  /**
   * Cây FUNCTIONS đã tải từ BE trong phiên. Không đọc lại bản localStorage
   * vì metadata chỉnh sửa ở trình duyệt không được quyết định quyền route.
   */
  public getFunctionTree(): FunctionNodeDto[] {
    if (!this.cachedFunctionTree) return [];
    const entities = this.cachedFunctionTree.map((n) => FunctionNodeEntity.fromDto(n));
    const result = entities.map((e) => e.toDto());
    this.buildLookupMaps(result);
    return result;
  }

  /**
   * Ghi đè cache cây FUNCTIONS (sau khi BE trả về): memory + localStorage.
   */
  public saveFunctionTree(tree: FunctionNodeDto[]): void {
    const cloned = TreeUtils.cloneTree(tree);
    const normalizeOverview = (nodes: FunctionNodeDto[]) =>
      nodes.forEach((node) => {
        if (node.functionCode === OVERVIEW) {
          if (node.url === LEGACY_OVERVIEW_PATH) node.url = OVERVIEW_PATH;
          if (node.titleKey === 'dashboard') node.titleKey = 'overview';
          if (node.titleName?.en === 'Dashboard') node.titleName.en = 'Overview';
        }
        if (node.children) normalizeOverview(node.children);
      });
    normalizeOverview(cloned);
    const errors = TreeUtils.validateFunctionTree(cloned);
    if (errors.length > 0) {
      console.warn('[accessControl] Tree validation issues:', errors);
    }
    const entities = cloned.map((n) => FunctionNodeEntity.fromDto(n));
    const persisted = entities.map((e) => e.toDto());
    this.cachedFunctionTree = persisted;
    this.buildLookupMaps(persisted);
    try {
      localStorage.setItem(STORAGE_KEYS.FUNCTION, JSON.stringify(persisted));
    } catch {
      /* private mode */
    }
    this.notifyUpdate();
  }

  /**
   * Map role code → function codes từ cache roles đã nạp qua API.
   */
  public getRoleFunctionCodesMap(): Record<string, string[]> {
    const map: Record<string, string[]> = {};
    (this.cachedRoles || []).forEach((r) => {
      map[r.code] = r.functionCodes || [];
    });
    return map;
  }

  /**
   * Find a function node by its code using O(1) map lookup.
   * Ensures lookup maps are built from the current tree first.
   */
  public findNodeByCodeFast(functionCode: string): FunctionNodeDto | null {
    if (this.functionCodeToNodeMap.size === 0) {
      this.getFunctionTree();
    }
    return this.functionCodeToNodeMap.get(functionCode) ?? null;
  }

  /**
   * Cascade grant helper for the admin permission panel (tick-time cascade).
   * Xem TreeUtils.collectActiveDescendantFunctionCodes.
   */
  public collectActiveDescendantFunctionCodes(parentCode: string): string[] {
    return TreeUtils.collectActiveDescendantFunctionCodes(this.getFunctionTree(), parentCode);
  }

  /**
   * Tri-state route resolution — nguồn duy nhất cho router guard
   * (xem Grants.resolveRouteAccess). Vô hiệu hóa → 404, thiếu grant → 403.
   */
  public resolveRouteAccess(targetPath: string, userRoles?: string[] | string): 'allowed' | 'forbidden' | 'notFound' {
    if (!this.cachedFunctionTree?.length) return 'forbidden';
    return Grants.resolveRouteAccess(this.getFunctionTree(), targetPath, (code) =>
      this.hasGrantedFunctionCode(code, userRoles) ||
      (code === COMMUNICATION_NOTIFICATION && (this.hasGrantedFunctionCode(COMMUNICATION_NOTIFICATION_INBOX, userRoles) ||
        this.hasGrantedFunctionCode(COMMUNICATION_NOTIFICATION_VIEW, userRoles))),
    );
  }

  private getActiveFunctionTree(): FunctionNodeDto[] {
    return TreeUtils.filterActiveNodes(this.getFunctionTree());
  }

  /** Sắp xếp cây theo sortOrder — giữ wrapper vì FunctionTreePanel dùng trực tiếp. */
  public sortFunctionTree(nodes: FunctionNodeDto[]): FunctionNodeDto[] {
    return TreeUtils.sortFunctionTree(nodes);
  }

  /** Chỉ dùng quyền BE cấp trong phiên; cache và role truyền vào không tự cấp quyền. */
  public getGrantedFunctionCodes(_userRoles?: string[] | string): string[] {
    const snapshot = this.verifiedPermissions;
    if (snapshot?.sessionKey !== this.permissionSessionKey()) return [];
    return [...snapshot.codes];
  }

  // ── Grants riêng theo user (ngoại lệ cộng thêm ngoài vai trò) ──────────
  // Đọc qua API, cache memory theo subject. Không còn localStorage.

  /** Grants riêng của 1 user từ cache memory (đã nạp qua fetchUserGrants). */
  public getUserGrants(subject: string): string[] {
    const key = String(subject || '').trim();
    if (!key) return [];
    const hit = this.userGrantsCache.get(key);
    if (hit) return [...hit];
    const lowered = key.toLowerCase();
    for (const [k, v] of this.userGrantsCache) {
      if (k.toLowerCase() === lowered) return [...v];
    }
    return [];
  }

  /**
   * Grants riêng của 1 user từ BE (ghi cache memory).
   */
  public async fetchUserGrants(subject: string): Promise<string[]> {
    const key = String(subject || '').trim();
    if (!key) return [];
    this.requireAccess(SYSTEM_ACCESS_CONTROL_USER_VIEW);
    const response = await accessControlEndpoints.getUserGrants(key);
    const data = unwrapData(response);
    if (response.success && Array.isArray(data)) {
      const clean = normalizeGrantCodes(data);
      this.userGrantsCache.set(key, clean);
      return [...clean];
    }
    if (!response.success) throw toApiResponseError(response);
    throw toApiResponseError(ApiResponse.error('Invalid user grants response.', 500));
  }

  public async exportUserGrants(
    filters: Omit<UserGrantSearchPayload, 'pageIndex' | 'pageSize'>,
  ): Promise<UserGrantTransferRow[]> {
    this.requireAccess(SYSTEM_ACCESS_CONTROL_CONFIG_EXPORT);
    const rows: UserGrantTransferRow[] = [];
    let pageIndex = 1;
    let totalPages: number;
    do {
      const page = await this.searchUsers({ ...filters, pageIndex, pageSize: USER_GRANT_EXPORT_PAGE_SIZE });
      const batch = await runBatchOperations(
        page.items,
        async (user) => ({
          username: user.username,
          functionCodes: await this.fetchUserGrants(user.username),
        }),
        USER_GRANT_READ_CONCURRENCY,
      );
      if (batch.failed.length) throw batch.failed[0].error;
      rows.push(...batch.succeeded.map((item) => item.value));
      totalPages = page.totalPages;
      pageIndex++;
    } while (pageIndex <= totalPages);
    return rows;
  }

  public async importUserGrants(
    rows: readonly UserGrantTransferRow[],
  ): Promise<BatchResult<UserGrantTransferRow, void>> {
    this.requireAccess(SYSTEM_ACCESS_CONTROL_CONFIG_IMPORT);
    const tree = await this.fetchFunctionTree();
    for (const row of rows) {
      for (const code of row.functionCodes) {
        if (!TreeUtils.findNodeByCode(tree, code)) throw new UserGrantCsvError('function', code);
      }
    }
    return runBatchOperations(rows, (row) => this.setUserGrants(row.username, row.functionCodes));
  }

  /**
   * Gán grants riêng cho user qua BE + tính lại list hiệu lực + bắn event.
   * BE lỗi thì throw để UI báo — không còn fallback local.
   */
  public async setUserGrants(
    subject: string,
    codes: string[],
    requiredPermission = SYSTEM_ACCESS_CONTROL_USER_GRANTS_SAVE,
  ): Promise<void> {
    this.requireAccess(requiredPermission);
    const key = String(subject || '').trim();
    if (!key) throw new Error('Thiếu định danh user (sub/username).');
    const clean = normalizeGrantCodes(codes);
    const response = await accessControlEndpoints.updateUserGrants(key, { functionCodes: clean });
    if (!response.success) {
      throw new Error(response.message || 'Không lưu được grants.');
    }
    this.userGrantsCache.set(key, clean);
    await this.fetchMeAuthorization();
    this.notifyUpdate();
  }

  /**
   * Lấy cây chức năng đã lọc theo quyền của user.
   * @param userRoles - Vai trò của user
   * @returns Cây chức năng chỉ chứa các node user có quyền
   */
  public getVisibleFunctionTree(userRoles?: string[] | string): FunctionNodeDto[] {
    return TreeUtils.mapFunctionTreeByCodes(this.getFunctionTree(), this.getGrantedFunctionCodes(userRoles));
  }

  /**
   * Lấy cây navigation đã lọc theo quyền của user.
   * @param userRoles - Vai trò của user
   * @returns Cây chức năng chỉ chứa các node menu/nav user có quyền
   */
  public getVisibleNavTree(userRoles?: string[] | string): FunctionNodeDto[] {
    return TreeUtils.getVisibleNavTree(this.getFunctionTree(), this.getGrantedFunctionCodes(userRoles));
  }

  /**
   * Chặn gọi API khi thiếu quyền — throw để caller báo, không cho request đi.
   * Cần ÍT NHẤT 1 trong các mã truyền vào. Không dùng cho các fetch nền của
   * chính hệ phân quyền (me/tree/roles) và gate UI (đã có FunctionGate).
   */
  public requireAccess(...codes: string[]): void {
    if (String(import.meta.env.VITE_ACCESS_CONTROL_BYPASS || '').toLowerCase() === 'true') return;
    const clean = codes.map((c) => String(c || '').trim()).filter(Boolean);
    if (clean.length === 0) return;
    if (clean.some((c) => this.hasGrantedFunctionCode(c))) return;
    throw new Error('Bạn không có quyền thực hiện thao tác này!');
  }

  /**
   * Kiểm tra user có quyền truy cập function code cụ thể không.
   * @param functionCode - Mã chức năng cần kiểm tra
   * @param userRoles - Vai trò của user
   * @returns true nếu user có quyền và node đang hoạt động
   */
  public hasGrantedFunctionCode(functionCode: string, userRoles?: string[] | string): boolean {
    const code = String(functionCode || '').trim();
    if (!code) return false;
    const codes = this.getGrantedFunctionCodes(userRoles);
    if (codes.length === 0) return false;
    const node = this.findNodeByCodeFast(code);
    if (!node) return Grants.hasGrantedCode(codes, code, true);
    // MODULE là container: không check quyền riêng, chỉ cần node đang bật.
    if (node.type === 'MODULE') return node.status === FUNCTION_STATUS.ACTIVE;
    return Grants.hasGrantedCode(codes, code, node.status === FUNCTION_STATUS.ACTIVE);
  }

  /**
   * Nạp quyền từ BE vào memory, localStorage chỉ là bản sao để kiểm tra.
   * Lỗi tải quyền thì đóng quyền; bỏ qua response của phiên/request cũ.
   */
  public async fetchMeAuthorization(): Promise<MeAuthorizationResponseDto> {
    const generation = this.authorizationGeneration;
    const request = ++this.permissionRequest;
    const sessionKey = this.permissionSessionKey();
    if (!sessionKey) {
      this.verifiedPermissions = null;
      return { functionCodes: [], functionTree: [], source: 'cache' };
    }
    let codes: string[];
    try {
      codes = await this.fetchMyPermissionCodes();
    } catch (error) {
      if (
        generation !== this.authorizationGeneration ||
        request !== this.permissionRequest ||
        sessionKey !== this.permissionSessionKey()
      )
        return { functionCodes: [], functionTree: [], source: 'cache' };
      this.verifiedPermissions = null;
      this.writePermissionList([]);
      throw error;
    }
    if (
      generation !== this.authorizationGeneration ||
      request !== this.permissionRequest ||
      sessionKey !== this.permissionSessionKey()
    )
      return { functionCodes: [], functionTree: [], source: 'cache' };
    this.verifiedPermissions = { sessionKey, codes: Object.freeze([...codes]) };
    this.writePermissionList(codes);
    return { functionCodes: [...codes], functionTree: this.getFunctionTree(), source: 'api' };
  }

  /** Codes hiệu lực của chính mình: API gọn mới trước, legacy sau. */
  private async fetchMyPermissionCodes(): Promise<string[]> {
    const response = await accessControlEndpoints.getMyFunctionCodes();
    if (!isSuccessfulResponse(response) && (response.code === 404 || response.code === 405)) {
      const legacy = await accessControlEndpoints.getMeAuthorization();
      if (!isSuccessfulResponse(legacy)) throw toApiResponseError(legacy);
      const legacyData: any = unwrapData(legacy);
      if (Array.isArray(legacyData?.functionCodes)) {
        return normalizeGrantCodes(legacyData.functionCodes);
      }
    } else {
      if (!isSuccessfulResponse(response)) throw toApiResponseError(response);
      const apiData: any = unwrapData(response);
      const raw: unknown = Array.isArray(apiData) ? apiData : apiData?.functionCodes;
      if (Array.isArray(raw)) return normalizeGrantCodes(raw);
    }
    throw toApiResponseError(ApiResponse.error('Invalid authorization response.', 500));
  }

  /**
   * FUNCTIONS: có cache memory đã tải từ BE thì dùng ngay,
   * trống mới gọi BE rồi ghi cache. Phiên đăng nhập mới xóa cache trước
   * bootstrap; các màn hình trong cùng phiên dùng lại cây đã tải.
   */
  public async ensureFunctionTreeLoaded(): Promise<FunctionNodeDto[]> {
    const cached = this.getFunctionTree();
    if (cached.length > 0) return cached;
    return this.fetchFunctionTree();
  }

  /**
   * Cây quyền suy ra — tính trực tiếp từ function tree mỗi lần gọi, KHÔNG
   * persist (trước đây cache riêng, vừa stale vừa thừa). Cây nhỏ (~100 node).
   */
  /**
   * Lấy cây quyền đã lọc chỉ chứa các node đang hoạt động.
   * @returns Cây quyền dạng PermissionNodeDto
   */
  public getPermissionTree(): PermissionNodeDto[] {
    return TreeUtils.buildPermissionTreeFromFunctionTree(this.getActiveFunctionTree());
  }

  /**
   * Danh sách vai trò từ cache memory (đã nạp qua fetchRoles).
   */
  public getRoles(): RoleResponseDto[] {
    return [...(this.cachedRoles || [])];
  }

  /**
   * Ghi đè cache vai trò (sau khi BE trả về).
   */
  public saveRoles(roles: RoleResponseDto[]): void {
    this.cachedRoles = roles.map((r) => RoleEntity.fromDto(AccessControlMapper.toRoleResponseDto(r)).toDto());
    this.notifyUpdate();
  }

  /**
   * API-ready detail loader for the role form (GET /api/v1/authorization/roles/{roleCode}).
   */
  /**
   * Tìm vai trò theo role code từ cache đã nạp qua API.
   * @param roleCode - Mã vai trò cần tìm
   * @returns Role response DTO hoặc null nếu không tìm thấy
   */
  public getRoleByCode(roleCode: string): RoleResponseDto | null {
    const normalizedCode = String(roleCode || '').trim();
    if (!normalizedCode) return null;
    const role = this.getRoles().find((r) => r.code.toLowerCase() === normalizedCode.toLowerCase());
    return role ? AccessControlMapper.toRoleResponseDto(role) : null;
  }

  /**
   * Fetch danh sách vai trò từ BE (ghi cache). Lỗi → trả cache cũ.
   */
  public async fetchRoles(): Promise<RoleResponseDto[]> {
    this.requireAccess(SYSTEM_ACCESS_CONTROL_ROLE_VIEW);
    const response = await accessControlEndpoints.getRoles();
    const data = unwrapData(response);
    if (response.success && Array.isArray(data) && data.length > 0) {
      const roles = data.map((r, idx) => AccessControlMapper.toRoleResponseDto(r, idx));
      this.saveRoles(roles);
      return roles;
    }
    console.warn('[accessControl] getRoles failed, using cache.', {
      success: response.success,
      code: (response as any)?.code,
      message: response.message,
    });
    return this.getRoles();
  }

  /**
   * Chi tiết vai trò từ BE theo code, không có → null.
   */
  public async fetchRoleByCode(roleCode: string): Promise<RoleResponseDto | null> {
    const normalizedCode = String(roleCode || '').trim();
    if (!normalizedCode) return null;
    this.requireAccess(SYSTEM_ACCESS_CONTROL_ROLE_VIEW);
    const response = await accessControlEndpoints.getRoleByCode(normalizedCode);
    const data = unwrapData(response);
    if (response.success && data) {
      return AccessControlMapper.toRoleResponseDto(data);
    }
    return this.getRoleByCode(normalizedCode);
  }

  /**
   * Tìm kiếm roles phân trang qua BE (POST roles/search, mẫu stock-center).
   * cleanPayload lược field rỗng; thiếu VIEW thì throw, không cho request đi.
   * BE PageResult: { success, data:[rows], totalItems, pageIndex, pageSize,
   * totalPages } — rows gọn (count, KHÔNG kèm functionCodes).
   */
  public async searchRoles(payload: RoleSearchPayload): Promise<SearchPage<RoleResponseDto>> {
    this.requireAccess(SYSTEM_ACCESS_CONTROL_ROLE_VIEW);
    const clean = cleanPayload({
      keyword: payload.keyword,
      status: payload.status,
      codes: payload.codes,
      hasGrants: payload.hasGrants,
      pageIndex: Math.max(1, Number(payload.pageIndex) || 1),
      pageSize: Math.max(1, Number(payload.pageSize) || 6),
    });
    const response = await accessControlEndpoints.searchRoles(clean as RoleSearchPayload);
    // Envelope BE nằm nguyên ở response.data (ApiClient không bóc PageResult).
    const envelope: any = (response as any)?.data ?? null;
    if (!response.success || !envelope) {
      throw new Error(response.message || 'Tìm kiếm vai trò thất bại.');
    }
    const rawItems = Array.isArray(envelope.data) ? envelope.data : [];
    const items = rawItems.map((r: any, idx: number) => AccessControlMapper.toRoleResponseDto(r, idx));
    return {
      items,
      total: Number(envelope.totalItems ?? items.length),
      pageIndex: Number(envelope.pageIndex ?? clean.pageIndex ?? 1),
      pageSize: Number(envelope.pageSize ?? clean.pageSize ?? items.length),
      totalPages: Number(envelope.totalPages ?? 0),
    };
  }

  /**
   * Tìm kiếm user grants phân trang qua BE (POST users/search).
   * Dòng gọn { username, grantsCount } — click mới fetch codes chi tiết.
   */
  public async searchUsers(payload: UserGrantSearchPayload): Promise<SearchPage<UserGrantRowDto>> {
    this.requireAccess(SYSTEM_ACCESS_CONTROL_USER_VIEW);
    const clean = cleanPayload({
      keyword: payload.keyword,
      usernames: payload.usernames,
      hasGrants: payload.hasGrants,
      pageIndex: Math.max(1, Number(payload.pageIndex) || 1),
      pageSize: Math.max(1, Number(payload.pageSize) || 6),
    });
    const response = await accessControlEndpoints.searchUsers(clean as UserGrantSearchPayload);
    const envelope: any = (response as any)?.data ?? null;
    if (!response.success || !envelope) {
      throw new Error(response.message || 'Tìm kiếm user thất bại.');
    }
    const rawItems: any[] = Array.isArray(envelope.data) ? envelope.data : [];
    const items: UserGrantRowDto[] = rawItems
      .map((r: any) => ({
        username: String(r?.username ?? ''),
        grantsCount: Number(r?.grantsCount ?? 0),
      }))
      .filter((r) => r.username);
    return {
      items,
      total: Number(envelope.totalItems ?? items.length),
      pageIndex: Number(envelope.pageIndex ?? clean.pageIndex ?? 1),
      pageSize: Number(envelope.pageSize ?? clean.pageSize ?? items.length),
      totalPages: Number(envelope.totalPages ?? 0),
    };
  }

  /**
   * Tải cây chức năng MỚI từ BE (xóa memory cache trước để UI nhận reference mới).
   * Lỗi được chuyển cho caller, không coi cache cũ là kết quả tải thành công.
   */
  public async fetchFunctionTree(): Promise<FunctionNodeDto[]> {
    const generation = this.authorizationGeneration;
    const sessionKey = this.permissionSessionKey();
    if (!sessionKey) return [];
    const response = await accessControlEndpoints.getFunctionTree();
    if (generation !== this.authorizationGeneration || sessionKey !== this.permissionSessionKey()) return [];
    const data = unwrapData(response);
    if (isSuccessfulResponse(response) && Array.isArray(data)) {
      this.saveFunctionTree(data);
      return TreeUtils.cloneTree(data);
    }
    if (!isSuccessfulResponse(response)) throw toApiResponseError(response);
    throw toApiResponseError(ApiResponse.error('Invalid function tree response.', 500));
  }

  /**
   * Chi tiết function node từ BE theo code, không có → null.
   */
  public async fetchFunctionNodeByCode(functionCode: string): Promise<FunctionNodeDto | null> {
    const normalizedCode = String(functionCode || '').trim();
    if (!normalizedCode) return null;
    const response = await accessControlEndpoints.getFunctionNodeByCode(normalizedCode);
    const data = unwrapData(response);
    if (response.success && data) {
      return data;
    }
    return this.getFunctionNodeByCode(normalizedCode);
  }

  /** Gợi ý loại node con — giữ wrapper vì FunctionNodeModal dùng trực tiếp. */
  public getSuggestedChildType(parentType?: FunctionNodeDto['type']): FunctionNodeDto['type'] {
    return TreeUtils.getSuggestedChildType(parentType);
  }

  /**
   * Tính sortOrder tiếp theo cho node con.
   * @param parentId - ID (guid string) của node cha (null/undefined cho node gốc)
   */
  public getNextChildSortOrder(parentId: string | null | undefined): number {
    const parent = this.getFunctionNodeById(parentId);
    const siblings = parent ? parent.children || [] : this.getFunctionTree();
    const maxSortOrder = siblings.reduce((max, node) => Math.max(max, Number(node.sortOrder || 0)), 0);
    return maxSortOrder + 1;
  }

  /**
   * Tìm function node theo function code (trả về clone).
   * @param functionCode - Mã chức năng cần tìm
   * @returns Function node DTO (clone) hoặc null nếu không tìm thấy
   */
  public getFunctionNodeByCode(functionCode: string): FunctionNodeDto | null {
    const normalizedCode = String(functionCode || '').trim();
    if (!normalizedCode) return null;
    return TreeUtils.cloneFunctionNode(TreeUtils.findNodeByCode(this.getFunctionTree(), normalizedCode));
  }

  /**
   * Tìm function node theo ID guid (trả về clone).
   */
  public getFunctionNodeById(id: string | null | undefined): FunctionNodeDto | null {
    if (id === null || id === undefined) return null;
    return TreeUtils.cloneFunctionNode(TreeUtils.findNodeById(this.getFunctionTree(), String(id)));
  }

  /**
   * Tạo vai trò mới qua BE. Lỗi thì throw để UI báo.
   */
  public async createRole(role: Omit<RoleResponseDto, 'id' | 'usersCount'>): Promise<RoleResponseDto> {
    this.requireAccess(SYSTEM_ACCESS_CONTROL_ROLE_CREATE);
    const functionCodes = Array.isArray(role.functionCodes) ? role.functionCodes : [];
    const payload = {
      code: role.code,
      name: role.name,
      description: role.description || '',
      status: role.status || 'active',
      functionCodes,
    };

    const response = await accessControlEndpoints.createRole(payload);
    const data = unwrapData(response);
    if (response.success && data) {
      const created = RoleEntity.fromDto(AccessControlMapper.toRoleResponseDto(data)).toDto();
      this.saveRoles([...this.getRoles(), created]);
      return created;
    }
    throw new Error(response.message || 'Không tạo được vai trò.');
  }

  /**
   * Cập nhật vai trò qua BE. Lỗi thì throw để UI báo.
   */
  public async updateRole(roleCode: string, patch: Partial<RoleResponseDto>): Promise<RoleResponseDto> {
    this.requireAccess(SYSTEM_ACCESS_CONTROL_ROLE_EDIT);
    return this.putRole(roleCode, patch);
  }

  /** PUT role dùng chung (updateRole đòi EDIT_ROLE, updateRoleFunctionCodes đòi SAVE). */
  private async putRole(roleCode: string, patch: Partial<RoleResponseDto>): Promise<RoleResponseDto> {
    const response = await accessControlEndpoints.updateRole(roleCode, patch);
    const data = unwrapData(response);
    if (response.success && data) {
      const updated = RoleEntity.fromDto(AccessControlMapper.toRoleResponseDto(data)).toDto();
      const roles = this.getRoles();
      const idx = roles.findIndex((r) => r.code === roleCode);
      if (idx >= 0) {
        roles[idx] = updated;
        this.saveRoles(roles);
      }
      return updated;
    }
    throw new Error(response.message || 'Không cập nhật được vai trò.');
  }

  /**
   * Cập nhật function codes của vai trò và refresh session.
   * @param roleCode - Mã vai trò cần cập nhật
   * @param functionCodes - Danh sách function codes mới
   * @returns Role response DTO đã cập nhật hoặc null
   */
  public async updateRoleFunctionCodes(roleCode: string, functionCodes: string[]): Promise<RoleResponseDto | null> {
    // Lưu quyền vai trò = thao tác SAVE (khác với sửa thông tin role = EDIT_ROLE).
    this.requireAccess(SYSTEM_ACCESS_CONTROL_ROLE_GRANTS_SAVE);
    // Persist exactly the staged selection. The parent->children cascade runs at
    // TICK time inside FunctionTreePanel (handleCheck) so the admin keeps
    // fine-grained control: tick CHA auto-ticks every CON, but an individually
    // unticked CON must stay unticked after save (deep UI config requirement).
    const updated = await this.putRole(roleCode, { functionCodes });
    // Tính lại list hiệu lực (role mới ∪ riêng của mình) rồi báo UI.
    // Sidebar / route guard / gate re-render ngay, không cần đăng nhập lại.
    await this.refreshActiveSessionAfterRoleUpdate();
    return updated;
  }

  /**
   * Tính lại USER_PERMISSION_LIST từ BE rồi bắn event. Gọi sau mọi thay đổi
   * quyền ảnh hưởng user hiện tại: sửa role, gán grants riêng.
   */
  private async refreshActiveSessionAfterRoleUpdate(): Promise<void> {
    try {
      await this.fetchMeAuthorization();
      this.notifyUpdate();
    } catch (e) {
      console.warn('Failed to refresh active session after role update', e);
    }
  }

  /**
   * Xóa vai trò qua BE. Lỗi thì throw để UI báo.
   */
  public async deleteRole(roleCode: string): Promise<boolean> {
    this.requireAccess(SYSTEM_ACCESS_CONTROL_ROLE_DELETE);
    const response = await accessControlEndpoints.deleteRole(roleCode);
    if (response.success) {
      this.saveRoles(this.getRoles().filter((r) => r.code !== roleCode));
      return true;
    }
    throw new Error(response.message || 'Không xóa được vai trò.');
  }

  public async upgradeRolesToOwner(roleCodes: string[]): Promise<RoleOwnerUpgradeResponseDto> {
    this.requireAccess(SYSTEM_ACCESS_CONTROL_ROLE_OWNER_UPDATE);
    const normalized = [...new Set(roleCodes.map((code) => String(code).trim()).filter(Boolean))];
    if (normalized.length === 0) throw new Error('Vui lòng chọn ít nhất một vai trò.');

    const response = await accessControlEndpoints.upgradeRolesToOwner({ roleCodes: normalized });
    const data = unwrapData(response);
    if (!response.success || !data) {
      throw new Error(response.message || 'Không thể nâng cấp vai trò lên Owner.');
    }
    await this.refreshActiveSessionAfterRoleUpdate();
    return data as RoleOwnerUpgradeResponseDto;
  }

  public async downgradeRolesFromOwner(roleCodes: string[]): Promise<RoleOwnerDowngradeResponseDto> {
    this.requireAccess(SYSTEM_ACCESS_CONTROL_ROLE_OWNER_UPDATE);
    const normalized = [...new Set(roleCodes.map((code) => String(code).trim()).filter(Boolean))];
    if (normalized.length === 0) throw new Error('Select at least one Owner role.');

    const response = await accessControlEndpoints.downgradeRolesFromOwner({ roleCodes: normalized });
    const data = unwrapData(response);
    if (!response.success || !data) {
      throw new Error(response.message || 'Failed to downgrade Owner roles.');
    }
    await this.refreshActiveSessionAfterRoleUpdate();
    return data as RoleOwnerDowngradeResponseDto;
  }

  public async changeRolesOwner(
    promoteRoleCodes: string[],
    demoteRoleCodes: string[],
  ): Promise<{
    promoted: RoleOwnerUpgradeResponseDto | null;
    demoted: RoleOwnerDowngradeResponseDto | null;
  }> {
    this.requireAccess(SYSTEM_ACCESS_CONTROL_ROLE_OWNER_UPDATE);
    const normalize = (codes: string[]) => [...new Set(codes.map((code) => String(code).trim()).filter(Boolean))];
    const promote = normalize(promoteRoleCodes);
    const demote = normalize(demoteRoleCodes);
    const [promoteResponse, demoteResponse] = await Promise.all([
      promote.length ? accessControlEndpoints.upgradeRolesToOwner({ roleCodes: promote }) : null,
      demote.length ? accessControlEndpoints.downgradeRolesFromOwner({ roleCodes: demote }) : null,
    ]);
    const promoted = promoteResponse ? (unwrapData(promoteResponse) as RoleOwnerUpgradeResponseDto | null) : null;
    const demoted = demoteResponse ? (unwrapData(demoteResponse) as RoleOwnerDowngradeResponseDto | null) : null;
    if (
      (promoteResponse && (!promoteResponse.success || !promoted)) ||
      (demoteResponse && (!demoteResponse.success || !demoted))
    ) {
      throw new Error(promoteResponse?.message || demoteResponse?.message || 'Failed to update role ownership.');
    }
    await this.refreshActiveSessionAfterRoleUpdate();
    return { promoted, demoted };
  }

  /**
   * Tạo function node mới qua BE (parentId là guid string của node cha).
   */
  public async createFunctionNode(
    nodeData: Partial<FunctionNodeDto> & { parentId?: string | null },
  ): Promise<FunctionNodeDto> {
    this.requireAccess(SYSTEM_ACCESS_CONTROL_FUNCTION_CREATE);
    const parent = nodeData.parentId ? this.getFunctionNodeById(nodeData.parentId) : null;
    const suggestedType = nodeData.type || TreeUtils.getSuggestedChildType(parent?.type || 'MODULE');

    const payload = {
      functionCode: nodeData.functionCode,
      titleName: nodeData.titleName,
      type: suggestedType,
      parentId: nodeData.parentId ?? null,
      url: nodeData.url,
      icon: nodeData.icon,
      sortOrder: nodeData.sortOrder,
      status: nodeData.status ?? 1,
    };

    const response = await accessControlEndpoints.createFunctionNode(payload);
    const data = unwrapData(response);
    if (response.success && data) {
      const created = FunctionNodeEntity.fromDto(data).toDto();
      const tree = this.getFunctionTree();
      if (created.parentId) {
        const parentNode = TreeUtils.findNodeById(tree, created.parentId);
        if (parentNode) {
          parentNode.children = [...(parentNode.children || []), created];
        } else {
          tree.push(created);
        }
      } else {
        tree.push(created);
      }
      this.saveFunctionTree(tree);
      return created;
    }
    throw new Error(response.message || 'Không tạo được chức năng.');
  }

  /**
   * Cập nhật function node qua BE. Lỗi thì throw để UI báo.
   */
  public async updateFunctionNode(
    functionCode: string,
    patch: Partial<FunctionNodeDto>,
    requiredPermission = SYSTEM_ACCESS_CONTROL_FUNCTION_EDIT,
  ): Promise<FunctionNodeDto> {
    this.requireAccess(requiredPermission);
    const response = await accessControlEndpoints.updateFunctionNode(functionCode, patch);
    const data = unwrapData(response);
    if (response.success && data) {
      const updated = FunctionNodeEntity.fromDto(data).toDto();
      const tree = this.getFunctionTree();
      const walk = (nodes: FunctionNodeDto[]): boolean => {
        for (let i = 0; i < nodes.length; i++) {
          if (nodes[i].functionCode === functionCode) {
            nodes[i] = { ...nodes[i], ...updated, children: nodes[i].children };
            return true;
          }
          if (nodes[i].children && walk(nodes[i].children!)) return true;
        }
        return false;
      };
      if (!walk(tree)) tree.push(updated);
      this.saveFunctionTree(tree);
      return updated;
    }
    throw new Error(response.message || 'Không cập nhật được chức năng.');
  }

  public async toggleFunctionNodeStatus(functionCode: string, status: 0 | 1): Promise<void> {
    await this.updateFunctionNode(functionCode, { status }, SYSTEM_ACCESS_CONTROL_FUNCTION_TOGGLE);
  }

  public async reorderFunctionNodes(sourceCode: string, targetCode: string): Promise<void> {
    this.requireAccess(SYSTEM_ACCESS_CONTROL_FUNCTION_REORDER);
    const source = this.findNodeByCodeFast(sourceCode);
    const target = this.findNodeByCodeFast(targetCode);
    if (!source || !target) return;
    if (source.parentId !== target.parentId || source.sortOrder === target.sortOrder) return;

    const sourceSortOrder = source.sortOrder;
    await this.updateFunctionNode(sourceCode, { sortOrder: target.sortOrder }, SYSTEM_ACCESS_CONTROL_FUNCTION_REORDER);
    await this.updateFunctionNode(targetCode, { sortOrder: sourceSortOrder }, SYSTEM_ACCESS_CONTROL_FUNCTION_REORDER);
  }

  /**
   * Xóa function node qua BE. Lỗi thì throw để UI báo.
   */
  public async deleteFunctionNode(functionCode: string): Promise<boolean> {
    this.requireAccess(SYSTEM_ACCESS_CONTROL_FUNCTION_DELETE);
    const response = await accessControlEndpoints.deleteFunctionNode(functionCode);
    if (response.success) {
      const tree = this.getFunctionTree();
      const removeFromTree = (nodes: FunctionNodeDto[]): FunctionNodeDto[] => {
        return nodes.filter((node) => {
          if (node.functionCode === functionCode) return false;
          if (node.children) node.children = removeFromTree(node.children);
          return true;
        });
      };
      this.saveFunctionTree(removeFromTree(tree));
      return true;
    }
    throw new Error(response.message || 'Không xóa được chức năng.');
  }

  public async deleteFunctionNodes(functionCodes: string[]): Promise<boolean> {
    this.requireAccess(SYSTEM_ACCESS_CONTROL_FUNCTION_DELETE_MANY);
    const response = await accessControlEndpoints.deleteFunctionNodes(functionCodes);
    if (!response.success) throw new Error(response.message || 'Xóa nhiều chức năng thất bại.');
    return true;
  }

  public async exportFunctionTree(): Promise<ExportedFile> {
    // Quyền xuất danh sách độc lập với quyền sửa chức năng.
    this.requireAccess(SYSTEM_ACCESS_CONTROL_FUNCTION_EXPORT);
    const response = await accessControlEndpoints.exportFunctionTree();
    if (!response.success) throw new Error(response.message || 'Không thể xuất danh sách chức năng.');
    return extractExportedFile(unwrapData(response), 'function-tree');
  }

  public async exportRoles(): Promise<ExportedFile> {
    this.requireAccess(SYSTEM_ACCESS_CONTROL_CONFIG_EXPORT);
    const response = await accessControlEndpoints.exportRoles();
    if (!response.success) throw new Error(response.message || 'Xuất danh sách vai trò thất bại.');
    return extractExportedFile(unwrapData(response), 'roles');
  }

  public async importFunctionTree(file: File): Promise<any> {
    this.requireAccess(SYSTEM_ACCESS_CONTROL_FUNCTION_IMPORT);
    const response = await accessControlEndpoints.importFunctionTree(file);
    if (!response.success) throw new Error(response.message || 'Không thể nhập danh sách chức năng.');
    return unwrapData(response);
  }

  /** Xóa toàn bộ cache cấu hình (đổi tài khoản/token) — fetch lại sau. */
  public clearConfigCache(): void {
    this.authorizationGeneration++;
    this.verifiedPermissions = null;
    this.cachedFunctionTree = null;
    this.cachedRoles = null;
    this.userGrantsCache.clear();
    this.functionCodeToNodeMap.clear();
    this.urlToFunctionCodeMap.clear();
    try {
      localStorage.removeItem(STORAGE_KEYS.FUNCTION);
    } catch {
      /* private mode */
    }
  }

  /** Cache thay đổi chỉ là tín hiệu; tải đúng nguồn từ BE, gộp các lần báo dồn. */
  public subscribeAuthorizationStorage(): () => void {
    const refreshers = new Map<string, () => Promise<unknown>>([
      [STORAGE_KEYS.USER_PERMISSION_LIST, () => this.fetchMeAuthorization()],
      [STORAGE_KEYS.FUNCTION, () => this.fetchFunctionTree()],
    ]);
    const running = new Set<string>();
    const pending = new Set<string>();
    let active = true;
    const refresh = async (key: string, load: () => Promise<unknown>) => {
      pending.add(key);
      if (running.has(key)) return;
      running.add(key);
      try {
        while (active && pending.delete(key)) {
          try {
            await load();
          } catch (error) {
            console.warn('subscribeAuthorizationStorage: Không tải được phân quyền từ máy chủ.', error);
          }
          if (active) this.notifyUpdate();
        }
      } finally {
        running.delete(key);
      }
    };
    const onStorage = (event: StorageEvent) => {
      if (event.storageArea && event.storageArea !== localStorage) return;
      const load = event.key ? refreshers.get(event.key) : undefined;
      if (load && event.key) void refresh(event.key, load);
    };
    window.addEventListener('storage', onStorage);
    return () => {
      active = false;
      pending.clear();
      window.removeEventListener('storage', onStorage);
    };
  }

  private notifyUpdate(): void {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('access-control-update'));
    }
  }
}

export const accessControlService = new AccessControlService();

function isSuccessfulResponse(response: { success: boolean; data?: unknown }): boolean {
  const body = response.data;
  return response.success && !(body && typeof body === 'object' && 'success' in body && body.success === false);
}

/**
 * Bóc envelope BE: ApiClient nhét nguyên JSON BE ({success,code,message,data})
 * vào response.data (xem VatService.getConfig) nên DTO thật nằm ở .data.data.
 * Trả thẳng khi BE trả raw (array/object DTO, không envelope).
 */
function unwrapData<T>(response: { data?: T | null }): any {
  const raw: any = (response as any)?.data ?? null;
  if (
    raw &&
    typeof raw === 'object' &&
    !Array.isArray(raw) &&
    (raw as any).data !== undefined &&
    ((raw as any).success !== undefined || (raw as any).code !== undefined)
  ) {
    return (raw as any).data;
  }
  return raw;
}

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export interface ExportedFile {
  blob: Blob;
  fileName: string;
}

/** BE trả file Excel bọc trong IResult: data = { content: base64, fileName }. */
function base64ToBlob(base64: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.codePointAt(i) ?? 0;
  return new Blob([bytes], { type: XLSX_MIME });
}

function stampFileName(prefix: string): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  return `${prefix}-${stamp}.xlsx`;
}

/** Bóc file Excel từ envelope IResult: data = { content: base64, fileName }. */
function extractExportedFile(json: any, fallbackPrefix: string): ExportedFile {
  const file = json as { content?: string; fileName?: string } | undefined;
  if (!file?.content) {
    throw new Error('BE không trả về nội dung file Excel.');
  }
  return {
    blob: base64ToBlob(file.content),
    fileName: file.fileName || stampFileName(fallbackPrefix),
  };
}

/** Chuẩn hóa codes grants (uppercase, trim, unique). */
function normalizeGrantCodes(codes: unknown): string[] {
  const arr = Array.isArray(codes) ? codes : [];
  const out = new Set<string>();
  for (const c of arr) {
    const code = String(c || '')
      .trim()
      .toUpperCase();
    if (code) out.add(code);
  }
  return Array.from(out);
}
