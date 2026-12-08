import { WILDCARD_GRANT } from '@/constants/functionCodes';
import { FunctionNodeDto, RoleResponseDto } from '@/types/accessControlContracts';

export interface AccessControlStats {
  totalRoles: number;
  activeRoles: number;
  ownerRolesCount: number;
  customRolesCount: number;
  totalFunctions: number;
  totalModules: number;
  totalMenus: number;
  totalActions: number;
  selectedRoleCode: string;
  selectedRoleName: string;
  selectedRoleGrantedCount: number;
  selectedRoleTotalCount: number;
  selectedRoleGrantedRate: number;
  isOwnerRole: boolean;
  syncMode: string;
  securityStatus: string;
}

export interface FlatFunctionRow {
  key: string;
  id: string;
  code: string;
  title: string;
  titleVi: string;
  titleEn: string;
  type: FunctionNodeDto['type'];
  url?: string;
  icon?: string;
  level: number;
  parentId: string | null;
  sortOrder: number;
  status: 0 | 1;
  granted: boolean;
  children?: FlatFunctionRow[];
}

export interface RoleFormData {
  code: string;
  name: string;
  description: string;
  status: 'active' | 'inactive';
  cloneFromRoleCode?: string;
}

export interface FunctionNodeFormData {
  id?: string;
  functionCode: string;
  titleVi: string;
  titleEn: string;
  type: FunctionNodeDto['type'];
  parentId: string | null;
  url?: string;
  icon?: string;
  sortOrder: number;
  status: 0 | 1;
}

export interface ImportJsonbPayload {
  functionTree?: FunctionNodeDto[];
  roleFunctionCodes?: Record<string, string[]>;
  roles?: RoleResponseDto[];
  userGrants?: Record<string, string[]>;
}

function addUniqueFunctionCode(codes: string[], code: string): void {
  if (!codes.includes(code)) codes.push(code);
}

export class RoleEntity {
  code: string;
  name: string;
  description: string;
  status: 'active' | 'inactive';
  functionCodes: string[];
  isSystemRole: boolean;

  constructor(data: Partial<RoleEntity> = {}) {
    this.code = data.code || '';
    this.name = data.name || '';
    this.description = data.description || '';
    this.status = data.status || 'active';
    this.functionCodes = data.functionCodes || [];
    this.isSystemRole = data.isSystemRole || false;
  }

  static fromDto(dto: RoleResponseDto): RoleEntity {
    return new RoleEntity({
      code: dto.code,
      name: dto.name,
      description: dto.description,
      status: dto.status,
      functionCodes: dto.functionCodes,
      isSystemRole: dto.isSystemRole,
    });
  }

  toDto(): RoleResponseDto {
    return {
      id: '',
      code: this.code,
      name: this.name,
      description: this.description,
      usersCount: 0,
      functionCodes: this.functionCodes,
      status: this.status,
      isSystemRole: this.isSystemRole,
    };
  }

  hasFunctionCode(code: string): boolean {
    return this.functionCodes.includes(WILDCARD_GRANT) || this.functionCodes.includes(code);
  }

  addFunctionCode(code: string): void {
    addUniqueFunctionCode(this.functionCodes, code);
  }

  removeFunctionCode(code: string): void {
    this.functionCodes = this.functionCodes.filter((c) => c !== code);
  }

  isOwner(): boolean {
    return this.isSystemRole || this.functionCodes.includes(WILDCARD_GRANT);
  }
}

export class FunctionNodeEntity {
  id: string;
  functionCode: string;
  titleName: { vi?: string; en?: string };
  type: string;
  parentId: string | null;
  url?: string;
  icon?: string;
  sortOrder: number;
  status: 0 | 1;
  children: FunctionNodeEntity[];

  constructor(data: Partial<FunctionNodeEntity> = {}) {
    this.id = data.id || '';
    this.functionCode = data.functionCode || '';
    this.titleName = data.titleName || {};
    this.type = data.type || 'ACTION';
    this.parentId = data.parentId ?? null;
    this.url = data.url;
    this.icon = data.icon;
    this.sortOrder = data.sortOrder || 0;
    this.status = data.status ?? 1;
    this.children = data.children || [];
  }

  static fromDto(dto: FunctionNodeDto): FunctionNodeEntity {
    return new FunctionNodeEntity({
      id: dto.id,
      functionCode: dto.functionCode,
      titleName: dto.titleName,
      type: dto.type,
      parentId: dto.parentId,
      url: dto.url,
      icon: dto.icon,
      sortOrder: dto.sortOrder,
      status: dto.status,
      children: (dto.children || []).map((c) => FunctionNodeEntity.fromDto(c)),
    });
  }

  toDto(): FunctionNodeDto {
    return {
      id: this.id,
      functionCode: this.functionCode,
      titleName: this.titleName,
      type: this.type as FunctionNodeDto['type'],
      level: 0,
      parentId: this.parentId,
      pathId: '',
      pathCode: '',
      icon: this.icon,
      url: this.url,
      sortOrder: this.sortOrder,
      status: this.status,
      children: this.children.map((c) => c.toDto()),
    };
  }

  isActive(): boolean {
    return this.status === 1;
  }

  getTitle(lang: string = 'vi'): string {
    const titles = this.titleName as Record<string, string | undefined>;
    return titles[lang] || this.titleName.vi || this.titleName.en || this.functionCode;
  }

  addChild(child: FunctionNodeEntity): void {
    this.children.push(child);
  }

  removeChild(code: string): void {
    this.children = this.children.filter((c) => c.functionCode !== code);
  }

  findChild(code: string): FunctionNodeEntity | undefined {
    return this.children.find((c) => c.functionCode === code);
  }
}

export class UserGrantEntity {
  subject: string;
  functionCodes: string[];

  constructor(data: Partial<UserGrantEntity> = {}) {
    this.subject = data.subject || '';
    this.functionCodes = data.functionCodes || [];
  }

  static fromMap(map: Record<string, string[]>): UserGrantEntity[] {
    return Object.entries(map).map(([subject, codes]) => new UserGrantEntity({ subject, functionCodes: codes }));
  }

  toMap(): Record<string, string[]> {
    return { [this.subject]: this.functionCodes };
  }

  hasFunctionCode(code: string): boolean {
    return this.functionCodes.includes(WILDCARD_GRANT) || this.functionCodes.includes(code);
  }

  addFunctionCode(code: string): void {
    addUniqueFunctionCode(this.functionCodes, code);
  }

  removeFunctionCode(code: string): void {
    this.functionCodes = this.functionCodes.filter((c) => c !== code);
  }

  clear(): void {
    this.functionCodes = [];
  }
}

export class AccessControlDataEntity {
  roles: RoleEntity[];
  functionTree: FunctionNodeEntity[];
  userGrants: UserGrantEntity[];

  constructor(data: Partial<AccessControlDataEntity> = {}) {
    this.roles = data.roles || [];
    this.functionTree = data.functionTree || [];
    this.userGrants = data.userGrants || [];
  }

  static fromDtos(dtos: {
    roles: RoleResponseDto[];
    functionTree: FunctionNodeDto[];
    userGrants?: Record<string, string[]>;
  }): AccessControlDataEntity {
    return new AccessControlDataEntity({
      roles: dtos.roles.map((r) => RoleEntity.fromDto(r)),
      functionTree: dtos.functionTree.map((f) => FunctionNodeEntity.fromDto(f)),
      userGrants: dtos.userGrants ? UserGrantEntity.fromMap(dtos.userGrants) : [],
    });
  }

  toDtos(): {
    roles: RoleResponseDto[];
    functionTree: FunctionNodeDto[];
    userGrants: Record<string, string[]>;
  } {
    return {
      roles: this.roles.map((r) => r.toDto()),
      functionTree: this.functionTree.map((f) => f.toDto()),
      userGrants: Object.fromEntries(this.userGrants.map((g) => [g.subject, g.functionCodes])),
    };
  }

  getRole(code: string): RoleEntity | undefined {
    return this.roles.find((r) => r.code === code);
  }

  getFunctionNode(code: string): FunctionNodeEntity | undefined {
    const find = (nodes: FunctionNodeEntity[]): FunctionNodeEntity | undefined => {
      for (const node of nodes) {
        if (node.functionCode === code) return node;
        const found = find(node.children);
        if (found) return found;
      }
      return undefined;
    };
    return find(this.functionTree);
  }

  getUserGrant(subject: string): UserGrantEntity | undefined {
    return this.userGrants.find((g) => g.subject === subject);
  }

  addRole(role: RoleEntity): void {
    const existing = this.getRole(role.code);
    if (existing) {
      Object.assign(existing, role);
    } else {
      this.roles.push(role);
    }
  }

  removeRole(code: string): void {
    this.roles = this.roles.filter((r) => r.code !== code);
  }

  addUserGrant(grant: UserGrantEntity): void {
    const existing = this.getUserGrant(grant.subject);
    if (existing) {
      existing.functionCodes = grant.functionCodes;
    } else {
      this.userGrants.push(grant);
    }
  }

  removeUserGrant(subject: string): void {
    this.userGrants = this.userGrants.filter((g) => g.subject !== subject);
  }
}
