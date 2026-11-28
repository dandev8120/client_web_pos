import { apiPos } from "@/api/apiClient";
import { ApiResponse } from "@/api/apiResponse";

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
