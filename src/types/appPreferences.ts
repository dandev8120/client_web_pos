import type { AppPreferencesDto } from "./appConfigContracts";

export interface AppPreferencesContext {
  themeMode: AppPreferencesDto['themeMode'];
  setThemeMode: (value: AppPreferencesDto['themeMode']) => void;
  layout: AppPreferencesDto['layout'];
  setLayout: (value: AppPreferencesDto['layout']) => void;
  setLanguage: (value: AppPreferencesDto['language']) => void;
  applyPreferences: (value: AppPreferencesDto) => void;
}
