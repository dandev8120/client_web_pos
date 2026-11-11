import { CollapsibleSection } from '../components/CollapsibleSection';
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Tag,
  Space,
  Button,
  Input,
  Form,
  Drawer,
  Grid,
  Empty,
  App,
} from 'antd';
import {
  SearchOutlined,
  ReloadOutlined,
  BarChartOutlined,
  TableOutlined,
  BoxPlotOutlined,
} from '@ant-design/icons';
import { useSearchParams, Navigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import PageContainer from '../components/PageContainer';
import { errorPath } from './error/ErrorPages';
import { SmartTable } from '../components/SmartTable';
import { TablePageSizeControl } from '../components/TablePageSizeControl';
import type { TableProps } from 'antd';
import { DataSectionSkeleton } from '../components/DataSectionSkeleton';
import { getFunctionTitleByCode } from '../utils/accessControlPresets';
import { useFunctionAccessSet } from '../components/FunctionGate';
import { useDelayedLoading } from '../hooks/useDelayedLoading';
import { StockStatsOverview } from '../components/products/StockStatsOverview';
import { ProductStockDetail } from '../components/products/ProductStockDetail';
import { StockFilterBar } from '../components/products/StockFilterBar';
import { productService } from '../services/productService';
import { StockItemDto, StockMapper, StockSearchPayload } from '../dtos/ProductDto';
import { message } from '../services/toastMessage';
import {
  SALES_PRODUCTS_STATS, SALES_PRODUCTS_STATS_ITEMS, SALES_PRODUCTS_STATS_STOCK,
  SALES_PRODUCTS_STATS_VALUE, SALES_PRODUCTS_STATS_SAP,
  SALES_PRODUCTS_SEARCH_PANEL, SALES_PRODUCTS_SEARCH_ADVANCED,
  SALES_PRODUCTS_SEARCH_RESET, SALES_PRODUCTS_SEARCH_SUBMIT,
  SALES_PRODUCTS_LIST, SALES_PRODUCTS_DETAIL,
  SALES_PRODUCTS_TABLE_EXPORT, SALES_PRODUCTS_TABLE_COPY,
  SALES_PRODUCTS_DELETE, SALES_PRODUCTS_SYNC_SAP,
} from '../constants/accessControl';

const buildRowCsv = (record: StockItemDto) => [[
  'Site', 'Kho', 'MaHH', 'TenHH', 'MaBC', 'Nhom', 'DonGia',
  'LuongSap', 'TienDau', 'KhuyenMai', 'DVT'
], [
  record.maSite, record.maKho, record.maHH, record.tenHH, record.maBC,
  record.tenNhom || record.maNhom, record.donGia,
  record.luongSap ?? '', record.tienDau,
  record.chietKhauHangCham, record.tenDVT || record.dvt
]];

const downloadCsv = (rows: (string | number | null)[][], fileName: string, doneMsg: string) => {
  const csv = "data:text/csv;charset=utf-8,\uFEFF" + rows.map(r => r.map(v => `"${v ?? ''}"`).join(',')).join('\n');
  const link = document.createElement('a');
  link.setAttribute('href', encodeURI(csv));
  link.setAttribute('download', fileName);
  document.body.appendChild(link);
  link.click();
  link.remove();
  message.success(doneMsg);
};



import { useProductColumns, fmtMoney, fmtQty } from '../components/products/useProductColumns';

export const Products: React.FC = () => {
  const screens = Grid.useBreakpoint();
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

  // Detail drawer
  const detailRequestRef = useRef(0);
  const detailRecordRef = useRef<StockItemDto | null>(null);
  useEffect(() => () => { detailRequestRef.current += 1; }, []);
  const [detailKey, setDetailKey] = useState<string | null>(null);
  const [detailItem, setDetailItem] = useState<StockItemDto | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const showDetailSkeleton = useDelayedLoading(detailLoading, 400);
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
  const page = Number.parseInt(searchParams.get('page') || '1', 10);
  const pageSize = Number.parseInt(searchParams.get('pageSize') || '10', 10);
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
        next.delete('forceRefresh');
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
    const hasQuery = ['page', 'pageSize', 'q', 'maKho', 'maSites', 'maHH', 'maBC', 'maNhom', 'donGiaMin', 'donGiaMax', 'keyword', 'forceRefresh']
      .some(k => { const v = searchParams.get(k); return v !== null && v !== ''; });
    if (!hasQuery) {
      if (productsUiAccess[SALES_PRODUCTS_SEARCH_PANEL]) form.resetFields();
      setItems([]);
      setTotalCount(0);
      return;
    }
    const payload: StockSearchPayload = {
      pageIndex: Math.max(1, Number.parseInt(searchParams.get('page') || '1', 10)),
      pageSize: Number.parseInt(searchParams.get('pageSize') || '10', 10),
      keyword: searchParams.get('q') || searchParams.get('keyword') || undefined,
      maKho: splitList('maKho'),
      maSites: splitList('maSites'),
      maHH: splitList('maHH'),
      maBC: splitList('maBC'),
      maNhom: splitList('maNhom'),
      donGiaMin: numParam('donGiaMin'),
      donGiaMax: numParam('donGiaMax'),
      forceRefresh: searchParams.get('forceRefresh') === 'true',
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
        setIsLoading(false);
      });
    return () => { isMounted = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, currentSearchSignature, refreshTick]);

  const tableStats = useMemo(() => StockMapper.calculateStats(items), [items]);
  const hiddenProductStatsCards = useMemo(() => [
    SALES_PRODUCTS_STATS_ITEMS, SALES_PRODUCTS_STATS_STOCK,
    SALES_PRODUCTS_STATS_VALUE, SALES_PRODUCTS_STATS_SAP,
  ].filter(code => !productsUiAccess[code]), [productsUiAccess]);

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

  const handleRefresh = () => {
    const params = new URLSearchParams(searchParams);
    if (!params.has('page')) params.set('page', '1');
    if (!params.has('pageSize')) params.set('pageSize', '10');
    params.delete('forceRefresh');
    params.set('forceRefresh', 'true');
    notifyResultRef.current = true;
    if (params.toString() === currentSearchSignature) setRefreshTick(tick => tick + 1);
    else setSearchParams(params);
  };

  const handleReset = () => {
    form.resetFields();
    setSearchParams({ page: '1', pageSize: '10' });
  };

  const handleApplyCustomPageSize = useCallback((size: number) => {
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      next.set('page', '1');
      next.set('pageSize', size.toString());
      next.delete('forceRefresh');
      return next;
    });
  }, [setSearchParams]);

  // Detail: POST /api/stock-center/stock
  const openDetail = useCallback((record: StockItemDto, forceRefresh = false) => {
    const requestId = ++detailRequestRef.current;
    detailRecordRef.current = record;
    setDetailKey(record.key);
    setDetailItem(null);
    setDetailError(null);
    setDetailLoading(true);
    productService.getStockDetail(record.maSite, record.maKho, record.maHH, record.maBC, forceRefresh)
      .then(res => {
        if (requestId !== detailRequestRef.current) return;
        setDetailItem(res);
        if (!res) setDetailError(t('sp_detail_fail'));
        setDetailLoading(false);
      })
      .catch((err: any) => {
        if (requestId !== detailRequestRef.current) return;
        setDetailError(err instanceof Error ? err.message : t('sp_detail_fail'));
        setDetailItem(null);
        setDetailLoading(false);
      });
  }, [t]);

  const handleExportRowCsv = useCallback((record: StockItemDto) => {
    downloadCsv(buildRowCsv(record), `Stock_${record.maHH}_${record.maBC}.csv`, t('sp_csv_exported', { id: record.maHH }));
  }, [t]);

  const handleBatchExportCsv = useCallback((keys: React.Key[]) => {
    const keySet = new Set(keys.map(String));
    const rows = items.filter(r => keySet.has(String(r.key)));
    if (!rows.length) { message.warning(t('sp_no_rows')); return; }
    const header = buildRowCsv(rows[0])[0];
    const body = rows.flatMap(r => buildRowCsv(r).slice(1));
    downloadCsv([header, ...body], `Stock_Batch_${rows.length}_rows.csv`, t('sp_batch_exported', { n: rows.length }));
    setSelectedRowKeys([]);
  }, [items, t]);

  const handleBatchDelete = useCallback((keys: React.Key[]) => {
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
  }, [productsUiAccess, modal, t, i18n.language]);

  const columns = useMemo(() => useProductColumns({
    productsUiAccess,
    openDetail,
    handleExportRowCsv,
    setItems,
    setTotalCount,
    modal,
    i18n,
  }), [productsUiAccess, openDetail, handleExportRowCsv, setItems, setTotalCount, modal, i18n, i18n.language]);


  const tableRowSelection = useMemo<TableProps<StockItemDto>['rowSelection']>(() => ({
    selectedRowKeys,
    onChange: setSelectedRowKeys,
    columnWidth: 48,
    fixed: true,
  }), [selectedRowKeys]);
  const tableScroll = useMemo(() => items.length ? { x: 1400, y: 550 } : undefined, [items.length]);
  const tablePagination = useMemo<NonNullable<Exclude<TableProps<StockItemDto>['pagination'], false>>>(() => ({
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
        <TablePageSizeControl pageSize={pageSize} onApply={handleApplyCustomPageSize} />
      </div>
    ),
    onChange: (p, ps) => {
      setSearchParams(prev => {
        const next = new URLSearchParams(prev);
        next.set('page', ps !== pageSize ? '1' : p.toString());
        next.set('pageSize', ps.toString());
        next.delete('forceRefresh');
        return next;
      });
    }
  }), [page, pageSize, totalCount, t, handleApplyCustomPageSize, setSearchParams]);

  const detailView = (() => {
    if (detailLoading && !showDetailSkeleton && !detailItem) return null;
    if (detailLoading && showDetailSkeleton) {
      return <DataSectionSkeleton rows={5} titleKey="stock_detail_loading_title" />;
    }
    if (detailError && !detailItem) {
      return <Empty description={detailError} />;
    }
    if (!detailItem) return null;
    return <ProductStockDetail key={detailItem.key} stock={detailItem} formatMoney={fmtMoney} formatQuantity={fmtQty} />;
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
            hiddenCards={hiddenProductStatsCards}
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
                onClick={handleRefresh}
                loading={isLoading}
                className="hover:border-slate-400 whitespace-nowrap"
              >
                {t('refresh')}
              </Button>
            </Space>
          </div>

          <div className="space-y-3 mt-3">
            <div className="overflow-hidden border border-slate-200/80 rounded-xl bg-white">
              <SmartTable
                immutableRows
            rowHoverable={false}
            className="smart-table-css-hover"
                loading={isLoading}
                rowKey="key"
                columns={columns as any}
                dataSource={items}
                rowSelection={tableRowSelection}
                selectedRowKeys={selectedRowKeys}
                onBatchDelete={handleBatchDelete}
                onBatchExport={handleBatchExportCsv}
                scroll={tableScroll}
                sticky
                tableLayout="fixed"
                virtual={items.length > 50}
                pagination={tablePagination}
              />
            </div>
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
        onClose={() => { detailRequestRef.current += 1; detailRecordRef.current = null; setDetailKey(null); setDetailItem(null); setDetailError(null); setDetailLoading(false); }}
        extra={
          <Button
            icon={<ReloadOutlined />}
            loading={detailLoading}
            onClick={() => { if (detailRecordRef.current) openDetail(detailRecordRef.current, true); }}
          >
            {t('refresh')}
          </Button>
        }
        size={screens.md ? '60vw' : '100vw'}
      >
        {detailView}
      </Drawer>
    </PageContainer>
  );
};

export default Products;