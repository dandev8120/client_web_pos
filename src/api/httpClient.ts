import { createClientId } from '../utils/clientId';
import axios, { AxiosError, AxiosRequestConfig, InternalAxiosRequestConfig } from 'axios';
import { APP_VERSION } from '../generated/version';
import type { AppConfigDto } from '../dtos/AppConfigDto';
import { STORAGE_KEYS } from '../constants/storageKeys';
import { TOKEN_STORAGE_KEY, getAccessTokenSid } from '../services/authStorage';
import { API_CONFIG } from './config';
import { ApiResponse } from './response';

export const CLIENT_APP_NAME = 'POS-CLIENT-APP';
const AUDIT_EVENT = 'pos:audit-http';
function getStoredToken() {
  if (typeof window === 'undefined') return '';
  return localStorage.getItem(TOKEN_STORAGE_KEY) || '';
}

function getIssuedDeviceId() {
  if (typeof window === 'undefined') return '';
  try {
    const config = JSON.parse(localStorage.getItem(STORAGE_KEYS.APP_CONFIG) || 'null') as AppConfigDto | null;
    const sid = getAccessTokenSid(getStoredToken());
    return sid && config?.deviceId === sid ? sid : '';
  } catch { return ''; }
}

function setHeader(config: InternalAxiosRequestConfig, key: string, value: string) {
  const headers = config.headers as any;
  if (headers && typeof headers.set === 'function') {
    headers.set(key, value);
    return;
  }

  config.headers = {
    ...(config.headers as Record<string, string> | undefined),
    [key]: value,
  } as any;
}

export function getDefaultHeaders() {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
    'X-Client-App': CLIENT_APP_NAME,
    'X-Client-Platform': 'web',
    'X-Client-Version': APP_VERSION.display,
  };

  const token = getStoredToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
    const deviceId = getIssuedDeviceId();
    if (deviceId) headers['X-Device-Id'] = deviceId;
  }

  return headers;
}

export function createHttpClient(config: AxiosRequestConfig = {}) {
  const defaultHeaders = getDefaultHeaders();
  // Token/device thay đổi theo phiên: chỉ gắn lúc gửi, không giữ token cũ trong axios defaults.
  delete defaultHeaders.Authorization;
  delete defaultHeaders['X-Device-Id'];
  const client = axios.create({
    timeout: API_CONFIG.timeout,
    withCredentials: false,
    ...config,
    headers: {
      ...defaultHeaders,
      ...config.headers,
    },
  });

  client.interceptors.request.use((requestConfig) => {
    const requestUrl = new URL(client.getUri(requestConfig), window.location.origin);
    if (['.ngrok-free.dev', '.ngrok-free.app', '.ngrok.io'].some(suffix => requestUrl.hostname.endsWith(suffix))) {
      setHeader(requestConfig, 'ngrok-skip-browser-warning', 'true');
    }
    Object.entries(getDefaultHeaders()).forEach(([key, value]) => {
      // FormData phải để browser tự sinh Content-Type kèm boundary của
      // multipart; ép application/json sẽ khiến BE không đọc được file.
      if (key === 'Content-Type' && typeof FormData !== 'undefined' && requestConfig.data instanceof FormData) {
        return;
      }
      setHeader(requestConfig, key, value);
    });
    const traceId = createClientId();
    (requestConfig as any).__auditTraceId = traceId;
    (requestConfig as any).__auditStartedAt = performance.now();
    setHeader(requestConfig, 'X-Request-Id', traceId);
    return requestConfig;
  });

  client.interceptors.response.use(
    response => {
      window.dispatchEvent(new CustomEvent(AUDIT_EVENT, { detail: {
        traceId: (response.config as any).__auditTraceId,
        startedAt: (response.config as any).__auditStartedAt,
        method: response.config.method || 'get',
        url: client.getUri(response.config),
        baseURL: response.config.baseURL,
        requestBody: response.config.data,
        requestHeaders: response.config.headers,
        responseHeaders: response.headers,
        status: response.status,
        body: response.data,
      } }));
      return response;
    },
    error => {
      const requestConfig = error?.config;
      if (requestConfig && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(AUDIT_EVENT, { detail: {
          traceId: requestConfig.__auditTraceId,
          startedAt: requestConfig.__auditStartedAt,
          method: requestConfig.method || 'get',
          url: client.getUri(requestConfig),
          baseURL: requestConfig.baseURL,
          requestBody: requestConfig.data,
          requestHeaders: requestConfig.headers,
          responseHeaders: error.response?.headers,
          status: error.response?.status || 0,
          body: error.response?.data,
          error: error.message || 'Network Failure',
        } }));
      }
      return Promise.reject(error);
    }
  );

  return client;
}

type BackendErrorResponse<T = unknown> = {
  success?: boolean;
  isSuccess?: boolean;
  code?: unknown;
  message?: unknown;
  data?: T;
  errors?: unknown;
  error?: unknown;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function toStatusCode(value: unknown, fallback: number) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === 'string') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }

  return fallback;
}

function toMessage(value: unknown, fallback: string) {
  return typeof value === 'string' && value.trim() ? value : fallback;
}

export function getAxiosErrorMessage<T = unknown>(
  error: unknown,
  fallback = 'Network Request Failed'
): ApiResponse<T> {
  if (!axios.isAxiosError(error)) {
    return ApiResponse.error<T>(error instanceof Error ? error.message : fallback, 500);
  }

  const axiosError = error as AxiosError<any>;
  const statusCode = axiosError.response?.status || 500;
  const body = axiosError.response?.data as unknown;

  if (!isRecord(body)) {
    return ApiResponse.error<T>(axiosError.message || fallback, statusCode);
  }

  const responseBody = body as BackendErrorResponse<T>;
  const code = toStatusCode(responseBody.code, statusCode);
  const message = toMessage(
    responseBody.message,
    toMessage(responseBody.error, axiosError.message || fallback)
  );
  let data: T | undefined;
  if (responseBody.data !== undefined) {
    data = responseBody.data;
  } else if (responseBody.errors !== undefined) {
    data = responseBody.errors as T;
  } else {
    data = undefined;
  }

  return new ApiResponse<T>(
    responseBody.success === true || responseBody.isSuccess === true,
    (data ?? null) as T,
    message,
    code
  );
}

export const httpClient = createHttpClient();
