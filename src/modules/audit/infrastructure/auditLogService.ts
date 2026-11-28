import { toApiResponseError, type ApiResponse } from '@/shared/http/apiResponse';
import { auditEndpoints } from './api/auditApi';

async function requireSuccess<T>(request: Promise<ApiResponse<T>>): Promise<ApiResponse<T>> {
  const response = await request;
  if (!response.success) throw toApiResponseError(response);
  return response;
}

export const auditLogService = {
  // Remote failures must not prevent the page from refreshing its local outbox statistics.
  getAuditLogs: (...args: Parameters<typeof auditEndpoints.getAuditLogs>) => auditEndpoints.getAuditLogs(...args),
  getApplicationLogs: (...args: Parameters<typeof auditEndpoints.getApplicationLogs>) => requireSuccess(auditEndpoints.getApplicationLogs(...args)),
  exportTextLogs: (...args: Parameters<typeof auditEndpoints.exportTextLogs>) => requireSuccess(auditEndpoints.exportTextLogs(...args)),
  exportAuditLogs: (...args: Parameters<typeof auditEndpoints.exportAuditLogs>) => requireSuccess(auditEndpoints.exportAuditLogs(...args)),
  deleteAuditLogs: (...args: Parameters<typeof auditEndpoints.deleteAuditLogs>) => requireSuccess(auditEndpoints.deleteAuditLogs(...args)),
  requestAuditSyncAll: () => requireSuccess(auditEndpoints.requestAuditSyncAll()),
};
