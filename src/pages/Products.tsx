import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Tag,
  Space,
  Button,
  Input,
  InputNumber,
  Typography,
  Tooltip,
  Dropdown,
  MenuProps,
  Form,
  Drawer,
  Empty,
  Avatar,
  App,
} from 'antd';
import {
  SearchOutlined,
  EyeOutlined,
  DeleteOutlined,
  DownloadOutlined,
  MoreOutlined,
  ReloadOutlined,
  CopyOutlined,
  SyncOutlined,
  FileExcelOutlined,
  BarChartOutlined,
  TableOutlined,
  QrcodeOutlined,
  BoxPlotOutlined,
  UpOutlined,
  DownOutlined,
} from '@ant-design/icons';
import { useSearchParams, Navigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import dayjs from 'dayjs';

import PageContainer from '../components/PageContainer';
import { errorPath } from './error/ErrorPages';
import { SmartTable } from '../components/SmartTable';
import { DataSectionSkeleton } from '../components/DataSectionSkeleton';
import { getFunctionTitleByCode } from '../utils/accessControlPresets';
import { useFunctionAccessSet } from '../components/FunctionGate';
import { useDelayedLoading } from '../hooks/useDelayedLoading';
import { StockStatsOverview } from '../components/products/StockStatsOverview';
import { StockFilterBar } from '../components/products/StockFilterBar';
import { productService } from '../services/productService';
import { StockItemDto, StockMapper, StockSearchPayload } from '../dtos/ProductDto';
import { message } from '../services/toastMessage';
import metadata from '../../metadata.json';
import {
  SALES_PRODUCTS_STATS, SALES_PRODUCTS_STATS_ITEMS, SALES_PRODUCTS_STATS_STOCK,
  SALES_PRODUCTS_STATS_VALUE, SALES_PRODUCTS_STATS_SAP,
  SALES_PRODUCTS_SEARCH_PANEL, SALES_PRODUCTS_SEARCH_ADVANCED,
  SALES_PRODUCTS_SEARCH_RESET, SALES_PRODUCTS_SEARCH_SUBMIT,
  SALES_PRODUCTS_LIST, SALES_PRODUCTS_DETAIL,
  SALES_PRODUCTS_TABLE_EXPORT, SALES_PRODUCTS_TABLE_COPY,
  SALES_PRODUCTS_DELETE, SALES_PRODUCTS_SYNC_SAP,
} from '../constants/accessControl';

const { Text, Title } = Typography;

const CollapsibleSection: React.FC<{
  title: string;
  icon: React.ReactNode;
  isOpen: boolean;
  onToggle: () => void;
  children: React.ReactNode;
  extra?: React.ReactNode;
  keepMounted?: boolean;
}> = ({ title, icon, isOpen, onToggle, children, extra, keepMounted = false }) => {
  return (
    <div className="bg-white rounded-xl border border-slate-100 shadow-sm mb-4 transition-all duration-200 hover:border-slate-200">
      <div
        className="flex justify-between items-center px-4 py-3 cursor-pointer bg-slate-50/50 select-none rounded-t-xl"
        onClick={onToggle}
      >
        <Space size={10} className="flex-1">
          <Tooltip title={title} placement="right">
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center text-base hover:bg-blue-100 transition-colors">
              {icon}
            </div>
          </Tooltip>
          <span className="font-bold text-slate-800 text-xs sm:text-sm">{title}</span>
        </Space>
        <Space size={12} onClick={(e) => e.stopPropagation()}>
          {extra}
          <Button
            type="text"
            size="small"
            icon={isOpen ? <UpOutlined /> : <DownOutlined />}
            onClick={onToggle}
            className="text-slate-400 hover:text-slate-600"
          />
        </Space>
      </div>
      {(isOpen || keepMounted) && (
        <div hidden={!isOpen} className="px-4 sm:px-5 py-4 border-t border-slate-100 bg-white rounded-b-xl">
          {children}
        </div>
      )}
    </div>
  );
};

import { useProductColumns, fmtMoney, fmtQty } from '../components/products/useProductColumns';
const storeLogoUrl = (metadata as any)?.logoUrlStore || '/images/logo.ico';

export const Products: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { modal } = App.useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const [form] = Form.useForm();

  const [isSearchOpen, setIsSearchOpen] = useState(true);
  const [isStatsOpen, setIsStatsOpen] = useState(true);
  const [isTableOpen, setIsTableOpen] = useState(true);
  const [isAdvancedSearchOpen, setIsAdvancedSearchOpen] = useState(false);

  const [items, setItems] = useState<StockItemDto[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const showStockSkeleton = isLoading && !hasSearched;

  // Detail drawer
  const [detailKey, setDetailKey] = useState<string | null>(null);
  const [detailItem, setDetailItem] = useState<StockItemDto | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const showDetailSkeleton = useDelayedLoading(detailLoading, 400);
  const [customPageSizeInput, setCustomPageSizeInput] = useState<number | null>(null);
  // Bump để tải lại dữ liệu từ URL hiện tại mà không cần đổi URL / load trang
  const [refreshTick, setRefreshTick] = useState(0);
  // true khi search do user bấm (submit/làm mới) → toast số dòng; phân trang thì thôi
  const notifyResultRef = useRef(false);

  // Quyền resolve live từ USER_PERMISSION_LIST qua hook bên dưới (productsUiAccess).

  const productsUiAccess = useFunctionAccessSet([
    SALES_PRODUCTS_STATS, SALES_PRODUCTS_STATS_ITEMS, SALES_PRODUCTS_STATS_STOCK,
    SALES_PRODUCTS_STATS_VALUE, SALES_PRODUCTS_STATS_SAP,
    SALES_PRODUCTS_SEARCH_PANEL, SALES_PRODUCTS_SEARCH_ADVANCED,
    SALES_PRODUCTS_SEARCH_RESET, SALES_PRODUCTS_SEARCH_SUBMIT,
    SALES_PRODUCTS_LIST, SALES_PRODUCTS_DETAIL,
    SALES_PRODUCTS_TABLE_EXPORT, SALES_PRODUCTS_TABLE_COPY,
    SALES_PRODUCTS_DELETE, SALES_PRODUCTS_SYNC_SAP,
  ]);

  // Derived search params
  const page = parseInt(searchParams.get('page') || '1', 10);
  const pageSize = parseInt(searchParams.get('pageSize') || '10', 10);
  const quickSearch = searchParams.get('q') || '';
  const [quickSearchDraft, setQuickSearchDraft] = useState(quickSearch);
  useEffect(() => setQuickSearchDraft(quickSearch), [quickSearch]);
  useEffect(() => {
    if (quickSearchDraft === quickSearch) return;
    const timer = window.setTimeout(() => {
      setSearchParams(prev => {
        const next = new URLSearchParams(prev);
        if (quickSearchDraft) next.set('q', quickSearchDraft); else next.delete('q');
        next.set('page', '1');
        return next;
      });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [quickSearchDraft, quickSearch, setSearchParams]);
  const currentSearchSignature = useMemo(() => searchParams.toString(), [searchParams]);

  const splitList = (key: string): string[] | undefined => {
    const raw = searchParams.get(key);
    if (!raw) return undefined;
    const arr = raw.split(',').map(s => s.trim()).filter(Boolean);
    return arr.length ? arr : undefined;
  };
  const numParam = (key: string): number | undefined => {
    const raw = searchParams.get(key);
    if (raw === null || raw === '') return undefined;
    const n = Number(raw);
    return Number.isFinite(n) ? n : undefined;
  };

  // URL là Single Source of Truth → sync URL -> API (giống Orders)
  useEffect(() => {
    const hasQuery = ['page', 'pageSize', 'q', 'maKho', 'maSites', 'maHH', 'maBC', 'maNhom', 'donGiaMin', 'donGiaMax', 'keyword']
      .some(k => { const v = searchParams.get(k); return v !== null && v !== ''; });
    if (!hasQuery) {
      if (productsUiAccess[SALES_PRODUCTS_SEARCH_PANEL]) form.resetFields();
      setItems([]);
      setTotalCount(0);
      return;
    }
    const payload: StockSearchPayload = {
      pageIndex: Math.max(1, parseInt(searchParams.get('page') || '1', 10)),
      pageSize: parseInt(searchParams.get('pageSize') || '10', 10),
      keyword: searchParams.get('q') || searchParams.get('keyword') || undefined,
      maKho: splitList('maKho'),
      maSites: splitList('maSites'),
      maHH: splitList('maHH'),
      maBC: splitList('maBC'),
      maNhom: splitList('maNhom'),
      donGiaMin: numParam('donGiaMin'),
      donGiaMax: numParam('donGiaMax'),
    };
    if (productsUiAccess[SALES_PRODUCTS_SEARCH_PANEL]) form.setFieldsValue({
      q: payload.keyword,
      maKho: payload.maKho,
      maSites: payload.maSites,
      maHH: payload.maHH,
      maBC: payload.maBC,
      maNhom: payload.maNhom,
      donGiaMin: payload.donGiaMin,
      donGiaMax: payload.donGiaMax,
    });

    let isMounted = true;
    setIsLoading(true);
    setSelectedRowKeys([]);
    productService.searchStock(payload)
      .then(res => {
        if (!isMounted) return;
        setItems(res.items);
        setTotalCount(res.total);
        setHasSearched(true);
        setIsLoading(false);
        if (notifyResultRef.current) {
          notifyResultRef.current = false;
          message.success(t('sp_found', { n: Number(res.total || 0).toLocaleString('vi-VN') }));
        }
      })
      .catch(err => {
        console.warn('POST stock-center/search catch:', err);
        if (!isMounted) return;
        notifyResultRef.current = false;
        message.warning(err instanceof Error ? err.message : t('ord_error_fallback'));
        setItems([]);
        setTotalCount(0);
        setHasSearched(true);
        setIsLoading(false);
      });
    return () => { isMounted = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, currentSearchSignature, refreshTick]);

  useEffect(() => { setCustomPageSizeInput(pageSize); }, [pageSize]);

  const tableStats = useMemo(() => StockMapper.calculateStats(items), [items]);

  const handleSearch = (values?: any) => {
    notifyResultRef.current = true;
    const raw = values || form.getFieldsValue();
    const strList = (v: any): string | undefined => {
      if (v === undefined || v === null) return undefined;
      const arr = (Array.isArray(v) ? v : [v]).map((x: any) => String(x).trim()).filter(Boolean);
      return arr.length ? arr.join(',') : undefined;
    };
    const params: Record<string, string> = { page: '1', pageSize: (searchParams.get('pageSize') || '10') };
    if (raw.q && String(raw.q).trim() !== '') params.q = String(raw.q).trim();
    const maKho = strList(raw.maKho); if (maKho) params.maKho = maKho;
    const maSites = strList(raw.maSites); if (maSites) params.maSites = maSites;
    const maHH = strList(raw.maHH); if (maHH) params.maHH = maHH;
    const maBC = strList(raw.maBC); if (maBC) params.maBC = maBC;
    const maNhom = strList(raw.maNhom); if (maNhom) params.maNhom = maNhom;
    if (raw.donGiaMin !== undefined && raw.donGiaMin !== null && raw.donGiaMin !== '') params.donGiaMin = String(raw.donGiaMin);
    if (raw.donGiaMax !== undefined && raw.donGiaMax !== null && raw.donGiaMax !== '') params.donGiaMax = String(raw.donGiaMax);
    setSearchParams(params);
  };

  const handleReset = () => {
    form.resetFields();
    setSearchParams({ page: '1', pageSize: '10' });
  };

  const handleApplyCustomPageSize = () => {
    if (customPageSizeInput && customPageSizeInput > 0) {
      setSearchParams(prev => {
        const next = new URLSearchParams(prev);
        next.set('page', '1');
        next.set('pageSize', customPageSizeInput.toString());
        return next;
      });
    }
  };

  // Detail: POST /api/stock-center/stock
  const openDetail = (record: StockItemDto) => {
    setDetailKey(record.key);
    setDetailItem(null);
    setDetailError(null);
    setDetailLoading(true);
    productService.getStockDetail(record.maSite, record.maKho, record.maHH, record.maBC)
      .then(res => {
        setDetailItem(res || record);
        setDetailLoading(false);
      })
      .catch((err: any) => {
        setDetailError(err instanceof Error ? err.message : t('sp_detail_fail'));
        setDetailItem(record);
        setDetailLoading(false);
      });
  };

  const buildRowCsv = (record: StockItemDto) => [[
      'Site', 'Kho', 'MaHH', 'TenHH', 'MaBC', 'Nhom', 'DonGia',
      'LuongHeThong', 'LuongSap', 'TienDau', 'KhuyenMai', 'DVT'
    ], [
      record.maSite, record.maKho, record.maHH, record.tenHH, record.maBC,
      record.tenNhom || record.maNhom, record.donGia,
      record.luongHeThong, record.luongSap ?? '', record.tienDau,
      record.chietKhauHangCham, record.tenDVT || record.dvt
    ]];

  const downloadCsv = (rows: (string | number | null)[][], fileName: string, doneMsg: string) => {
    const csv = "data:text/csv;charset=utf-8,\uFEFF" + rows.map(r => r.map(v => `"${v ?? ''}"`).join(',')).join('\n');
    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csv));
    link.setAttribute('download', fileName);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    message.success(doneMsg);
  };

  const handleExportRowCsv = (record: StockItemDto) => {
    downloadCsv(buildRowCsv(record), `Stock_${record.maHH}_${record.maBC}.csv`, t('sp_csv_exported', { id: record.maHH }));
  };

  const handleBatchExportCsv = (keys: React.Key[]) => {
    const rows = items.filter(r => keys.map(String).includes(String(r.key)));
    if (!rows.length) { message.warning(t('sp_no_rows')); return; }
    const header = buildRowCsv(rows[0])[0];
    const body = rows.flatMap(r => buildRowCsv(r).slice(1));
    downloadCsv([header, ...body], `Stock_Batch_${rows.length}_rows.csv`, t('sp_batch_exported', { n: rows.length }));
    setSelectedRowKeys([]);
  };

  const handleBatchDelete = (keys: React.Key[]) => {
    if (!productsUiAccess[SALES_PRODUCTS_DELETE]) {
      message.error(t('sp_no_delete_perm'));
      return;
    }
    if (!keys.length) return;
    modal.confirm({
      title: t('sp_delete_multi_title', { n: keys.length }),
      content: t('sp_delete_multi_content'),
      okText: getFunctionTitleByCode(SALES_PRODUCTS_DELETE, t('delete'), i18n.language),
      okType: 'danger',
      cancelText: t('cancel'),
      onOk() {
        const keySet = new Set(keys.map(String));
        setItems(prev => prev.filter(p => !keySet.has(String(p.key))));
        setTotalCount(prev => Math.max(0, prev - keys.length));
        setSelectedRowKeys([]);
        message.success(t('sp_deleted_multi', { n: keys.length }));
      }
    });
  };

  const columns = useMemo(() => useProductColumns({
    productsUiAccess,
    openDetail,
    handleExportRowCsv,
    setItems,
    setTotalCount,
    modal,
    i18n,
  }), [productsUiAccess, openDetail, handleExportRowCsv, setItems, setTotalCount, modal, i18n]);


  const detailView = (() => {
    if (detailLoading && !showDetailSkeleton && !detailItem) return null;
    if (detailLoading && showDetailSkeleton) {
      return <DataSectionSkeleton rows={5} titleKey="stock_detail_loading_title" />;
    }
    if (detailError && !detailItem) {
      return <Empty description={detailError} />;
    }
    if (!detailItem) return null;
    const d = detailItem;
    const low = (d.luongHeThong ?? 0) < 2;
    const promo = d.chietKhauHangCham && d.chietKhauHangCham.trim() !== '';
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-4 bg-slate-50 p-4 rounded-xl border border-slate-100">
          <Avatar shape="square" size={64} src={storeLogoUrl} className="rounded-lg shrink-0 border bg-blue-50" />
          <div className="min-w-0">
            <Title level={5} className="m-0 text-slate-800 truncate">{d.tenHH}</Title>
            <div className="mt-1 flex items-center gap-2 flex-wrap">
              <Tag color="blue" className="font-mono m-0">{d.maHH}</Tag>
              <Tag color="purple" className="m-0">{d.tenNhom || d.maNhom}</Tag>
              {low && <Tag color="warning" className="m-0">{t('sp_low_stock')}</Tag>}
              {promo && <Tag color="magenta" className="m-0">{t('sp_promo_tag')}</Tag>}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 text-xs">
          <div className="bg-slate-50 p-3 rounded-lg border">
            <Text type="secondary" className="block mb-1">{t('sp_col_price')}</Text>
            <Text strong className="text-blue-600 font-mono text-base">{fmtMoney(d.donGia)}</Text>
          </div>
          <div className="bg-slate-50 p-3 rounded-lg border">
            <Text type="secondary" className="block mb-1">{t('sp_d_money_in')}</Text>
            <Text strong className="text-emerald-600 font-mono text-base">{fmtMoney(d.tienDau)}</Text>
          </div>
          <div className="bg-slate-50 p-3 rounded-lg border">
            <Text type="secondary" className="block mb-1">{t('sp_d_sys_qty')}</Text>
            <Text strong className="font-mono text-base text-slate-800">{fmtQty(d.luongHeThong)} {d.tenDVT}</Text>
          </div>
          <div className="bg-slate-50 p-3 rounded-lg border">
            <Text type="secondary" className="block mb-1">{t('sp_d_sap_qty')}</Text>
            <Text strong className="font-mono text-base text-violet-700">{fmtQty(d.luongSap ?? 0)} {d.tenDVT}</Text>
          </div>
        </div>

        <div>
          <Text strong className="text-xs uppercase tracking-wider text-slate-500 block mb-2">{t('sp_d_ident')}</Text>
          <div className="bg-slate-50 p-3 rounded-xl border space-y-2 text-xs">
            <div className="flex justify-between"><span className="text-slate-500">{t('sp_d_warehouse')}</span><span className="font-bold font-mono text-slate-800">{d.maKho || '—'}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">{t('ofb_store_code')}</span><span className="font-bold font-mono text-slate-800">{d.maSite || '—'}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">{t('sp_d_product')}</span><span className="font-bold font-mono text-slate-800">{d.maHH || '—'}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">{t('sp_d_product_name')}</span><span className="font-bold text-slate-800 text-right max-w-[60%] truncate" title={d.tenHH}>{d.tenHH || '—'}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">{t('sp_d_barcode')}</span><span className="font-bold font-mono text-slate-800">{d.maBC || '—'}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">{t('sp_d_barcode9')}</span><span className="font-mono text-slate-700">{d.ma_BC || '—'}</span></div>
          </div>
        </div>

        <div>
          <Text strong className="text-xs uppercase tracking-wider text-slate-500 block mb-2">{t('sp_d_class')}</Text>
          <div className="bg-slate-50 p-3 rounded-xl border space-y-2 text-xs">
            <div className="flex justify-between"><span className="text-slate-500">{t('sp_d_group')}</span><span className="font-mono text-slate-700">{d.maNhom || '—'}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">{t('sp_d_group_name')}</span><span className="font-bold text-slate-800">{d.tenNhom || '—'}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">{t('sp_d_desc')}</span><span className="font-medium text-slate-700">{d.dienDaiMaNhom || '—'}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">{t('sp_d_price')}</span><span className="font-bold font-mono text-blue-600">{fmtMoney(d.donGia)}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">{t('sp_d_discount')}</span><span className="font-bold text-rose-600">{promo ? d.chietKhauHangCham : t('sp_none')}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">{t('sp_d_sys_qty')}</span><span className="font-bold font-mono text-slate-800">{fmtQty(d.luongHeThong)} {d.tenDVT}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">{t('sp_d_sap_qty')}</span><span className="font-bold font-mono text-violet-700">{fmtQty(d.luongSap ?? 0)} {d.tenDVT}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">{t('sp_d_open')}</span><span className="font-bold font-mono text-emerald-600">{fmtMoney(d.tienDau)}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">{t('sp_d_uom')}</span><span className="font-mono text-slate-700">{d.dvt || '—'}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">{t('sp_d_uom_name')}</span><span className="font-bold text-slate-800">{d.tenDVT || '—'}</span></div>
          </div>
        </div>

        <div>
          <Text strong className="text-xs uppercase tracking-wider text-slate-500 block mb-2">{t('sp_d_time')}</Text>
          <div className="bg-slate-50 p-3 rounded-xl border space-y-2 text-xs">
            <div className="flex justify-between"><span className="text-slate-500">{t('sp_d_created')}</span><span className="font-mono text-slate-700">{d.ngayTaoMa ? dayjs(d.ngayTaoMa).format('DD/MM/YYYY') : '—'}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">{t('sp_d_synced_at')}</span><span className="font-mono text-slate-700">{d.timeSapSync ? dayjs(d.timeSapSync).format('DD/MM/YYYY HH:mm:ss') : '—'}</span></div>
          </div>
        </div>
      </div>
    );
  })();

  // Không còn khu vực nội dung nào được cấp → 403 chung thay vì trang trắng.
  const canViewProductsPage =
    productsUiAccess[SALES_PRODUCTS_LIST] ||
    productsUiAccess[SALES_PRODUCTS_STATS] ||
    productsUiAccess[SALES_PRODUCTS_SEARCH_PANEL] ||
    productsUiAccess[SALES_PRODUCTS_DETAIL];
  if (!canViewProductsPage) {
    return <Navigate to={errorPath(403)} replace />;
  }

  return (
    <PageContainer noCard={true}>
      <div className="space-y-4 sm:space-y-6">
        {/* 1. Card Thống kê (trên cùng) */}
        {productsUiAccess[SALES_PRODUCTS_STATS] && (
        <CollapsibleSection
          title={getFunctionTitleByCode(SALES_PRODUCTS_STATS, t('sp_stats'), i18n.language)}
          icon={<BarChartOutlined />}
          isOpen={isStatsOpen}
          onToggle={() => setIsStatsOpen(!isStatsOpen)}
        >
          <StockStatsOverview
            stats={tableStats}
            hiddenCards={[
              SALES_PRODUCTS_STATS_ITEMS, SALES_PRODUCTS_STATS_STOCK,
              SALES_PRODUCTS_STATS_VALUE, SALES_PRODUCTS_STATS_SAP,
            ].filter(code => !productsUiAccess[code])}
          />
        </CollapsibleSection>
        )}

        {/* 2. Card Tìm kiếm */}
        {productsUiAccess[SALES_PRODUCTS_SEARCH_PANEL] && (
        <CollapsibleSection
          title={getFunctionTitleByCode(SALES_PRODUCTS_SEARCH_PANEL, t('sp_search'), i18n.language)}
          icon={<SearchOutlined />}
          isOpen={isSearchOpen}
          keepMounted
          onToggle={() => setIsSearchOpen(!isSearchOpen)}
        >
          <StockFilterBar
            form={form}
            isExpanded={isAdvancedSearchOpen}
            onToggleExpand={() => setIsAdvancedSearchOpen(!isAdvancedSearchOpen)}
            onSearch={handleSearch}
            onReset={handleReset}
            hiddenActions={[
              SALES_PRODUCTS_SEARCH_ADVANCED, SALES_PRODUCTS_SEARCH_RESET, SALES_PRODUCTS_SEARCH_SUBMIT,
            ].filter(code => !productsUiAccess[code])}
          />
        </CollapsibleSection>
        )}

        {/* 3. Table (collapsible như Order sections) */}
        {productsUiAccess[SALES_PRODUCTS_LIST] && (
        <CollapsibleSection
          title={getFunctionTitleByCode(SALES_PRODUCTS_LIST, t('sp_list'), i18n.language)}
          icon={<TableOutlined />}
          isOpen={isTableOpen}
          onToggle={() => setIsTableOpen(!isTableOpen)}
        >
        <div className="bg-white rounded-xl border border-slate-100 shadow-sm p-3.5 sm:p-5">
          <div className="flex flex-wrap justify-between items-center gap-3 pb-2 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <span className="font-bold text-slate-800 text-sm">
                {getFunctionTitleByCode(SALES_PRODUCTS_LIST, t('sp_list'), i18n.language)}
              </span>
              <Tag color="blue" className="m-0 font-mono">{totalCount.toLocaleString('vi-VN')}</Tag>
              {selectedRowKeys.length > 0 && (
                <Tag color="cyan" className="m-0">{t('sp_selected', { n: selectedRowKeys.length })}</Tag>
              )}
            </div>
            <Space size={8} wrap>
              <Input
                placeholder={t('search_placeholder')}
                prefix={<SearchOutlined />}
                value={quickSearchDraft}
                onChange={(e) => setQuickSearchDraft(e.target.value)}
                allowClear
                className="rounded-lg w-40 sm:w-60"
                onPressEnter={(e: any) => handleSearch({ ...form.getFieldsValue(), q: e.target.value })}
              />
              <Button
                icon={<ReloadOutlined className="text-blue-600" />}
                onClick={() => { notifyResultRef.current = true; setRefreshTick(t => t + 1); }}
                loading={isLoading}
                className="hover:border-slate-400 whitespace-nowrap"
              >
                {t('refresh')}
              </Button>
            </Space>
          </div>

          <div className="space-y-3 mt-3">
            {showStockSkeleton && !hasSearched ? (
              <DataSectionSkeleton rows={10} titleKey="stock_loading_title" />
            ) : (
            <div className="overflow-hidden border border-slate-200/80 rounded-xl bg-white">
              <SmartTable
                loading={isLoading && hasSearched}
                rowKey="key"
                columns={columns as any}
                dataSource={items}
                rowSelection={{
                  selectedRowKeys,
                  onChange: (keys) => setSelectedRowKeys(keys),
                  columnWidth: 48,
                  fixed: true,
                }}
                selectedRowKeys={selectedRowKeys}
                onBatchDelete={handleBatchDelete}
                onBatchExport={handleBatchExportCsv}
                scroll={items.length ? { x: 1400, y: 550 } : undefined}
                sticky
                tableLayout="fixed"
                virtual={items.length > 50}
                pagination={{
                  placement: ['bottomEnd'],
                  current: page,
                  pageSize: pageSize,
                  total: totalCount,
                  showSizeChanger: true,
                  showQuickJumper: true,
                  pageSizeOptions: Array.from(new Set(['25', '50', '75', '100', pageSize.toString()])).sort((a, b) => Number(a) - Number(b)),
                  showTotal: (total, range) => (
                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 text-slate-600 text-xs py-1 max-w-full">
                      <span className="whitespace-nowrap">{t('ord_showing')} <b className="text-slate-800">{range[0]}-{range[1]}</b> / <b className="text-slate-800">{total}</b> {t('sp_range_rows')}</span>
                      <div className="flex flex-wrap items-center justify-center gap-1.5 sm:ml-2 bg-slate-100/90 px-2 py-1 rounded-md border border-slate-200/80 max-w-full">
                        <span className="text-slate-600 font-medium whitespace-nowrap">{t('ord_rows')}</span>
                        <InputNumber
                          min={1}
                          max={10000}
                          size="small"
                          placeholder="1000..."
                          value={customPageSizeInput}
                          onChange={(val) => setCustomPageSizeInput(val)}
                          onPressEnter={handleApplyCustomPageSize}
                          className="w-16 sm:w-20 font-mono text-xs"
                        />
                        <Button
                          type="primary"
                          size="small"
                          onClick={handleApplyCustomPageSize}
                          className="text-xs px-2 sm:px-2.5 h-6 bg-blue-600 hover:bg-blue-700"
                        >
                          {t('ord_apply')}
                        </Button>
                      </div>
                    </div>
                  ),
                  onChange: (p, ps) => {
                    setSearchParams(prev => {
                      const next = new URLSearchParams(prev);
                      next.set('page', ps !== pageSize ? '1' : p.toString());
                      next.set('pageSize', ps.toString());
                      return next;
                    });
                  }
                }}
              />
            </div>
            )}
          </div>
        </div>
        </CollapsibleSection>
        )}
      </div>

      {/* Detail Drawer — POST /api/stock-center/stock */}
      <Drawer
        title={
          <div className="flex items-center gap-2">
            <BoxPlotOutlined className="text-blue-600" />
            <span>{t('sp_detail_title', { id: detailItem?.maHH || '' })}</span>
          </div>
        }
        open={detailKey !== null}
        onClose={() => { setDetailKey(null); setDetailItem(null); setDetailError(null); }}
        size={520}
      >
        {detailView}
      </Drawer>
    </PageContainer>
  );
};

export default Products;
