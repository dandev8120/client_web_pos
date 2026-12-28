import type { AppPreferencesRequest } from './appConfigContracts';

export interface AppPreferencesContext {
  themeMode: AppPreferencesRequest['themeMode'];
  setThemeMode: (value: AppPreferencesRequest['themeMode']) => void;
  layout: AppPreferencesRequest['layout'];
  setLayout: (value: AppPreferencesRequest['layout']) => void;
  setLanguage: (value: AppPreferencesRequest['language']) => void;
  applyPreferences: (value: AppPreferencesRequest) => void;
}
