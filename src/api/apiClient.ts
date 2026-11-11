import { trimTrailingSlashes } from '../utils/text';
/**
 * POS CENTER - Biti's API Client Layer
 *
 * ============================================================================
 * KIẾN TRÚC GỌI API (đọc trước khi thêm module mới — áp dụng mọi module)
 * ============================================================================
 * Chuỗi gọi chuẩn, mỗi tầng một việc:
 *
 *   service        ordersService.searchOrders(params)         → nghiệp vụ + DTO
 *   endpoints      receiptEndpoints.search(payload)            → path + kiểu
 *   ApiClient      apiPos = new ApiClient(host từ env)         → host + transport
 *   httpClient     axios instance + interceptor Bearer/auth    → HTTP thô
 *
 * Rule 1 — HOST: mỗi module có client riêng, host đọc từ config.ts (env
 *   VITE_*_API_URL). KHÔNG ghép host vào path, không tự tạo axios instance
 *   trong service. Đổi host = đổi env, không sửa code.
 *   Host rỗng ('') → URL tương đối; cần mount proxy/gateway tương ứng với API.
 *   Proxy forward Bearer từ FE, không có session cookie/token dự phòng.
 *
 * Rule 2 — ENDPOINT: chỉ chứa path ('/api/...') + DTO. Không import host,
 *   không lọt logic xử lý response. Endpoint group theo module, mỗi group
 *   gọi đúng client của module đó (xem endpoints.ts).
 *
 * Rule 3 — RESPONSE: ApiClient trả ApiResponse<T> (success/data/message/code).
 *   Service chỉ check response.success, KHÔNG bọc try/catch (ApiClient đã nuốt
 *   lỗi network). ApiClient cũng check envelope: BE trả HTTP 200 nhưng
 *   {success:false}/{isSuccess:false} → ApiClient trả success=false luôn.
 *
 * MẪU THÊM MODULE MỚI (3 bước):
 *   1. config.ts : thêm baseUrl VITE_<TEN>_API_URL vào envConfig.services
 *                  + expose vào API_CONFIG nếu cần client riêng.
 *   2. file này  : export const api<Module> = new ApiClient(API_CONFIG.<ten>Host || '');
 *   3. endpoints : export const <module>Endpoints = { getX: () => api<Module>.get<DTO>(PATH) }
 *   → service: const r = await <module>Endpoints.getX(); if (!r.success) ...
 * ============================================================================
 */

import { API_CONFIG, envConfig } from './config';
import { ApiResponse } from './response';
import { createHttpClient, getAxiosErrorMessage } from './httpClient';
import type { AxiosRequestConfig } from 'axios';

export class ApiClient {
  private readonly posHost: string;
  private readonly http: ReturnType<typeof createHttpClient>;

  constructor(posHost: string = API_CONFIG.posHost) {
    this.posHost = posHost ? trimTrailingSlashes(posHost) : '';
    this.http = createHttpClient({
      baseURL: this.posHost || undefined,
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
        Number.isFinite(rawCode) ? rawCode : 200
      );
    }
    return ApiResponse.success<T>(json);
  }

  public async get<T>(endpoint: string, params?: Record<string, any>, config?: AxiosRequestConfig): Promise<ApiResponse<T>> {
    try {
      const response = await this.http.get(endpoint, {
        params,
        paramsSerializer: (values) => {
          const query = new URLSearchParams();
          Object.entries(values || {}).forEach(([key, value]) => {
            if (value === undefined || value === null) return;
            (Array.isArray(value) ? value : [value]).forEach(item => query.append(key, String(item)));
          });
          return query.toString();
        },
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

/** POS Center (receipts-center, authorization, products, customers, ...). */
export const apiPos = new ApiClient(API_CONFIG.posHost || '');
/** SAP Gateway (sap sync). */
export const apiSap = new ApiClient(envConfig.services.sapGateway?.baseUrl || '');
/** Salesforce / Invoice host (VAT representation, host khác POS). */
export const apiSf = new ApiClient(API_CONFIG.sfHost || '');
/** Auth service (login, token). */
export const apiAuth = new ApiClient(envConfig.services.authService?.baseUrl || '');
/** Catalog service (products master). */
export const apiCatalog = new ApiClient(envConfig.services.catalogService?.baseUrl || '');
