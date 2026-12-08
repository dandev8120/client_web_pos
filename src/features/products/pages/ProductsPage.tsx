import { CollapsibleSection } from '@/components/common/CollapsibleSection';
import { PageTour } from '@/components/common/PageTour';
import { PRODUCT_TOUR_STEPS, PAGE_TOUR_TARGETS } from '@/constants/pageTours';
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Tag, Space, Button, Input, Form, Grid, App } from 'antd';
import { SearchOutlined, ReloadOutlined, BarChartOutlined, TableOutlined } from '@ant-design/icons';
import { useSearchParams, Navigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import PageContainer from '@/components/common/PageContainer';
import { errorPath } from '@/utils/errorRoutes';
import { SmartTable } from '@/components/tables/SmartTable';
import { TablePaginationSummary } from '@/components/tables/TablePageSizeControl';
import type { TableProps } from 'antd';
import { getFunctionTitleByCode } from '@/utils/accessControlSelectors';
import { useFunctionAccessSet } from '@/features/access-control/components/FunctionGate';
import { StockStatsOverview } from '../components/StockStatsOverview';
import { ProductStockDrawer, useProductStockDetail } from '../components/ProductStockDrawer';
import { StockFilterBar } from '../components/StockFilterBar';
import { productService } from '@/services/productService';
import { StockItemDto, StockMapper, StockSearchPayload } from '@/types/productContracts';
import { message } from '@/components/feedback/toastMessage';
import {
  SALES_PRODUCTS_STATS,
  SALES_PRODUCTS_STATS_ITEMS,
  SALES_PRODUCTS_STATS_STOCK,
  SALES_PRODUCTS_STATS_VALUE,
  SALES_PRODUCTS_STATS_SAP,
  SALES_PRODUCTS_SEARCH_PANEL,
  SALES_PRODUCTS_SEARCH_ADVANCED,
  SALES_PRODUCTS_SEARCH_RESET,
  SALES_PRODUCTS_SEARCH_SUBMIT,
  SALES_PRODUCTS_LIST,
  SALES_PRODUCTS_DETAIL,
  SALES_PRODUCTS_TABLE_EXPORT,
  SALES_PRODUCTS_TABLE_COPY,
  SALES_PRODUCTS_DELETE,
  SALES_PRODUCTS_SAP_SYNC,
} from '@/constants/functionCodes';
import { createProductColumns } from '../components/productColumns';

const buildRowCsv = (record: StockItemDto) => [
  ['Site', 'Kho', 'MaHH', 'TenHH', 'MaBC', 'Nhom', 'DonGia', 'LuongSap', 'TienDau', 'KhuyenMai', 'DVT'],
  [
    record.maSite,
    record.maKho,
    record.maHH,
    record.tenHH,
    record.maBC,
    record.tenNhom || record.maNhom,
    record.donGia,
    record.luongSap ?? '',
    record.tienDau,
    record.chietKhauHangCham,
    record.tenDVT || record.dvt,
  ],
];

const downloadCsv = (rows: (string | number | null)[][], fileName: string, doneMsg: string) => {
  const csv = 'data:text/csv;charset=utf-8,\uFEFF' + rows.map((r) => r.map((v) => `"${v ?? ''}"`).join(',')).join('\n');
  const link = document.createElement('a');
  link.setAttribute('href', encodeURI(csv));
  link.setAttribute('download', fileName);
  document.body.appendChild(link);
  link.click();
  link.remove();
  message.success(doneMsg);
};

export const ProductsPage: React.FC = () => {
  const screens = Grid.useBreakpoint();
  const { t, i18n } = useTranslation();
  const { modal } = App.useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const [form] = Form.useForm();

  const [isSearchOpen, setIsSearchOpen] = useState(true);
  const [isStatsOpen, setIsStatsOpen] = useState(false);
  const [isTableOpen, setIsTableOpen] = useState(true);
  const [isAdvancedSearchOpen, setIsAdvancedSearchOpen] = useState(false);
  const tourScopeRef = useRef<HTMLDivElement>(null);
  const prepareTour = useCallback(() => {
    const wasSearchOpen = isSearchOpen;
    const wasTableOpen = isTableOpen;
    setIsSearchOpen(true);
    setIsTableOpen(true);
    return () => {
      setIsSearchOpen(wasSearchOpen);
      setIsTableOpen(wasTableOpen);
    };
  }, [isSearchOpen, isTableOpen]);
  const pageTour = <PageTour scopeRef={tourScopeRef} steps={PRODUCT_TOUR_STEPS} prepare={prepareTour} />;

  const [items, setItems] = useState<StockItemDto[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const tableGeneration = useRef(0);

  // Detail drawer
  const stockDetail = useProductStockDetail();
  const { openDetail } = stockDetail;
  // Bump để tải lại dữ liệu từ URL hiện tại mà không cần đổi URL / load trang
  const [refreshTick, setRefreshTick] = useState(0);
  // true khi search do user bấm (submit/làm mới) → toast số dòng; phân trang thì thôi
  const notifyResultRef = useRef(false);

  // Quyền resolve live từ USER_PERMISSION_LIST qua hook bên dưới (productsUiAccess).

  const productsUiAccess = useFunctionAccessSet([
    SALES_PRODUCTS_STATS,
    SALES_PRODUCTS_STATS_ITEMS,
    SALES_PRODUCTS_STATS_STOCK,
    SALES_PRODUCTS_STATS_VALUE,
    SALES_PRODUCTS_STATS_SAP,
    SALES_PRODUCTS_SEARCH_PANEL,
    SALES_PRODUCTS_SEARCH_ADVANCED,
    SALES_PRODUCTS_SEARCH_RESET,
    SALES_PRODUCTS_SEARCH_SUBMIT,
    SALES_PRODUCTS_LIST,
    SALES_PRODUCTS_DETAIL,
    SALES_PRODUCTS_TABLE_EXPORT,
    SALES_PRODUCTS_TABLE_COPY,
    SALES_PRODUCTS_DELETE,
    SALES_PRODUCTS_SAP_SYNC,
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
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        if (quickSearchDraft) next.set('q', quickSearchDraft);
        else next.delete('q');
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
    const arr = raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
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
    tableGeneration.current++;
    const hasQuery = [
      'page',
      'pageSize',
      'q',
      'maKho',
      'maSites',
      'maHH',
      'maBC',
      'maNhom',
      'donGiaMin',
      'donGiaMax',
      'keyword',
      'forceRefresh',
    ].some((k) => {
      const v = searchParams.get(k);
      return v !== null && v !== '';
    });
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
    if (productsUiAccess[SALES_PRODUCTS_SEARCH_PANEL])
      form.setFieldsValue({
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
    productService
      .searchStock(payload)
      .then((res) => {
        if (!isMounted) return;
        setItems(res.items);
        setTotalCount(res.total);
        setIsLoading(false);
        if (notifyResultRef.current) {
          notifyResultRef.current = false;
          message.success(t('sp_found', { n: Number(res.total || 0).toLocaleString('vi-VN') }));
        }
      })
      .catch((err) => {
        console.warn('POST stock-center/search catch:', err);
        if (!isMounted) return;
        notifyResultRef.current = false;
        message.warning(err instanceof Error ? err.message : t('ord_error_fallback'));
        setItems([]);
        setTotalCount(0);
        setIsLoading(false);
      });
    return () => {
      isMounted = false;
      // eslint-disable-next-line react-hooks/exhaustive-deps -- cleanup co chu dich: vo hieu hoa request dang bay
      tableGeneration.current++;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, currentSearchSignature, refreshTick]);

  const tableStats = useMemo(() => (isStatsOpen ? StockMapper.calculateStats(items) : null), [items, isStatsOpen]);
  const hiddenProductStatsCards = useMemo(
    () =>
      [
        SALES_PRODUCTS_STATS_ITEMS,
        SALES_PRODUCTS_STATS_STOCK,
        SALES_PRODUCTS_STATS_VALUE,
        SALES_PRODUCTS_STATS_SAP,
      ].filter((code) => !productsUiAccess[code]),
    [productsUiAccess],
  );

  const handleSearch = (values?: any) => {
    notifyResultRef.current = true;
    const raw = values || form.getFieldsValue();
    const strList = (v: any): string | undefined => {
      if (v === undefined || v === null) return undefined;
      const arr = (Array.isArray(v) ? v : [v]).map((x: any) => String(x).trim()).filter(Boolean);
      return arr.length ? arr.join(',') : undefined;
    };
    const params: Record<string, string> = { page: '1', pageSize: searchParams.get('pageSize') || '10' };
    if (raw.q && String(raw.q).trim() !== '') params.q = String(raw.q).trim();
    const maKho = strList(raw.maKho);
    if (maKho) params.maKho = maKho;
    const maSites = strList(raw.maSites);
    if (maSites) params.maSites = maSites;
    const maHH = strList(raw.maHH);
    if (maHH) params.maHH = maHH;
    const maBC = strList(raw.maBC);
    if (maBC) params.maBC = maBC;
    const maNhom = strList(raw.maNhom);
    if (maNhom) params.maNhom = maNhom;
    if (raw.donGiaMin !== undefined && raw.donGiaMin !== null && raw.donGiaMin !== '')
      params.donGiaMin = String(raw.donGiaMin);
    if (raw.donGiaMax !== undefined && raw.donGiaMax !== null && raw.donGiaMax !== '')
      params.donGiaMax = String(raw.donGiaMax);
    setSearchParams(params);
  };

  const handleRefresh = () => {
    const params = new URLSearchParams(searchParams);
    if (!params.has('page')) params.set('page', '1');
    if (!params.has('pageSize')) params.set('pageSize', '10');
    params.delete('forceRefresh');
    params.set('forceRefresh', 'true');
    notifyResultRef.current = true;
    if (params.toString() === currentSearchSignature) setRefreshTick((tick) => tick + 1);
    else setSearchParams(params);
  };

  const handleReset = () => {
    form.resetFields();
    setSearchParams({ page: '1', pageSize: '10' });
  };

  const handleApplyCustomPageSize = useCallback(
    (size: number) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.set('page', '1');
        next.set('pageSize', size.toString());
        next.delete('forceRefresh');
        return next;
      });
    },
    [setSearchParams],
  );

  const handleExportRowCsv = useCallback(
    (record: StockItemDto) => {
      downloadCsv(
        buildRowCsv(record),
        `Stock_${record.maHH}_${record.maBC}.csv`,
        t('sp_csv_exported', { id: record.maHH }),
      );
    },
    [t],
  );

  const handleSyncSap = useCallback(
    async (record: StockItemDto) => {
      const generation = tableGeneration.current;
      try {
        const refreshed = await productService.refreshStockRow(record);
        if (generation !== tableGeneration.current) return;
        setItems((previous) =>
          previous.map((row) =>
            row.key === record.key &&
            row.maSite === record.maSite &&
            row.maKho === record.maKho &&
            row.maHH === record.maHH &&
            row.maBC === record.maBC
              ? refreshed
              : row,
          ),
        );
        message.success(t('sp_sap_synced', { id: record.maHH }));
      } catch (error) {
        if (generation === tableGeneration.current)
          message.error(error instanceof Error ? error.message : t('sp_sync_failed', { id: record.maHH }));
      }
    },
    [t],
  );

  const columns = useMemo(
    () =>
      createProductColumns({
        compact: !screens.md,
        productsUiAccess,
        openDetail,
        handleExportRowCsv,
        handleSyncSap,
        setItems,
        setTotalCount,
        modal,
        i18n,
      }),
    [productsUiAccess, openDetail, handleExportRowCsv, handleSyncSap, setItems, setTotalCount, modal, i18n, screens.md],
  );

  const tableRowSelection = useMemo<TableProps<StockItemDto>['rowSelection']>(
    () => ({
      selectedRowKeys,
      onChange: setSelectedRowKeys,
      columnWidth: 40,
      fixed: true,
    }),
    [selectedRowKeys],
  );
  const tableScroll = useMemo(
    () => (items.length ? { x: screens.md ? 1400 : 0, y: 550 } : undefined),
    [items.length, screens.md],
  );
  const renderPageTotal = useCallback(
    (total: number, range: [number, number]) => (
      <TablePaginationSummary
        total={total}
        range={range}
        pageSize={pageSize}
        unitLabel={t('sp_range_rows')}
        onApply={handleApplyCustomPageSize}
      />
    ),
    [pageSize, t, handleApplyCustomPageSize],
  );

  const tablePagination = useMemo<NonNullable<Exclude<TableProps<StockItemDto>['pagination'], false>>>(
    () => ({
      placement: screens.md ? ['bottomEnd'] : ['bottomCenter'],
      current: page,
      pageSize: pageSize,
      total: totalCount,
      showSizeChanger: Boolean(screens.md),
      showQuickJumper: Boolean(screens.md),
      pageSizeOptions: Array.from(new Set(['25', '50', '75', '100', pageSize.toString()])).sort(
        (a, b) => Number(a) - Number(b),
      ),
      showTotal: renderPageTotal,
      onChange: (p, ps) => {
        setSearchParams((prev) => {
          const next = new URLSearchParams(prev);
          next.set('page', ps !== pageSize ? '1' : p.toString());
          next.set('pageSize', ps.toString());
          next.delete('forceRefresh');
          return next;
        });
      },
    }),
    [page, pageSize, totalCount, setSearchParams, renderPageTotal, screens.md],
  );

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
      <div ref={tourScopeRef} className="space-y-4 sm:space-y-6">
        {/* 1. Card Thống kê (trên cùng) */}
        {productsUiAccess[SALES_PRODUCTS_STATS] && (
          <CollapsibleSection
            tourTarget={PAGE_TOUR_TARGETS.statistics}
            extra={!productsUiAccess[SALES_PRODUCTS_SEARCH_PANEL] ? pageTour : undefined}
            title={getFunctionTitleByCode(SALES_PRODUCTS_STATS, t('sp_stats'), i18n.language)}
            icon={<BarChartOutlined />}
            isOpen={isStatsOpen}
            onToggle={() => setIsStatsOpen(!isStatsOpen)}
          >
            {tableStats && <StockStatsOverview stats={tableStats} hiddenCards={hiddenProductStatsCards} />}
          </CollapsibleSection>
        )}

        {/* 2. Card Tìm kiếm */}
        {productsUiAccess[SALES_PRODUCTS_SEARCH_PANEL] && (
          <CollapsibleSection
            tourTarget={PAGE_TOUR_TARGETS.search}
            extra={pageTour}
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
                SALES_PRODUCTS_SEARCH_ADVANCED,
                SALES_PRODUCTS_SEARCH_RESET,
                SALES_PRODUCTS_SEARCH_SUBMIT,
              ].filter((code) => !productsUiAccess[code])}
            />
          </CollapsibleSection>
        )}

        {/* 3. Table (collapsible như Order sections) */}
        {productsUiAccess[SALES_PRODUCTS_LIST] && (
          <CollapsibleSection
            tourTarget={PAGE_TOUR_TARGETS.list}
            title={getFunctionTitleByCode(SALES_PRODUCTS_LIST, t('sp_list'), i18n.language)}
            icon={<TableOutlined />}
            isOpen={isTableOpen}
            onToggle={() => setIsTableOpen(!isTableOpen)}
          >
            <div className="bg-white rounded-xl border border-slate-100 shadow-sm p-3.5 sm:p-5">
              <div
                data-tour={PAGE_TOUR_TARGETS.tools}
                className="flex flex-wrap justify-between items-center gap-3 pb-2 border-b border-slate-100"
              >
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-800 text-sm">
                    {getFunctionTitleByCode(SALES_PRODUCTS_LIST, t('sp_list'), i18n.language)}
                  </span>
                  <Tag color="blue" className="m-0 font-mono">
                    {totalCount.toLocaleString('vi-VN')}
                  </Tag>
                  {selectedRowKeys.length > 0 && (
                    <Tag color="cyan" className="m-0">
                      {t('sp_selected', { n: selectedRowKeys.length })}
                    </Tag>
                  )}
                </div>
                <Space size={8} wrap>
                  {!productsUiAccess[SALES_PRODUCTS_SEARCH_PANEL] &&
                    !productsUiAccess[SALES_PRODUCTS_STATS] &&
                    pageTour}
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
                    responsiveExpanded={!screens.md}
                    rowHoverable={false}
                    className="smart-table-css-hover"
                    loading={isLoading}
                    rowKey="key"
                    columns={columns}
                    dataSource={items}
                    rowSelection={tableRowSelection}
                    selectedRowKeys={selectedRowKeys}
                    allowBatchExport={productsUiAccess[SALES_PRODUCTS_TABLE_EXPORT]}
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

      <ProductStockDrawer detail={stockDetail} />
    </PageContainer>
  );
};

export default ProductsPage;
