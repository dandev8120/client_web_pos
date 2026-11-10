import { subscribeLocalStorage } from '../utils/subscribeLocalStorage';
import { appConfigEndpoints } from '../api/endpoints';
import { STORAGE_KEYS } from '../constants/storageKeys';
import type { AppConfigAdminDto, AppConfigDto, AppConfigRequestDto, AppPreferencesDto } from '../dtos/AppConfigDto';
import { APP_VERSION } from '../generated/version';
import { getServerNow, syncServerClock } from '../utils/serverClock';

export const APP_CONFIG_UPDATED_EVENT = 'app-config-updated';

let featureFlags: Record<string, boolean> = {};
let latestRequest = 0;
let inFlightLoad: Promise<AppConfigDto | null> | null = null;
const CACHE_KEY = STORAGE_KEYS.APP_CONFIG;
const LEGACY_CACHE_PREFIX = 'bitis.app-config.v1:';

function readCache<T>(key: string): T | null {
  try { return JSON.parse(localStorage.getItem(key) || 'null') as T | null; }
  catch { return null; }
}

function writeCache<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    window.dispatchEvent(new Event(APP_CONFIG_UPDATED_EVENT));
  }
  catch { /* Storage may be unavailable or full; network remains source of truth. */ }
}

function readLocalPreferences(): AppPreferencesDto | null {
  const value = readCache<AppPreferencesDto>(STORAGE_KEYS.APP_PREFERENCES);
  return value && ['light', 'dark', 'system'].includes(value.themeMode)
    && ['sidebar', 'top'].includes(value.layout) && ['vi', 'en'].includes(value.language) ? value : null;
}

function removeLegacyCache(): void {
  try {
    for (let index = localStorage.length - 1; index >= 0; index--) {
      const key = localStorage.key(index);
      if (key?.startsWith(LEGACY_CACHE_PREFIX)) localStorage.removeItem(key);
    }
  } catch { /* Storage may be unavailable. */ }
}

function unwrap<T>(response: any): T | null {
  const raw = response?.data;
  if (!response?.success || raw?.success === false) return null;
  return (raw?.data ?? raw) as T;
}

export const appConfigService = {
  async getAdmin(): Promise<AppConfigAdminDto> {
    const response = await appConfigEndpoints.getAdmin();
    const result = unwrap<AppConfigAdminDto>(response);
    if (!result) throw new Error(response.message || 'Unable to load app configuration.');
    return result;
  },
  async saveAdmin(value: AppConfigRequestDto): Promise<AppConfigDto> {
    latestRequest++;
    const response = await appConfigEndpoints.saveAdmin(value);
    const result = unwrap<AppConfigDto>(response);
    if (!result) throw new Error(response.message || 'Unable to save app configuration.');
    featureFlags = result.featureFlags;
    writeCache(CACHE_KEY, result);
    return result;
  },
  async resetAdmin(): Promise<AppConfigDto> {
    latestRequest++;
    const response = await appConfigEndpoints.resetAdmin();
    const result = unwrap<AppConfigDto>(response);
    if (!result) throw new Error(response.message || 'Unable to reset app configuration.');
    featureFlags = result.featureFlags;
    writeCache(CACHE_KEY, result);
    return result;
  },
  getCached(): AppConfigDto | null {
    removeLegacyCache();
    const config = readCache<AppConfigDto>(CACHE_KEY);
    if (!config || !['light', 'dark', 'system'].includes(config.themeMode)
      || !['sidebar', 'top'].includes(config.layout) || !['vi', 'en'].includes(config.defaultLanguage)) return null;
    const preferences = readLocalPreferences();
    return preferences ? { ...config, themeMode: preferences.themeMode, layout: preferences.layout, defaultLanguage: preferences.language } : config;
  },
  subscribe(listener: (config: AppConfigDto | null) => void): () => void {
    return subscribeLocalStorage([CACHE_KEY, STORAGE_KEYS.APP_PREFERENCES], () => {
      const config = this.getCached();
      featureFlags = config?.featureFlags ?? {};
      listener(config);
    }, APP_CONFIG_UPDATED_EVENT);
  },
  load(): Promise<AppConfigDto | null> {
    if (inFlightLoad) return inFlightLoad;
    const requestId = ++latestRequest;
    const startedAt = performance.now();
    inFlightLoad = (async () => {
      try {
        const response = await appConfigEndpoints.get();
        const receivedAt = performance.now();
        const config = unwrap<AppConfigDto>(response);
        if (requestId !== latestRequest) return null;
        if (config?.serverTime) {
          syncServerClock(config.serverTime, startedAt, receivedAt);
          featureFlags = config.featureFlags;
          writeCache(CACHE_KEY, config);
        }
        return config;
      } finally { inFlightLoad = null; }
    })();
    return inFlightLoad;
  },
  subscribePreferences(listener: (value: AppPreferencesDto | null) => void): () => void {
    listener(readLocalPreferences());
    return subscribeLocalStorage([STORAGE_KEYS.APP_PREFERENCES], () => listener(readLocalPreferences()), APP_CONFIG_UPDATED_EVENT);
  },
  async getPreferences(): Promise<AppPreferencesDto | null> {
    const local = readLocalPreferences();
    if (local) return local;
    const cached = this.getCached();
    return cached ? { themeMode: cached.themeMode, layout: cached.layout, language: cached.defaultLanguage } : null;
  },
  async savePreferences(value: AppPreferencesDto): Promise<void> {
    writeCache(STORAGE_KEYS.APP_PREFERENCES, value);
  },
  serverNow(): number {
    return getServerNow();
  },
  isFeatureEnabled(code: string): boolean {
    return featureFlags[code] === true;
  },
  isUpdateRequired(config: AppConfigDto): boolean {
    const compare = (left: string, right: string) => {
      const current = left.replace(/^v/i, '').split('.').map(Number);
      const minimum = right.replace(/^v/i, '').split('.').map(Number);
      for (let index = 0; index < Math.max(current.length, minimum.length); index++) {
        const diff = (current[index] || 0) - (minimum[index] || 0);
        if (diff !== 0) return diff;
      }
      return 0;
    };
    const belowMinimum = compare(APP_VERSION.display, config.minimumSupportedVersion) < 0;
    const behindCurrent = compare(APP_VERSION.display, config.currentVersion) < 0;
    return belowMinimum || (config.forceUpdate && behindCurrent);
  },
};
