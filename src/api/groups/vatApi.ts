import { apiPosPortal } from '@/api/apiClient';
import { ApiResponse } from '@/api/apiResponse';
import { VatFormConfigDto } from '@/types/vatContracts';

const VAT_CONFIG_API_PATH = '/api/v1/vat-config';
const VAT_REGISTRATION_API_PATH = '/api/vat-registration';

export const vatConfigEndpoints = {
  getConfig: (): Promise<ApiResponse<VatFormConfigDto>> => {
    return apiPosPortal.get<VatFormConfigDto>(VAT_CONFIG_API_PATH, { _ts: Date.now() });
  },
  saveConfig: (payload: VatFormConfigDto): Promise<ApiResponse<VatFormConfigDto>> => {
    return apiPosPortal.put<VatFormConfigDto, VatFormConfigDto>(VAT_CONFIG_API_PATH, payload);
  },
};

export const vatRegistrationEndpoints = {
  requestRegistrationLink: (params: { site: string; receipt: string; amount: string }): Promise<ApiResponse<any>> => {
    return apiPosPortal.get<any>(`${VAT_REGISTRATION_API_PATH}/registration-links`, params);
  },
  verifyRegistrationLink: (params: {
    site: string;
    receipt: string;
    amount: string;
    o: string;
    sig: string;
    v?: string;
  }): Promise<ApiResponse<any>> => {
    return apiPosPortal.get<any>(`${VAT_REGISTRATION_API_PATH}/registration-links/verify`, params);
  },
  submitRegistration: (payload: Record<string, any>): Promise<ApiResponse<any>> => {
    return apiPosPortal.post<any, Record<string, any>>(`${VAT_REGISTRATION_API_PATH}/submissions`, payload);
  },
};
