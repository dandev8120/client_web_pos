import React, { useState } from 'react';
import { Row, Col, Card, Tooltip } from 'antd';
import { motion } from 'motion/react';
import {
  ShopOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  GiftOutlined,
  WarningOutlined,
  DatabaseOutlined,
} from '@ant-design/icons';
import { StockStats } from '../../dtos/ProductDto';
import {
  Product3D,
  ShoppingBasket3D,
  Revenue3D,
  SyncServer3D,
} from '../Interactive3DIcon';
import {
  SALES_PRODUCTS_STATS_ITEMS, SALES_PRODUCTS_STATS_STOCK,
  SALES_PRODUCTS_STATS_VALUE, SALES_PRODUCTS_STATS_SAP,
} from '../../constants/accessControl';

interface StockStatsOverviewProps {
  stats: StockStats;
  /**
   * functionCodes bị cấm hiện (WIDGET không được cấp) — do cha (Products page)
   * resolve quyền và truyền xuống để component giữ "thuần UI".
   */
  hiddenCards?: string[];
}

// Smart money formatter (đồng bộ OrderStatsOverview)
const formatMoneyFormatted = (val: number): string => {
  if (!val || isNaN(val)) return '0 ₫';
  const abs = Math.abs(val);
  if (abs >= 1_000_000_000_000) {
    return `${(val / 1_000_000_000_000).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} Nghìn tỷ ₫`;
  }
  if (abs >= 1_000_000_000) {
    return `${(val / 1_000_000_000).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} Tỷ ₫`;
  }
  if (abs >= 100_000_000) {
    return `${(val / 1_000_000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} Triệu ₫`;
  }
  return `${val.toLocaleString('vi-VN')} ₫`;
};

// ==========================================
// 4 BACKGROUND INTERACTIVE EFFECTS (hover)
// ==========================================

const CubesBackground: React.FC<{ isHovered: boolean }> = ({ isHovered }) => (
  <div className="absolute inset-0 pointer-events-none overflow-hidden rounded-xl z-0 opacity-40">
    <svg className="w-full h-full" viewBox="0 0 300 160">
      <motion.g
        initial={{ y: 0, opacity: 0.3 }}
        animate={{ y: isHovered ? [-5, -18, -5] : 0, opacity: isHovered ? [0.4, 0.8, 0.4] : 0.3 }}
        transition={{ duration: 2.5, repeat: Infinity, ease: 'easeInOut' }}
      >
        <path d="M 240,40 L 255,32 L 270,40 L 255,48 Z" fill="#60a5fa" opacity="0.6" />
        <path d="M 240,40 L 255,48 L 255,65 L 240,57 Z" fill="#2563eb" opacity="0.8" />
        <path d="M 270,40 L 255,48 L 255,65 L 270,57 Z" fill="#93c5fd" opacity="0.8" />
      </motion.g>
      <motion.g
        initial={{ y: 0, opacity: 0.25 }}
        animate={{ y: isHovered ? [-3, -12, -3] : 0, opacity: isHovered ? [0.3, 0.7, 0.3] : 0.25 }}
        transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut', delay: 0.6 }}
      >
        <path d="M 200,80 L 212,74 L 224,80 L 212,86 Z" fill="#93c5fd" opacity="0.6" />
        <path d="M 200,80 L 212,86 L 212,98 L 200,92 Z" fill="#3b82f6" opacity="0.8" />
        <path d="M 224,80 L 212,86 L 212,98 L 224,92 Z" fill="#bfdbfe" opacity="0.8" />
      </motion.g>
    </svg>
  </div>
);

const WaveBackground: React.FC<{ isHovered: boolean }> = ({ isHovered }) => (
  <div className="absolute inset-0 pointer-events-none overflow-hidden rounded-xl z-0 opacity-40">
    <svg className="w-full h-full" viewBox="0 0 300 160" preserveAspectRatio="none">
      <defs>
        <radialGradient id="stockWaveGrad" cx="15%" cy="80%" r="75%">
          <stop offset="0%" stopColor="#10b981" stopOpacity="0.25" />
          <stop offset="100%" stopColor="#10b981" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="100%" height="100%" fill="url(#stockWaveGrad)" />
      <motion.path
        d="M 0,120 C 50,100 80,140 130,120 S 220,100 300,125"
        fill="none" stroke="#10b981" strokeWidth="1.5"
        initial={{ pathLength: 0.4, opacity: 0.3 }}
        animate={isHovered ? { pathLength: [0.4, 1, 0.4], opacity: [0.4, 0.9, 0.4] } : { pathLength: 0.4, opacity: 0.3 }}
        transition={{ duration: 2.5, repeat: Infinity, ease: 'easeInOut' }}
      />
      <motion.path
        d="M 0,135 C 60,118 110,150 170,132 S 250,118 300,138"
        fill="none" stroke="#059669" strokeWidth="1"
        strokeDasharray="5 4"
        initial={{ opacity: 0.25 }}
        animate={isHovered ? { opacity: [0.3, 0.8, 0.3] } : { opacity: 0.25 }}
        transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut', delay: 0.4 }}
      />
    </svg>
  </div>
);

const CoinsBackground: React.FC<{ isHovered: boolean }> = ({ isHovered }) => (
  <div className="absolute inset-0 pointer-events-none overflow-hidden rounded-xl z-0 opacity-40">
    <svg className="w-full h-full" viewBox="0 0 300 160">
      {[0, 1, 2].map(idx => (
        <motion.g
          key={idx}
          initial={{ y: 0, opacity: 0.3 }}
          animate={{ y: isHovered ? [-6, -22, -6] : 0, opacity: isHovered ? [0.4, 0.9, 0.4] : 0.3 }}
          transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut', delay: idx * 0.5 }}
        >
          <ellipse cx={225 + idx * 22} cy={95 - idx * 18} rx="11" ry="13" fill="none" stroke="#f59e0b" strokeWidth="1.5" />
          <ellipse cx={225 + idx * 22} cy={95 - idx * 18} rx="6" ry="8" fill="none" stroke="#d97706" strokeWidth="1" />
        </motion.g>
      ))}
    </svg>
  </div>
);

const RadarBackground: React.FC<{ isHovered: boolean }> = ({ isHovered }) => (
  <div className="absolute inset-0 pointer-events-none overflow-hidden rounded-xl z-0 opacity-40">
    <svg className="w-full h-full" viewBox="0 0 300 160" preserveAspectRatio="none">
      <defs>
        <pattern id="stockGridPattern" width="20" height="20" patternUnits="userSpaceOnUse">
          <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#8b5cf6" strokeWidth="0.5" strokeOpacity="0.2" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#stockGridPattern)" />
      <motion.g
        initial={{ y: 80, opacity: 0.2 }}
        animate={{ y: isHovered ? [0, 160, 0] : 80, opacity: isHovered ? [0.3, 0.8, 0.3] : 0.2 }}
        transition={{ duration: 3, repeat: Infinity, ease: 'linear' }}
      >
        <line x1="0" y1="0" x2="300" y2="0" stroke="#7c3aed" strokeWidth="1.5" strokeDasharray="4 4" />
      </motion.g>
      <motion.circle
        cx="240" cy="40" r="4" fill="#8b5cf6"
        initial={{ scale: 1, opacity: 0.4 }}
        animate={{ scale: isHovered ? [1, 2.2, 1] : 1, opacity: isHovered ? [0.8, 0.2, 0.8] : 0.4 }}
        transition={{ duration: 1.5, repeat: Infinity }}
      />
    </svg>
  </div>
);

export const StockStatsOverview: React.FC<StockStatsOverviewProps> = ({ stats, hiddenCards }) => {
  const [hoveredCard, setHoveredCard] = useState<number | null>(null);
  const isCardHidden = (code: string) => Boolean(hiddenCards?.includes(code));

  const donutCirc = 2 * Math.PI * 16; // ~100.53
  const distinctShare = stats.totalRows > 0 ? Math.min(100, Math.max(0, (stats.totalItems / stats.totalRows) * 100)) : 0;
  const lowShare = stats.totalRows > 0 ? Math.min(100, Math.max(0, (stats.lowStockCount / stats.totalRows) * 100)) : 0;
  const okShare = Math.max(0, 100 - lowShare);

  return (
    <Row gutter={[14, 14]}>
      {/* 1. CARD 1: TỔNG MẶT HÀNG — COUNT(DISTINCT MaHH) */}
      {!isCardHidden(SALES_PRODUCTS_STATS_ITEMS) && <Col xs={24} sm={12} lg={6}>
        <motion.div
          whileHover={{ y: -4 }}
          transition={{ type: 'spring', stiffness: 300 }}
          className="h-full"
          onMouseEnter={() => setHoveredCard(1)}
          onMouseLeave={() => setHoveredCard(null)}
        >
          <Card
            variant="borderless"
            className="relative shadow-xs border border-blue-200/80 hover:border-blue-400 hover:shadow-md transition-all rounded-xl h-full bg-linear-to-b from-white via-blue-50/20 to-blue-100/10 overflow-hidden"
          >
            <CubesBackground isHovered={hoveredCard === 1} />
            <div className="relative z-10 flex justify-between items-start">
              <div>
                <div className="text-[11px] text-blue-700 font-bold uppercase tracking-wider">Tổng mặt hàng</div>
                <div className="text-2xl font-black text-slate-800 mt-1">
                  {stats.totalItems.toLocaleString('vi-VN')} <span className="text-xs font-semibold text-slate-500">mặt hàng</span>
                </div>
                <div className="text-[11px] font-bold text-blue-700 mt-0.5">
                  Trên <span className="font-mono">{stats.totalRows.toLocaleString('vi-VN')}</span> dòng tồn
                </div>
              </div>
              <Product3D />
            </div>
            {/* CHART: donut DISTINCT / tổng dòng */}
            <div className="relative z-10 mt-3 pt-2 border-t border-blue-100/80 flex items-center justify-between gap-2">
              <div className="relative w-12 h-12 flex-shrink-0">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 40 40">
                  <circle cx="20" cy="20" r="16" fill="none" stroke="#dbeafe" strokeWidth="5" />
                  <motion.circle
                    cx="20" cy="20" r="16" fill="none" stroke="#2563eb" strokeWidth="5"
                    strokeDasharray={`${(distinctShare / 100) * donutCirc} ${donutCirc}`}
                    strokeLinecap="round"
                    initial={{ strokeDasharray: `0 ${donutCirc}` }}
                    animate={{ strokeDasharray: `${(distinctShare / 100) * donutCirc} ${donutCirc}` }}
                    transition={{ duration: 1 }}
                  />
                </svg>
                <div className="absolute inset-0 flex items-center justify-center text-[10px] font-black font-mono text-blue-600">
                  {Math.round(distinctShare)}%
                </div>
              </div>
              <div className="flex-1 space-y-1 text-[11px]">
                <div className="flex items-center justify-between text-slate-600 font-medium">
                  <span className="flex items-center gap-1">
                    <DatabaseOutlined className="text-blue-500" />
                    <span>Mặt hàng:</span>
                  </span>
                  <span className="font-bold font-mono text-blue-700">{stats.totalItems.toLocaleString('vi-VN')}</span>
                </div>
                <div className="flex items-center justify-between text-slate-500 font-medium">
                  <span className="flex items-center gap-1">
                    <ShopOutlined className="text-slate-400" />
                    <span>Dòng tồn:</span>
                  </span>
                  <span className="font-bold font-mono text-slate-600">{stats.totalRows.toLocaleString('vi-VN')}</span>
                </div>
              </div>
            </div>
          </Card>
        </motion.div>
      </Col>}

      {/* 2. CARD 2: TỔNG TỒN HỆ THỐNG — SUM(LuongHeThong) */}
      {!isCardHidden(SALES_PRODUCTS_STATS_STOCK) && <Col xs={24} sm={12} lg={6}>
        <motion.div
          whileHover={{ y: -4 }}
          transition={{ type: 'spring', stiffness: 300 }}
          className="h-full"
          onMouseEnter={() => setHoveredCard(2)}
          onMouseLeave={() => setHoveredCard(null)}
        >
          <Card
            variant="borderless"
            className="relative shadow-xs border border-emerald-200/80 hover:border-emerald-400 hover:shadow-md transition-all rounded-xl h-full bg-linear-to-b from-white via-emerald-50/20 to-emerald-100/10 overflow-hidden"
          >
            <WaveBackground isHovered={hoveredCard === 2} />
            <div className="relative z-10 flex justify-between items-start">
              <div>
                <div className="text-[11px] text-emerald-700 font-bold uppercase tracking-wider">Tổng tồn hệ thống</div>
                <div className="text-2xl font-black text-slate-800 mt-1">
                  {stats.totalStock.toLocaleString('vi-VN')} <span className="text-xs font-semibold text-slate-500">đôi</span>
                </div>
                <div className="text-[11px] font-bold text-emerald-700 mt-0.5">
                  TB: <span className="font-mono">{stats.avgStockPerRow.toLocaleString('vi-VN', { maximumFractionDigits: 1 })}</span> đôi / dòng
                </div>
              </div>
              <ShoppingBasket3D externalHover={hoveredCard === 2} />
            </div>
            {/* CHART: donut Sắp hết hàng vs Ổn định */}
            <div className="relative z-10 mt-3 pt-2 border-t border-emerald-100/80 flex items-center justify-between gap-2">
              <div className="relative w-12 h-12 flex-shrink-0">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 40 40">
                  <circle cx="20" cy="20" r="16" fill="none" stroke="#d1fae5" strokeWidth="5" />
                  <motion.circle
                    cx="20" cy="20" r="16" fill="none" stroke="#10b981" strokeWidth="5"
                    strokeDasharray={`${(okShare / 100) * donutCirc} ${donutCirc}`}
                    strokeLinecap="round"
                    initial={{ strokeDasharray: `0 ${donutCirc}` }}
                    animate={{ strokeDasharray: `${(okShare / 100) * donutCirc} ${donutCirc}` }}
                    transition={{ duration: 1 }}
                  />
                  <motion.circle
                    cx="20" cy="20" r="16" fill="none" stroke="#f59e0b" strokeWidth="5"
                    strokeDasharray={`${(lowShare / 100) * donutCirc} ${donutCirc}`}
                    strokeDashoffset={`-${(okShare / 100) * donutCirc}`}
                    strokeLinecap="round"
                    initial={{ strokeDasharray: `0 ${donutCirc}` }}
                    animate={{ strokeDasharray: `${(lowShare / 100) * donutCirc} ${donutCirc}` }}
                    transition={{ duration: 1, delay: 0.2 }}
                  />
                </svg>
                <div className="absolute inset-0 flex items-center justify-center text-[10px] font-black font-mono text-emerald-600">
                  {Math.round(okShare)}%
                </div>
              </div>
              <div className="flex-1 space-y-1 text-[11px]">
                <div className="flex items-center justify-between text-slate-600 font-medium">
                  <span className="flex items-center gap-1">
                    <CheckCircleOutlined className="text-emerald-500" />
                    <span>Ổn định:</span>
                  </span>
                  <span className="font-bold font-mono text-emerald-600">
                    {(stats.totalRows - stats.lowStockCount).toLocaleString('vi-VN')}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-500 font-medium">
                  <span className="flex items-center gap-1">
                    <WarningOutlined className="text-amber-500" />
                    <span>Sắp hết (&lt;2):</span>
                  </span>
                  <span className="font-bold font-mono text-amber-600">
                    {stats.lowStockCount.toLocaleString('vi-VN')}
                  </span>
                </div>
              </div>
            </div>
          </Card>
        </motion.div>
      </Col>}

      {/* 3. CARD 3: TỔNG TIỀN ĐẦU — SUM(TienDau) */}
      {!isCardHidden(SALES_PRODUCTS_STATS_VALUE) && <Col xs={24} sm={12} lg={6}>
        <motion.div
          whileHover={{ y: -4 }}
          transition={{ type: 'spring', stiffness: 300 }}
          className="h-full"
          onMouseEnter={() => setHoveredCard(3)}
          onMouseLeave={() => setHoveredCard(null)}
        >
          <Card
            variant="borderless"
            className="relative shadow-xs border border-amber-200/80 hover:border-amber-400 hover:shadow-md transition-all rounded-xl h-full bg-linear-to-b from-white via-amber-50/20 to-amber-100/10 overflow-hidden"
          >
            <CoinsBackground isHovered={hoveredCard === 3} />
            <div className="relative z-10 flex justify-between items-start">
              <div>
                <div className="text-[11px] text-amber-700 font-bold uppercase tracking-wider">Tổng tiền đầu</div>
                <Tooltip title={`${stats.totalValue.toLocaleString('vi-VN')} ₫`}>
                  <div className="text-2xl font-black text-slate-800 mt-1 truncate max-w-[170px]">
                    {formatMoneyFormatted(stats.totalValue)}
                  </div>
                </Tooltip>
                <div className="text-[11px] font-bold text-amber-700 mt-0.5">
                  TB: <span className="font-mono">{formatMoneyFormatted(stats.avgValuePerUnit)}</span> / đôi
                </div>
              </div>
              <Revenue3D />
            </div>
            {/* CHART: thanh ngang KM vs thường */}
            <div className="relative z-10 mt-3 pt-2 border-t border-amber-100/80 space-y-1.5 text-[11px]">
              <div className="flex items-center justify-between text-slate-600 font-medium">
                <span className="flex items-center gap-1">
                  <GiftOutlined className="text-rose-500" />
                  <span>Có KM:</span>
                </span>
                <span className="font-bold font-mono text-rose-600">{stats.promoCount.toLocaleString('vi-VN')} dòng</span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 overflow-hidden flex">
                <motion.div
                  className="h-full bg-rose-400"
                  initial={{ width: 0 }}
                  animate={{ width: `${stats.totalRows > 0 ? (stats.promoCount / stats.totalRows) * 100 : 0}%` }}
                  transition={{ duration: 1 }}
                />
                <motion.div
                  className="h-full bg-amber-300"
                  initial={{ width: 0 }}
                  animate={{ width: `${stats.totalRows > 0 ? ((stats.totalRows - stats.promoCount) / stats.totalRows) * 100 : 0}%` }}
                  transition={{ duration: 1, delay: 0.15 }}
                />
              </div>
              <div className="flex items-center justify-between text-slate-500 font-medium">
                <span>Không KM: {((stats.totalRows - stats.promoCount)).toLocaleString('vi-VN')} dòng</span>
                <span className="font-mono">{stats.totalRows > 0 ? Math.round((stats.promoCount / stats.totalRows) * 100) : 0}% KM</span>
              </div>
            </div>
          </Card>
        </motion.div>
      </Col>}

      {/* 4. CARD 4: TỒN TẠI SẠP — SUM(LuongSap ?? 0) */}
      {!isCardHidden(SALES_PRODUCTS_STATS_SAP) && <Col xs={24} sm={12} lg={6}>
        <motion.div
          whileHover={{ y: -4 }}
          transition={{ type: 'spring', stiffness: 300 }}
          className="h-full"
          onMouseEnter={() => setHoveredCard(4)}
          onMouseLeave={() => setHoveredCard(null)}
        >
          <Card
            variant="borderless"
            className="relative shadow-xs border border-violet-200/80 hover:border-violet-400 hover:shadow-md transition-all rounded-xl h-full bg-linear-to-b from-white via-violet-50/20 to-violet-100/10 overflow-hidden"
          >
            <RadarBackground isHovered={hoveredCard === 4} />
            <div className="relative z-10 flex justify-between items-start">
              <div>
                <div className="text-[11px] text-violet-700 font-bold uppercase tracking-wider">Tồn tại sạp</div>
                <div className="text-2xl font-black text-slate-800 mt-1">
                  {stats.totalSap.toLocaleString('vi-VN')} <span className="text-xs font-semibold text-slate-500">đôi</span>
                </div>
                <div className="text-[11px] font-bold text-violet-700 mt-0.5">
                  Đồng bộ SAP theo dòng
                </div>
              </div>
              <SyncServer3D externalHover={hoveredCard === 4} />
            </div>
            {/* CHART: donut có số SAP vs chưa */}
            <div className="relative z-10 mt-3 pt-2 border-t border-violet-100/80 flex items-center justify-between gap-2">
              <div className="relative w-12 h-12 flex-shrink-0">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 40 40">
                  <circle cx="20" cy="20" r="16" fill="none" stroke="#ede9fe" strokeWidth="5" />
                  <motion.circle
                    cx="20" cy="20" r="16" fill="none" stroke="#8b5cf6" strokeWidth="5"
                    strokeDasharray={`${((stats.totalRows > 0 ? Math.min(100, (stats.totalSap / Math.max(1, stats.totalStock)) * 100) : 0) / 100) * donutCirc} ${donutCirc}`}
                    strokeLinecap="round"
                    initial={{ strokeDasharray: `0 ${donutCirc}` }}
                    animate={{ strokeDasharray: `${((stats.totalRows > 0 ? Math.min(100, (stats.totalSap / Math.max(1, stats.totalStock)) * 100) : 0) / 100) * donutCirc} ${donutCirc}` }}
                    transition={{ duration: 1 }}
                  />
                </svg>
                <div className="absolute inset-0 flex items-center justify-center text-[10px] font-black font-mono text-violet-600">
                  {stats.totalStock > 0 ? Math.round(Math.min(100, (stats.totalSap / stats.totalStock) * 100)) : 0}%
                </div>
              </div>
              <div className="flex-1 space-y-1 text-[11px]">
                <div className="flex items-center justify-between text-slate-600 font-medium">
                  <span className="flex items-center gap-1">
                    <CheckCircleOutlined className="text-violet-500" />
                    <span>Tại sạp:</span>
                  </span>
                  <span className="font-bold font-mono text-violet-600">{stats.totalSap.toLocaleString('vi-VN')}</span>
                </div>
                <div className="flex items-center justify-between text-slate-500 font-medium">
                  <span className="flex items-center gap-1">
                    <ClockCircleOutlined className="text-slate-400" />
                    <span>Hệ thống:</span>
                  </span>
                  <span className="font-bold font-mono text-slate-600">{stats.totalStock.toLocaleString('vi-VN')}</span>
                </div>
              </div>
            </div>
          </Card>
        </motion.div>
      </Col>}
    </Row>
  );
};
