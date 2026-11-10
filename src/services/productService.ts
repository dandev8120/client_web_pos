import { API_CONFIG } from '../api/config';
import { resolveStockImageUrl } from '../utils/stockImageUrl';
import seedProductsJson from '../seed/seedProducts.json';
import { StockItemDto, StockMapper, StockSearchPayload, StockStats } from '../dtos/ProductDto';
import { cleanPayload } from '../utils/cleanPayload';
import { extractErrorMessage, toApiResponseError } from '../api/response';
import { stockEndpoints } from '../api/endpoints';
import { accessControlService } from './accessControlService';
import { SALES_PRODUCTS_LIST, SALES_PRODUCTS_DETAIL } from '../constants/accessControl';

export interface StockSearchResponse {
  items: StockItemDto[];
  total: number;
  rawResponse: any;
}

const mapStockItem = (raw: any, key: string): StockItemDto => {
  const item = StockMapper.fromBackendJsonb(raw, key);
  return { ...item, images: item.images.map(image => resolveStockImageUrl(image, API_CONFIG.posHost)).filter(Boolean) };
};

const mapSeedItems = (): StockItemDto[] => {
  const raw: any[] = Array.isArray((seedProductsJson as any)?.data) ? (seedProductsJson as any).data : [];
  return raw.map((item, idx) => StockMapper.fromBackendJsonb(item, `seed-${idx + 1}`));
};

export class ProductService {
  /**
   * Flow 1: POST /api/stock-center/search (giống orderService.searchReceipts).
   * Gọi API 100% — lỗi thì throw để UI báo, KHÔNG rớt seed.
   * (seedProducts.json chỉ là mẫu cấu trúc để dựng class/mapper.)
   */
  public async searchStock(payloadDto: StockSearchPayload): Promise<StockSearchResponse> {
    accessControlService.requireAccess(SALES_PRODUCTS_LIST);
    const cleanedPayload = cleanPayload(payloadDto as unknown as Record<string, unknown>) as unknown as StockSearchPayload;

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
  public async getStockDetail(maSite: string, maKho: string, maHH: string, maBC: string, forceRefresh: boolean = false): Promise<StockItemDto | null> {
    accessControlService.requireAccess(SALES_PRODUCTS_DETAIL);
    const result = await stockEndpoints.getStock({ maSites: maSite, maKho, maHH, maBC, forceRefresh });
    const json: any = result.data ?? null;
    if (!result.success) throw toApiResponseError(result);
    const payload = json?.data !== undefined && json?.data !== null ? json.data : json;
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
