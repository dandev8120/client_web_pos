import { apiPos } from '@/shared/http/apiClient';
import { ApiResponse } from '@/shared/http/apiResponse';
import type { SearchPage } from '@/shared/contracts/pagination';
import type {
  RuntimeSettingsAdminDto,
  RuntimeSettingsRequestDto,
  AppConfigAdminDto,
  AppConfigDto,
  AppConfigRequestDto,
  AppPreferencesDto,
  UserAppearanceDto,
  UserAppearanceRequest,
} from '../../domain/appConfigContracts';

const APP_CONFIG_API_PATH = '/api/v1/app-config';

export const appConfigEndpoints = {
  getRuntime: (): Promise<ApiResponse<RuntimeSettingsAdminDto>> => apiPos.get<RuntimeSettingsAdminDto>(`${APP_CONFIG_API_PATH}/admin/runtime`),
  saveRuntime: (value: RuntimeSettingsRequestDto): Promise<ApiResponse<RuntimeSettingsAdminDto>> =>
    apiPos.put<RuntimeSettingsAdminDto, RuntimeSettingsRequestDto>(`${APP_CONFIG_API_PATH}/admin/runtime`, value),
  get: (): Promise<ApiResponse<AppConfigDto>> => apiPos.get<AppConfigDto>(APP_CONFIG_API_PATH, {
    platform: 'web',
  }),
  getAdmin: (): Promise<ApiResponse<AppConfigAdminDto>> =>
    apiPos.get<AppConfigAdminDto>(`${APP_CONFIG_API_PATH}/admin`),
  saveAdmin: (value: AppConfigRequestDto): Promise<ApiResponse<AppConfigDto>> =>
    apiPos.put<AppConfigDto, AppConfigRequestDto>(APP_CONFIG_API_PATH, value),
  resetAdmin: (): Promise<ApiResponse<AppConfigDto>> => apiPos.delete<AppConfigDto>(APP_CONFIG_API_PATH),
  saveAppearance: (value: AppPreferencesDto): Promise<ApiResponse<AppConfigDto>> =>
    apiPos.put<AppConfigDto, typeof value>(`${APP_CONFIG_API_PATH}/appearance`, value, { params: { platform: 'web' } }),
  searchUsers: (value: { keyword?: string; pageIndex: number; pageSize: number }): Promise<ApiResponse<SearchPage<UserAppearanceDto>>> =>
    apiPos.post(`${APP_CONFIG_API_PATH}/users/search`, value),
  saveUserAppearance: (value: UserAppearanceRequest): Promise<ApiResponse<unknown>> =>
    apiPos.put(`${APP_CONFIG_API_PATH}/users/appearance`, value),
  deleteUserAppearance: (key: string): Promise<ApiResponse<unknown>> =>
    apiPos.delete(`${APP_CONFIG_API_PATH}/users/appearance/${encodeURIComponent(key)}`),
};
