import { apiPosPortal } from '@/api/apiClient';
import { ApiResponse } from '@/api/apiResponse';
import type { OverviewApiResponse, OverviewRequest } from '@/types/overviewContracts';

const OVERVIEW_API_PATH = '/api/v1/overview/get-overview';

export const overviewEndpoints = {
  getOverview: (payload: OverviewRequest): Promise<ApiResponse<OverviewApiResponse>> =>
    apiPosPortal.post<OverviewApiResponse, OverviewRequest>(OVERVIEW_API_PATH, payload),
};