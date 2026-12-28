/**
 * StockCenterController: SearchStockRequest, GetStockRequest.
 * StockRow là StockDto đã chuẩn hóa và thêm key cho bảng FE.
 * Shape khớp BE PageResult<StockDto>: GET/POST /api/stock-center/* trả
 * { success, data[], pageIndex, pageSize, totalPages, totalItems, ... }.
 */

export interface StockSearchRequest<T> {
  pageIndex: number;
  pageSize: number;
  maKho?: T;
  maSites?: T;
  maHH?: T;
  maBC?: T;
  maNhom?: T;
  donGiaMin?: number;
  donGiaMax?: number;
  forceRefresh?: boolean;
}

export interface SearchStockRequest extends StockSearchRequest<string[]> {
  keyword?: string;
}

export interface GetStockRequest {
  maSites?: string;
  maKho?: string;
  maHH?: string;
  maBC?: string;
  forceRefresh?: boolean;
}

export interface StockRow {
  key: string; // `${maSite}|${maKho}|${maHH}|${maBC}`
  maSite: string;
  maKho: string;
  maHH: string;
  tenHH: string;
  maBC: string;
  ma_BC: string;
  maNhom: string;
  tenNhom: string;
  ma_Nhom: string;
  dienDaiMaNhom: string;
  donGia: number;
  luongSap: number | null;
  images: string[];
  tienDau: number;
  chietKhauHangCham: string;
  dvt: string;
  tenDVT: string;
  ngayTaoMa?: string;
  timeSapSync?: string;
}

export interface StockStats {
  totalItems: number; // COUNT(DISTINCT MaHH)
  totalRows: number;
  totalValue: number; // SUM(TienDau)
  totalSap: number; // SUM(LuongSap ?? 0)
  promoCount: number; // ChietKhauHangCham khác rỗng
}

function normalizeStockImages(raw: any): string[] {
  let source: unknown[] = [];
  if (Array.isArray(raw.images)) source = raw.images;
  else if (Array.isArray(raw.Images)) source = raw.Images;
  return Array.from(
    new Set(
      source
        .filter((image): image is string => typeof image === 'string')
        .map((image) => image.trim())
        .filter(Boolean),
    ),
  );
}

export class StockMapper {
  static fromBackendJsonb(raw: any, defaultKey?: string): StockRow {
    const maSite = String(raw.maSite ?? '');
    const maKho = String(raw.maKho ?? '');
    const maHH = String(raw.maHH ?? '');
    const maBC = String(raw.maBC ?? '');
    return {
      key: String(raw.key || defaultKey || `${maSite}|${maKho}|${maHH}|${maBC}`),
      maSite,
      maKho,
      maHH,
      tenHH: String(raw.tenHH ?? ''),
      maBC,
      ma_BC: String(raw.ma_BC ?? ''),
      maNhom: String(raw.maNhom ?? ''),
      tenNhom: String(raw.tenNhom ?? ''),
      ma_Nhom: String(raw.ma_Nhom ?? ''),
      dienDaiMaNhom: String(raw.dienDaiMaNhom ?? ''),
      donGia: Number(raw.donGia ?? 0),
      luongSap: raw.luongSap === null || raw.luongSap === undefined ? null : Number(raw.luongSap),
      images: normalizeStockImages(raw),
      tienDau: Number(raw.tienDau ?? 0),
      chietKhauHangCham: String(raw.chietKhauHangCham ?? ''),
      dvt: String(raw.dvt ?? ''),
      tenDVT: String(raw.tenDVT ?? ''),
      ngayTaoMa: raw.ngayTaoMa ? String(raw.ngayTaoMa) : undefined,
      timeSapSync: raw.timeSapSync ? String(raw.timeSapSync) : undefined,
    };
  }

  static calculateStats(items: StockRow[]): StockStats {
    const distinctHH = new Set<string>();
    let totalRows = 0;
    let totalValue = 0;
    let totalSap = 0;
    let promoCount = 0;
    for (const row of items || []) {
      if (!row) continue;
      totalRows++;
      if (row.maHH) distinctHH.add(row.maHH);
      totalValue += Number(row.tienDau) || 0;
      totalSap += Number(row.luongSap) || 0;
      if (row.chietKhauHangCham && row.chietKhauHangCham.trim() !== '') promoCount++;
    }
    return {
      totalItems: distinctHH.size,
      totalRows,
      totalValue,
      totalSap,
      promoCount,
    };
  }
}
