export type ThemeMode = 'light' | 'dark' | 'system';
export type AppLayout = 'sidebar' | 'top';
export type AppLanguage = 'vi' | 'en';

export interface AppConfigDto {
  configVersion: number;
  clientVersion: string;
  deviceId: string;
  currentVersion: string;
  minimumSupportedVersion: string;
  forceUpdate: boolean;
  themeMode: ThemeMode;
  layout: AppLayout;
  defaultLanguage: AppLanguage;
  featureFlags: Record<string, boolean>;
  serverTime: number;
  userId: string;
  hasCustomAppearance: boolean;
}

export interface AppPreferencesDto {
  themeMode: ThemeMode;
  layout: AppLayout;
  language: AppLanguage;
}

export interface UserAppearanceRequest {
  userId: string;
  username: string;
  displayName: string;
  email: string;
  appearance: AppPreferencesDto;
}

export interface UserAppearanceDto extends UserAppearanceRequest {
  key: string;
  modifiedAt: string;
  modifiedBy: string | null;
}

export interface AppFeatureFlagDto {
  enabled: boolean;
  platforms?: string[] | null;
  minimumVersion?: string | null;
  maximumVersion?: string | null;
  deviceIds?: string[] | null;
}

export interface AppConfigRequestDto {
  currentVersion: string;
  minimumSupportedVersion: string;
  forceUpdate: boolean;
  themeMode: ThemeMode;
  layout: AppLayout;
  defaultLanguage: AppLanguage;
  featureFlags: Record<string, AppFeatureFlagDto>;
}

export interface AppConfigAdminDto {
  configVersion: number;
  clientVersion: string;
  deviceId: string;
  config: AppConfigRequestDto;
}
