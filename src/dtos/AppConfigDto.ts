export interface AppConfigDto {
  configVersion: number;
  clientVersion: string;
  deviceId: string;
  currentVersion: string;
  minimumSupportedVersion: string;
  forceUpdate: boolean;
  themeMode: 'light' | 'dark' | 'system';
  layout: 'sidebar' | 'top';
  defaultLanguage: 'vi' | 'en';
  featureFlags: Record<string, boolean>;
  serverTime: number;
}

export interface AppPreferencesDto {
  themeMode: 'light' | 'dark' | 'system';
  layout: 'sidebar' | 'top';
  language: 'vi' | 'en';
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
  themeMode: 'light' | 'dark' | 'system';
  layout: 'sidebar' | 'top';
  defaultLanguage: 'vi' | 'en';
  featureFlags: Record<string, AppFeatureFlagDto>;
}

export interface AppConfigAdminDto {
  configVersion: number;
  clientVersion: string;
  deviceId: string;
  config: AppConfigRequestDto;
}
