import { apiPos } from '@/shared/http/apiClient';
import { ApiResponse } from '@/shared/http/apiResponse';

const VALUES_API_PATH = '/api/values';

export const valuesEndpoints = {
  getVuViecs: (): Promise<ApiResponse<any>> => {
    return apiPos.get<any>(`${VALUES_API_PATH}/vuviec`);
  },
  getLHKDs: (): Promise<ApiResponse<any>> => {
    return apiPos.get<any>(`${VALUES_API_PATH}/lhtd`);
  },
  getNhanViens: (): Promise<ApiResponse<any>> => {
    return apiPos.get<any>(`${VALUES_API_PATH}/nhanvien`);
  },
};
