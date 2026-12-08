import { ApiResponse, toApiResponseError } from '@/api/apiResponse';
import type { BackendOrderItemJsonb } from './orderModels';

export interface ReceiptSearchWireResponse {
  data: BackendOrderItemJsonb[];
  totalItems: number;
  success?: boolean;
  isSuccess?: boolean;
  pageIndex?: number;
  pageSize?: number;
  totalPages?: number;
}

export function readReceiptSearchPage(value: unknown): ReceiptSearchWireResponse {
  if (
    !value ||
    typeof value !== 'object' ||
    !('data' in value) ||
    !Array.isArray(value.data) ||
    value.data.some((item) => !item || typeof item !== 'object' || Array.isArray(item)) ||
    !('totalItems' in value) ||
    typeof value.totalItems !== 'number' ||
    !Number.isFinite(value.totalItems)
  ) {
    throw toApiResponseError(ApiResponse.error('Invalid receipt search response.', 500));
  }
  return value as ReceiptSearchWireResponse;
}
