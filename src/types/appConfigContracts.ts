/** AppConfigController / RuntimeSettingsController: tên contract theo class BE. */
export type ThemeMode = 'light' | 'dark' | 'system';
export type AppLayout = 'sidebar' | 'top';
export type AppLanguage = 'vi' | 'en';

export interface AppConfigResponse {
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

export interface AppPreferencesRequest {
  themeMode: ThemeMode;
  layout: AppLayout;
  language: AppLanguage;
}

export interface UserAppearanceRequest {
  userId: string;
  username: string;
  displayName: string;
  email: string;
  appearance: AppPreferencesRequest;
}

export interface UserAppearanceResponse extends UserAppearanceRequest {
  key: string;
  modifiedAt: string;
  modifiedBy: string | null;
}

export interface AppFeatureFlag {
  enabled: boolean;
  platforms?: string[] | null;
  minimumVersion?: string | null;
  maximumVersion?: string | null;
  deviceIds?: string[] | null;
}

export interface AppConfigRequest {
  currentVersion: string;
  minimumSupportedVersion: string;
  forceUpdate: boolean;
  themeMode: ThemeMode;
  layout: AppLayout;
  defaultLanguage: AppLanguage;
  featureFlags: Record<string, AppFeatureFlag>;
}

export interface AppConfigAdminResponse {
  configVersion: number;
  clientVersion: string;
  deviceId: string;
  config: AppConfigRequest;
}

export interface RuntimeSettings {
  emailMail: {
    pollIntervalSeconds: number;
    batchSize: number;
    maxAttachmentBytes: number;
    maxAttempts: number;
    retryMaxDelayMinutes: number;
  };
  receiptSync: {
    externalPollingEnabled: boolean;
    pollIntervalSeconds: number;
    initialLookbackHours: number;
    overlapSeconds: number;
    settlingDelaySeconds: number;
    refreshBatchSize: number;
  };
  vatRegistration: { signingSecret: string; keyId: string; linkExpireHours: number };
}
export interface RuntimeSettingsAdminResponse {
  version: number;
  settings: RuntimeSettings;
  hasSigningSecret: boolean;
  modifiedAt: string | null;
  modifiedBy: string | null;
}
export interface RuntimeSettingsRequest {
  version: number;
  settings: RuntimeSettings;
}
