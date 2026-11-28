import { apiPos } from '@/shared/http/apiClient';
import { ApiResponse } from '@/shared/http/apiResponse';
import { VatFormConfigDto } from '@/shared/contracts/vatContracts';

const VAT_CONFIG_API_PATH = '/api/v1/vat-config';
const VAT_REGISTRATION_API_PATH = '/api/vat-registration';

export const vatConfigEndpoints = {
  getConfig: (): Promise<ApiResponse<VatFormConfigDto>> => {
    return apiPos.get<VatFormConfigDto>(VAT_CONFIG_API_PATH, { _ts: Date.now() });
  },
  saveConfig: (payload: VatFormConfigDto): Promise<ApiResponse<VatFormConfigDto>> => {
    return apiPos.put<VatFormConfigDto, VatFormConfigDto>(VAT_CONFIG_API_PATH, payload);
  },
};

export const vatRegistrationEndpoints = {
  requestRegistrationLink: (params: { site: string; receipt: string; amount: string }): Promise<ApiResponse<any>> => {
    return apiPos.get<any>(`${VAT_REGISTRATION_API_PATH}/registration-links`, params);
  },
  verifyRegistrationLink: (params: { site: string; receipt: string; amount: string; o: string; sig: string; v?: string }): Promise<ApiResponse<any>> => {
    return apiPos.get<any>(`${VAT_REGISTRATION_API_PATH}/registration-links/verify`, params);
  },
  submitRegistration: (payload: Record<string, any>): Promise<ApiResponse<any>> => {
    return apiPos.post<any, Record<string, any>>(`${VAT_REGISTRATION_API_PATH}/submissions`, payload);
  },
};
