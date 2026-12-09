import { apiPosPortal } from '@/api/apiClient';
import { ApiResponse } from '@/api/apiResponse';
import type { SearchPage } from '@/types/pagination';
import type {
  RuntimeSettingsAdminDto,
  RuntimeSettingsRequestDto,
  AppConfigAdminDto,
  AppConfigDto,
  AppConfigRequestDto,
  AppPreferencesDto,
  UserAppearanceDto,
  UserAppearanceRequest,
} from '@/types/appConfigContracts';

const APP_CONFIG_API_PATH = '/api/v1/app-config';

export const appConfigEndpoints = {
  getRuntime: (): Promise<ApiResponse<RuntimeSettingsAdminDto>> =>
    apiPosPortal.get<RuntimeSettingsAdminDto>(`${APP_CONFIG_API_PATH}/admin/runtime`),
  saveRuntime: (value: RuntimeSettingsRequestDto): Promise<ApiResponse<RuntimeSettingsAdminDto>> =>
    apiPosPortal.put<RuntimeSettingsAdminDto, RuntimeSettingsRequestDto>(`${APP_CONFIG_API_PATH}/admin/runtime`, value),
  get: (): Promise<ApiResponse<AppConfigDto>> =>
    apiPosPortal.get<AppConfigDto>(APP_CONFIG_API_PATH, {
      platform: 'web',
    }),
  getAdmin: (): Promise<ApiResponse<AppConfigAdminDto>> =>
    apiPosPortal.get<AppConfigAdminDto>(`${APP_CONFIG_API_PATH}/admin`),
  saveAdmin: (value: AppConfigRequestDto): Promise<ApiResponse<AppConfigDto>> =>
    apiPosPortal.put<AppConfigDto, AppConfigRequestDto>(APP_CONFIG_API_PATH, value),
  resetAdmin: (): Promise<ApiResponse<AppConfigDto>> => apiPosPortal.delete<AppConfigDto>(APP_CONFIG_API_PATH),
  saveAppearance: (value: AppPreferencesDto): Promise<ApiResponse<AppConfigDto>> =>
    apiPosPortal.put<AppConfigDto, typeof value>(`${APP_CONFIG_API_PATH}/appearance`, value, { params: { platform: 'web' } }),
  searchUsers: (value: {
    keyword?: string;
    pageIndex: number;
    pageSize: number;
  }): Promise<ApiResponse<SearchPage<UserAppearanceDto>>> => apiPosPortal.post(`${APP_CONFIG_API_PATH}/users/search`, value),
  saveUserAppearance: (value: UserAppearanceRequest): Promise<ApiResponse<unknown>> =>
    apiPosPortal.put(`${APP_CONFIG_API_PATH}/users/appearance`, value),
  deleteUserAppearance: (key: string): Promise<ApiResponse<unknown>> =>
    apiPosPortal.delete(`${APP_CONFIG_API_PATH}/users/appearance/${encodeURIComponent(key)}`),
};
