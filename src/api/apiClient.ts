import { serializeQueryParams } from '@/api/queryParams';
import { trimTrailingSlashes } from '@/utils/text';
/** Shared HTTP transport. Feature adapters own routes and wire contracts; see docs/architecture.md. */

import { API_CONFIG, envConfig } from '@/api/config';
import { ApiResponse } from '@/api/apiResponse';
import { createHttpClient, getAxiosErrorMessage } from '@/api/httpClient';
import type { AxiosRequestConfig } from 'axios';

export class ApiClient {
  private readonly posPortalHost: string;
  private readonly http: ReturnType<typeof createHttpClient>;

  constructor(posPortalHost: string = API_CONFIG.posPortalHost) {
    this.posPortalHost = posPortalHost ? trimTrailingSlashes(posPortalHost) : '';
    this.http = createHttpClient({
      baseURL: this.posPortalHost || undefined,
    });
  }

  /** BE trả HTTP 200 nhưng envelope {success:false} → coi là lỗi, trả ApiResponse error. */
  private static toResult<T>(json: any): ApiResponse<T> {
    if (json && (json.success === false || json.isSuccess === false)) {
      const rawCode = Number(json.code);
      return new ApiResponse<T>(
        false,
        (json.data ?? null) as T,
        String(json.message || json.error || json.code || 'API returned unsuccessful response'),
        Number.isFinite(rawCode) ? rawCode : 200,
      );
    }
    return ApiResponse.success<T>(json);
  }

  public async get<T>(
    endpoint: string,
    params?: Record<string, any>,
    config?: AxiosRequestConfig,
  ): Promise<ApiResponse<T>> {
    try {
      const response = await this.http.get(endpoint, {
        params,
        paramsSerializer: serializeQueryParams,
        ...config,
      });
      const json = response.data;
      if (!json) {
        return ApiResponse.success<T>({} as T, 'Success');
      }
      return ApiClient.toResult<T>(json);
    } catch (err: any) {
      return getAxiosErrorMessage<T>(err);
    }
  }

  public async post<T, P = any>(endpoint: string, payload: P, config?: AxiosRequestConfig): Promise<ApiResponse<T>> {
    try {
      const response = await this.http.post(endpoint, payload, config);
      return ApiClient.toResult<T>(response.data);
    } catch (err: any) {
      return getAxiosErrorMessage<T>(err);
    }
  }

  public async put<T, P = any>(endpoint: string, payload: P, config?: AxiosRequestConfig): Promise<ApiResponse<T>> {
    try {
      const response = await this.http.put(endpoint, payload, config);
      return ApiClient.toResult<T>(response.data);
    } catch (err: any) {
      return getAxiosErrorMessage<T>(err);
    }
  }

  public async delete<T>(endpoint: string, config?: AxiosRequestConfig): Promise<ApiResponse<T>> {
    try {
      const response = await this.http.delete(endpoint, config);
      return ApiClient.toResult<T>(response.data);
    } catch (err: any) {
      return getAxiosErrorMessage<T>(err);
    }
  }
}

// --- Per-host clients: mỗi module gọi client đúng host của nó ---
// Host rỗng ('') = URL tương đối, đi qua proxy server.ts (khuyên dùng mặc định).

/** POS Portal API (receipts-center, authorization, products, customers, ...). */
export const apiPosPortal = new ApiClient(API_CONFIG.posPortalHost || '');
/** SAP Gateway (sap sync). */
export const apiSap = new ApiClient(envConfig.services.sapGateway?.baseUrl || '');
/** Salesforce / Invoice host (VAT representation, host khác POS). */
export const apiSf = new ApiClient(API_CONFIG.sfHost || '');
/** Auth service (login, token). */
export const apiAuth = new ApiClient(envConfig.services.authService?.baseUrl || '');
/** Catalog service (products master). */
export const apiCatalog = new ApiClient(envConfig.services.catalogService?.baseUrl || '');
