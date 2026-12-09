import { apiPosPortal } from '@/api/apiClient';
import { ApiResponse } from '@/api/apiResponse';
import { StockDetailPayload, StockSearchPayload } from '@/types/productContracts';

const STOCK_API_PATH = '/api/stock-center';

export const stockEndpoints = {
  getImage: (imageId: string, signal?: AbortSignal): Promise<ApiResponse<Blob>> =>
    apiPosPortal.get<Blob>(`${STOCK_API_PATH}/images/${imageId}`, undefined, { responseType: 'blob', signal }),
  search: (payload: StockSearchPayload): Promise<ApiResponse<any>> => {
    return apiPosPortal.post<any, StockSearchPayload>(`${STOCK_API_PATH}/search`, payload);
  },
  getStock: (payload: StockDetailPayload): Promise<ApiResponse<any>> => {
    return apiPosPortal.post<any, StockDetailPayload>(`${STOCK_API_PATH}/stock`, payload);
  },
  getMaHHBC: (): Promise<ApiResponse<any>> => {
    return apiPosPortal.get<any>(`${STOCK_API_PATH}/mahh-bc`);
  },
  getMaKho: (): Promise<ApiResponse<any>> => {
    return apiPosPortal.get<any>(`${STOCK_API_PATH}/makho`);
  },
};
