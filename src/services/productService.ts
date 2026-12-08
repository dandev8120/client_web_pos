import seedProductsJson from '@/seed/seedProducts.json';
import { StockItemDto, StockMapper, StockSearchPayload, StockStats } from '@/types/productContracts';
import { cleanPayload } from '@/utils/cleanPayload';
import { extractErrorMessage, toApiResponseError } from '@/api/apiResponse';
import { stockEndpoints } from '@/api/endpoints';
import { accessControlService } from './accessControlService';
import { SALES_PRODUCTS_LIST, SALES_PRODUCTS_DETAIL, SALES_PRODUCTS_SAP_SYNC } from '@/constants/functionCodes';

export interface StockSearchResponse {
  items: StockItemDto[];
  total: number;
  rawResponse: any;
}

const mapStockItem = (raw: any, key: string): StockItemDto => {
  return StockMapper.fromBackendJsonb(raw, key);
};

const mapSeedItems = (): StockItemDto[] => {
  const raw: any[] = Array.isArray((seedProductsJson as any)?.data) ? (seedProductsJson as any).data : [];
  return raw.map((item, idx) => StockMapper.fromBackendJsonb(item, `seed-${idx + 1}`));
};

export class ProductService {
  public async refreshStockRow(record: StockItemDto): Promise<StockItemDto> {
    accessControlService.requireAccess(SALES_PRODUCTS_SAP_SYNC);
    const refreshed = await this.fetchStockDetail(record.maSite, record.maKho, record.maHH, record.maBC, true);
    if (!refreshed) throw new Error('Stock item was not found.');
    if (
      refreshed.maSite !== record.maSite ||
      refreshed.maKho !== record.maKho ||
      refreshed.maHH !== record.maHH ||
      refreshed.maBC !== record.maBC
    )
      throw new Error('The refreshed stock item does not match the requested row.');
    return { ...refreshed, key: record.key };
  }

  /**
   * Flow 1: POST /api/stock-center/search (giống orderService.searchReceipts).
   * Gọi API 100% — lỗi thì throw để UI báo, KHÔNG rớt seed.
   * (seedProducts.json chỉ là mẫu cấu trúc để dựng class/mapper.)
   */
  public async searchStock(payloadDto: StockSearchPayload): Promise<StockSearchResponse> {
    accessControlService.requireAccess(SALES_PRODUCTS_LIST);
    const cleanedPayload = cleanPayload(
      payloadDto as unknown as Record<string, unknown>,
    ) as unknown as StockSearchPayload;

    const result = await stockEndpoints.search(cleanedPayload);
    const json: any = result.data;

    if (!result.success || (json && (json.success === false || json.isSuccess === false))) {
      const message = extractErrorMessage(json) ?? result.message ?? 'Tìm kiếm tồn kho thất bại từ máy chủ';
      throw toApiResponseError({ ...result, success: false, data: json, message });
    }

    const rawItems: any[] = Array.isArray(json?.data) ? json.data : [];
    const totalCount = Number(json?.totalItems ?? rawItems.length);
    const items = rawItems.map((item, idx) => mapStockItem(item, String(idx + 1)));
    return { items, total: totalCount, rawResponse: json };
  }

  /**
   * Flow 2: POST /api/stock-center/stock — chi tiết 1 dòng tồn kho.
   * Lưu ý BE dùng field MaSites (số nhiều, theo GetStockRequest).
   * Gọi API 100% — không thấy thì trả null để UI báo.
   */
  public async getStockDetail(
    maSite: string,
    maKho: string,
    maHH: string,
    maBC: string,
    forceRefresh: boolean = false,
  ): Promise<StockItemDto | null> {
    accessControlService.requireAccess(SALES_PRODUCTS_DETAIL);
    return this.fetchStockDetail(maSite, maKho, maHH, maBC, forceRefresh);
  }

  private async fetchStockDetail(
    maSite: string,
    maKho: string,
    maHH: string,
    maBC: string,
    forceRefresh: boolean,
  ): Promise<StockItemDto | null> {
    const result = await stockEndpoints.getStock({ maSites: maSite, maKho, maHH, maBC, forceRefresh });
    const json: any = result.data ?? null;
    if (!result.success || json?.success === false || json?.isSuccess === false)
      throw toApiResponseError({
        ...result,
        success: false,
        message: json?.message ?? result.message ?? 'Unable to load stock detail.',
      });
    const payload = json?.data ?? json;
    const raw = Array.isArray(payload) ? payload[0] : payload;
    if (!raw || typeof raw !== 'object') return null;
    return mapStockItem(raw, `${maSite}|${maKho}|${maHH}|${maBC}`);
  }

  /**
   * Danh sách seed đồng bộ (giữ tương thích trang khác đang dùng, vd Promotions).
   */
  public getProducts(): StockItemDto[] {
    return mapSeedItems();
  }

  /**
   * Calculate Stock Stats (client-side từ dữ liệu trang hiện tại).
   */
  public getStats(items?: StockItemDto[]): StockStats {
    return StockMapper.calculateStats(items || mapSeedItems());
  }
}

export const productService = new ProductService();
