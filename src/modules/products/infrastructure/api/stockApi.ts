import { apiPos } from '@/shared/http/apiClient';
import { ApiResponse } from '@/shared/http/apiResponse';
import { StockDetailPayload, StockSearchPayload } from '../../domain/productContracts';

const STOCK_API_PATH = '/api/stock-center';

export const stockEndpoints = {
  getImage: (imageId: string, signal?: AbortSignal): Promise<ApiResponse<Blob>> =>
    apiPos.get<Blob>(`${STOCK_API_PATH}/images/${imageId}`, undefined, { responseType: 'blob', signal }),
  search: (payload: StockSearchPayload): Promise<ApiResponse<any>> => {
    return apiPos.post<any, StockSearchPayload>(`${STOCK_API_PATH}/search`, payload);
  },
  getStock: (payload: StockDetailPayload): Promise<ApiResponse<any>> => {
    return apiPos.post<any, StockDetailPayload>(`${STOCK_API_PATH}/stock`, payload);
  },
  getMaHHBC: (): Promise<ApiResponse<any>> => {
    return apiPos.get<any>(`${STOCK_API_PATH}/mahh-bc`);
  },
  getMaKho: (): Promise<ApiResponse<any>> => {
    return apiPos.get<any>(`${STOCK_API_PATH}/makho`);
  },
};
