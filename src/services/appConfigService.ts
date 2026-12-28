import { getAccessTokenSid, TOKEN_STORAGE_KEY } from '@/utils/authStorage';
import { subscribeLocalStorage } from '@/utils/subscribeLocalStorage';
import { appConfigEndpoints } from '@/api/endpoints';
import { toApiResponseError } from '@/api/apiResponse';
import { STORAGE_KEYS } from '@/constants/storageKeys';
import type {
  RuntimeSettingsAdminResponse,
  RuntimeSettingsRequest,
  AppConfigAdminResponse,
  AppConfigResponse,
  AppConfigRequest,
  AppPreferencesRequest,
  UserAppearanceResponse,
  UserAppearanceRequest,
} from '@/types/appConfigContracts';
import { APP_VERSION } from '@/generated/version';
import { getServerNow, syncServerClock } from '@/utils/serverClock';

export const APP_CONFIG_UPDATED_EVENT = 'app-config-updated';

let featureFlags: Record<string, boolean> = {};
let latestRequest = 0;
let inFlightLoad: Promise<AppConfigResponse | null> | null = null;
const CACHE_KEY = STORAGE_KEYS.APP_CONFIG;
let currentUserId: string | null = null;
let currentSessionKey: string | null = null;
let appearanceWrites: Promise<unknown> = Promise.resolve();
const LEGACY_CACHE_PREFIX = 'bitis.app-config.v1:';

function readCache<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null') as T | null;
  } catch {
    return null;
  }
}

function writeCache<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    window.dispatchEvent(new Event(APP_CONFIG_UPDATED_EVENT));
  } catch {
    /* Storage may be unavailable or full; network remains source of truth. */
  }
}

function removeLegacyCache(): void {
  try {
    for (let index = localStorage.length - 1; index >= 0; index--) {
      const key = localStorage.key(index);
      if (key?.startsWith(LEGACY_CACHE_PREFIX)) localStorage.removeItem(key);
    }
  } catch {
    /* Storage may be unavailable. */
  }
}

function unwrap<T>(response: any): T | null {
  const raw = response?.data;
  if (!response?.success || raw?.success === false) return null;
  return (raw?.data ?? raw) as T;
}

function matchesTokenSession(config: AppConfigResponse): boolean {
  try {
    const sid = getAccessTokenSid(localStorage.getItem(TOKEN_STORAGE_KEY) ?? '');
    return !sid || config.deviceId === sid;
  } catch {
    return true;
  }
}

export const appConfigService = {
  async getRuntime(): Promise<RuntimeSettingsAdminResponse> {
    const response = await appConfigEndpoints.getRuntime();
    const value = unwrap<RuntimeSettingsAdminResponse>(response);
    if (!value) throw new Error(response.message || 'Unable to load operational settings.');
    return value;
  },
  async saveRuntime(request: RuntimeSettingsRequest): Promise<RuntimeSettingsAdminResponse> {
    const response = await appConfigEndpoints.saveRuntime(request);
    const value = unwrap<RuntimeSettingsAdminResponse>(response);
    if (!value) throw new Error(response.message || 'Unable to save operational settings.');
    return value;
  },
  setIdentity(userId: string | null, sessionKey: string | null = userId): void {
    if (currentUserId === userId && currentSessionKey === sessionKey) return;
    currentSessionKey = sessionKey;
    try {
      localStorage.removeItem(CACHE_KEY);
    } catch {
      /* Storage may be blocked. */
    }
    currentUserId = userId;
    appearanceWrites = Promise.resolve();
    latestRequest++;
    inFlightLoad = null;
    featureFlags = {};
    try {
      localStorage.removeItem('appPreferences');
    } catch {
      /* Browser storage may be blocked. */
    }
  },
  clear(): void {
    const cached = readCache<AppConfigResponse>(CACHE_KEY);
    try {
      if (cached?.userId === currentUserId) localStorage.removeItem(CACHE_KEY);
    } catch {
      /* Browser storage may be blocked. */
    }
    this.setIdentity(null);
  },
  async getAdmin(): Promise<AppConfigAdminResponse> {
    const response = await appConfigEndpoints.getAdmin();
    const result = unwrap<AppConfigAdminResponse>(response);
    if (!result) throw new Error(response.message || 'Unable to load app configuration.');
    return result;
  },
  async saveAdmin(value: AppConfigRequest): Promise<void> {
    const response = await appConfigEndpoints.saveAdmin(value);
    if (!unwrap<AppConfigResponse>(response)) throw new Error(response.message || 'Unable to save app configuration.');
    await this.load(true);
  },
  async resetAdmin(): Promise<void> {
    const response = await appConfigEndpoints.resetAdmin();
    if (!unwrap<AppConfigResponse>(response)) throw new Error(response.message || 'Unable to reset app configuration.');
    await this.load(true);
  },
  getCached(): AppConfigResponse | null {
    removeLegacyCache();
    const config = readCache<AppConfigResponse>(CACHE_KEY);
    if (
      !currentUserId ||
      config?.userId !== currentUserId ||
      !['light', 'dark', 'system'].includes(config.themeMode) ||
      !matchesTokenSession(config) ||
      !['sidebar', 'top'].includes(config.layout) ||
      !['vi', 'en'].includes(config.defaultLanguage)
    )
      return null;
    return config;
  },
  subscribe(listener: (config: AppConfigResponse | null) => void): () => void {
    return subscribeLocalStorage(
      [CACHE_KEY],
      () => {
        const config = this.getCached();
        featureFlags = config?.featureFlags ?? {};
        listener(config);
      },
      APP_CONFIG_UPDATED_EVENT,
    );
  },
  load(force = false): Promise<AppConfigResponse | null> {
    if (!currentUserId) return Promise.resolve(null);
    if (force) {
      latestRequest++;
      inFlightLoad = null;
    }
    if (inFlightLoad) return inFlightLoad;
    const userId = currentUserId;
    const requestId = ++latestRequest;
    const startedAt = performance.now();
    const task = (async () => {
      const response = await appConfigEndpoints.get();
      if (requestId !== latestRequest || userId !== currentUserId) return null;
      if (!response.success) throw toApiResponseError(response);
      const config = unwrap<AppConfigResponse>(response);
      if (
        requestId !== latestRequest ||
        userId !== currentUserId ||
        config?.userId !== userId ||
        !matchesTokenSession(config)
      )
        return null;
      if (config.serverTime) syncServerClock(config.serverTime, startedAt, performance.now());
      featureFlags = config.featureFlags;
      writeCache(CACHE_KEY, config);
      return config;
    })();
    inFlightLoad = task;
    void task
      .finally(() => {
        if (inFlightLoad === task) inFlightLoad = null;
      })
      .catch(() => {});
    return task;
  },
  async savePreferences(value: AppPreferencesRequest): Promise<void> {
    const userId = currentUserId;
    const sessionKey = currentSessionKey;
    if (!userId) throw new Error('Authentication required.');
    const requestId = ++latestRequest;
    const task = appearanceWrites
      .catch(() => {})
      .then(async () => {
        if (userId !== currentUserId || sessionKey !== currentSessionKey) return;
        const response = await appConfigEndpoints.saveAppearance(value);
        const config = unwrap<AppConfigResponse>(response);
        if (!config) throw new Error(response.message || 'Unable to save appearance.');
        if (
          userId !== currentUserId ||
          sessionKey !== currentSessionKey ||
          requestId !== latestRequest ||
          config.userId !== userId ||
          !matchesTokenSession(config)
        )
          return;
        featureFlags = config.featureFlags;
        writeCache(CACHE_KEY, config);
      });
    appearanceWrites = task;
    await task;
  },
  async searchUsers(
    keyword: string,
    pageIndex: number,
    pageSize: number,
  ): Promise<{ items: UserAppearanceResponse[]; total: number }> {
    const response = await appConfigEndpoints.searchUsers({
      keyword: keyword.trim() || undefined,
      pageIndex,
      pageSize,
    });
    const data = unwrap<unknown>(response);
    if (!data) throw new Error(response.message || 'Unable to load user appearance.');
    const envelope = response.data as unknown as { data?: UserAppearanceResponse[]; totalItems?: number };
    return { items: Array.isArray(data) ? data : [], total: envelope.totalItems ?? 0 };
  },
  async saveUserAppearance(value: UserAppearanceRequest): Promise<void> {
    const payload = {
      ...value,
      userId: value.userId.trim(),
      username: value.username.trim(),
      displayName: value.displayName.trim(),
      email: (value.email ?? '').trim(),
    };
    const response = await appConfigEndpoints.saveUserAppearance(payload);
    if (!response.success || (response.data as { success?: boolean })?.success === false)
      throw new Error(response.message || 'Unable to save user appearance.');
    if (payload.userId === currentUserId) await this.load(true);
  },
  async deleteUserAppearance(value: UserAppearanceResponse): Promise<void> {
    const response = await appConfigEndpoints.deleteUserAppearance(value.key);
    if (!response.success || (response.data as { success?: boolean })?.success === false)
      throw new Error(response.message || 'Unable to delete user appearance.');
    if (value.userId === currentUserId) await this.load(true);
  },
  serverNow(): number {
    return getServerNow();
  },
  isFeatureEnabled(code: string): boolean {
    return featureFlags[code] === true;
  },
  isUpdateRequired(config: AppConfigResponse): boolean {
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
