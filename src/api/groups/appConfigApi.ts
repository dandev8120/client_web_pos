import { apiPosPortal } from '@/api/apiClient';
import { ApiResponse } from '@/api/apiResponse';
import type { SearchPage } from '@/types/pagination';
import type {
  RuntimeSettingsAdminResponse,
  RuntimeSettingsRequest,
  AppConfigAdminResponse,
  AppConfigResponse,
  AppConfigRequest,
  AppPreferencesRequest,
  UserAppearanceResponse,
  UserAppearanceRequest,
} from '@/types/appConfigContracts';

const APP_CONFIG_API_PATH = '/api/v1/app-config';

export const appConfigEndpoints = {
  getRuntime: (): Promise<ApiResponse<RuntimeSettingsAdminResponse>> =>
    apiPosPortal.get<RuntimeSettingsAdminResponse>(`${APP_CONFIG_API_PATH}/admin/runtime`),
  saveRuntime: (value: RuntimeSettingsRequest): Promise<ApiResponse<RuntimeSettingsAdminResponse>> =>
    apiPosPortal.put<RuntimeSettingsAdminResponse, RuntimeSettingsRequest>(`${APP_CONFIG_API_PATH}/admin/runtime`, value),
  get: (): Promise<ApiResponse<AppConfigResponse>> =>
    apiPosPortal.get<AppConfigResponse>(APP_CONFIG_API_PATH, {
      platform: 'web',
    }),
  getAdmin: (): Promise<ApiResponse<AppConfigAdminResponse>> =>
    apiPosPortal.get<AppConfigAdminResponse>(`${APP_CONFIG_API_PATH}/admin`),
  saveAdmin: (value: AppConfigRequest): Promise<ApiResponse<AppConfigResponse>> =>
    apiPosPortal.put<AppConfigResponse, AppConfigRequest>(APP_CONFIG_API_PATH, value),
  resetAdmin: (): Promise<ApiResponse<AppConfigResponse>> => apiPosPortal.delete<AppConfigResponse>(APP_CONFIG_API_PATH),
  saveAppearance: (value: AppPreferencesRequest): Promise<ApiResponse<AppConfigResponse>> =>
    apiPosPortal.put<AppConfigResponse, typeof value>(`${APP_CONFIG_API_PATH}/appearance`, value, { params: { platform: 'web' } }),
  searchUsers: (value: {
    keyword?: string;
    pageIndex: number;
    pageSize: number;
  }): Promise<ApiResponse<SearchPage<UserAppearanceResponse>>> => apiPosPortal.post(`${APP_CONFIG_API_PATH}/users/search`, value),
  saveUserAppearance: (value: UserAppearanceRequest): Promise<ApiResponse<unknown>> =>
    apiPosPortal.put(`${APP_CONFIG_API_PATH}/users/appearance`, value),
  deleteUserAppearance: (key: string): Promise<ApiResponse<unknown>> =>
    apiPosPortal.delete(`${APP_CONFIG_API_PATH}/users/appearance/${encodeURIComponent(key)}`),
};
