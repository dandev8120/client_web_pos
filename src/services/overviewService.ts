import { extractErrorMessage, toApiResponseError } from '@/api/apiResponse';
import { OVERVIEW_FILTER, OVERVIEW_VIEW } from '@/constants/functionCodes';
import { accessControlService } from './accessControlService';
import { overviewEndpoints } from '@/api/endpoints';
import { cleanPayload } from '@/utils/cleanPayload';
import type { OverviewApiResponse, OverviewResponse, OverviewRequest } from '@/types/overviewContracts';

export async function fetchOverviewData(payload: OverviewRequest): Promise<OverviewResponse> {
  accessControlService.requireAccess(OVERVIEW_VIEW);
  if (payload.fromDate || payload.toDate || payload.maSite?.length) {
    accessControlService.requireAccess(OVERVIEW_FILTER);
  }
  const result = await overviewEndpoints.getOverview(cleanPayload({ ...payload }));
  const response = result.data as OverviewApiResponse | null;

  if (!result.success || !response?.data || response.success === false || response?.isSuccess === false) {
    const message = extractErrorMessage(response) ?? result.message ?? 'Không thể tải dữ liệu tổng quan.';
    throw toApiResponseError({ ...result, success: false, data: response, message });
  }

  return response.data;
}
