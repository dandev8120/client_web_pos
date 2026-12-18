import { apiPosPortal } from '@/api/apiClient';
import { ApiResponse } from '@/api/apiResponse';
import type { OverviewApiResponse, OverviewRequestDto } from '@/types/overviewContracts';

const OVERVIEW_API_PATH = '/api/v1/overview/get-overview';

export const overviewEndpoints = {
  getOverview: (payload: OverviewRequestDto): Promise<ApiResponse<OverviewApiResponse>> =>
    apiPosPortal.post<OverviewApiResponse, OverviewRequestDto>(OVERVIEW_API_PATH, payload),
};