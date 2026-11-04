/**
 * Data Transfer Objects (DTO) and Mapper for Stock Domain (sales/products).
 * Shape khớp BE PageResult<StockDto>: GET/POST /api/stock-center/* trả
 * { success, data[], pageIndex, pageSize, totalPages, totalItems, ... }.
 */

export interface StockSearchPayload {
  pageIndex: number;
  pageSize: number;
  maKho?: string[];
  maSites?: string[];
  maHH?: string[];
  maBC?: string[];
  maNhom?: string[];
  donGiaMin?: number;
  donGiaMax?: number;
  keyword?: string;
}

export interface StockItemDto {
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
  luongHeThong: number;
  luongSap: number | null;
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
  totalStock: number; // SUM(LuongHeThong)
  totalValue: number; // SUM(TienDau)
  totalSap: number; // SUM(LuongSap ?? 0)
  lowStockCount: number; // LuongHeThong < 2
  promoCount: number; // ChietKhauHangCham khác rỗng
  avgStockPerRow: number;
  avgValuePerUnit: number;
}

export class StockMapper {
  static fromBackendJsonb(raw: any, defaultKey?: string): StockItemDto {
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
      luongHeThong: Number(raw.luongHeThong ?? 0),
      luongSap: raw.luongSap === null || raw.luongSap === undefined ? null : Number(raw.luongSap),
      tienDau: Number(raw.tienDau ?? 0),
      chietKhauHangCham: String(raw.chietKhauHangCham ?? ''),
      dvt: String(raw.dvt ?? ''),
      tenDVT: String(raw.tenDVT ?? ''),
      ngayTaoMa: raw.ngayTaoMa ? String(raw.ngayTaoMa) : undefined,
      timeSapSync: raw.timeSapSync ? String(raw.timeSapSync) : undefined,
    };
  }

  static calculateStats(items: StockItemDto[]): StockStats {
    const rows = (items || []).filter(Boolean);
    const distinctHH = new Set(rows.map(r => r.maHH).filter(Boolean));
    const totalStock = rows.reduce((acc, r) => acc + (Number(r.luongHeThong) || 0), 0);
    const totalValue = rows.reduce((acc, r) => acc + (Number(r.tienDau) || 0), 0);
    const totalSap = rows.reduce((acc, r) => acc + (Number(r.luongSap) || 0), 0);
    return {
      totalItems: distinctHH.size,
      totalRows: rows.length,
      totalStock,
      totalValue,
      totalSap,
      lowStockCount: rows.filter(r => (Number(r.luongHeThong) || 0) < 2).length,
      promoCount: rows.filter(r => r.chietKhauHangCham && r.chietKhauHangCham.trim() !== '').length,
      avgStockPerRow: rows.length > 0 ? totalStock / rows.length : 0,
      avgValuePerUnit: totalStock > 0 ? Math.round(totalValue / totalStock) : 0,
    };
  }
}
