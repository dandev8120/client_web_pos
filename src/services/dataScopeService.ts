import { accessControlEndpoints } from '@/api/endpoints';
import type { ApiResponse } from '@/api/apiResponse';
import type { DataScopesRequest } from '@/types/dataScopeContracts';
import { accessControlService } from './accessControlService';
import {
  SYSTEM_ACCESS_CONTROL_SCOPE_ROLE_VIEW,
  SYSTEM_ACCESS_CONTROL_SCOPE_ROLE_SAVE,
  SYSTEM_ACCESS_CONTROL_SCOPE_USER_VIEW,
  SYSTEM_ACCESS_CONTROL_SCOPE_USER_SAVE,
} from '@/constants/functionCodes';

export type ScopeSubjectKind = 'role' | 'user';

function data<T>(response: ApiResponse<T>): T {
  if (!response.success || !response.data) throw new Error(response.message || 'Unable to load data scopes.');
  const value = response.data as T & { data?: T; success?: boolean; message?: string };
  if (value.success === false) throw new Error(value.message || 'Unable to load data scopes.');
  return value.data ?? value;
}

export const dataScopeService = {
  async catalog() {
    accessControlService.requireAccess(SYSTEM_ACCESS_CONTROL_SCOPE_ROLE_VIEW, SYSTEM_ACCESS_CONTROL_SCOPE_USER_VIEW);
    return data(await accessControlEndpoints.getDataScopeCatalog());
  },
  async get(kind: ScopeSubjectKind, subject: string) {
    accessControlService.requireAccess(
      kind === 'role' ? SYSTEM_ACCESS_CONTROL_SCOPE_ROLE_VIEW : SYSTEM_ACCESS_CONTROL_SCOPE_USER_VIEW,
    );
    return data(
      await (kind === 'role'
        ? accessControlEndpoints.getRoleDataScopes(subject)
        : accessControlEndpoints.getUserDataScopes(subject)),
    );
  },
  async save(kind: ScopeSubjectKind, subject: string, policy: DataScopesRequest) {
    accessControlService.requireAccess(
      kind === 'role' ? SYSTEM_ACCESS_CONTROL_SCOPE_ROLE_SAVE : SYSTEM_ACCESS_CONTROL_SCOPE_USER_SAVE,
    );
    return data(
      await (kind === 'role'
        ? accessControlEndpoints.saveRoleDataScopes(subject, policy)
        : accessControlEndpoints.saveUserDataScopes(subject, policy)),
    );
  },
};
