/**
 * Data Transfer Objects (DTO) and Mapper for access-control (phân quyền) configuration.
 */

export interface PermissionNodeDto {
  key: string;
  title: string;
  titleName?: LocalizedTitleName;
  type: 'module' | 'menu' | 'ui_section' | 'action';
  code: string;
  path?: string;
  description?: string;
  children?: PermissionNodeDto[];
}

export interface LocalizedTitleName {
  vi?: string;
  en?: string;
  [languageCode: string]: string | undefined;
}

/** Identity SSO đọc trực tiếp từ store oidc-client (không qua blob trung gian). */
export interface OidcIdentity {
  sub: string;
  /** Username đăng nhập (preferred_username) — BE lưu grants theo userName. */
  username: string;
  roles: string[];
  name: string;
  email: string;
}

export type FunctionNodeType = 'MODULE' | 'MENU' | 'PAGE' | 'ROUTE' | 'SECTION' | 'ACTION' | 'FIELD' | 'COLUMN' | 'CARD' | 'WIDGET';

export interface FunctionNodeDto {
  id: string;
  functionCode: string;
  titleKey?: string;
  titleName?: LocalizedTitleName;
  type: FunctionNodeType;
  level: number;
  parentId: string | null;
  pathId: string;
  pathCode: string;
  icon?: string;
  url?: string;
  sortOrder: number;
  status: 0 | 1;
  children?: FunctionNodeDto[];
}


export interface MeAuthorizationResponseDto {
  functionCodes: string[];
  functionTree: FunctionNodeDto[];
  source?: 'api' | 'cache';
}

export interface RoleRequestDto {
  code: string;
  name: string;
  description: string;
  functionCodes?: string[];
}

export interface RoleOwnerUpgradeRequestDto {
  roleCodes: string[];
}

export interface RoleOwnerUpgradeResponseDto {
  upgradedRoleCodes: string[];
  alreadyOwnerRoleCodes: string[];
}

export interface RoleOwnerDowngradeResponseDto {
  downgradedRoleCodes: string[];
  alreadyRoleRoleCodes: string[];
}

export interface RoleResponseDto {
  id: string;
  code: string;
  name: string;
  description: string;
  usersCount: number;
  /** Chỉ có ở detail (GET roles/{code}); search gọn không kèm. */
  functionCodes: string[];
  status: 'active' | 'inactive';
  isSystemRole?: boolean;
  grantsAll?: boolean;
  /** Có ở search rows (hiển thị count không cần codes). */
  grantsCount?: number;
}

/** Payload tìm kiếm roles (POST roles/search) — mẫu SearchStockRequest. */
export interface RoleSearchPayload {
  keyword?: string;
  status?: string;
  codes?: string[];
  hasGrants?: boolean;
  pageIndex: number;
  pageSize: number;
}

/** Payload tìm kiếm user grants (POST users/search). */
export interface UserGrantSearchPayload {
  keyword?: string;
  usernames?: string[];
  hasGrants?: boolean;
  pageIndex: number;
  pageSize: number;
}

/** 1 dòng user trong kết quả search: gọn (count hiển thị, click mới fetch codes). */
export interface UserGrantRowDto {
  username: string;
  grantsCount: number;
}

/** Trang kết quả search (bóc từ PageResult BE: data/totalItems/...). */
export interface SearchPage<T> {
  items: T[];
  total: number;
  pageIndex: number;
  pageSize: number;
  totalPages: number;
}

export class AccessControlMapper {
  static toRoleResponseDto(raw: any, index?: number): RoleResponseDto {
    return {
      id: String(raw.id || `R-${String(index || Date.now()).padStart(2, '0')}`),
      code: String(raw.code || 'ROLE_CUSTOM'),
      name: String(raw.name || 'Vai trò tùy chỉnh'),
      description: String(raw.description || ''),
      usersCount: Number(raw.usersCount ?? 0),
      functionCodes: Array.isArray(raw.functionCodes) ? raw.functionCodes : [],
      status: raw.status === 'inactive' ? 'inactive' : 'active',
      isSystemRole: Boolean(raw.isSystemRole),
      grantsAll: Boolean(raw.grantsAll),
      grantsCount: raw.grantsCount !== undefined ? Number(raw.grantsCount) : undefined,
    };
  }

  static fromRoleRequestDto(dto: RoleRequestDto): RoleResponseDto {
    return {
      id: `R-${Math.floor(10 + Math.random() * 90)}`,
      code: dto.code.toUpperCase(),
      name: dto.name,
      description: dto.description || '',
      usersCount: 0,
      functionCodes: Array.isArray(dto.functionCodes) ? dto.functionCodes : [],
      status: 'active',
      isSystemRole: false
    };
  }
}
