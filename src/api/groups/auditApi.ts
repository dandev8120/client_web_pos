import { serializeQueryParams } from '@/api/queryParams';
import type { HealthCheckResult } from '@/types/monitoringTypes';
import { apiPosPortal } from '@/api/apiClient';
import { ApiResponse } from '@/api/apiResponse';
import type { AuditLogExportResponseDto, AuditLogResponseDto } from '@/types/auditLogContracts';

const AUDIT_LOGS_API_PATH = '/api/v1/audit-logs';
const HEALTH_CHECKS_API_PATH = '/api/health-checks';

function auditLogPage<T>(response: ApiResponse<any>): ApiResponse<T[]> {
  const page = response.data?.data ? response.data : null;
  return new ApiResponse<T[]>(
    response.success,
    (page?.data ?? response.data ?? []) as T[],
    response.message,
    response.code,
    page
      ? {
          pageIndex: Number(page.pageIndex) || 1,
          pageSize: Number(page.pageSize) || 50,
          totalPages: Number(page.totalPages) || 0,
          totalItems: Number(page.totalItems) || 0,
        }
      : undefined,
  );
}

export const auditEndpoints = {
  /** Đẩy batch log lên BE. Payload là mảng JSON của AuditLog. */
  pushAuditLogs: async (batch: Record<string, unknown>[]): Promise<ApiResponse<number>> => {
    const response = await apiPosPortal.post<any, Record<string, unknown>[]>(`${AUDIT_LOGS_API_PATH}/batch`, batch);
    const payload = response.data?.data ?? response.data;
    const accepted = typeof payload === 'number' ? payload : Number(payload?.accepted);
    return new ApiResponse(response.success, Number.isFinite(accepted) ? accepted : 0, response.message, response.code);
  },
  getAuditDetail: async (id: string): Promise<ApiResponse<AuditLogResponseDto>> => {
    const response = await apiPosPortal.get<{ data: AuditLogResponseDto }>(AUDIT_LOGS_API_PATH + '/' + encodeURIComponent(id));
    return new ApiResponse(response.success, response.data?.data, response.message, response.code);
  },
  getAuditLogs: async (params?: Record<string, any>): Promise<ApiResponse<AuditLogResponseDto[]>> =>
    auditLogPage<AuditLogResponseDto>(await apiPosPortal.get<any>(AUDIT_LOGS_API_PATH, params)),
  exportAuditLogs: (
    params?: Record<string, any>,
    eventIds?: string[],
  ): Promise<ApiResponse<AuditLogExportResponseDto>> =>
    apiPosPortal.get<AuditLogExportResponseDto>(`${AUDIT_LOGS_API_PATH}/export`, { ...params, eventIds }),
  deleteAuditLogs: async (params: Record<string, any>, eventIds?: string[]): Promise<ApiResponse<number>> => {
    const response = await apiPosPortal.delete<any>(AUDIT_LOGS_API_PATH, {
      params: { ...params, eventIds },
      paramsSerializer: serializeQueryParams,
    });
    const payload = response.data as number | { data?: number } | null;
    const count = typeof payload === 'number' ? payload : Number(payload?.data);
    return new ApiResponse(response.success, Number.isFinite(count) ? count : 0, response.message, response.code);
  },
  getAuditSyncRequest: async (): Promise<ApiResponse<number>> => {
    const response = await apiPosPortal.get<any>(`${AUDIT_LOGS_API_PATH}/sync-request`);
    const value = typeof response.data === 'number' ? response.data : Number(response.data?.data);
    return new ApiResponse(response.success, Number.isFinite(value) ? value : 0, response.message, response.code);
  },
  requestAuditSyncAll: async (): Promise<ApiResponse<number>> => {
    const response = await apiPosPortal.post<any, Record<string, never>>(`${AUDIT_LOGS_API_PATH}/sync-request`, {});
    const value = typeof response.data === 'number' ? response.data : Number(response.data?.data);
    return new ApiResponse(response.success, Number.isFinite(value) ? value : 0, response.message, response.code);
  },
};

export const healthEndpoints = {
  getSummary: () => apiPosPortal.get<HealthCheckResult>(HEALTH_CHECKS_API_PATH),
  getLive: () => apiPosPortal.get<HealthCheckResult>(`${HEALTH_CHECKS_API_PATH}/live`),
  getReady: () => apiPosPortal.get<HealthCheckResult>(`${HEALTH_CHECKS_API_PATH}/ready`),
  getMetrics: () => apiPosPortal.get<string>('/metrics', undefined, { responseType: 'text' }),
};
