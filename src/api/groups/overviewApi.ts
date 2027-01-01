import { apiPosPortal } from '@/api/apiClient';
import { ApiResponse } from '@/api/apiResponse';
import type { OverviewApiResponse, OverviewRequest, OverviewDetailsApiResponse, OverviewDetailsRequest } from '@/types/overviewContracts';

const OVERVIEW_API_PATH = '/api/v1/overview/get-overview';

export const overviewEndpoints = {
  getOverview: (payload: OverviewRequest, signal?: AbortSignal): Promise<ApiResponse<OverviewApiResponse>> =>
    apiPosPortal.post<OverviewApiResponse, OverviewRequest>(OVERVIEW_API_PATH, payload, { signal }),
  getOverviewDetails: (payload: OverviewDetailsRequest, signal?: AbortSignal): Promise<ApiResponse<OverviewDetailsApiResponse>> =>
    apiPosPortal.post<OverviewDetailsApiResponse, OverviewDetailsRequest>('/api/v1/overview/get-overview-details', payload, { signal }),
};
