import { appConfigEndpoints } from '../api/endpoints';
import { STORAGE_KEYS } from '../constants/storageKeys';
import type { AppConfigAdminDto, AppConfigDto, AppConfigRequestDto, AppPreferencesDto } from '../dtos/AppConfigDto';
import { APP_VERSION } from '../generated/version';
import { getServerNow, syncServerClock } from '../utils/serverClock';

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
  try { localStorage.setItem(key, JSON.stringify(value)); }
  catch { /* Storage may be unavailable or full; network remains source of truth. */ }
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
    const response = await appConfigEndpoints.saveAdmin(value);
    const result = unwrap<AppConfigDto>(response);
    if (!result) throw new Error(response.message || 'Unable to save app configuration.');
    featureFlags = result.featureFlags;
    try { localStorage.removeItem(CACHE_KEY); } catch { /* Storage may be unavailable. */ }
    writeCache(CACHE_KEY, result);
    return result;
  },
  async resetAdmin(): Promise<AppConfigDto> {
    const response = await appConfigEndpoints.resetAdmin();
    const result = unwrap<AppConfigDto>(response);
    if (!result) throw new Error(response.message || 'Unable to reset app configuration.');
    featureFlags = result.featureFlags;
    try { localStorage.removeItem(CACHE_KEY); } catch { /* Storage may be unavailable. */ }
    writeCache(CACHE_KEY, result);
    return result;
  },
  getCached(): AppConfigDto | null {
    removeLegacyCache();
    return readCache<AppConfigDto>(CACHE_KEY);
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
  async getPreferences(): Promise<AppPreferencesDto | null> {
    const cached = this.getCached();
    if (cached) return { themeMode: cached.themeMode, layout: cached.layout, language: cached.defaultLanguage };
    return unwrap<AppPreferencesDto>(await appConfigEndpoints.getPreferences());
  },
  async savePreferences(value: AppPreferencesDto): Promise<void> {
    const cached = readCache<AppConfigDto>(CACHE_KEY);
    if (cached) writeCache(CACHE_KEY, { ...cached, themeMode: value.themeMode, layout: value.layout, defaultLanguage: value.language });
    const response = await appConfigEndpoints.savePreferences(value);
    if (!response.success) throw new Error(response.message || 'Unable to save app preferences.');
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
