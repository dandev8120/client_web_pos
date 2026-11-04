import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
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
  Row, 
  Col, 
  Select, 
  DatePicker, 
  Avatar, 
  App, 
  Pagination,
  Divider,
  Modal,
  Empty,
  Alert
} from 'antd';
import { 
  SearchOutlined, 
  ArrowLeftOutlined,
  EyeOutlined, 
  DeleteOutlined, 
  DownloadOutlined, 
  MoreOutlined,
  ReloadOutlined,
  PlusOutlined,
  PrinterOutlined,
  BarChartOutlined,
  TableOutlined,
  UpOutlined,
  DownOutlined,
  FilterOutlined,
  LockOutlined,
  CopyOutlined,
  EditOutlined,
  SyncOutlined,
  CheckCircleOutlined,
  FileExcelOutlined,
  QrcodeOutlined
} from '@ant-design/icons';

import { motion } from 'motion/react';
import { useSearchParams, useParams, useNavigate, Navigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import dayjs from 'dayjs';

import PageContainer from '../components/PageContainer';
import { errorPath } from './error/ErrorPages';
import { SmartTable } from '../components/SmartTable';
import { getFunctionTitleByCode } from '../utils/accessControlPresets';
import { useFunctionAccessSet } from '../components/FunctionGate';
import { accessControlService } from '../services/accessControlService';
import {
    SALES_ORDERS_STATS, SALES_ORDERS_STATS_TOTAL, SALES_ORDERS_STATS_SAP,
    SALES_ORDERS_STATS_PRODUCTS, SALES_ORDERS_STATS_DISCOUNTS,
    SALES_ORDERS_SEARCH_PANEL, SALES_ORDERS_SEARCH_RESET, SALES_ORDERS_SEARCH_ADVANCED,
    SALES_ORDERS_SEARCH_SUBMIT,
    SALES_ORDERS_LIST, SALES_ORDERS_LIST_TAB_UPLOAD, SALES_ORDERS_DETAIL,
    SALES_ORDERS_TABLE_VIEW, SALES_ORDERS_TABLE_DELETE, SALES_ORDERS_TABLE_EXPORT,
    SALES_ORDERS_TABLE_PRINT, SALES_ORDERS_TABLE_SYNC_SAP, SALES_ORDERS_TABLE_SYNC_BILL,
    SALES_ORDERS_TABLE_COPY, SALES_ORDERS_TABLE_DOWNLOAD_VAT, SALES_ORDERS_TABLE_EXPORT_VAT,
    SALES_ORDERS_DETAIL_PRINT,
} from '../constants/accessControl';
import { OrderSearchPayloadRequest, OrderSearchPayloadDto } from '../dtos/OrderDto';
import { orderService } from '../services/orderService';
import { API_CONFIG } from '../api/config';

// Import Modular Components & Types
import { DataType, OrderStats } from '../components/orders/orderTypes';
import { initialDataSource, getOrderDetailFull, mapBackendOrderToDataType, OrderMapper, sampleBackendJsonbOrder, formatOrderRowToText, parseDiscountCodesToLines, parsePaymentDetails, cleanSiteCode } from '../components/orders/orderHelpers';
import { StatusIndicator } from '../components/orders/StatusIndicator';
import { OrderStatsOverview } from '../components/orders/OrderStatsOverview';
import { OrderMobileCard } from '../components/orders/OrderMobileCard';
import { OrderFilterBar } from '../components/orders/OrderFilterBar';
import { useOrderColumns } from '../components/orders/useOrderColumns';
import { message } from '../services/toastMessage';
import { DataSectionSkeleton } from '../components/DataSectionSkeleton';
import { useDelayedLoading } from '../hooks/useDelayedLoading';

const POSOrder = React.lazy(() => import('../components/POSOrder'));
const PrintInvoiceModal = React.lazy(() => import('../components/PrintInvoiceModal'));
const PdfPreviewModal = React.lazy(() => import('../components/PdfPreviewModal').then(m => ({ default: m.PdfPreviewModal })));
const OrderDetailView = React.lazy(() =>
  import('../components/orders/OrderDetailView').then(({ OrderDetailView: component }) => ({ default: component }))
);

const { Text } = Typography;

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

export const Orders: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { modal } = App.useApp();

  const [dataSource, setDataSource] = useState<DataType[]>(initialDataSource);
  const [form] = Form.useForm();
  
  const [isSearchOpen, setIsSearchOpen] = useState(true);
  const [isStatsOpen, setIsStatsOpen] = useState(true);
  const [isTableOpen, setIsTableOpen] = useState(true);
  const [isAdvancedSearchOpen, setIsAdvancedSearchOpen] = useState(false);

  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [isCreating, setIsCreating] = useState(false);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [printOrder, setPrintOrder] = useState<DataType | null>(null);
  const [downloadingVatKey, setDownloadingVatKey] = useState<string | null>(null);

  // JSONB Import modal state
  const [isJsonbModalOpen, setIsJsonbModalOpen] = useState(false);
  const [jsonbInputText, setJsonbInputText] = useState('');
  const [isMobile, setIsMobile] = useState<boolean>(() => window.innerWidth < 768);

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 768);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const handleImportJsonb = () => {
    try {
      if (!jsonbInputText.trim()) {
        message.warning(t('ord_json_empty'));
        return;
      }
      const newMappedItems = OrderMapper.parseAndMap(jsonbInputText);
      if (newMappedItems.length === 0) {
        message.warning(t('ord_json_invalid'));
        return;
      }
      setDataSource(prev => [...newMappedItems, ...prev]);
        message.success(t('ord_json_mapped', { n: newMappedItems.length }));
      setIsJsonbModalOpen(false);
      setJsonbInputText('');
    } catch (err: any) {
        message.error(t('ord_json_syntax', { msg: err.message }));
    }
  };

  // Deep UI permission set (CARD / WIDGET / ACTION functionCodes) resolved live
  // from the session + functionTree; re-synced on access-control-update /
  // storage events via the hook. Sections/tabs/row-actions read from here.
const ordersUiAccess = useFunctionAccessSet([
     SALES_ORDERS_STATS, SALES_ORDERS_SEARCH_PANEL, SALES_ORDERS_LIST, SALES_ORDERS_DETAIL,
     SALES_ORDERS_LIST_TAB_UPLOAD,
     SALES_ORDERS_TABLE_VIEW, SALES_ORDERS_TABLE_DELETE,
     SALES_ORDERS_TABLE_DOWNLOAD_VAT, SALES_ORDERS_TABLE_COPY,
     SALES_ORDERS_TABLE_SYNC_SAP, SALES_ORDERS_TABLE_SYNC_BILL, SALES_ORDERS_TABLE_EXPORT_VAT, SALES_ORDERS_TABLE_EXPORT,
     SALES_ORDERS_TABLE_PRINT, SALES_ORDERS_DETAIL_PRINT,
     SALES_ORDERS_STATS_TOTAL, SALES_ORDERS_STATS_SAP,
     SALES_ORDERS_STATS_PRODUCTS, SALES_ORDERS_STATS_DISCOUNTS,
      SALES_ORDERS_SEARCH_RESET, SALES_ORDERS_SEARCH_ADVANCED, SALES_ORDERS_SEARCH_SUBMIT,
    ]);

  // Shortcuts đọc từ set trên (đã live-sync theo USER_PERMISSION_LIST).
  const canCreateOrder = ordersUiAccess[SALES_ORDERS_LIST_TAB_UPLOAD];
  const canCancelOrder = ordersUiAccess[SALES_ORDERS_TABLE_DELETE];
  const canPrintInvoice = ordersUiAccess[SALES_ORDERS_TABLE_PRINT];

  const routeParams = useParams<{ site?: string; receipt?: string; '*': string }>();
  const navigate = useNavigate();

  // Derived search params
  const quickSearch = searchParams.get('q') || searchParams.get('keyword') || '';
  const [quickSearchDraft, setQuickSearchDraft] = useState(quickSearch);
  useEffect(() => setQuickSearchDraft(quickSearch), [quickSearch]);
  useEffect(() => {
    if (quickSearchDraft === quickSearch) return;
    const timer = window.setTimeout(() => {
      setSearchParams(prev => {
        const next = new URLSearchParams(prev);
        if (quickSearchDraft) next.set('keyword', quickSearchDraft); else next.delete('keyword');
        next.delete('q');
        next.set('page', '1');
        return next;
      });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [quickSearchDraft, quickSearch, setSearchParams]);
  const page = parseInt(searchParams.get('page') || '1', 10);
  const pageSize = parseInt(searchParams.get('pageSize') || '10', 10);
  const normalizeStatsText = (value: unknown): string => {
    if (value === undefined || value === null) return '';
    if (Array.isArray(value)) return value.map(normalizeStatsText).filter(Boolean).join('/');
    if (typeof value === 'object') return '';
    return String(value).toUpperCase().trim();
  };

  const safeDecode = (str: string): string => {
    if (!str) return '';
    try {
      return decodeURIComponent(str).trim();
    } catch {
      return str.trim();
    }
  };

  let rawSite = safeDecode(routeParams.site || searchParams.get('site') || searchParams.get('siteCode') || '');
  let rawReceipt = safeDecode(routeParams.receipt || searchParams.get('receipt') || searchParams.get('receiptNumber') || searchParams.get('detailOrderId') || '');
  const wildcardParam = routeParams['*'] || '';

  if (wildcardParam && !rawReceipt) {
    const segments = wildcardParam.split('/').filter(Boolean);
    if (segments.length >= 1) {
      if (!rawSite) rawSite = safeDecode(segments[0]);
      else rawReceipt = safeDecode(segments[0]);
    }
    if (segments.length >= 2) {
      rawReceipt = safeDecode(segments[1]);
    }
  }

  // Handle single param in detail URL e.g. /sales/orders/detail/POS%201101/ or /sales/orders/detail/0001K7PX1120826
  if (rawSite && !rawReceipt) {
    if (rawSite.length > 8 || rawSite.includes('PX') || rawSite.startsWith('HD') || rawSite.startsWith('C26')) {
      rawReceipt = rawSite;
      rawSite = '1134';
    }
  }

  const siteParam = cleanSiteCode(rawSite);
  const receiptParam = rawReceipt ? safeDecode(rawReceipt) : '';

  // Check if URL has query parameters for search (excluding detail view only params)
  const searchParamKeys = [
    'page', 'pageSize', 'keyword', 'q', 'maSites', 'storeId', 'soCTus', 'orderId',
    'maKH', 'customerCode', 'fromDate', 'startDate', 'toDate', 'endDate', 'dienThoai',
    'phone', 'thucThuMin', 'minTotal', 'thucThuMax', 'maxTotal', 'tienTheMin', 'minCardPay',
    'tienPhieuMin', 'maHH', 'sku', 'maBC', 'barcode', 'chietKhauMin', 'minDiscount',
    'chietKhauMax', 'maxDiscount', 'loaiCK', 'discountType', 'status', 'forceRefresh',
    'paymentKeyword', 'invoiceKeyword', 'maLH', 'maVV', 'maNV', 'mst'
  ];

  const hasQueryParameters = useMemo(() => {
    return searchParamKeys.some(key => searchParams.has(key) && searchParams.get(key) !== '');
  }, [searchParams]);
  // Signature CHỈ từ params dữ liệu trong allowlist — param lạ không bao giờ lọt vào API
  const dataSearchSignature = useMemo(() => {
    const p = new URLSearchParams();
    searchParamKeys.forEach(k => {
      const v = searchParams.get(k);
      if (v !== null && v !== '') p.set(k, v);
    });
    return p.toString();
  }, [searchParams]);

  // Lọc param lạ khỏi URL ngay khi vào trang (VD: ?tab=3&abc=h) — chỉ giữ key nghiệp vụ
  // (tìm kiếm + xem chi tiết), còn lại xóa bằng replace để URL sạch, không rác history.
  useEffect(() => {
    const allowed = new Set([...searchParamKeys, 'site', 'siteCode', 'receipt', 'receiptNumber', 'detailOrderId']);
    const next = new URLSearchParams(searchParams);
    let changed = false;
    Array.from(next.keys()).forEach(k => {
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
  // Đã từng search xong 1 lần → các lần sau giữ bảng cũ + spinner, không blank skeleton
  const [hasSearched, setHasSearched] = useState<boolean>(false);
  const [postSearchResults, setPostSearchResults] = useState<DataType[]>([]);
  const [postTotalCount, setPostTotalCount] = useState<number>(0);
  const [postPayloadUsed, setPostPayloadUsed] = useState<OrderSearchPayloadDto | null>(null);
  const [postSearchSignatureUsed, setPostSearchSignatureUsed] = useState<string>('');

  // Custom flexible Page Size input state
  const [customPageSizeInput, setCustomPageSizeInput] = useState<number | null>(pageSize);

  useEffect(() => {
    setCustomPageSizeInput(pageSize);
  }, [pageSize]);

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

  // URL State Synchronization: URL is Single Source of Truth
  useEffect(() => {
    if (siteParam && receiptParam) {
      // Viewing detail page - skip summary search API call
      return;
    }

    if (!hasQueryParameters) {
      // 1. Initial access without query params: DO NOT call API, clear table and reset form
      if (ordersUiAccess[SALES_ORDERS_SEARCH_PANEL]) form.resetFields();
      setPostSearchResults([]);
      setPostTotalCount(0);
      setPostPayloadUsed(null);
      setPostSearchSignatureUsed('');
      return;
    }

    // 2. Has query parameters in URL: Sync URL -> Form -> Execute POST API
    const curPage = parseInt(searchParams.get('page') || '1', 10);
    const curPageSize = parseInt(searchParams.get('pageSize') || '10', 10);

    const maSites = searchParams.get('maSites') 
      ? searchParams.get('maSites')!.split(',').map(s => s.trim()).filter(Boolean)
      : (searchParams.get('storeId') ? [searchParams.get('storeId')!] : undefined);

    const soCTus = searchParams.get('soCTus')
      ? searchParams.get('soCTus')!.split(',').map(s => s.trim()).filter(Boolean)
      : (searchParams.get('orderId') ? [searchParams.get('orderId')!] : undefined);

    const maKH = searchParams.get('maKH') || searchParams.get('customerCode') || undefined;
    const keyword = searchParams.get('keyword') || searchParams.get('q') || undefined;
    const dienThoai = searchParams.get('dienThoai') || searchParams.get('phone') || undefined;
    const maHH = searchParams.get('maHH') || searchParams.get('sku') || undefined;
    const maBC = searchParams.get('maBC') || searchParams.get('barcode') || undefined;
    const loaiCK = searchParams.get('loaiCK') || searchParams.get('discountType') || undefined;

    const fromDate = searchParams.get('fromDate') || searchParams.get('startDate') || undefined;
    const toDate = searchParams.get('toDate') || searchParams.get('endDate') || undefined;
    const dateRange = (fromDate && toDate) ? [dayjs(fromDate), dayjs(toDate)] : undefined;

    const thucThuMin = searchParams.get('thucThuMin') !== null && searchParams.get('thucThuMin') !== '' ? Number(searchParams.get('thucThuMin')) : undefined;
    const thucThuMax = searchParams.get('thucThuMax') !== null && searchParams.get('thucThuMax') !== '' ? Number(searchParams.get('thucThuMax')) : undefined;
    const tienTheMin = searchParams.get('tienTheMin') !== null && searchParams.get('tienTheMin') !== '' ? Number(searchParams.get('tienTheMin')) : undefined;
    const tienPhieuMin = searchParams.get('tienPhieuMin') !== null && searchParams.get('tienPhieuMin') !== '' ? Number(searchParams.get('tienPhieuMin')) : undefined;
    const chietKhauMin = searchParams.get('chietKhauMin') !== null && searchParams.get('chietKhauMin') !== '' ? Number(searchParams.get('chietKhauMin')) : undefined;
    const chietKhauMax = searchParams.get('chietKhauMax') !== null && searchParams.get('chietKhauMax') !== '' ? Number(searchParams.get('chietKhauMax')) : undefined;
    const paymentKeyword = searchParams.get('paymentKeyword')
      ? searchParams.get('paymentKeyword')!.split(',').map(s => s.trim()).filter(Boolean)
      : undefined;
    const invoiceKeyword = searchParams.get('invoiceKeyword')
      ? searchParams.get('invoiceKeyword')!.split(',').map(s => s.trim()).filter(Boolean)
      : undefined;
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
      mst
    };

    if (ordersUiAccess[SALES_ORDERS_SEARCH_PANEL]) form.setFieldsValue(formValues);

    // Auto expand advanced filter panel if advanced fields are present
    if (dienThoai || maHH || maBC || loaiCK || thucThuMin !== undefined || thucThuMax !== undefined || tienTheMin !== undefined || tienPhieuMin !== undefined || chietKhauMin !== undefined || chietKhauMax !== undefined || paymentKeyword || invoiceKeyword || maLH || maVV || maNV || mst) {
      setIsAdvancedSearchOpen(true);
    }

    // Build POST payload DTO request cleanly
    const payloadReq = new OrderSearchPayloadRequest({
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
      forceRefresh: searchParams.get('forceRefresh') === 'true' ? true : undefined
    });

    let isMounted = true;
    const requestSignature = dataSearchSignature;
    setSelectedRowKeys([]);
    setIsLoading(true);

    orderService.searchOrdersPost(payloadReq)
      .then(res => {
        if (isMounted) {
          setPostSearchResults(res.items);
          setPostTotalCount(res.total);
          setPostPayloadUsed(res.payload);
          setPostSearchSignatureUsed(requestSignature);
          setHasSearched(true);
          setIsLoading(false);
        }
      })
      .catch(err => {
        console.warn('POST searchReceipts API catch:', err);
        if (isMounted) {
          message.warning(`${err instanceof Error ? err.message : t('ord_error_fallback')}`);
          setPostSearchResults([]);
          setPostTotalCount(0);
          setPostSearchSignatureUsed('');
          setHasSearched(true);
          setIsLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [dataSearchSignature]);

  // Detail View API State & Fetching
  const [detailOrder, setDetailOrder] = useState<DataType | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState<boolean>(false);
  const showDetailLoadingSkeleton = useDelayedLoading(isLoadingDetail, 400);
  const [detailLoadingStatus, setDetailLoadingStatus] = useState<string>(t('ord_detail_status_init'));
  const [detailElapsedSeconds, setDetailElapsedSeconds] = useState<number>(0);

  const forceRefreshParam = searchParams.get('forceRefresh') ?? 'true';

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

    orderService.getReceiptDetail(siteParam, receiptParam, forceRefresh)
      .then(res => {
        if (isMounted) {
          setDetailOrder(res);
          setIsLoadingDetail(false);
          message.destroy('detail-loading-msg');
        }
      })
      .catch(err => {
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
  }, [siteParam, receiptParam, forceRefreshParam]);

  const handleOpenDetail = (record: DataType) => {
    const site = cleanSiteCode(record.storeId || (record as any).siteCode);
    const receipt = record.id || (record as any).receiptNumber || '';
    navigate(`/sales/orders/detail/${encodeURIComponent(site)}/${encodeURIComponent(receipt)}?forceRefresh=false`);
  };

  const handleCloseDetail = () => {
    if (window.history.length > 2) {
      navigate(-1);
    } else {
      navigate('/sales/orders');
    }
  };

  const handleSearch = (values?: any) => {
    setIsTableOpen(true);
    setIsSearchOpen(true);
    const rawForm = values || form.getFieldsValue();

    const params: Record<string, string> = {
      page: '1',
      pageSize: (searchParams.get('pageSize') || '10')
    };

    const isValValid = (v: any) => v !== undefined && v !== null && String(v).trim() !== '';

    if (rawForm.keyword && rawForm.keyword.trim() !== '') params.keyword = rawForm.keyword.trim();
    if (rawForm.maSites && (Array.isArray(rawForm.maSites) ? rawForm.maSites.length > 0 : String(rawForm.maSites).trim() !== '')) {
      params.maSites = Array.isArray(rawForm.maSites) ? rawForm.maSites.join(',') : rawForm.maSites;
    }
    if (rawForm.soCTus && (Array.isArray(rawForm.soCTus) ? rawForm.soCTus.length > 0 : String(rawForm.soCTus).trim() !== '')) {
      params.soCTus = Array.isArray(rawForm.soCTus) ? rawForm.soCTus.join(',') : rawForm.soCTus;
    }
    if (rawForm.maKH && rawForm.maKH.trim() !== '') params.maKH = rawForm.maKH.trim();
    if (rawForm.dateRange && rawForm.dateRange.length === 2 && rawForm.dateRange[0] && rawForm.dateRange[1]) {
      params.fromDate = rawForm.dateRange[0].format('YYYY-MM-DD');
      params.toDate = rawForm.dateRange[1].format('YYYY-MM-DD');
    }
    if (rawForm.dienThoai && rawForm.dienThoai.trim() !== '') params.dienThoai = rawForm.dienThoai.trim();
    if (rawForm.maHH && (Array.isArray(rawForm.maHH) ? rawForm.maHH.length > 0 : String(rawForm.maHH).trim() !== '')) {
      params.maHH = Array.isArray(rawForm.maHH) ? rawForm.maHH.join(',') : rawForm.maHH.trim();
    }
    if (rawForm.maBC && (Array.isArray(rawForm.maBC) ? rawForm.maBC.length > 0 : String(rawForm.maBC).trim() !== '')) {
      params.maBC = Array.isArray(rawForm.maBC) ? rawForm.maBC.join(',') : rawForm.maBC.trim();
    }
    if (rawForm.loaiCK && rawForm.loaiCK.trim() !== '') params.loaiCK = rawForm.loaiCK;

    if (isValValid(rawForm.thucThuMin)) params.thucThuMin = rawForm.thucThuMin.toString();
    if (isValValid(rawForm.thucThuMax)) params.thucThuMax = rawForm.thucThuMax.toString();
    if (isValValid(rawForm.tienTheMin)) params.tienTheMin = rawForm.tienTheMin.toString();
    if (isValValid(rawForm.tienPhieuMin)) params.tienPhieuMin = rawForm.tienPhieuMin.toString();
    if (isValValid(rawForm.chietKhauMin)) params.chietKhauMin = rawForm.chietKhauMin.toString();
    if (isValValid(rawForm.chietKhauMax)) params.chietKhauMax = rawForm.chietKhauMax.toString();
    if (rawForm.paymentKeyword && (Array.isArray(rawForm.paymentKeyword) ? rawForm.paymentKeyword.length > 0 : String(rawForm.paymentKeyword).trim() !== '')) {
      params.paymentKeyword = Array.isArray(rawForm.paymentKeyword)
        ? rawForm.paymentKeyword.filter(Boolean).join(',')
        : rawForm.paymentKeyword.trim();
    }
    if (rawForm.invoiceKeyword && (Array.isArray(rawForm.invoiceKeyword) ? rawForm.invoiceKeyword.length > 0 : String(rawForm.invoiceKeyword).trim() !== '')) {
      params.invoiceKeyword = Array.isArray(rawForm.invoiceKeyword)
        ? rawForm.invoiceKeyword.filter(Boolean).join(',')
        : rawForm.invoiceKeyword.trim();
    }
    // Select tags đơn (maxCount=1): value là mảng 1 phần tử, bóc ra rồi mới gửi
    const singleValue = (v: any) => (Array.isArray(v) ? v[0] : v);
    const maLHValue = singleValue(rawForm.maLH);
    const maVVValue = singleValue(rawForm.maVV);
    const maNVValue = singleValue(rawForm.maNV);
    if (maLHValue && String(maLHValue).trim() !== '') params.maLH = String(maLHValue).trim();
    if (maVVValue && String(maVVValue).trim() !== '') params.maVV = String(maVVValue).trim();
    if (maNVValue && String(maNVValue).trim() !== '') params.maNV = String(maNVValue).trim();
    if (rawForm.mst && rawForm.mst.trim() !== '') params.mst = rawForm.mst.trim();

    setSearchParams(params);
  };

  const handleRefresh = () => {
    setSearchParams((prev) => {
      const params = new URLSearchParams(prev);

      if (![...params].length) {
        params.set('page', '1');
        params.set('pageSize', '10');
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

  const handleQuickLoadDefault = () => {
    setSearchParams({ page: '1', pageSize: '10' });
  };

  // VAT Preview Modal State
  const [vatPreviewBlob, setVatPreviewBlob] = useState<Blob | null>(null);
  const [vatPreviewFileName, setVatPreviewFileName] = useState<string>('');
  const [isVatPreviewOpen, setIsVatPreviewOpen] = useState<boolean>(false);

  const handlePreviewVat = useCallback((record: DataType) => {
    if (!record.invoiceNo || record.invoiceNo === 'Chưa xuất') {
      message.warning(t('otm_no_vat_invoice'));
      return;
    }
    setDownloadingVatKey(record.key);
    orderService.downLoadVAT(String(record.storeId), String(record.id))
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
  }, [t]);

  // Table columns definition (16 Columns according to requirements)
  const columns = useMemo(() => useOrderColumns({
    page,
    pageSize,
    ordersUiAccess,
    canPrintInvoice,
    canCancelOrder,
    downloadingVatKey,
    setDownloadingVatKey,
    setPrintOrder,
    setIsPrintModalOpen,
    setDataSource,
    handleOpenDetail,
    modal,
    i18n,
    onPreviewVat: handlePreviewVat,
  }), [
    page,
    pageSize,
    ordersUiAccess,
    canPrintInvoice,
    canCancelOrder,
    downloadingVatKey,
    setDownloadingVatKey,
    setPrintOrder,
    setIsPrintModalOpen,
    setDataSource,
    handleOpenDetail,
    modal,
    i18n,
    handlePreviewVat,
  ]);

  // Table Statistics calculation (derived strictly from current page table data)
  const tableStats: OrderStats = useMemo(() => {
    const statsData = (hasQueryParameters ? postSearchResults : []).filter(Boolean);
    const totalOrders = statsData.length;

    // 1. Total orders with invoice
    const totalWithInvoice = statsData.filter(curr => 
      curr && curr.invoiceNo && curr.invoiceNo !== 'Chưa xuất' && curr.invoiceNo.trim() !== ''
    ).length;
    const invoiceRate = totalOrders > 0 ? Math.round((totalWithInvoice / totalOrders) * 100) : 0;

    // 2. Payment Methods Breakdown (Voucher, Tiền mặt, QR, ATM/CK)
    // Only counted if transactionStatus = SUCCESS
    let totalCashOrders = 0;
    let totalAtmCkOrders = 0;
    let totalQrOrders = 0;
    let totalVoucherOrders = 0;

    statsData.forEach(curr => {
      if (!curr) return;
      const pay = parsePaymentDetails(curr);
      const pm = normalizeStatsText(pay.paymentMethod || (curr as any).paymentMethod || (curr.rawJsonb?.paymentMethod) || (curr.rawJsonb?.payment?.paymentMethod));
      const st = normalizeStatsText(pay.transactionStatus || (curr as any).transactionStatus || (curr as any).paymentStatus || (curr.rawJsonb?.transactionStatus) || (curr.rawJsonb?.payment?.transactionStatus));

      // Check transactionStatus = SUCCESS
      const isSuccess = st === 'SUCCESS' || st.includes('SUCCESS') || (!st && curr.status !== 'cancelled');
      if (!isSuccess) return;

      const pmParts = pm.split('/').map((p: string) => p.trim());

      for (const part of pmParts) {
        if (part === 'TM') {
          totalCashOrders++;
        } else if (part === 'VOUCHER') {
          totalVoucherOrders++;
        } else if (part === 'CK' || part === 'ATM') {
          totalAtmCkOrders++;
        } else if (
          part.includes('QR') || part.includes('ZALOPAY') || part.includes('VNPAY') ||
          (curr.qrTransactionId && curr.qrTransactionId !== 'N/A')
        ) {
          totalQrOrders++;
        } else {
          totalCashOrders++; // fallback
        }
      }
    });

    const qrRate = totalOrders > 0 ? Math.round((totalQrOrders / totalOrders) * 100) : 0;
    const cashRate = totalOrders > 0 ? Math.round((totalCashOrders / totalOrders) * 100) : 0;
    const atmCkRate = totalOrders > 0 ? Math.round((totalAtmCkOrders / totalOrders) * 100) : 0;
    const voucherRate = totalOrders > 0 ? Math.round((totalVoucherOrders / totalOrders) * 100) : 0;

    // 3. Total Amount & Average Order Value
    const totalAmount = statsData.reduce((acc, curr) => acc + (curr?.total || 0), 0);
    const avgOrderValue = totalOrders > 0 ? Math.round(totalAmount / totalOrders) : 0;

    // 4. Total Quantity
    const totalQuantity = statsData.reduce((acc, curr) => acc + (curr?.quantity || 0), 0);

    // 5. Total Discounts & Discounted Orders count (Exact match with "Chiết khấu" table column)
    const totalDiscounts = statsData.reduce((acc, curr) => {
      if (!curr) return acc;
      const val = curr.totalDiscount !== undefined && curr.totalDiscount !== null
        ? curr.totalDiscount
        : (curr.lineDiscount ?? curr.discount ?? 0);
      return acc + (typeof val === 'number' && !isNaN(val) ? val : 0);
    }, 0);

    const discountedOrdersCount = statsData.filter(curr => {
      if (!curr) return false;
      const val = curr.totalDiscount !== undefined && curr.totalDiscount !== null
        ? curr.totalDiscount
        : (curr.lineDiscount ?? curr.discount ?? 0);
      return val > 0 || (curr.discountsList && curr.discountsList.length > 0) || (curr.promotion && curr.promotion !== 'Không');
    }).length;

    // 6. SAP Sync Status
    const syncedCount = statsData.filter(curr => curr && (curr.sapStatus === 'sync' || curr.sapStatus === 1 || curr.sapStatus === true)).length;
    const syncRate = totalOrders > 0 ? Math.round((syncedCount / totalOrders) * 100) : 0;
    const pendingSapCount = statsData.filter(curr => curr && (curr.sapStatus !== 'sync' && curr.sapStatus !== 1 && curr.sapStatus !== true)).length;
    const pendingSapRate = totalOrders > 0 ? Math.round((pendingSapCount / totalOrders) * 100) : 0;

    return {
      totalOrders,
      totalWithInvoice,
      invoiceRate,
      totalQrOrders,
      qrRate,
      totalCashOrders,
      cashRate,
      totalAtmCkOrders,
      atmCkRate,
      totalVoucherOrders,
      voucherRate,
      totalAmount,
      avgOrderValue,
      totalQuantity,
      totalDiscounts,
      discountedOrdersCount,
      syncedCount,
      pendingSapCount,
      pendingSapRate,
      syncRate,
    };
  }, [hasQueryParameters, postSearchResults, postTotalCount]);

  const isLargeResultSet = postSearchResults.length > 50;
  const useVirtualTable = isLargeResultSet && !isMobile;
  const tableScrollX = 2600;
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
  const tableDataSource = postSearchSignatureUsed === dataSearchSignature
    ? postSearchResults
    : [];

  const orderIdOptions = useMemo(() => {
    return Array.from(new Set((dataSource || []).filter(Boolean).map(d => d?.id).filter(Boolean))).map(id => ({ value: id, label: id }));
  }, [dataSource]);

  const tableContent = (
    <div className="bg-white space-y-4">
      {/* Action Bar & Quick Controls */}
      <div className="flex flex-wrap justify-end items-center gap-3 pb-2 border-b border-slate-100">
        <Space size={8} wrap>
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
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setIsCreating(true)} className="hover:border-slate-400 whitespace-nowrap">
              {t('add_new')}
            </Button>
          )}
        </Space>
      </div>

      {/* Search API results display table.
          Lần đầu chưa có data → skeleton; đã có data → giữ bảng + spinner table. */}
      <div className="space-y-3">
        {isLoading && !hasSearched ? (
          <DataSectionSkeleton rows={Math.min(tableTargetRows, 10)} titleKey="orders_loading_title" />
        ) : (
        <div className="overflow-hidden border border-slate-200/80 rounded-xl bg-white">
          <SmartTable
            loading={isLoading}
            rowSelection={{
              selectedRowKeys,
              onChange: setSelectedRowKeys,
              columnWidth: 48,
              fixed: true,
            }}
            selectedRowKeys={selectedRowKeys}
            rowDraggable={false}
            rowKey="key"
            columns={columns as any}
            dataSource={tableDataSource}
            scroll={{ x: tableScrollX, y: tableScrollY }}
            sticky
            tableLayout="fixed"
            virtual={useVirtualTable}
            responsiveExpanded={isMobile}
            pagination={{
              placement: isMobile ? ['bottomCenter'] : ['bottomEnd'],
              current: page,
              pageSize: pageSize,
              total: postTotalCount,
              showSizeChanger: !isMobile,
              showQuickJumper: !isMobile,
              pageSizeOptions: Array.from(new Set(['25', '50', '75', '100', pageSize.toString()])).sort((a, b) => Number(a) - Number(b)),
              showTotal: (total, range) => (
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 text-slate-600 text-xs py-1 max-w-full">
                  <span className="whitespace-nowrap">{t('ord_showing')} <b className="text-slate-800">{range[0]}-{range[1]}</b> / <b className="text-slate-800">{total}</b> {t('ord_range_orders')}</span>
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
  );

  // If order details selected, render OrderDetailView with real API state.
  // Thiếu quyền xem chi tiết -> 403 (đổi URL, giữ returnUrl).
  if (siteParam && receiptParam) {
    if (!ordersUiAccess[SALES_ORDERS_DETAIL]) {
      return <Navigate to={errorPath(403)} replace />;
    }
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
                    <span className="text-base sm:text-lg font-extrabold text-slate-800 break-all">{t('ord_detail_title', { site: siteParam, receipt: receiptParam })}</span>
          </div>
        }
        noCard={true}
      >
        {isLoadingDetail ? (
          showDetailLoadingSkeleton ? (
            <div className="my-4 mx-auto max-w-3xl space-y-4">
              <DataSectionSkeleton rows={5} titleKey="order_detail_loading_title" />
              <div className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700 shadow-sm">
                <div className="font-semibold text-slate-800">{t('ord_loading_detail', { receipt: receiptParam })}</div>
                <div className="mt-1 text-slate-600">{detailLoadingStatus}</div>
                <div className="mt-3 inline-flex items-center gap-2 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-mono text-slate-700">
                  <span className="h-2 w-2 rounded-full bg-blue-500 animate-pulse"></span>
                  <span>{t('ord_elapsed', { elapsed: detailElapsedSeconds, limit: Math.round((API_CONFIG.timeout || 30000) / 1000) })}</span>
                </div>

                {detailElapsedSeconds >= 5 && (
                  <Alert
                    type={detailElapsedSeconds >= 10 ? "warning" : "info"}
                    showIcon
                    message={
                      detailElapsedSeconds >= 10
                        ? t('ord_slow_a')
                        : t('ord_slow_b')
                    }
                    className="mt-3 text-xs"
                  />
                )}
              </div>
            </div>
          ) : null
        ) : detailOrder ? (
          <>
            <OrderDetailView 
              order={detailOrder} 
              onPrint={(ord) => {
                setPrintOrder(ord);
                setIsPrintModalOpen(true);
              }} 
            />

            <PrintInvoiceModal 
              open={isPrintModalOpen} 
              onClose={() => setIsPrintModalOpen(false)} 
              order={printOrder} 
              detail={printOrder ? getOrderDetailFull(printOrder) : null} 
            />
          </>
        ) : (
          <div className="p-12 text-center bg-white rounded-xl shadow-sm border border-slate-200 my-4 flex flex-col items-center justify-center gap-4">
            <Empty description={t('ord_empty_detail', { receipt: receiptParam })} />
            <Button type="primary" onClick={handleCloseDetail}>
              {t('ord_back')}
            </Button>
          </div>
        )}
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
        onComplete={(newOrder) => {
          setDataSource(prev => [newOrder, ...prev]);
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
    <PageContainer
      noCard={true}
    >
      <div className="space-y-4 sm:space-y-6">
        {/* 1. Collapsible Stats Section (Topmost) — gate CARD SALES_ORDERS_STATS */}
        {ordersUiAccess[SALES_ORDERS_STATS] && (
        <CollapsibleSection
          title={getFunctionTitleByCode(SALES_ORDERS_STATS, t('statistics'), i18n.language)}
          icon={<BarChartOutlined />}
          isOpen={isStatsOpen}
          onToggle={() => setIsStatsOpen(!isStatsOpen)}
        >
          <OrderStatsOverview
            stats={tableStats}
            hiddenCards={[
              SALES_ORDERS_STATS_TOTAL, SALES_ORDERS_STATS_SAP,
              SALES_ORDERS_STATS_PRODUCTS, SALES_ORDERS_STATS_DISCOUNTS,
            ].filter(code => !ordersUiAccess[code])}
          />
        </CollapsibleSection>
        )}

        {/* 2. Collapsible Search Section — gate CARD SALES_ORDERS_SEARCH_PANEL */}
        {ordersUiAccess[SALES_ORDERS_SEARCH_PANEL] && (
        <CollapsibleSection
          title={getFunctionTitleByCode(SALES_ORDERS_SEARCH_PANEL, t('search'), i18n.language)}
          icon={<SearchOutlined />}
          isOpen={isSearchOpen}
          keepMounted
          onToggle={() => setIsSearchOpen(!isSearchOpen)}
        >
          <OrderFilterBar
            form={form}
            quickSearch={quickSearch}
            isExpanded={isAdvancedSearchOpen}
            onToggleExpand={() => setIsAdvancedSearchOpen(!isAdvancedSearchOpen)}
            onSearch={handleSearch}
            onRefresh={handleRefresh}
            onReset={handleReset}
            hiddenActions={[
              SALES_ORDERS_SEARCH_RESET, SALES_ORDERS_SEARCH_ADVANCED, SALES_ORDERS_SEARCH_SUBMIT,
            ].filter(code => !ordersUiAccess[code])}
          />
        </CollapsibleSection>
        )}

        {/* 3. Danh sách đơn — gate CARD SALES_ORDERS_LIST (giữ nguyên như tab 'all' cũ) */}
        {ordersUiAccess[SALES_ORDERS_LIST] && (
        <div className="bg-white rounded-xl border border-slate-100 shadow-sm p-3.5 sm:p-5">
          <div className="pt-2 sm:pt-4 space-y-3">
            <div className="flex justify-between items-center pb-2 border-b border-slate-100">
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

      <PrintInvoiceModal 
        open={isPrintModalOpen} 
        onClose={() => setIsPrintModalOpen(false)} 
        order={printOrder} 
        detail={printOrder ? getOrderDetailFull(printOrder) : null} 
      />

      <React.Suspense fallback={null}>
        <PdfPreviewModal
          open={isVatPreviewOpen}
          blob={vatPreviewBlob}
          fileName={vatPreviewFileName}
          canDownload={!!ordersUiAccess[SALES_ORDERS_TABLE_DOWNLOAD_VAT]}
          onClose={() => {
            setIsVatPreviewOpen(false);
            setVatPreviewBlob(null);
          }}
          onDownload={() => {
            if (!ordersUiAccess[SALES_ORDERS_TABLE_DOWNLOAD_VAT]) {
              message.error(t('otm_no_perm'));
              return;
            }
            if (!vatPreviewBlob) return;
            const url = window.URL.createObjectURL(vatPreviewBlob);
            const link = document.createElement('a');
            link.href = url;
            link.download = vatPreviewFileName;
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.URL.revokeObjectURL(url);
          }}
        />
      </React.Suspense>
    </PageContainer>
  );
};

export default Orders;
