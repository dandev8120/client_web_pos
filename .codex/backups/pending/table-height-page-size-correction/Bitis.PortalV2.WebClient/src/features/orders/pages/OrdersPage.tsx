import { downloadBlob } from '@/utils/fileDownload';
import { readQueryList, readQueryNumber } from '@/utils/searchParams';
import {
  ArrowLeftOutlined,
  BarChartOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
  TableOutlined,
} from '@ant-design/icons';
import { Alert, App, Button, Divider, Empty, Form, Input, Space, Tooltip } from 'antd';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CollapsibleSection } from '@/components/common/CollapsibleSection';
import { PageTour } from '@/components/common/PageTour';
import { ORDER_TOUR_STEPS, PAGE_TOUR_TARGETS } from '@/constants/pageTours';
import { buildOrderSearchParams } from '@/utils/orderSearchParams';

import dayjs from 'dayjs';
import { useTranslation } from 'react-i18next';
import { Navigate, useMatch, useNavigate, useSearchParams } from 'react-router-dom';

import type { TableProps } from 'antd';
import { API_CONFIG } from '@/api/config';
import { useFunctionAccessSet } from '@/features/access-control/components/FunctionGate';
import PageContainer from '@/components/common/PageContainer';
import { SmartTable } from '@/components/tables/SmartTable';
import { TablePaginationSummary } from '@/components/tables/TablePageSizeControl';
import {
  SALES_ORDERS_DETAIL,
  SALES_ORDERS_DETAIL_PRINT,
  SALES_ORDERS_LIST,
  SALES_ORDERS_CREATE,
  SALES_ORDERS_SEARCH_ADVANCED,
  SALES_ORDERS_SEARCH_PANEL,
  SALES_ORDERS_SEARCH_RESET,
  SALES_ORDERS_SEARCH_SUBMIT,
  SALES_ORDERS_STATS,
  SALES_ORDERS_STATS_DISCOUNTS,
  SALES_ORDERS_STATS_PRODUCTS,
  SALES_ORDERS_STATS_SAP,
  SALES_ORDERS_STATS_TOTAL,
  SALES_ORDERS_TABLE_COPY,
  SALES_ORDERS_TABLE_DELETE,
  SALES_ORDERS_TABLE_VAT_DOWNLOAD,
  SALES_ORDERS_TABLE_EXPORT,
  SALES_ORDERS_TABLE_VAT_PORTAL_OPEN,
  SALES_ORDERS_TABLE_PRINT,
  SALES_ORDERS_TABLE_RECEIPT_SYNC,
  SALES_ORDERS_TABLE_SAP_SYNC,
  SALES_ORDERS_TABLE_VIEW,
} from '@/constants/functionCodes';
import { AdvancedCrossSearchRequestModel, type AdvancedCrossSearchRequest } from '@/types/orderContracts';
import { accessControlService } from '@/services/accessControlService';
import { orderService } from '@/services/orderService';
import { getFunctionTitleByCode } from '@/utils/accessControlSelectors';
import { errorPath } from '@/utils/errorRoutes';

// Import Modular Components & Types
import { DataSectionSkeleton } from '@/components/feedback/DataSectionSkeleton';
import { OrderFilterBar } from '../components/OrderFilterBar';
import { cleanSiteCode, getOrderDetailFull, resolveOrderDetailRoute } from '@/utils/orderMapping';
import { OrderStatsOverview } from '../components/OrderStatsOverview';
import { OrderSummaryRow } from '@/types/orderModels';
import { createOrderColumns } from '../components/orderColumns';
import { useDelayedLoading } from '@/hooks/useDelayedLoading';
import { message } from '@/components/feedback/toastMessage';

const POSOrder = React.lazy(() => import('../components/ComingSoonOrderEditor'));
const PrintInvoiceModal = React.lazy(() => import('../components/print/PrintInvoiceModal'));
const PdfPreviewModal = React.lazy(() =>
  import('@/components/dialogs/PdfPreviewModal').then((m) => ({ default: m.PdfPreviewModal })),
);
const OrderDetailView = React.lazy(() =>
  import('../components/OrderDetailView').then(({ OrderDetailView: component }) => ({ default: component })),
);

const EMPTY_ORDERS: OrderSummaryRow[] = [];

function renderOrderPageSummary(
  pageSize: number,
  unitLabel: string,
  onApply: (size: number) => void,
  total: number,
  range: [number, number],
) {
  return (
    <TablePaginationSummary total={total} range={range} pageSize={pageSize} unitLabel={unitLabel} onApply={onApply} />
  );
}

export const OrdersPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { modal } = App.useApp();

  const [form] = Form.useForm();

  const [isSearchOpen, setIsSearchOpen] = useState(true);
  const [isStatsOpen, setIsStatsOpen] = useState(false);
  const tourScopeRef = useRef<HTMLDivElement>(null);
  const prepareTour = useCallback(() => {
    const wasSearchOpen = isSearchOpen;
    setIsSearchOpen(true);
    return () => setIsSearchOpen(wasSearchOpen);
  }, [isSearchOpen]);
  const pageTour = <PageTour scopeRef={tourScopeRef} steps={ORDER_TOUR_STEPS} prepare={prepareTour} />;

  const [isAdvancedSearchOpen, setIsAdvancedSearchOpen] = useState(false);

  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [isCreating, setIsCreating] = useState(false);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [printOrder, setPrintOrder] = useState<OrderSummaryRow | null>(null);
  const [downloadingVatKey, setDownloadingVatKey] = useState<string | null>(null);

  // JSONB Import modal state

  const [isMobile, setIsMobile] = useState<boolean>(() => window.innerWidth < 768);

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 768);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Deep UI permission set (CARD / WIDGET / ACTION functionCodes) resolved live
  // from the session + functionTree; re-synced on access-control-update /
  // storage events via the hook. Sections/tabs/row-actions read from here.
  const ordersUiAccess = useFunctionAccessSet([
    SALES_ORDERS_STATS,
    SALES_ORDERS_SEARCH_PANEL,
    SALES_ORDERS_LIST,
    SALES_ORDERS_DETAIL,
    SALES_ORDERS_CREATE,
    SALES_ORDERS_TABLE_VIEW,
    SALES_ORDERS_TABLE_DELETE,
    SALES_ORDERS_TABLE_VAT_DOWNLOAD,
    SALES_ORDERS_TABLE_COPY,
    SALES_ORDERS_TABLE_SAP_SYNC,
    SALES_ORDERS_TABLE_RECEIPT_SYNC,
    SALES_ORDERS_TABLE_VAT_PORTAL_OPEN,
    SALES_ORDERS_TABLE_EXPORT,
    SALES_ORDERS_TABLE_PRINT,
    SALES_ORDERS_DETAIL_PRINT,
    SALES_ORDERS_STATS_TOTAL,
    SALES_ORDERS_STATS_SAP,
    SALES_ORDERS_STATS_PRODUCTS,
    SALES_ORDERS_STATS_DISCOUNTS,
    SALES_ORDERS_SEARCH_RESET,
    SALES_ORDERS_SEARCH_ADVANCED,
    SALES_ORDERS_SEARCH_SUBMIT,
  ]);

  // Shortcuts đọc từ set trên (đã live-sync theo USER_PERMISSION_LIST).
  const canCreateOrder = ordersUiAccess[SALES_ORDERS_CREATE];
  const canCancelOrder = ordersUiAccess[SALES_ORDERS_TABLE_DELETE];
  const canPrintInvoice = ordersUiAccess[SALES_ORDERS_TABLE_PRINT];

  const detailRoute = useMatch('/sales/orders/detail/:site/:receipt?');
  const detailWildcardRoute = useMatch('/sales/orders/detail/*');
  const navigate = useNavigate();

  // Derived search params
  const quickSearch = searchParams.get('q') || searchParams.get('keyword') || '';
  const [quickSearchDraft, setQuickSearchDraft] = useState(quickSearch);
  useEffect(() => setQuickSearchDraft(quickSearch), [quickSearch]);
  useEffect(() => {
    if (quickSearchDraft === quickSearch) return;
    const timer = window.setTimeout(() => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        if (quickSearchDraft) next.set('keyword', quickSearchDraft);
        else next.delete('keyword');
        next.delete('q');
        next.set('page', '1');
        return next;
      });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [quickSearchDraft, quickSearch, setSearchParams]);
  const page = Number.parseInt(searchParams.get('page') || '1', 10);
  const pageSize = Number.parseInt(searchParams.get('pageSize') || '50', 10);

  const { siteParam, receiptParam } = resolveOrderDetailRoute(
    detailRoute?.params ?? detailWildcardRoute?.params ?? {},
    searchParams,
  );

  // Check if URL has query parameters for search (excluding detail view only params)
  const searchParamKeys = useMemo(
    () => [
      'page',
      'pageSize',
      'keyword',
      'q',
      'maSites',
      'storeId',
      'soCTus',
      'orderId',
      'maKH',
      'customerCode',
      'fromDate',
      'startDate',
      'toDate',
      'endDate',
      'dienThoai',
      'phone',
      'thucThuMin',
      'minTotal',
      'thucThuMax',
      'maxTotal',
      'tienTheMin',
      'minCardPay',
      'tienPhieuMin',
      'maHH',
      'sku',
      'maBC',
      'barcode',
      'chietKhauMin',
      'minDiscount',
      'chietKhauMax',
      'maxDiscount',
      'loaiCK',
      'discountType',
      'status',
      'forceRefresh',
      'paymentKeyword',
      'invoiceKeyword',
      'maLH',
      'maVV',
      'maNV',
      'mst',
    ],
    [],
  );

  const hasQueryParameters = useMemo(() => {
    return searchParamKeys.some((key) => searchParams.has(key) && searchParams.get(key) !== '');
  }, [searchParamKeys, searchParams]);
  // Signature CHỈ từ params dữ liệu trong allowlist — param lạ không bao giờ lọt vào API
  const dataSearchSignature = useMemo(() => {
    const p = new URLSearchParams();
    searchParamKeys.forEach((k) => {
      const v = searchParams.get(k);
      if (v !== null && v !== '') p.set(k, v);
    });
    return p.toString();
  }, [searchParamKeys, searchParams]);

  // Lọc param lạ khỏi URL ngay khi vào trang (VD: ?tab=3&abc=h) — chỉ giữ key nghiệp vụ
  // (tìm kiếm + xem chi tiết), còn lại xóa bằng replace để URL sạch, không rác history.
  useEffect(() => {
    const allowed = new Set([...searchParamKeys, 'site', 'siteCode', 'receipt', 'receiptNumber', 'detailOrderId']);
    const next = new URLSearchParams(searchParams);
    let changed = false;
    Array.from(next.keys()).forEach((k) => {
      if (!allowed.has(k)) {
        next.delete(k);
        changed = true;
      }
    });
    if (changed) setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // POST Search states
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [postSearchResults, setPostSearchResults] = useState<OrderSummaryRow[]>([]);
  const [postTotalCount, setPostTotalCount] = useState<number>(0);

  const [postSearchSignatureUsed, setPostSearchSignatureUsed] = useState<string>('');
  const tableGeneration = useRef(0);
  const currentTablePayload = useRef<AdvancedCrossSearchRequest | null>(null);
  useEffect(
    () => () => {
      tableGeneration.current += 1;
    },
    [],
  );

  const handleApplyCustomPageSize = useCallback(
    (size: number) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.set('page', '1');
        next.set('pageSize', size.toString());
        return next;
      });
    },
    [setSearchParams],
  );

  // URL State Synchronization: URL is Single Source of Truth
  useEffect(() => {
    tableGeneration.current += 1;
    currentTablePayload.current = null;
    if (siteParam && receiptParam) {
      // Viewing detail page - skip summary search API call
      return;
    }

    if (!hasQueryParameters) {
      // 1. Initial access without query params: DO NOT call API, clear table and reset form
      if (ordersUiAccess[SALES_ORDERS_SEARCH_PANEL]) form.resetFields();
      setPostSearchResults([]);
      setPostTotalCount(0);

      setPostSearchSignatureUsed('');
      return;
    }

    // 2. Has query parameters in URL: Sync URL -> Form -> Execute POST API
    const curPage = Number.parseInt(searchParams.get('page') || '1', 10);
    const curPageSize = Number.parseInt(searchParams.get('pageSize') || '50', 10);

    const maSites = readQueryList(searchParams, 'maSites', 'storeId');
    const soCTus = readQueryList(searchParams, 'soCTus', 'orderId');

    const maKH = searchParams.get('maKH') || searchParams.get('customerCode') || undefined;
    const keyword = searchParams.get('keyword') || searchParams.get('q') || undefined;
    const dienThoai = searchParams.get('dienThoai') || searchParams.get('phone') || undefined;
    const maHH = searchParams.get('maHH') || searchParams.get('sku') || undefined;
    const maBC = searchParams.get('maBC') || searchParams.get('barcode') || undefined;
    const loaiCK = searchParams.get('loaiCK') || searchParams.get('discountType') || undefined;

    const fromDate = searchParams.get('fromDate') || searchParams.get('startDate') || undefined;
    const toDate = searchParams.get('toDate') || searchParams.get('endDate') || undefined;
    const dateRange = fromDate && toDate ? [dayjs(fromDate), dayjs(toDate)] : undefined;

    const thucThuMin = readQueryNumber(searchParams, 'thucThuMin');
    const thucThuMax = readQueryNumber(searchParams, 'thucThuMax');
    const tienTheMin = readQueryNumber(searchParams, 'tienTheMin');
    const tienPhieuMin = readQueryNumber(searchParams, 'tienPhieuMin');
    const chietKhauMin = readQueryNumber(searchParams, 'chietKhauMin');
    const chietKhauMax = readQueryNumber(searchParams, 'chietKhauMax');
    const paymentKeyword = readQueryList(searchParams, 'paymentKeyword');
    const invoiceKeyword = readQueryList(searchParams, 'invoiceKeyword');
    const maLH = searchParams.get('maLH') || undefined;
    const maVV = searchParams.get('maVV') || undefined;
    const maNV = searchParams.get('maNV') || undefined;
    const mst = searchParams.get('mst') || undefined;

    // Synchronize to Form UI
    // (maLH/maVV/maNV là Select tags đơn (maxCount=1) nên value là mảng 1 phần tử)
    const formValues = {
      maSites,
      soCTus,
      maKH,
      keyword,
      dienThoai,
      maHH,
      maBC,
      loaiCK,
      dateRange,
      thucThuMin,
      thucThuMax,
      tienTheMin,
      tienPhieuMin,
      chietKhauMin,
      chietKhauMax,
      paymentKeyword,
      invoiceKeyword,
      maLH: maLH ? [maLH] : undefined,
      maVV: maVV ? [maVV] : undefined,
      maNV: maNV ? [maNV] : undefined,
      mst,
    };

    if (ordersUiAccess[SALES_ORDERS_SEARCH_PANEL]) form.setFieldsValue(formValues);

    // Auto expand advanced filter panel if advanced fields are present
    if (
      dienThoai ||
      maHH ||
      maBC ||
      loaiCK ||
      thucThuMin !== undefined ||
      thucThuMax !== undefined ||
      tienTheMin !== undefined ||
      tienPhieuMin !== undefined ||
      chietKhauMin !== undefined ||
      chietKhauMax !== undefined ||
      paymentKeyword ||
      invoiceKeyword ||
      maLH ||
      maVV ||
      maNV ||
      mst
    ) {
      setIsAdvancedSearchOpen(true);
    }

    // Build POST payload DTO request cleanly
    const payloadReq = new AdvancedCrossSearchRequestModel({
      pageIndex: Math.max(1, curPage),
      pageSize: curPageSize,
      keyword,
      maSites,
      soCTus,
      maKH,
      fromDate,
      toDate,
      dienThoai,
      maHH,
      maBC,
      loaiCK,
      thucThuMin,
      thucThuMax,
      tienTheMin,
      tienPhieuMin,
      chietKhauMin,
      chietKhauMax,
      paymentKeyword,
      invoiceKeyword,
      maLH,
      maVV,
      maNV,
      mst,
      forceRefresh: searchParams.get('forceRefresh') === 'true' ? true : undefined,
    });

    let isMounted = true;
    const requestSignature = dataSearchSignature;
    setSelectedRowKeys([]);
    setIsLoading(true);

    orderService
      .searchOrdersPost(payloadReq)
      .then((res) => {
        if (isMounted) {
          currentTablePayload.current = res.payload;
          setPostSearchResults(res.items);
          setPostTotalCount(res.total);

          setPostSearchSignatureUsed(requestSignature);
          setIsLoading(false);
        }
      })
      .catch((err) => {
        if (isMounted) {
          message.warning(`${err instanceof Error ? err.message : t('ord_error_fallback')}`);
          setPostSearchResults([]);
          setPostTotalCount(0);
          setPostSearchSignatureUsed('');
          setIsLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [dataSearchSignature, form, hasQueryParameters, ordersUiAccess, receiptParam, searchParams, siteParam, t]);

  // Detail View API State & Fetching
  const [detailOrder, setDetailOrder] = useState<OrderSummaryRow | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState<boolean>(false);
  const [detailReloadKey, setDetailReloadKey] = useState(0);
  const showDetailLoadingSkeleton = useDelayedLoading(isLoadingDetail, 400);
  const [detailLoadingStatus, setDetailLoadingStatus] = useState<string>(t('ord_detail_status_init'));
  const [detailElapsedSeconds, setDetailElapsedSeconds] = useState<number>(0);

  const forceRefreshParam = searchParams.get('forceRefresh') ?? 'true';

  const handleRetryDetail = useCallback(() => {
    if (isLoadingDetail) return;
    setDetailReloadKey((previous) => previous + 1);
  }, [isLoadingDetail]);

  const handleSyncDetail = useCallback(() => {
    if (isLoadingDetail) return;
    if (searchParams.get('forceRefresh') === 'true') {
      setDetailReloadKey((previous) => previous + 1);
      return;
    }
    const next = new URLSearchParams(searchParams);
    next.set('forceRefresh', 'true');
    setSearchParams(next);
    if (forceRefreshParam === 'true') setDetailReloadKey((previous) => previous + 1);
  }, [isLoadingDetail, searchParams, setSearchParams, forceRefreshParam]);

  useEffect(() => {
    if (!siteParam || !receiptParam) {
      setDetailOrder(null);
      setIsLoadingDetail(false);
      return;
    }

    let isMounted = true;
    setIsLoadingDetail(true);
    setDetailLoadingStatus(t('ord_detail_status_query'));
    setDetailElapsedSeconds(0);

    const forceRefresh = forceRefreshParam !== 'false';
    const startTime = Date.now();

    const intervalId = setInterval(() => {
      if (isMounted) {
        setDetailElapsedSeconds(Math.floor((Date.now() - startTime) / 1000));
      }
    }, 1000);

    // 5s notice
    const timer5s = setTimeout(() => {
      if (isMounted) {
        setDetailLoadingStatus(t('ord_detail_status_processing'));
        message.info({
          content: t('ord_detail_msg_processing'),
          key: 'detail-loading-msg',
          duration: 4,
        });
      }
    }, 5000);

    // 10s notice
    const timer10s = setTimeout(() => {
      if (isMounted) {
        setDetailLoadingStatus(t('ord_detail_status_slow'));
        message.warning({
          content: t('ord_detail_msg_slow'),
          key: 'detail-loading-msg',
          duration: 6,
        });
      }
    }, 10000);

    // 30s (or API_CONFIG.timeout) timeout notice
    const timeoutMs = API_CONFIG.timeout || 30000;
    const timer30s = setTimeout(() => {
      if (isMounted) {
        setDetailLoadingStatus(t('ord_detail_status_timeout', { s: Math.round(timeoutMs / 1000) }));
        message.error({
          content: t('ord_detail_msg_timeout', { s: Math.round(timeoutMs / 1000) }),
          key: 'detail-loading-msg',
          duration: 6,
        });
      }
    }, timeoutMs);

    orderService
      .getReceiptDetail(siteParam, receiptParam, forceRefresh)
      .then((res) => {
        if (isMounted) {
          setDetailOrder(res);
          setIsLoadingDetail(false);
          message.destroy('detail-loading-msg');
        }
      })
      .catch((err) => {
        console.error('Error fetching receipt detail API:', err);
        if (isMounted) {
          message.error(t('ord_detail_fail', { receipt: receiptParam, msg: err.message || t('ord_conn_error') }));
          setDetailOrder(null);
          setIsLoadingDetail(false);
          message.destroy('detail-loading-msg');
        }
      })
      .finally(() => {
        clearInterval(intervalId);
        clearTimeout(timer5s);
        clearTimeout(timer10s);
        clearTimeout(timer30s);
      });

    return () => {
      isMounted = false;
      clearInterval(intervalId);
      clearTimeout(timer5s);
      clearTimeout(timer10s);
      clearTimeout(timer30s);
    };
  }, [siteParam, receiptParam, forceRefreshParam, detailReloadKey, t]);

  const handleOpenDetail = useCallback(
    (record: OrderSummaryRow) => {
      const site = cleanSiteCode(record.storeId || (record as any).siteCode);
      const receipt = record.id || (record as any).receiptNumber || '';
      void navigate(
        `/sales/orders/detail/${encodeURIComponent(site)}/${encodeURIComponent(receipt)}?forceRefresh=false`,
      );
    },
    [navigate],
  );

  const handleCloseDetail = () => {
    if (window.history.length > 2) {
      void navigate(-1);
    } else {
      void navigate('/sales/orders');
    }
  };

  const handleSearch = (values?: any) => {
    setIsSearchOpen(true);
    const rawForm = values || form.getFieldsValue();

    const params = buildOrderSearchParams(rawForm, searchParams.get('pageSize') || '50');

    setSearchParams(params);
  };

  const handleRefresh = () => {
    setSearchParams((prev) => {
      const params = new URLSearchParams(prev);

      if (![...params].length) {
        params.set('page', '1');
        params.set('pageSize', '50');
      }

      params.set('forceRefresh', 'true');
      return params;
    });
    message.success(t('ord_refresh_sent'));
  };

  const handleReset = () => {
    form.resetFields();
    setSearchParams({});
    message.info(t('ord_reset_hint'));
  };

  // VAT Preview Modal State
  const [vatPreviewBlob, setVatPreviewBlob] = useState<Blob | null>(null);
  const [vatPreviewFileName, setVatPreviewFileName] = useState<string>('');
  const [isVatPreviewOpen, setIsVatPreviewOpen] = useState<boolean>(false);

  const handlePreviewVat = useCallback(
    (record: OrderSummaryRow) => {
      if (!record.invoiceNo || record.invoiceNo === 'Chưa xuất') {
        message.warning(t('otm_no_vat_invoice'));
        return;
      }
      setDownloadingVatKey(record.key);
      orderService
        .downLoadVAT(String(record.storeId), String(record.id), record.invoiceNo)
        .then(({ blob, fileName }) => {
          setVatPreviewBlob(blob);
          setVatPreviewFileName(fileName || `VAT_${record.invoiceNo}.pdf`);
          setIsVatPreviewOpen(true);
        })
        .catch((err: any) => {
          message.error(t('otm_vat_download_fail', { msg: err?.message || t('otm_unknown_error') }));
        })
        .finally(() => {
          setDownloadingVatKey(null);
        });
    },
    [t],
  );

  // Table columns definition (16 Columns according to requirements)
  const handleRefreshRow = useCallback(
    async (
      record: OrderSummaryRow,
      permission: typeof SALES_ORDERS_TABLE_RECEIPT_SYNC | typeof SALES_ORDERS_TABLE_SAP_SYNC,
    ) => {
      const payload = currentTablePayload.current;
      if (!payload) return;
      const generation = tableGeneration.current;
      const receiptId = `${record.storeId}/${record.id}`;
      const action = t(permission === SALES_ORDERS_TABLE_SAP_SYNC ? 'otm_menu_sync_sap' : 'otm_menu_sync_bill');
      try {
        const refreshed = await orderService.refreshReceiptSummary(record, payload, permission);
        if (generation !== tableGeneration.current) return;
        setPostSearchResults((previous) =>
          refreshed
            ? previous.map((row) => (row.key === record.key ? refreshed : row))
            : previous.filter((row) => row.key !== record.key),
        );
        if (!refreshed) {
          setPostTotalCount((previous) => Math.max(0, previous - 1));
          setSelectedRowKeys((previous) => previous.filter((key) => key !== record.key));
        }
        const successKey = permission === SALES_ORDERS_TABLE_SAP_SYNC ? 'ord_sap_refreshed' : 'ord_receipt_refreshed';
        const notification = t(refreshed ? successKey : 'ord_row_outside_filter', { id: receiptId });
        message.success(refreshed ? notification : `${action}: ${notification}`);
      } catch (error) {
        if (generation === tableGeneration.current)
          message.error(`${action}: ${error instanceof Error ? error.message : t('ord_row_refresh_failed')}`);
      }
    },
    [t],
  );

  const columns = useMemo(
    () =>
      createOrderColumns({
        page,
        pageSize,
        ordersUiAccess,
        canPrintInvoice,
        canCancelOrder,
        downloadingVatKey,
        setDownloadingVatKey,
        setPrintOrder,
        setIsPrintModalOpen,
        handleOpenDetail,
        modal,
        i18n,
        onPreviewVat: handlePreviewVat,
        onRefreshRow: handleRefreshRow,
      }),
    [
      page,
      pageSize,
      ordersUiAccess,
      canPrintInvoice,
      canCancelOrder,
      downloadingVatKey,
      setDownloadingVatKey,
      setPrintOrder,
      setIsPrintModalOpen,
      handleOpenDetail,
      modal,
      i18n,
      handlePreviewVat,
      handleRefreshRow,
    ],
  );

  const hiddenOrderStatsCards = useMemo(
    () =>
      [
        SALES_ORDERS_STATS_TOTAL,
        SALES_ORDERS_STATS_SAP,
        SALES_ORDERS_STATS_PRODUCTS,
        SALES_ORDERS_STATS_DISCOUNTS,
      ].filter((code) => !ordersUiAccess[code]),
    [ordersUiAccess],
  );

  const isLargeResultSet = postSearchResults.length > 50;
  const useVirtualTable = isLargeResultSet;
  const tableScrollX = useMemo(
    () => columns.reduce((width, column) => width + (typeof column.width === 'number' ? column.width : 150), 48),
    [columns],
  );
  const tableTargetRows = Math.min(Math.max(pageSize, 10), 12);
  // Virtual table bắt buộc scroll.y là number (chuỗi clamp() sẽ warning và tắt virtual).
  // Giữ co giãn theo viewport bằng state thay vì CSS clamp.
  const [viewportH, setViewportH] = useState(() => (typeof window === 'undefined' ? 900 : window.innerHeight));
  useEffect(() => {
    const syncViewportH = () => setViewportH(window.innerHeight);
    window.addEventListener('resize', syncViewportH);
    return () => window.removeEventListener('resize', syncViewportH);
  }, []);
  const tableScrollY = isLargeResultSet
    ? Math.min(1180, Math.max(720, viewportH - 220))
    : `clamp(720px, calc(100vh - 220px), ${tableTargetRows * 112}px)`;
  const tableDataSource = postSearchSignatureUsed === dataSearchSignature ? postSearchResults : EMPTY_ORDERS;

  const tableRowSelection = useMemo<TableProps<OrderSummaryRow>['rowSelection']>(
    () => ({
      selectedRowKeys,
      onChange: setSelectedRowKeys,
      columnWidth: 48,
      fixed: true,
    }),
    [selectedRowKeys],
  );
  const tableScroll = useMemo(() => ({ x: tableScrollX, y: tableScrollY }), [tableScrollX, tableScrollY]);
  const tablePagination = useMemo<NonNullable<Exclude<TableProps<OrderSummaryRow>['pagination'], false>>>(
    () => ({
      placement: isMobile ? ['bottomCenter'] : ['bottomEnd'],
      current: page,
      pageSize: pageSize,
      total: postTotalCount,
      showSizeChanger: !isMobile,
      showQuickJumper: !isMobile,
      pageSizeOptions: Array.from(new Set(['25', '50', '75', '100', pageSize.toString()])).sort(
        (a, b) => Number(a) - Number(b),
      ),
      showTotal: renderOrderPageSummary.bind(null, pageSize, t('ord_range_orders'), handleApplyCustomPageSize),
      onChange: (p, ps) => {
        setSearchParams((prev) => {
          const next = new URLSearchParams(prev);
          next.set('page', ps !== pageSize ? '1' : p.toString());
          next.set('pageSize', ps.toString());
          return next;
        });
      },
    }),
    [page, pageSize, postTotalCount, isMobile, t, handleApplyCustomPageSize, setSearchParams],
  );

  const tableContent = (
    <div className="bg-white space-y-4">
      {/* Action Bar & Quick Controls */}
      <div
        data-tour={PAGE_TOUR_TARGETS.tools}
        className="flex flex-wrap justify-end items-center gap-3 pb-2 border-b border-slate-100"
      >
        <Space size={8} wrap>
          {!ordersUiAccess[SALES_ORDERS_SEARCH_PANEL] && !ordersUiAccess[SALES_ORDERS_STATS] && pageTour}
          <Input
            placeholder={t('search_placeholder')}
            prefix={<SearchOutlined className="hover:border-slate-400 whitespace-nowrap" />}
            value={quickSearchDraft}
            onChange={(e) => setQuickSearchDraft(e.target.value)}
            allowClear
            className="rounded-lg w-40 sm:w-60"
            onPressEnter={(e: any) => handleSearch({ ...form.getFieldsValue(), keyword: e.target.value })}
          />
          <Tooltip title={t('refresh')}>
            <Button
              icon={<ReloadOutlined className="text-blue-600" />}
              onClick={handleRefresh}
              loading={isLoading}
              className="hover:border-slate-400 whitespace-nowrap"
            >
              {t('refresh')}
            </Button>
          </Tooltip>

          {canCreateOrder && (
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => setIsCreating(true)}
              className="hover:border-slate-400 whitespace-nowrap"
            >
              {t('add_new')}
            </Button>
          )}
        </Space>
      </div>

      {/* Giữ bảng mounted, dùng spinner cho mọi lần tìm kiếm. */}
      <div className="space-y-3">
        <div className="overflow-hidden rounded-xl">
          <SmartTable
            size="small"
            immutableRows
            rowHoverable={false}
            className="smart-table-css-hover"
            loading={isLoading}
            rowSelection={tableRowSelection}
            selectedRowKeys={selectedRowKeys}
            allowBatchExport={ordersUiAccess[SALES_ORDERS_TABLE_EXPORT]}
            rowDraggable={false}
            rowKey="key"
            columns={columns as any}
            dataSource={tableDataSource}
            scroll={tableScroll}
            sticky
            tableLayout="fixed"
            virtual={useVirtualTable}
            responsiveExpanded={isMobile}
            pagination={tablePagination}
          />
        </div>
      </div>
    </div>
  );

  // If order details selected, render OrderDetailView with real API state.
  // Thiếu quyền xem chi tiết -> 403 (đổi URL, giữ returnUrl).
  if (siteParam && receiptParam) {
    if (!ordersUiAccess[SALES_ORDERS_DETAIL]) {
      return <Navigate to={errorPath(403)} replace />;
    }
    const renderOrderDetailContent = () => {
      if (isLoadingDetail) {
        if (showDetailLoadingSkeleton) {
          return (
            <div className="my-4 mx-auto max-w-3xl space-y-4">
              <DataSectionSkeleton rows={5} titleKey="order_detail_loading_title" />
              <div className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700 shadow-sm">
                <div className="font-semibold text-slate-800">
                  {t('ord_loading_detail', {
                    receipt: receiptParam,
                  })}
                </div>
                <div className="mt-1 text-slate-600">{detailLoadingStatus}</div>
                <div className="mt-3 inline-flex items-center gap-2 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-mono text-slate-700">
                  <span className="h-2 w-2 rounded-full bg-blue-500 animate-pulse"></span>
                  <span>
                    {t('ord_elapsed', {
                      elapsed: detailElapsedSeconds,
                      limit: Math.round((API_CONFIG.timeout || 30000) / 1000),
                    })}
                  </span>
                </div>

                {detailElapsedSeconds >= 5 && (
                  <Alert
                    type={detailElapsedSeconds >= 10 ? 'warning' : 'info'}
                    showIcon
                    title={detailElapsedSeconds >= 10 ? t('ord_slow_a') : t('ord_slow_b')}
                    className="mt-3 text-xs"
                  />
                )}
              </div>
            </div>
          );
        }
        return null;
      }
      if (detailOrder) {
        return (
          <>
            <OrderDetailView
              order={detailOrder}
              onSync={handleSyncDetail}
              onPrint={(ord) => {
                setPrintOrder(ord);
                setIsPrintModalOpen(true);
              }}
            />

            {isPrintModalOpen && printOrder && (
              <React.Suspense fallback={null}>
                <PrintInvoiceModal
                  open={isPrintModalOpen}
                  onClose={() => setIsPrintModalOpen(false)}
                  order={printOrder}
                  detail={getOrderDetailFull(printOrder)}
                />
              </React.Suspense>
            )}
          </>
        );
      }
      return (
        <div className="p-12 text-center bg-white rounded-xl shadow-sm border border-slate-200 my-4 flex flex-col items-center justify-center gap-4">
          <Empty
            description={t('ord_empty_detail', {
              receipt: receiptParam,
            })}
          />
          <Space wrap>
            <Button onClick={handleCloseDetail}>
              {t('ord_back')}
            </Button>
            <Button type="primary" icon={<ReloadOutlined />} onClick={handleRetryDetail}>
              {t('ord_retry')}
            </Button>
          </Space>
        </div>
      );
    };
    return (
      <PageContainer
        title={
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <Button
              icon={<ArrowLeftOutlined />}
              onClick={handleCloseDetail}
              className="hover:text-blue-600 transition-colors border-slate-200 shadow-sm flex items-center justify-center font-medium text-xs sm:text-sm"
            >
              {t('ord_back_list')}
            </Button>
            <Divider orientation="vertical" className="h-5 bg-slate-200 hidden sm:inline-block" />
            <span className="text-base sm:text-lg font-extrabold text-slate-800 break-all">
              {t('ord_detail_title', { site: siteParam, receipt: receiptParam })}
            </span>
          </div>
        }
        noCard={true}
      >
        {renderOrderDetailContent()}
      </PageContainer>
    );
  }

  // If creating new POS order (cần quyền tạo đơn) — thiếu -> 403.
  if (isCreating) {
    if (!canCreateOrder) {
      return <Navigate to={errorPath(403)} replace />;
    }
    return (
      <POSOrder
        onClose={() => setIsCreating(false)}
        onComplete={() => {
          setIsCreating(false);
          message.success(t('ord_created'));
        }}
        currentUser={(() => {
          const identity = accessControlService.getMyIdentity();
          return identity ? { name: identity.name || 'Kiosk Staff', role: identity.roles[0] || '' } : null;
        })()}
      />
    );
  }

  // Không còn khu vực nội dung nào được cấp → 403 chung thay vì trang trắng.
  const canViewOrdersPage =
    ordersUiAccess[SALES_ORDERS_LIST] ||
    ordersUiAccess[SALES_ORDERS_STATS] ||
    ordersUiAccess[SALES_ORDERS_SEARCH_PANEL];
  if (!canViewOrdersPage) {
    return <Navigate to={errorPath(403)} replace />;
  }

  return (
    <PageContainer noCard={true}>
      <div ref={tourScopeRef} className="space-y-4 sm:space-y-6">
        {/* 1. Collapsible Stats Section (Topmost) — gate CARD SALES_ORDERS_STATS */}
        {ordersUiAccess[SALES_ORDERS_STATS] && (
          <CollapsibleSection
            tourTarget={PAGE_TOUR_TARGETS.statistics}
            extra={!ordersUiAccess[SALES_ORDERS_SEARCH_PANEL] ? pageTour : undefined}
            title={getFunctionTitleByCode(SALES_ORDERS_STATS, t('statistics'), i18n.language)}
            icon={<BarChartOutlined />}
            isOpen={isStatsOpen}
            onToggle={() => setIsStatsOpen((open) => !open)}
          >
            <OrderStatsOverview
              orders={hasQueryParameters ? postSearchResults : EMPTY_ORDERS}
              hiddenCards={hiddenOrderStatsCards}
            />
          </CollapsibleSection>
        )}

        {/* 2. Collapsible Search Section — gate CARD SALES_ORDERS_SEARCH_PANEL */}
        {ordersUiAccess[SALES_ORDERS_SEARCH_PANEL] && (
          <CollapsibleSection
            tourTarget={PAGE_TOUR_TARGETS.search}
            extra={pageTour}
            title={getFunctionTitleByCode(SALES_ORDERS_SEARCH_PANEL, t('search'), i18n.language)}
            icon={<SearchOutlined />}
            isOpen={isSearchOpen}
            keepMounted
            onToggle={() => setIsSearchOpen(!isSearchOpen)}
          >
            <OrderFilterBar
              form={form}
              isExpanded={isAdvancedSearchOpen}
              onToggleExpand={() => setIsAdvancedSearchOpen(!isAdvancedSearchOpen)}
              onSearch={handleSearch}
              onReset={handleReset}
              hiddenActions={[
                SALES_ORDERS_SEARCH_RESET,
                SALES_ORDERS_SEARCH_ADVANCED,
                SALES_ORDERS_SEARCH_SUBMIT,
              ].filter((code) => !ordersUiAccess[code])}
            />
          </CollapsibleSection>
        )}

        {/* 3. Danh sách đơn — gate CARD SALES_ORDERS_LIST (giữ nguyên như tab 'all' cũ) */}
        {ordersUiAccess[SALES_ORDERS_LIST] && (
          <div className="bg-white rounded-xl border border-slate-100 shadow-sm p-3.5 sm:p-5">
            <div className="pt-2 sm:pt-4 space-y-3">
              <div
                data-tour={PAGE_TOUR_TARGETS.list}
                className="flex justify-between items-center pb-2 border-b border-slate-100"
              >
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center text-sm">
                    <TableOutlined />
                  </div>
                  <span className="font-bold text-slate-800 text-xs sm:text-sm">{t('ord_list_title')}</span>
                </div>
                {selectedRowKeys.length > 0 && (
                  <span className="text-xs text-blue-600 font-semibold bg-blue-50 border border-blue-100 px-2.5 py-0.5 rounded-full animate-pulse">
                    {t('ord_selected', { n: selectedRowKeys.length })}
                  </span>
                )}
              </div>
              {tableContent}
            </div>
          </div>
        )}
      </div>

      {isPrintModalOpen && printOrder && (
        <React.Suspense fallback={null}>
          <PrintInvoiceModal
            open={isPrintModalOpen}
            onClose={() => setIsPrintModalOpen(false)}
            order={printOrder}
            detail={getOrderDetailFull(printOrder)}
          />
        </React.Suspense>
      )}

      <React.Suspense fallback={null}>
        {isVatPreviewOpen && (
          <PdfPreviewModal
            open={isVatPreviewOpen}
            blob={vatPreviewBlob}
            fileName={vatPreviewFileName}
            canDownload={!!ordersUiAccess[SALES_ORDERS_TABLE_VAT_DOWNLOAD]}
            onClose={() => {
              setIsVatPreviewOpen(false);
              setVatPreviewBlob(null);
            }}
            onDownload={() => {
              if (!ordersUiAccess[SALES_ORDERS_TABLE_VAT_DOWNLOAD]) {
                message.error(t('otm_no_perm'));
                return;
              }
              if (!vatPreviewBlob) return;
              downloadBlob(vatPreviewBlob, vatPreviewFileName);
            }}
          />
        )}
      </React.Suspense>
    </PageContainer>
  );
};

export default OrdersPage;
