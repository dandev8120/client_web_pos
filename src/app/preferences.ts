import type { AppPreferencesDto } from '@/modules/app-config/domain/appConfigContracts';

export interface AppPreferencesContext {
  themeMode: AppPreferencesDto['themeMode'];
  setThemeMode: (value: AppPreferencesDto['themeMode']) => void;
  layout: AppPreferencesDto['layout'];
  setLayout: (value: AppPreferencesDto['layout']) => void;
  setLanguage: (value: AppPreferencesDto['language']) => void;
  applyPreferences: (value: AppPreferencesDto) => void;
}
