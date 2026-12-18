import { extractErrorMessage, toApiResponseError } from '@/api/apiResponse';
import { overviewEndpoints } from '@/api/endpoints';
import { cleanPayload } from '@/utils/cleanPayload';
import type { OverviewApiResponse, OverviewData, OverviewRequestDto } from '@/types/overviewContracts';

export async function fetchOverviewData(payload: OverviewRequestDto): Promise<OverviewData> {
  const result = await overviewEndpoints.getOverview(cleanPayload({ ...payload }));
  const response = result.data as OverviewApiResponse | null;

  if (!result.success || response?.success === false || response?.isSuccess === false) {
    const message = extractErrorMessage(response) ?? result.message ?? 'Không thể tải dữ liệu tổng quan.';
    throw toApiResponseError({ ...result, success: false, data: response, message });
  }

  return response!.data;
}
