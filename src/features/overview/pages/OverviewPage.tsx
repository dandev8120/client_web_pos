import { renderBranchOption } from '@/features/catalogs/components/CatalogOptionContent';
import { message } from '@/components/feedback/toastMessage';
import { OverviewSkeleton } from '@/components/feedback/skeletons/OverviewSkeleton';
import { SmartTable, type SmartTableColumn } from '@/components/tables/SmartTable';
import { errorPath } from '@/utils/errorRoutes';
import { useFunctionAccessSet } from '@/features/access-control/components/FunctionGate';
import { OVERVIEW_FILTER, OVERVIEW_VIEW } from '@/constants/functionCodes';
import {
  TENANT_BRANCHES_STORAGE_KEY,
  TENANT_BRANCHES_UPDATED_EVENT,
  siteService,
  type TenantBranch,
} from '@/services/siteService';
import { fetchOverviewData } from '@/services/overviewService';
import type {
  DailyStoreOverviewResponse,
  EmployeeRankingItemResponse,
  HighestValueReceiptResponse,
  OverviewData,
  OverviewRequestDto,
  ProductRankingItemResponse,
  ReceiptDetailLineResponse,
} from '@/types/overviewContracts';
import { CalendarOutlined, ReloadOutlined, SearchOutlined, ShopOutlined } from '@ant-design/icons';
import {
  Award,
  CheckCircle2,
  Eye,
  FileText,
  Package,
  Receipt,
  ShoppingBag,
  Store,
  UserCheck,
} from 'lucide-react';
import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import Highcharts from 'highcharts/es-modules/masters/highcharts.src.js';
import { HighchartsReact } from 'highcharts-react-official';
import { motion, useReducedMotion } from 'motion/react';
import {
  Avatar,
  Button,
  Card,
  Col,
  DatePicker,
  Drawer,
  Empty,
  Form,
  Grid,
  Row,
  Segmented,
  Select,
  Tag,
  Typography,
  theme,
} from 'antd';
import React, { useEffect, useMemo, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import PageContainer from '@/components/common/PageContainer';

const { Text } = Typography;

const PALETTE = {
  indigo: '#5b4ce6',
  violet: '#7c3aed',
  blue: '#2563eb',
  emerald: '#10b981',
  amber: '#f59e0b',
  rose: '#e11d48',
  cyan: '#0891b2',
  slate: '#64748b',
} as const;

const CHART_COLORS = [
  '#5b4ce6',
  '#10b981',
  '#e11d48',
  '#f59e0b',
  '#2563eb',
  '#7c3aed',
  '#0891b2',
  '#db2777',
  '#65a30d',
  '#ea580c',
  '#0d9488',
  '#9333ea',
];

interface OverviewFilters {
  maSites?: string[];
  dateRange?: [Dayjs | null, Dayjs | null] | null;
}

type HeroMetricGroup = 'money' | 'volume';
type StoreMetric = 'revenue' | 'quantity' | 'discount' | 'receipts';
type ProductMetric = 'quantity' | 'amount' | 'receipts' | 'discount';
type EmployeeTab = 'revenue' | 'invoices' | 'highest';
type SummaryDonutTab = 'receipts' | 'payment';

interface LineSeriesItem {
  name: string;
  color: string;
  data: number[];
}

interface DonutSliceItem {
  name: string;
  value: number;
  color: string;
}

type ProductTableRow = ProductRankingItemResponse & { key: string; rank: number };
type EmployeeTableRow = EmployeeRankingItemResponse & { key: string; rank: number };
type DailyStoreTableRow = DailyStoreOverviewResponse & { key: string };
type ReceiptLineTableRow = ReceiptDetailLineResponse & { key: string; rowIndex: number };

const formatNumber = (value: number) => value.toLocaleString('vi-VN');
const formatCurrency = (value: number) => `${formatNumber(value)} ₫`;
const getStoreCode = (row: DailyStoreOverviewResponse) => row.storeCode ?? row.siteNo ?? null;

function formatStoreReceiptPair(siteNo?: string | null, receiptNo?: string | null): string {
  const parts = [siteNo ? `[${siteNo}]` : '', receiptNo ? `[${receiptNo}]` : ''].filter(Boolean);
  return parts.length > 0 ? parts.join('') : '—';
}

function formatProductCodePair(productCode?: string | null, barcode?: string | null): string {
  const parts = [productCode ? `[${productCode}]` : '', barcode ? `[${barcode}]` : ''].filter(Boolean);
  return parts.length > 0 ? parts.join('') : '—';
}

function formatEmployeePair(employeeCode?: string | null, employeeName?: string | null): string {
  return `${employeeCode ? `[${employeeCode}] ` : ''}${employeeName || '—'}`;
}

function BracketCodes({ codes }: Readonly<{ codes: Array<string | null | undefined> }>) {
  const valid = codes.filter((c): c is string => Boolean(c && c.trim()));
  if (valid.length === 0) return <Text type="secondary">—</Text>;
  return (
    <span className="select-text font-mono text-[11px] text-indigo-600 dark:text-indigo-400">
      {valid.map((code, idx) => (
        <span key={`${code}-${idx}`}>
          <span className="select-none opacity-65">[</span>
          <span className="select-text">{code}</span>
          <span className="select-none opacity-65">]</span>
        </span>
      ))}
    </span>
  );
}

function escapeHtml(value: string): string {
  const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return value.replace(/[&<>"']/g, (ch) => entities[ch]);
}

function getInitials(label: string): string {
  const words = label.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
}

function createOverviewQuery(
  fromDate: string | null,
  toDate: string | null,
  storeIds: string[],
  submitted: boolean,
): OverviewRequestDto | null {
  if (!submitted) return null;
  const query: OverviewRequestDto = {};
  if (storeIds.length > 0) query.maSite = storeIds;
  if (fromDate) {
    const from = dayjs(fromDate);
    if (!from.isValid()) return null;
    query.fromDate = from.startOf('day').toISOString();
  }
  if (toDate) {
    const to = dayjs(toDate);
    if (!to.isValid()) return null;
    query.toDate = to.endOf('day').toISOString();
  }
  if (fromDate && toDate && dayjs(toDate).isBefore(dayjs(fromDate), 'day')) return null;
  return query;
}

function CardArtwork({ src }: Readonly<{ src: string }>) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 bg-cover bg-right-bottom bg-no-repeat opacity-80 transition-transform duration-700 group-hover:scale-[1.02] dark:opacity-15"
      style={{
        backgroundImage: `url('${src}')`,
        WebkitMaskImage: 'linear-gradient(125deg, rgba(0,0,0,0.08) 25%, rgba(0,0,0,1) 82%)',
        maskImage: 'linear-gradient(125deg, rgba(0,0,0,0.08) 25%, rgba(0,0,0,1) 82%)',
      }}
    />
  );
}

function buildLineChartOptions(params: {
  categories: string[];
  series: LineSeriesItem[];
  isCurrency: boolean;
  height?: number;
  compact?: boolean;
  rotateLabels?: boolean;
  showLegend?: boolean;
  scrollableLegend?: boolean;
  reduceMotion: boolean;
  token: ReturnType<typeof theme.useToken>['token'];
}): Highcharts.Options {
  const {
    categories,
    series,
    isCurrency,
    height = 240,
    compact = false,
    rotateLabels = false,
    showLegend = series.length > 1,
    scrollableLegend = false,
    reduceMotion,
    token,
  } = params;

  const singleSeries = series.length === 1;

  return {
    chart: {
      type: singleSeries ? 'areaspline' : 'spline',
      height,
      backgroundColor: 'transparent',
      animation: !reduceMotion,
      spacing: compact ? [4, 2, 2, 2] : [10, 8, 4, 2],
      style: { fontFamily: 'Inter, ui-sans-serif, system-ui' },
    },
    title: { text: undefined },
    xAxis: {
      categories,
      lineColor: compact ? 'transparent' : token.colorBorderSecondary,
      tickLength: 0,
      crosshair: { width: 1, color: token.colorBorder, dashStyle: 'Dot' },
      labels: {
        enabled: !compact,
        rotation: rotateLabels ? -20 : 0,
        style: { color: token.colorTextSecondary, fontSize: '11px' },
        formatter: function () {
          const label = String(this.value ?? '');
          return label.length > 22 ? `${label.slice(0, 20)}…` : label;
        },
      },
    },
    yAxis: {
      min: 0,
      title: { text: undefined },
      gridLineColor: token.colorBorderSecondary,
      gridLineDashStyle: 'Dot',
      labels: {
        enabled: !compact,
        style: { color: token.colorTextSecondary, fontSize: '11px' },
        formatter: function () {
          return formatNumber(Number(this.value || 0));
        },
      },
    },
    tooltip: {
      shared: series.length <= 8,
      useHTML: true,
      backgroundColor: '#111827',
      borderColor: '#1f2937',
      borderRadius: 10,
      shadow: true,
      style: { color: '#f9fafb', fontSize: '12px' },
      formatter: function () {
        if (this.points && this.points.length > 0) {
          const rows = this.points.map((p) => {
            const val = Number(p.y || 0);
            const formatted = isCurrency ? formatCurrency(val) : formatNumber(val);
            return `<div style="display:flex;justify-content:space-between;gap:14px;margin-top:3px;">
              <span><span style="color:${p.color}">●</span> ${escapeHtml(p.series.name)}</span>
              <b>${formatted}</b>
            </div>`;
          });
          return `<div style="padding:2px 4px;"><div style="font-weight:600;color:#e5e7eb;">${escapeHtml(String(this.x ?? ''))}</div>${rows.join('')}</div>`;
        }
        const val = Number(this.y || 0);
        const formatted = isCurrency ? formatCurrency(val) : formatNumber(val);
        return `<div style="padding:2px 4px;">
          <div style="font-weight:600;color:#e5e7eb;">${escapeHtml(String(this.x ?? ''))}</div>
          <div style="margin-top:3px;"><span style="color:${this.color}">●</span> ${escapeHtml(this.series.name)}: <b>${formatted}</b></div>
        </div>`;
      },
    },
    plotOptions: {
      areaspline: {
        lineWidth: compact ? 2 : 2.4,
        marker: {
          enabled: !compact && categories.length <= 18,
          radius: 3.5,
          symbol: 'circle',
          lineWidth: 1.5,
          lineColor: token.colorBgContainer,
        },
        fillColor: {
          linearGradient: { x1: 0, y1: 0, x2: 0, y2: 1 },
          stops: [
            [0, `${series[0]?.color ?? PALETTE.indigo}24`],
            [1, `${series[0]?.color ?? PALETTE.indigo}00`],
          ],
        },
      },
      spline: {
        lineWidth: 2.2,
        marker: {
          enabled: series.length <= 10 && categories.length <= 20,
          radius: 3.5,
          symbol: 'circle',
          lineWidth: 1.5,
          lineColor: token.colorBgContainer,
        },
      },
      series: { animation: { duration: reduceMotion ? 0 : 420 } },
    },
    series: series.map((s) => ({
      type: singleSeries ? 'areaspline' : 'spline',
      name: s.name,
      color: s.color,
      data: s.data,
    })),
    legend: showLegend
      ? {
          enabled: true,
          align: 'center',
          verticalAlign: 'bottom',
          ...(scrollableLegend ? { maxHeight: 82, navigation: { enabled: true } } : {}),
          itemStyle: { color: token.colorTextSecondary, fontSize: '11px', fontWeight: '500' },
        }
      : { enabled: false },
    credits: { enabled: false },
    accessibility: { enabled: false },
  };
}

function buildDonutChartOptions(params: {
  items: DonutSliceItem[];
  isCurrency: boolean;
  unitLabel: string;
  height?: number;
  reduceMotion: boolean;
  token: ReturnType<typeof theme.useToken>['token'];
}): Highcharts.Options {
  const { items, isCurrency, unitLabel, height = 225, reduceMotion, token } = params;
  return {
    chart: {
      type: 'pie',
      height,
      backgroundColor: 'transparent',
      animation: !reduceMotion,
      spacing: [8, 16, 8, 16],
      style: { fontFamily: 'Inter, ui-sans-serif, system-ui' },
    },
    title: { text: undefined },
    tooltip: {
      useHTML: true,
      backgroundColor: '#111827',
      borderColor: '#1f2937',
      borderRadius: 8,
      style: { color: '#f9fafb', fontSize: '12px' },
      formatter: function () {
        const val = isCurrency
          ? formatCurrency(Number(this.y || 0))
          : `${formatNumber(Number(this.y || 0))}${unitLabel ? ` ${unitLabel}` : ''}`;
        return `<b>${escapeHtml(String(this.name || ''))}</b><br/>${val} (${Number(this.percentage || 0).toFixed(1)}%)`;
      },
    },
    plotOptions: {
      pie: {
        center: ['50%', '50%'],
        size: '56%',
        innerSize: '58%',
        borderWidth: 2,
        borderColor: token.colorBgContainer,
        showInLegend: false,
        animation: { duration: reduceMotion ? 0 : 450 },
        states: { hover: { halo: { size: 5, opacity: 0.2 } } },
        dataLabels: {
          enabled: true,
          distance: 14,
          softConnector: true,
          connectorWidth: 1,
          style: {
            color: token.colorText,
            fontSize: '11px',
            fontWeight: '600',
            textOutline: 'none',
            width: 135,
          },
          formatter: function () {
            const rawVal = Number(this.y || 0);
            if (rawVal <= 0) return null;
            const valText = isCurrency ? formatCurrency(rawVal) : formatNumber(rawVal);
            const shortName = String(this.name || '');
            const displayName = shortName.length > 18 ? `${shortName.slice(0, 16)}…` : shortName;
            return `${displayName}: ${valText} (${Number(this.percentage || 0).toFixed(1)}%)`;
          },
        },
      },
    },
    series: [
      {
        type: 'pie',
        name: unitLabel || 'Giá trị',
        data: items.map((i) => ({ name: i.name, y: i.value, color: i.color })),
      },
    ],
    credits: { enabled: false },
    accessibility: { enabled: false },
  };
}

const OverviewPage: React.FC = () => {
  const { t } = useTranslation();
  const { token } = theme.useToken();
  const screens = Grid.useBreakpoint();
  const reduceMotion = Boolean(useReducedMotion());
  const [form] = Form.useForm<OverviewFilters>();
  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState<OverviewRequestDto | null>(null);
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [tenantBranches, setTenantBranches] = useState<TenantBranch[]>(() => siteService.getTenantBranches());
  const [siteLoading, setSiteLoading] = useState(false);

  const [heroView, setHeroView] = useState<'auto' | 'daily' | 'stores'>('auto');
  const [heroMetric, setHeroMetric] = useState<HeroMetricGroup>('money');
  const [summaryDonutTab, setSummaryDonutTab] = useState<SummaryDonutTab>('receipts');
  const [productMetric, setProductMetric] = useState<ProductMetric>('quantity');
  const [empTab, setEmpTab] = useState<EmployeeTab>('revenue');
  const [storeMetric, setStoreMetric] = useState<StoreMetric>('revenue');
  const [drawerReceipt, setDrawerReceipt] = useState<HighestValueReceiptResponse | null>(null);

  const acAccess = useFunctionAccessSet([OVERVIEW_VIEW, OVERVIEW_FILTER]);

  useEffect(() => {
    let active = true;
    const syncTenantBranches = () => {
      if (active) setTenantBranches(siteService.getTenantBranches());
    };
    const handleStorage = (event: StorageEvent) => {
      if (!event.key || event.key === TENANT_BRANCHES_STORAGE_KEY) syncTenantBranches();
    };
    window.addEventListener(TENANT_BRANCHES_UPDATED_EVENT, syncTenantBranches);
    window.addEventListener('storage', handleStorage);
    syncTenantBranches();
    if (siteService.getTenantBranches().length === 0) {
      setSiteLoading(true);
      void siteService
        .refreshTenantBranches()
        .then((branches) => {
          if (active) setTenantBranches(branches);
        })
        .catch((requestError: unknown) => {
          console.warn('OverviewPage: Không tải được danh sách cửa hàng.', requestError);
        })
        .finally(() => {
          if (active) setSiteLoading(false);
        });
    }
    return () => {
      active = false;
      window.removeEventListener(TENANT_BRANCHES_UPDATED_EVENT, syncTenantBranches);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const siteOptions = useMemo(
    () =>
      tenantBranches.map((branch) => {
        const groupCode = branch.maNhomSite || branch.nhomSite?.maNhomSite || '';
        const siteName = branch.tenSite || t('ofb_no_store_name');
        return {
          value: branch.maSite,
          label: `[${branch.maSite}] ${siteName}`,
          searchText: `${groupCode} ${branch.maSite} ${siteName} ${branch.nhomSite?.tenNhomSite || ''}`,
          branch: { ...branch, maNhomSite: groupCode, tenSite: siteName },
        };
      }),
    [t, tenantBranches],
  );

  useEffect(() => {
    const storeIds = (searchParams.get('storeId') || '')
      .split(',')
      .map((site) => site.trim())
      .filter(Boolean);
    const fromDate = searchParams.get('fromDate');
    const toDate = searchParams.get('toDate');
    const submitted = searchParams.get('searched') === '1' || Boolean(storeIds.length || fromDate || toDate);

    form.setFieldsValue({
      maSites: storeIds,
      dateRange: fromDate && toDate ? [dayjs(fromDate), dayjs(toDate)] : undefined,
    });
    setQuery(createOverviewQuery(fromDate, toDate, storeIds, submitted));
  }, [form, searchParams]);

  useEffect(() => {
    if (!query) {
      setData(null);
      setError('');
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    setError('');
    setData(null);

    void fetchOverviewData(query)
      .then((result) => {
        if (active) setData(result);
      })
      .catch((requestError: unknown) => {
        if (active) {
          const errorMessage =
            requestError instanceof Error ? requestError.message : 'Không thể tải dữ liệu tổng quan.';
          setError(errorMessage);
          message.error({ title: 'Không tải được dữ liệu tổng quan', description: errorMessage });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [query, reloadKey]);

  const handleSearch = (values: OverviewFilters) => {
    const sites = values.maSites?.map((site) => site.trim()).filter(Boolean) || [];
    const from = values.dateRange?.[0];
    const to = values.dateRange?.[1];

    const params = new URLSearchParams();
    params.set('searched', '1');
    if (sites.length > 0) params.set('storeId', sites.join(','));
    if (from?.isValid()) params.set('fromDate', from.format('YYYY-MM-DD'));
    if (to?.isValid()) params.set('toDate', to.format('YYYY-MM-DD'));
    if (searchParams.toString() === params.toString()) {
      setReloadKey((key) => key + 1);
      return;
    }
    setSearchParams(params, { replace: true });
  };

  const handleReset = () => {
    form.resetFields();
    setSearchParams({}, { replace: true });
  };

  // Daily aggregated series
  const dailySeries = useMemo(() => {
    if (!data?.dailyStoreStats.length) return [];
    const map = new Map<
      string,
      {
        dateKey: string;
        label: string;
        revenue: number;
        quantity: number;
        discount: number;
        receipts: number;
        retail: number;
        wholesale: number;
        exchange: number;
      }
    >();
    for (const row of data.dailyStoreStats) {
      const d = dayjs(row.statDate);
      const key = d.format('YYYY-MM-DD');
      const cur = map.get(key) ?? {
        dateKey: key,
        label: d.format('DD/MM/YYYY'),
        revenue: 0,
        quantity: 0,
        discount: 0,
        receipts: 0,
        retail: 0,
        wholesale: 0,
        exchange: 0,
      };
      cur.revenue += row.totalRevenue;
      cur.quantity += row.totalQuantitySold;
      cur.discount += row.totalDiscount;
      cur.receipts += row.receiptBreakdown.totalCount;
      cur.retail += row.receiptBreakdown.retailExportCount;
      cur.wholesale += row.receiptBreakdown.wholesaleExportCount;
      cur.exchange += row.receiptBreakdown.exchangeImportCount;
      map.set(key, cur);
    }
    return [...map.values()].sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  }, [data]);

  // Store aggregated series (`[siteNo] storeDisplayName`)
  const storeSeries = useMemo(() => {
    if (!data?.dailyStoreStats.length) return [];
    const map = new Map<
      string,
      {
        label: string;
        revenue: number;
        quantity: number;
        discount: number;
        receipts: number;
        retail: number;
        wholesale: number;
        exchange: number;
      }
    >();
    for (const row of data.dailyStoreStats) {
      const code = getStoreCode(row);
      const key = `${code ?? ''}::${row.storeDisplayName}`;
      const label = code ? `${row.storeDisplayName} [${code}]` : row.storeDisplayName;
      const cur = map.get(key) ?? {
        label,
        revenue: 0,
        quantity: 0,
        discount: 0,
        receipts: 0,
        retail: 0,
        wholesale: 0,
        exchange: 0,
      };
      cur.revenue += row.totalRevenue;
      cur.quantity += row.totalQuantitySold;
      cur.discount += row.totalDiscount;
      cur.receipts += row.receiptBreakdown.totalCount;
      cur.retail += row.receiptBreakdown.retailExportCount;
      cur.wholesale += row.receiptBreakdown.wholesaleExportCount;
      cur.exchange += row.receiptBreakdown.exchangeImportCount;
      map.set(key, cur);
    }
    return [...map.values()].sort((a, b) => b.revenue - a.revenue);
  }, [data]);

  // Consolidated Hero Line Chart (`summary` highlight chart)
  const resolvedHeroAxis: 'daily' | 'stores' =
    heroView === 'auto' ? (dailySeries.length > 1 ? 'daily' : 'stores') : heroView;

  const heroSource = useMemo(
    () => (resolvedHeroAxis === 'daily' ? dailySeries : storeSeries),
    [dailySeries, resolvedHeroAxis, storeSeries],
  );

  const heroLineOptions = useMemo<Highcharts.Options | null>(() => {
    if (heroSource.length === 0) return null;
    const isMoney = heroMetric === 'money';
    return buildLineChartOptions({
      categories: heroSource.map((d) => d.label),
      series: isMoney
        ? [
            { name: 'Doanh thu', color: PALETTE.indigo, data: heroSource.map((d) => d.revenue) },
            { name: 'Giảm giá', color: PALETTE.amber, data: heroSource.map((d) => d.discount) },
          ]
        : [
            { name: 'Số lượng bán', color: PALETTE.blue, data: heroSource.map((d) => d.quantity) },
            { name: 'Tổng số phiếu', color: PALETTE.emerald, data: heroSource.map((d) => d.receipts) },
          ],
      isCurrency: isMoney,
      height: 245,
      rotateLabels: resolvedHeroAxis === 'stores',
      showLegend: true,
      reduceMotion,
      token,
    });
  }, [heroMetric, heroSource, reduceMotion, resolvedHeroAxis, token]);

  // Summary Donut (`summary` breakdown with numbers directly on pie slices)
  const summaryDonutItems = useMemo<DonutSliceItem[]>(() => {
    if (!data) return [];
    const s = data.summary;
    if (summaryDonutTab === 'receipts') {
      return [
        { name: 'Xuất bán lẻ', value: s.receiptBreakdown.retailExportCount, color: PALETTE.indigo },
        { name: 'Nhập đổi hàng', value: s.receiptBreakdown.exchangeImportCount, color: PALETTE.rose },
        { name: 'Xuất bán sỉ', value: s.receiptBreakdown.wholesaleExportCount, color: PALETTE.amber },
      ];
    }
    const nonQrOrOther = Math.max(0, s.totalInvoices - s.totalPaymentSuccess);
    return [
      { name: 'TT QR thành công', value: s.totalPaymentSuccess, color: PALETTE.emerald },
      { name: 'HĐ khác / Không QR', value: nonQrOrOther, color: PALETTE.slate },
    ];
  }, [data, summaryDonutTab]);

  const summaryDonutOptions = useMemo<Highcharts.Options | null>(() => {
    if (summaryDonutItems.length === 0) return null;
    return buildDonutChartOptions({
      items: summaryDonutItems,
      isCurrency: false,
      unitLabel: summaryDonutTab === 'receipts' ? 'phiếu' : 'HĐ',
      height: 225,
      reduceMotion,
      token,
    });
  }, [reduceMotion, summaryDonutItems, summaryDonutTab, token]);

  // 4 Summary Cards with mini-line charts embedded directly inside each card (full numbers, no truncation)
  const summaryMetricCards = useMemo(() => {
    if (!data) return [];
    const s = data.summary;
    const axisSource = dailySeries.length > 1 ? dailySeries : storeSeries;
    const categories = axisSource.map((d) => d.label);
    const payRate = s.totalInvoices > 0 ? ((s.totalPaymentSuccess / s.totalInvoices) * 100).toFixed(1) : '0';

    const configs = [
      {
        key: 'inv',
        title: 'Tổng hóa đơn & Phiếu',
        value: formatNumber(s.totalInvoices),
        sub: `${formatNumber(s.receiptBreakdown.totalCount)} phiếu (${formatNumber(s.receiptBreakdown.retailExportCount)} lẻ · ${formatNumber(s.receiptBreakdown.wholesaleExportCount)} sỉ · ${formatNumber(s.receiptBreakdown.exchangeImportCount)} đổi)`,
        color: PALETTE.indigo,
        bg: '/images/overview-card-amber.jpg',
        icon: <Receipt className="h-4 w-4" />,
        seriesData: axisSource.map((d) => d.receipts),
        isCurrency: false,
      },
      {
        key: 'qty',
        title: 'Tổng số lượng bán',
        value: formatNumber(s.totalQuantitySold),
        sub: 'Tổng số lượng sản phẩm đã bán',
        color: PALETTE.blue,
        bg: '/images/overview-filter-bg.jpg',
        icon: <ShoppingBag className="h-4 w-4" />,
        seriesData: axisSource.map((d) => d.quantity),
        isCurrency: false,
      },
      {
        key: 'pay',
        title: 'Thanh toán QR thành công',
        value: formatNumber(s.totalPaymentSuccess),
        sub: `Chiếm ${payRate}% trên ${formatNumber(s.totalInvoices)} hóa đơn`,
        color: PALETTE.emerald,
        bg: '/images/overview-card-emerald.jpg',
        icon: <CheckCircle2 className="h-4 w-4" />,
        seriesData: axisSource.map((d) => d.retail),
        isCurrency: false,
      },
      {
        key: 'store',
        title: 'Cửa hàng phát sinh',
        value: formatNumber(s.totalSellingStores),
        sub: storeSeries[0] ? `Cao nhất: ${storeSeries[0].label}` : 'Cửa hàng có doanh số trong kỳ',
        color: PALETTE.rose,
        bg: '/images/overview-card-bg.jpg',
        icon: <Store className="h-4 w-4" />,
        seriesData: axisSource.map((d) => d.revenue),
        isCurrency: true,
      },
    ];

    return configs.map((c) => ({
      ...c,
      chartOptions: buildLineChartOptions({
        categories,
        series: [{ name: c.title, color: c.color, data: c.seriesData }],
        isCurrency: c.isCurrency,
        height: 68,
        compact: true,
        showLegend: false,
        reduceMotion,
        token,
      }),
    }));
  }, [dailySeries, data, reduceMotion, storeSeries, token]);

  // `highestValueReceipt` Line Chart
  const highestReceiptLineOptions = useMemo<Highcharts.Options | null>(() => {
    const details = data?.highestValueReceipt?.details ?? [];
    if (details.length === 0) return null;
    return buildLineChartOptions({
      categories: details.map((d, i) => `#${i + 1} ${d.productCode ? `[${d.productCode}] ` : ''}${d.productDisplayName}`),
      series: [
        { name: 'Đơn giá', color: PALETTE.indigo, data: details.map((d) => d.unitPrice) },
        { name: 'Thực thu', color: PALETTE.rose, data: details.map((d) => d.netAmount) },
        { name: 'Giảm giá', color: PALETTE.amber, data: details.map((d) => d.discountAmount) },
      ],
      isCurrency: true,
      height: 200,
      rotateLabels: true,
      showLegend: true,
      reduceMotion,
      token,
    });
  }, [data?.highestValueReceipt?.details, reduceMotion, token]);

  // `products` (`top1BestSelling` + `top10NextSelling`)
  const productRows = useMemo<ProductTableRow[]>(() => {
    if (!data) return [];
    const items = [
      ...(data.products.top1BestSelling ? [data.products.top1BestSelling] : []),
      ...data.products.top10NextSelling,
    ];
    const unique = new Map<string, ProductRankingItemResponse>();
    for (const p of items) {
      const k = p.productCode || p.barcode || p.productDisplayName;
      if (!unique.has(k)) unique.set(k, p);
    }
    return [...unique.values()].map((p, idx) => ({
      ...p,
      key: `${p.productCode ?? p.barcode ?? p.productDisplayName}-${idx}`,
      rank: idx + 1,
    }));
  }, [data]);

  const productLineOptions = useMemo<Highcharts.Options | null>(() => {
    if (productRows.length === 0) return null;
    const cfg: Record<ProductMetric, { label: string; color: string; isCurrency: boolean; pick: (p: ProductTableRow) => number }> = {
      quantity: { label: 'Số lượng bán', color: PALETTE.emerald, isCurrency: false, pick: (p) => p.totalQuantitySold },
      amount: { label: 'Thành tiền', color: PALETTE.indigo, isCurrency: true, pick: (p) => p.totalLineAmount },
      receipts: { label: 'Số phiếu', color: PALETTE.blue, isCurrency: false, pick: (p) => p.totalReceipts },
      discount: { label: 'Giảm giá', color: PALETTE.amber, isCurrency: true, pick: (p) => p.totalDiscount },
    };
    const active = cfg[productMetric];
    return buildLineChartOptions({
      categories: productRows.map((p) => `#${p.rank} ${p.productDisplayName}`),
      series: [{ name: active.label, color: active.color, data: productRows.map(active.pick) }],
      isCurrency: active.isCurrency,
      height: 225,
      rotateLabels: true,
      showLegend: false,
      reduceMotion,
      token,
    });
  }, [productMetric, productRows, reduceMotion, token]);

  const productDonutItems = useMemo<DonutSliceItem[]>(() => {
    if (productRows.length === 0) return [];
    const pick = (p: ProductTableRow) =>
      productMetric === 'amount'
        ? p.totalLineAmount
        : productMetric === 'receipts'
          ? p.totalReceipts
          : productMetric === 'discount'
            ? p.totalDiscount
            : p.totalQuantitySold;

    const top4 = productRows.slice(0, 4).map((p, i) => ({
      name: `${p.productCode ? `[${p.productCode}] ` : ''}${p.productDisplayName}`,
      value: pick(p),
      color: CHART_COLORS[i],
    }));
    const rest = productRows.slice(4).reduce((sum, p) => sum + pick(p), 0);
    if (rest > 0) top4.push({ name: 'Sản phẩm còn lại', value: rest, color: PALETTE.slate });
    return top4;
  }, [productMetric, productRows]);

  const productDonutOptions = useMemo<Highcharts.Options | null>(() => {
    if (productDonutItems.length === 0) return null;
    const isCurrency = productMetric === 'amount' || productMetric === 'discount';
    const unitLabel = productMetric === 'receipts' ? 'phiếu' : productMetric === 'quantity' ? 'SP' : '';
    return buildDonutChartOptions({
      items: productDonutItems,
      isCurrency,
      unitLabel,
      height: 225,
      reduceMotion,
      token,
    });
  }, [productDonutItems, productMetric, reduceMotion, token]);

  // `employees`
  const employeeRows = useMemo<EmployeeTableRow[]>(() => {
    if (!data) return [];
    const e = data.employees;
    const list =
      empTab === 'revenue'
        ? [...(e.top1HighestRevenue ? [e.top1HighestRevenue] : []), ...e.top10NextHighestRevenue]
        : empTab === 'invoices'
          ? [...(e.top1MostInvoices ? [e.top1MostInvoices] : []), ...e.top10NextMostInvoices]
          : [...(e.top1HighestInvoiceValue ? [e.top1HighestInvoiceValue] : []), ...e.top10NextHighestInvoiceValue];

    return list.map((emp, idx) => ({
      ...emp,
      key: `${empTab}-${emp.employeeCode ?? emp.employeeDisplayName}-${idx}`,
      rank: idx + 1,
    }));
  }, [data, empTab]);

  const employeeLineOptions = useMemo<Highcharts.Options | null>(() => {
    if (employeeRows.length === 0) return null;
    const categories = employeeRows.map((e) => `#${e.rank} ${e.employeeCode ? `[${e.employeeCode}] ` : ''}${e.employeeDisplayName}`);
    if (empTab === 'invoices') {
      return buildLineChartOptions({
        categories,
        series: [{ name: 'Số hóa đơn', color: PALETTE.emerald, data: employeeRows.map((e) => e.totalInvoices) }],
        isCurrency: false,
        height: 225,
        rotateLabels: true,
        showLegend: false,
        reduceMotion,
        token,
      });
    }
    return buildLineChartOptions({
      categories,
      series: [
        { name: 'Tổng doanh thu', color: PALETTE.indigo, data: employeeRows.map((e) => e.totalRevenue) },
        { name: 'HĐ giá trị cao nhất', color: PALETTE.rose, data: employeeRows.map((e) => e.highestInvoiceValue) },
      ],
      isCurrency: true,
      height: 225,
      rotateLabels: true,
      showLegend: true,
      reduceMotion,
      token,
    });
  }, [empTab, employeeRows, reduceMotion, token]);

  const employeeDonutItems = useMemo<DonutSliceItem[]>(() => {
    if (employeeRows.length === 0) return [];
    const pick = (e: EmployeeTableRow) =>
      empTab === 'invoices' ? e.totalInvoices : empTab === 'highest' ? e.highestInvoiceValue : e.totalRevenue;
    const top4 = employeeRows.slice(0, 4).map((e, i) => ({
      name: `${e.employeeCode ? `[${e.employeeCode}] ` : ''}${e.employeeDisplayName}`,
      value: pick(e),
      color: CHART_COLORS[i],
    }));
    const rest = employeeRows.slice(4).reduce((sum, e) => sum + pick(e), 0);
    if (rest > 0) top4.push({ name: 'Nhân viên khác', value: rest, color: PALETTE.slate });
    return top4;
  }, [empTab, employeeRows]);

  const employeeDonutOptions = useMemo<Highcharts.Options | null>(() => {
    if (employeeDonutItems.length === 0) return null;
    return buildDonutChartOptions({
      items: employeeDonutItems,
      isCurrency: empTab !== 'invoices',
      unitLabel: empTab === 'invoices' ? 'HĐ' : '',
      height: 225,
      reduceMotion,
      token,
    });
  }, [empTab, employeeDonutItems, reduceMotion, token]);

  // `dailyStoreStats` Line Chart & SmartTable rows
  const storeStatsChart = useMemo(() => {
    if (!data?.dailyStoreStats.length || dailySeries.length === 0) {
      return { storeCount: 0, multiDay: false, options: null as Highcharts.Options | null };
    }

    if (dailySeries.length === 1) {
      const cfg: Record<StoreMetric, { label: string; color: string; isCurrency: boolean; pick: (s: (typeof storeSeries)[number]) => number }> = {
        revenue: { label: 'Doanh thu', color: PALETTE.indigo, isCurrency: true, pick: (s) => s.revenue },
        quantity: { label: 'Số lượng bán', color: PALETTE.blue, isCurrency: false, pick: (s) => s.quantity },
        discount: { label: 'Giảm giá', color: PALETTE.amber, isCurrency: true, pick: (s) => s.discount },
        receipts: { label: 'Tổng số phiếu', color: PALETTE.emerald, isCurrency: false, pick: (s) => s.receipts },
      };
      const active = cfg[storeMetric];
      return {
        storeCount: storeSeries.length,
        multiDay: false,
        options: buildLineChartOptions({
          categories: storeSeries.map((s) => s.label),
          series: [{ name: active.label, color: active.color, data: storeSeries.map(active.pick) }],
          isCurrency: active.isCurrency,
          height: 265,
          rotateLabels: true,
          showLegend: false,
          reduceMotion,
          token,
        }),
      };
    }

    const dates = dailySeries.map((d) => d.dateKey);
    const dateLabels = dailySeries.map((d) => d.label);
    const storeMap = new Map<string, { label: string; totalRevenue: number; byDate: Map<string, number> }>();
    for (const row of data.dailyStoreStats) {
      const code = getStoreCode(row);
      const storeKey = `${code ?? ''}::${row.storeDisplayName}`;
      const label = code ? `${row.storeDisplayName} [${code}]` : row.storeDisplayName;
      const dateKey = dayjs(row.statDate).format('YYYY-MM-DD');
      const val =
        storeMetric === 'revenue'
          ? row.totalRevenue
          : storeMetric === 'quantity'
            ? row.totalQuantitySold
            : storeMetric === 'discount'
              ? row.totalDiscount
              : row.receiptBreakdown.totalCount;

      const entry = storeMap.get(storeKey) ?? { label, totalRevenue: 0, byDate: new Map<string, number>() };
      entry.totalRevenue += row.totalRevenue;
      entry.byDate.set(dateKey, (entry.byDate.get(dateKey) ?? 0) + val);
      storeMap.set(storeKey, entry);
    }

    const sortedStores = [...storeMap.values()].sort((a, b) => b.totalRevenue - a.totalRevenue);
    const series: LineSeriesItem[] = sortedStores.map((st, idx) => ({
      name: st.label,
      color: CHART_COLORS[idx % CHART_COLORS.length],
      data: dates.map((d) => st.byDate.get(d) ?? 0),
    }));

    return {
      storeCount: sortedStores.length,
      multiDay: true,
      options: buildLineChartOptions({
        categories: dateLabels,
        series,
        isCurrency: storeMetric === 'revenue' || storeMetric === 'discount',
        height: 280,
        showLegend: true,
        scrollableLegend: true,
        reduceMotion,
        token,
      }),
    };
  }, [dailySeries, data?.dailyStoreStats, reduceMotion, storeMetric, storeSeries, token]);

  const dailyStoreRows = useMemo<DailyStoreTableRow[]>(() => {
    if (!data?.dailyStoreStats.length) return [];
    return data.dailyStoreStats.map((row, idx) => ({
      ...row,
      key: `${row.statDate}-${getStoreCode(row) ?? ''}-${row.storeDisplayName}-${idx}`,
    }));
  }, [data?.dailyStoreStats]);

  const receiptDetailRows = useMemo<ReceiptLineTableRow[]>(() => {
    if (!drawerReceipt?.details.length) return [];
    return drawerReceipt.details.map((line, idx) => ({
      ...line,
      key: `${line.productCode ?? line.barcode ?? line.productDisplayName}-${idx}`,
      rowIndex: idx + 1,
    }));
  }, [drawerReceipt]);

  // SmartTable Column Definitions
  const productColumns = useMemo<SmartTableColumn<ProductTableRow>[]>(
    () => [
      {
        key: 'rank',
        title: 'Hạng',
        dataIndex: 'rank',
        width: 75,
        align: 'center',
        sorter: (a, b) => a.rank - b.rank,
        render: (rank: number) => (
          <Tag className="m-0 rounded-full border-0 font-semibold" color={rank === 1 ? 'gold' : 'default'}>
            #{rank}
          </Tag>
        ),
      },
      {
        key: 'productCodeAndBarcode',
        title: 'Mã SP / Mã vạch',
        dataIndex: 'productCode',
        width: 265,
        searchable: true,
        searchText: (r) => formatProductCodePair(r.productCode, r.barcode),
        exportValue: (r) => formatProductCodePair(r.productCode, r.barcode),
        render: (_, r) => <BracketCodes codes={[r.productCode, r.barcode]} />,
      },
      {
        key: 'productDisplayName',
        title: 'Sản phẩm',
        dataIndex: 'productDisplayName',
        width: 250,
        searchable: true,
        ellipsis: true,
        render: (val: string) => <Text strong className="text-xs">{val}</Text>,
      },
      {
        key: 'unit',
        title: 'ĐVT',
        dataIndex: 'unit',
        width: 80,
        align: 'center',
        render: (val?: string | null) => val || '—',
      },
      {
        key: 'sellingPrice',
        title: 'Đơn giá',
        dataIndex: 'sellingPrice',
        width: 120,
        align: 'right',
        sorter: (a, b) => a.sellingPrice - b.sellingPrice,
        render: (val: number) => formatCurrency(val),
      },
      {
        key: 'totalQuantitySold',
        title: 'SL bán',
        dataIndex: 'totalQuantitySold',
        width: 105,
        align: 'right',
        sorter: (a, b) => a.totalQuantitySold - b.totalQuantitySold,
        render: (val: number) => (
          <Tag className="m-0 rounded-md border-0 font-semibold" color="green">
            {formatNumber(val)}
          </Tag>
        ),
      },
      {
        key: 'totalReceipts',
        title: 'Số phiếu',
        dataIndex: 'totalReceipts',
        width: 105,
        align: 'right',
        sorter: (a, b) => a.totalReceipts - b.totalReceipts,
        render: (val: number) => formatNumber(val),
      },
      {
        key: 'totalDiscount',
        title: 'Giảm giá',
        dataIndex: 'totalDiscount',
        width: 120,
        align: 'right',
        sorter: (a, b) => a.totalDiscount - b.totalDiscount,
        render: (val: number) => formatCurrency(val),
      },
      {
        key: 'totalLineAmount',
        title: 'Thành tiền',
        dataIndex: 'totalLineAmount',
        width: 140,
        align: 'right',
        sorter: (a, b) => a.totalLineAmount - b.totalLineAmount,
        render: (val: number) => <Text strong>{formatCurrency(val)}</Text>,
      },
    ],
    [],
  );

  const employeeColumns = useMemo<SmartTableColumn<EmployeeTableRow>[]>(
    () => [
      {
        key: 'rank',
        title: 'Hạng',
        dataIndex: 'rank',
        width: 80,
        align: 'center',
        sorter: (a, b) => a.rank - b.rank,
        render: (rank: number) => (
          <Tag className="m-0 rounded-full border-0 font-semibold" color={rank === 1 ? 'gold' : 'default'}>
            {rank === 1 && <Award className="mr-1 inline h-3 w-3" />}#{rank}
          </Tag>
        ),
      },
      {
        key: 'employeeDisplayName',
        title: 'Nhân viên',
        dataIndex: 'employeeDisplayName',
        width: 250,
        searchable: true,
        searchText: (r) => formatEmployeePair(r.employeeCode, r.employeeDisplayName),
        exportValue: (r) => formatEmployeePair(r.employeeCode, r.employeeDisplayName),
        render: (name: string, row) => (
          <div className="flex items-center gap-2">
            <Avatar
              size={26}
              className="shrink-0 font-semibold"
              style={{
                backgroundColor: row.rank === 1 ? `${PALETTE.indigo}20` : `${PALETTE.emerald}18`,
                color: row.rank === 1 ? PALETTE.indigo : PALETTE.emerald,
                fontSize: 10,
              }}
            >
              {getInitials(name)}
            </Avatar>
            <span className="select-text text-xs font-semibold">
              {row.employeeCode && (
                <>
                  <BracketCodes codes={[row.employeeCode]} />{' '}
                </>
              )}
              {name}
            </span>
          </div>
        ),
      },
      {
        key: 'totalRevenue',
        title: 'Tổng doanh thu',
        dataIndex: 'totalRevenue',
        width: 150,
        align: 'right',
        sorter: (a, b) => a.totalRevenue - b.totalRevenue,
        render: (val: number) => <Text strong>{formatCurrency(val)}</Text>,
      },
      {
        key: 'totalInvoices',
        title: 'Số hóa đơn',
        dataIndex: 'totalInvoices',
        width: 110,
        align: 'right',
        sorter: (a, b) => a.totalInvoices - b.totalInvoices,
        render: (val: number) => formatNumber(val),
      },
      {
        key: 'highestInvoiceValue',
        title: 'HĐ giá trị cao nhất',
        dataIndex: 'highestInvoiceValue',
        width: 155,
        align: 'right',
        sorter: (a, b) => a.highestInvoiceValue - b.highestInvoiceValue,
        render: (val: number) => (
          <Text strong className="text-rose-600 dark:text-rose-400">
            {formatCurrency(val)}
          </Text>
        ),
      },
      {
        key: 'storeAndReceipt',
        title: 'Cửa hàng · Mã CH / Số CT',
        width: 310,
        searchable: true,
        searchText: (r) =>
          r.highestValueReceipt
            ? `${r.highestValueReceipt.storeDisplayName} ${formatStoreReceiptPair(r.highestValueReceipt.siteNo, r.highestValueReceipt.receiptNo)}`
            : '',
        exportValue: (r) =>
          r.highestValueReceipt
            ? `${r.highestValueReceipt.storeDisplayName} ${formatStoreReceiptPair(r.highestValueReceipt.siteNo, r.highestValueReceipt.receiptNo)}`
            : '',
        render: (_, row) =>
          row.highestValueReceipt ? (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <Text strong className="select-text text-xs">{row.highestValueReceipt.storeDisplayName}</Text>
              <BracketCodes codes={[row.highestValueReceipt.siteNo, row.highestValueReceipt.receiptNo]} />
            </div>
          ) : (
            '—'
          ),
      },
      {
        key: 'actions',
        title: 'Chi tiết',
        width: 110,
        align: 'center',
        exportable: false,
        render: (_, row) =>
          row.highestValueReceipt ? (
            <Button
              type="link"
              size="small"
              className="h-auto p-0 text-xs"
              icon={<Eye className="h-3.5 w-3.5" />}
              onClick={() => setDrawerReceipt(row.highestValueReceipt)}
            >
              Xem phiếu
            </Button>
          ) : null,
      },
    ],
    [],
  );

  const dailyStoreColumns = useMemo<SmartTableColumn<DailyStoreTableRow>[]>(
    () => [
      {
        key: 'statDate',
        title: 'Ngày',
        dataIndex: 'statDate',
        width: 115,
        searchable: true,
        searchText: (r) => dayjs(r.statDate).format('DD/MM/YYYY'),
        exportValue: (r) => dayjs(r.statDate).format('DD/MM/YYYY'),
        sorter: (a, b) => a.statDate.localeCompare(b.statDate),
        render: (val: string) => dayjs(val).format('DD/MM/YYYY'),
      },
      {
        key: 'storeDisplayName',
        title: 'Cửa hàng',
        dataIndex: 'storeDisplayName',
        width: 240,
        searchable: true,
        ellipsis: true,
        sorter: (a, b) => a.storeDisplayName.localeCompare(b.storeDisplayName),
      },
      {
        key: 'storeCode',
        title: 'Mã CH',
        dataIndex: 'storeCode',
        width: 105,
        searchable: true,
        searchText: (r) => {
          const code = getStoreCode(r);
          return code ? `[${code}]` : '—';
        },
        exportValue: (r) => {
          const code = getStoreCode(r);
          return code ? `[${code}]` : '—';
        },
        sorter: (a, b) => (getStoreCode(a) ?? '').localeCompare(getStoreCode(b) ?? ''),
        render: (_, row) => <BracketCodes codes={[getStoreCode(row)]} />,
      },
      {
        key: 'totalRevenue',
        title: 'Doanh thu',
        dataIndex: 'totalRevenue',
        width: 150,
        align: 'right',
        sorter: (a, b) => a.totalRevenue - b.totalRevenue,
        render: (val: number) => <Text strong>{formatCurrency(val)}</Text>,
      },
      {
        key: 'totalQuantitySold',
        title: 'SL bán',
        dataIndex: 'totalQuantitySold',
        width: 105,
        align: 'right',
        sorter: (a, b) => a.totalQuantitySold - b.totalQuantitySold,
        render: (val: number) => formatNumber(val),
      },
      {
        key: 'totalDiscount',
        title: 'Giảm giá',
        dataIndex: 'totalDiscount',
        width: 135,
        align: 'right',
        sorter: (a, b) => a.totalDiscount - b.totalDiscount,
        render: (val: number) => formatCurrency(val),
      },
      {
        key: 'totalCount',
        title: 'Tổng phiếu',
        width: 110,
        align: 'right',
        exportValue: (r) => r.receiptBreakdown.totalCount,
        sorter: (a, b) => a.receiptBreakdown.totalCount - b.receiptBreakdown.totalCount,
        render: (_, row) => formatNumber(row.receiptBreakdown.totalCount),
      },
      {
        key: 'breakdown',
        title: 'Bán lẻ / Bán sỉ / Đổi hàng',
        width: 185,
        align: 'right',
        exportValue: (r) =>
          `${r.receiptBreakdown.retailExportCount} / ${r.receiptBreakdown.wholesaleExportCount} / ${r.receiptBreakdown.exchangeImportCount}`,
        render: (_, row) => (
          <Text type="secondary" className="text-xs tabular-nums">
            {formatNumber(row.receiptBreakdown.retailExportCount)} / {formatNumber(row.receiptBreakdown.wholesaleExportCount)} / {formatNumber(row.receiptBreakdown.exchangeImportCount)}
          </Text>
        ),
      },
    ],
    [],
  );

  const receiptDetailColumns = useMemo<SmartTableColumn<ReceiptLineTableRow>[]>(
    () => [
      {
        key: 'rowIndex',
        title: '#',
        dataIndex: 'rowIndex',
        width: 55,
        align: 'center',
      },
      {
        key: 'productCodeAndBarcode',
        title: 'Mã SP / Mã vạch',
        dataIndex: 'productCode',
        width: 260,
        searchable: true,
        searchText: (r) => formatProductCodePair(r.productCode, r.barcode),
        exportValue: (r) => formatProductCodePair(r.productCode, r.barcode),
        render: (_, r) => <BracketCodes codes={[r.productCode, r.barcode]} />,
      },
      {
        key: 'productDisplayName',
        title: 'Sản phẩm',
        dataIndex: 'productDisplayName',
        width: 230,
        searchable: true,
        ellipsis: true,
        render: (val: string) => <Text strong className="text-xs">{val}</Text>,
      },
      {
        key: 'unit',
        title: 'ĐVT',
        dataIndex: 'unit',
        width: 75,
        align: 'center',
        render: (val?: string | null) => val || '—',
      },
      {
        key: 'quantity',
        title: 'SL',
        dataIndex: 'quantity',
        width: 80,
        align: 'right',
        sorter: (a, b) => a.quantity - b.quantity,
        render: (val: number) => formatNumber(val),
      },
      {
        key: 'unitPrice',
        title: 'Đơn giá',
        dataIndex: 'unitPrice',
        width: 120,
        align: 'right',
        sorter: (a, b) => a.unitPrice - b.unitPrice,
        render: (val: number) => formatCurrency(val),
      },
      {
        key: 'lineTotal',
        title: 'Thành tiền',
        dataIndex: 'lineTotal',
        width: 125,
        align: 'right',
        sorter: (a, b) => a.lineTotal - b.lineTotal,
        render: (val: number) => formatCurrency(val),
      },
      {
        key: 'discountAmount',
        title: 'Giảm giá',
        dataIndex: 'discountAmount',
        width: 115,
        align: 'right',
        sorter: (a, b) => a.discountAmount - b.discountAmount,
        render: (val: number) => formatCurrency(val),
      },
      {
        key: 'netAmount',
        title: 'Thực thu',
        dataIndex: 'netAmount',
        width: 130,
        align: 'right',
        sorter: (a, b) => a.netAmount - b.netAmount,
        render: (val: number) => <Text strong>{formatCurrency(val)}</Text>,
      },
    ],
    [],
  );

  return (
    <PageContainer noCard>
      {!acAccess[OVERVIEW_VIEW] ? (
        <Navigate to={errorPath(403)} replace />
      ) : (
        <div className="flex flex-col gap-5 sm:gap-6">
          {acAccess[OVERVIEW_FILTER] && (
            <Card
              className="group relative overflow-hidden rounded-2xl shadow-xs"
              style={{ borderColor: token.colorBorderSecondary, backgroundColor: token.colorBgContainer, marginBottom: 4 }}
              styles={{ body: { padding: '18px 20px', position: 'relative', zIndex: 1 } }}
            >
              <CardArtwork src="/images/overview-filter-bg.jpg" />
              <Form form={form} layout="vertical" initialValues={{ maSites: [] }} onFinish={handleSearch} className="relative z-10">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:gap-4">
                  <Form.Item
                    name="maSites"
                    label={
                      <span
                        className="px-1 text-[11px] font-semibold uppercase tracking-wider"
                        style={{ backgroundColor: token.colorBgContainer, color: token.colorText }}
                      >
                        <ShopOutlined className="mr-1" />
                        {t('ofb_store')}
                      </span>
                    }
                    className="floating-label-wrap mb-0 min-w-0 flex-1"
                  >
                    <Select
                      mode="tags"
                      loading={siteLoading}
                      placeholder={t('ofb_store_ph')}
                      notFoundContent={siteLoading ? 'Đang tải cửa hàng…' : 'Không có cửa hàng'}
                      allowClear
                      tokenSeparators={[',', ' ']}
                      maxTagCount="responsive"
                      popupMatchSelectWidth={420}
                      options={siteOptions}
                      showSearch={{
                        filterOption: (input, option) =>
                          String(option?.searchText ?? option?.label ?? '')
                            .toLowerCase()
                            .includes(input.toLowerCase()),
                      }}
                      optionLabelProp="label"
                      optionRender={renderBranchOption}
                    />
                  </Form.Item>

                  <Form.Item
                    name="dateRange"
                    label={
                      <span
                        className="px-1 text-[11px] font-semibold uppercase tracking-wider"
                        style={{ backgroundColor: token.colorBgContainer, color: token.colorText }}
                      >
                        <CalendarOutlined className="mr-1" />
                        {t('ofb_period')}
                      </span>
                    }
                    className="floating-label-wrap mb-0 min-w-0 flex-1"
                  >
                    <DatePicker.RangePicker
                      previewValue={false}
                      inputReadOnly={window.matchMedia('(pointer: coarse)').matches}
                      className="w-full"
                      format="DD/MM/YYYY"
                      placeholder={[t('ofb_from'), t('ofb_to')]}
                      placement="bottomLeft"
                      classNames={{ popup: { root: 'mobile-responsive-picker' } }}
                      presets={[
                        { label: t('ofb_today'), value: [dayjs().startOf('day'), dayjs().endOf('day')] },
                        {
                          label: t('ofb_yesterday'),
                          value: [dayjs().subtract(1, 'day').startOf('day'), dayjs().subtract(1, 'day').endOf('day')],
                        },
                        { label: t('ofb_days_3'), value: [dayjs().subtract(2, 'day').startOf('day'), dayjs().endOf('day')] },
                        { label: t('ofb_days_7'), value: [dayjs().subtract(6, 'day').startOf('day'), dayjs().endOf('day')] },
                        { label: t('ofb_this_week'), value: [dayjs().startOf('week'), dayjs().endOf('week')] },
                        { label: t('ofb_this_month'), value: [dayjs().startOf('month'), dayjs().endOf('month')] },
                        {
                          label: t('ofb_last_month'),
                          value: [dayjs().subtract(1, 'month').startOf('month'), dayjs().subtract(1, 'month').endOf('month')],
                        },
                      ]}
                    />
                  </Form.Item>

                  <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
                    <Button icon={<ReloadOutlined />} onClick={handleReset}>
                      {t('ofb_reset')}
                    </Button>
                    <Button
                      icon={<ReloadOutlined />}
                      loading={loading}
                      onClick={() => (query ? setReloadKey((key) => key + 1) : form.submit())}
                    >
                      Làm mới
                    </Button>
                    <Button type="primary" htmlType="submit" icon={<SearchOutlined />}>
                      {t('ofb_submit')}
                    </Button>
                  </div>
                </div>
              </Form>
            </Card>
          )}

          {loading && <OverviewSkeleton />}

          {!loading && error && (
            <Card className="rounded-2xl shadow-xs" style={{ borderColor: token.colorBorderSecondary }}>
              <Empty description={error}>
                <Button size="small" icon={<ReloadOutlined />} onClick={() => setReloadKey((key) => key + 1)}>
                  Thử lại
                </Button>
              </Empty>
            </Card>
          )}

          {!loading && !error && !data && (
            <Card className="rounded-2xl shadow-xs" style={{ borderColor: token.colorBorderSecondary }}>
              <Empty description="Chưa có dữ liệu" />
            </Card>
          )}

          {!loading && data && (
            <div className="flex flex-col gap-5 sm:gap-6">
              {/* Row 1: Consolidated Summary — Standout Large Line Chart + Donut with visible dataLabels */}
              <Row gutter={[16, 16]} align="stretch">
                <Col xs={24} xl={14}>
                  <motion.div
                    className="h-full"
                    initial={reduceMotion ? false : { opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.3 }}
                  >
                    <Card
                      className="group relative h-full overflow-hidden rounded-2xl transition-shadow hover:shadow-md"
                      style={{ borderColor: token.colorBorderSecondary, backgroundColor: token.colorBgContainer }}
                      styles={{ body: { padding: 20, position: 'relative', zIndex: 1 } }}
                    >
                      <CardArtwork src="/images/overview-hero-bg.jpg" />
                      <div className="relative z-10 flex flex-wrap items-start justify-between gap-3">
                        <div className="flex flex-wrap items-baseline gap-6">
                          <div>
                            <Text type="secondary" className="block text-xs font-medium">
                              Tổng doanh thu
                            </Text>
                            <Text strong className="text-2xl font-bold tracking-tight tabular-nums sm:text-3xl">
                              {formatCurrency(data.summary.totalRevenue)}
                            </Text>
                          </div>
                          <div>
                            <Text type="secondary" className="block text-xs font-medium">
                              Tổng giảm giá
                            </Text>
                            <Text strong className="text-lg font-semibold tabular-nums" style={{ color: PALETTE.amber }}>
                              {formatCurrency(data.summary.totalDiscount)}
                            </Text>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <Segmented
                            size="small"
                            value={heroMetric}
                            onChange={(val) => setHeroMetric(val as HeroMetricGroup)}
                            options={[
                              { label: 'Tiền', value: 'money' },
                              { label: 'SL & Phiếu', value: 'volume' },
                            ]}
                          />
                          <Segmented
                            size="small"
                            value={resolvedHeroAxis}
                            onChange={(val) => setHeroView(val as 'daily' | 'stores')}
                            options={[
                              { label: 'Theo ngày', value: 'daily' },
                              { label: 'Theo cửa hàng', value: 'stores' },
                            ]}
                          />
                        </div>
                      </div>

                      <div className="relative z-10 mt-3">
                        {heroLineOptions ? (
                          <HighchartsReact highcharts={Highcharts} options={heroLineOptions} />
                        ) : (
                          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có dữ liệu biểu đồ" />
                        )}
                      </div>
                    </Card>
                  </motion.div>
                </Col>

                <Col xs={24} xl={10}>
                  <motion.div
                    className="h-full"
                    initial={reduceMotion ? false : { opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.3, delay: 0.05 }}
                  >
                    <Card
                      className="group relative h-full overflow-hidden rounded-2xl transition-shadow hover:shadow-md"
                      style={{ borderColor: token.colorBorderSecondary, backgroundColor: token.colorBgContainer }}
                      styles={{ body: { padding: 20, position: 'relative', zIndex: 1 } }}
                    >
                      <CardArtwork src="/images/overview-card-emerald.jpg" />
                      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
                        <Text strong className="text-base font-semibold">
                          Biểu đồ tròn tổng quan
                        </Text>
                        <Segmented
                          size="small"
                          value={summaryDonutTab}
                          onChange={(val) => setSummaryDonutTab(val as SummaryDonutTab)}
                          options={[
                            { label: 'Loại phiếu', value: 'receipts' },
                            { label: 'Thanh toán QR', value: 'payment' },
                          ]}
                        />
                      </div>

                      {summaryDonutOptions ? (
                        <div className="relative z-10 mt-1">
                          <HighchartsReact highcharts={Highcharts} options={summaryDonutOptions} />
                          <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                            {summaryDonutItems.map((item) => (
                              <div
                                key={item.name}
                                className="flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs"
                                style={{ borderColor: token.colorBorderSecondary, backgroundColor: `${token.colorBgContainer}d9` }}
                              >
                                <div className="flex min-w-0 items-center gap-1.5">
                                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: item.color }} />
                                  <Text className="truncate text-[11px]">{item.name}</Text>
                                </div>
                                <Text strong className="shrink-0 text-xs tabular-nums">
                                  {formatNumber(item.value)}
                                </Text>
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có dữ liệu" />
                      )}
                    </Card>
                  </motion.div>
                </Col>
              </Row>

              {/* Row 2: 4 Summary Metric Cards with embedded mini-line charts & full numbers */}
              <Row gutter={[16, 16]}>
                {summaryMetricCards.map((card, idx) => (
                  <Col key={card.key} xs={24} sm={12} xl={6}>
                    <motion.div
                      className="h-full"
                      initial={reduceMotion ? false : { opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.28, delay: reduceMotion ? 0 : idx * 0.03 }}
                      whileHover={reduceMotion ? undefined : { y: -2 }}
                    >
                      <Card
                        className="group relative h-full overflow-hidden rounded-2xl transition-shadow hover:shadow-md"
                        style={{ borderColor: token.colorBorderSecondary, backgroundColor: token.colorBgContainer }}
                        styles={{ body: { padding: 16, position: 'relative', zIndex: 1 } }}
                      >
                        <CardArtwork src={card.bg} />
                        <div className="relative z-10 flex items-center justify-between gap-2">
                          <Text type="secondary" className="text-xs font-medium">
                            {card.title}
                          </Text>
                          <span
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
                            style={{ backgroundColor: `${card.color}16`, color: card.color }}
                          >
                            {card.icon}
                          </span>
                        </div>
                        <div className="relative z-10 mt-1.5">
                          <Text strong className="block text-xl font-bold tracking-tight tabular-nums">
                            {card.value}
                          </Text>
                          <Text type="secondary" className="mt-0.5 block truncate text-[11px]" title={card.sub}>
                            {card.sub}
                          </Text>
                        </div>
                        <div className="relative z-10 mt-2">
                          <HighchartsReact highcharts={Highcharts} options={card.chartOptions} />
                        </div>
                      </Card>
                    </motion.div>
                  </Col>
                ))}
              </Row>

              {/* Row 3: `highestValueReceipt` (Card + Line Chart + Drawer button) */}
              <motion.div
                initial={reduceMotion ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.32 }}
              >
                <Card
                  className="group relative overflow-hidden rounded-2xl transition-shadow hover:shadow-md"
                  style={{ borderColor: token.colorBorderSecondary, backgroundColor: token.colorBgContainer }}
                  styles={{ body: { padding: 20, position: 'relative', zIndex: 1 } }}
                >
                  <CardArtwork src="/images/overview-card-amber.jpg" />
                  <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="flex h-7 w-7 items-center justify-center rounded-lg"
                        style={{ backgroundColor: `${PALETTE.rose}16`, color: PALETTE.rose }}
                      >
                        <FileText className="h-4 w-4" />
                      </span>
                      <Text strong className="text-base font-semibold">
                        Phiếu bán giá trị cao nhất
                      </Text>
                    </div>
                    {data.highestValueReceipt && (
                      <Button
                        type="primary"
                        ghost
                        size="small"
                        icon={<Eye className="h-3.5 w-3.5" />}
                        onClick={() => setDrawerReceipt(data.highestValueReceipt)}
                      >
                        Xem chi tiết phiếu ({data.highestValueReceipt.details.length} dòng)
                      </Button>
                    )}
                  </div>

                  {data.highestValueReceipt ? (
                    <div className="relative z-10 mt-3 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Text strong className="select-text text-sm sm:text-base">
                              {data.highestValueReceipt.storeDisplayName}
                            </Text>
                            <Tag className="m-0 rounded-full border-0 px-2.5 py-0.5 text-[11px]" color="purple">
                              <BracketCodes codes={[data.highestValueReceipt.siteNo, data.highestValueReceipt.receiptNo]} />
                            </Tag>
                            <Tag className="m-0 rounded-full border-0 px-2 py-0.5 text-[11px]" color="blue">
                              {data.highestValueReceipt.businessTypeDisplayName}
                            </Tag>
                          </div>
                          <Text type="secondary" className="select-text block text-xs">
                            NV:{' '}
                            {data.highestValueReceipt.employeeCode && (
                              <>
                                <BracketCodes codes={[data.highestValueReceipt.employeeCode]} />{' '}
                              </>
                            )}
                            {data.highestValueReceipt.employeeDisplayName} · {data.highestValueReceipt.businessCaseDisplayName}
                          </Text>
                        </div>

                        <div className="flex flex-wrap gap-6 tabular-nums">
                          <div>
                            <Text type="secondary" className="block text-[11px]">Giá trị phiếu</Text>
                            <Text strong className="text-lg font-bold text-rose-600 dark:text-rose-400">
                              {formatCurrency(data.highestValueReceipt.receiptValue)}
                            </Text>
                          </div>
                          <div>
                            <Text type="secondary" className="block text-[11px]">Tổng số lượng</Text>
                            <Text strong className="text-lg font-bold">
                              {formatNumber(data.highestValueReceipt.totalQuantity)}
                            </Text>
                          </div>
                          <div>
                            <Text type="secondary" className="block text-[11px]">Tổng giảm giá</Text>
                            <Text strong className="text-lg font-bold">
                              {formatCurrency(data.highestValueReceipt.totalDiscount)}
                            </Text>
                          </div>
                        </div>
                      </div>

                      {highestReceiptLineOptions && (
                        <HighchartsReact highcharts={Highcharts} options={highestReceiptLineOptions} />
                      )}
                    </div>
                  ) : (
                    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có dữ liệu phiếu" />
                  )}
                </Card>
              </motion.div>

              {/* Row 4: Products (`products`: Line + Donut with dataLabels + SmartTable) */}
              <motion.div
                initial={reduceMotion ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.32 }}
              >
                <Card
                  className="group relative overflow-hidden rounded-2xl transition-shadow hover:shadow-md"
                  style={{ borderColor: token.colorBorderSecondary, backgroundColor: token.colorBgContainer }}
                  styles={{ body: { padding: 20, position: 'relative', zIndex: 1 } }}
                >
                  <CardArtwork src="/images/overview-card-emerald.jpg" />
                  <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="flex h-7 w-7 items-center justify-center rounded-lg"
                        style={{ backgroundColor: `${PALETTE.emerald}16`, color: PALETTE.emerald }}
                      >
                        <Package className="h-4 w-4" />
                      </span>
                      <div>
                        <Text strong className="text-base font-semibold">
                          Sản phẩm bán chạy ({productRows.length} sản phẩm)
                        </Text>
                        {data.products.top1BestSelling && (
                          <Text type="secondary" className="select-text block text-xs">
                            Top 1: <b>{data.products.top1BestSelling.productDisplayName}</b>{' '}
                            <BracketCodes
                              codes={[data.products.top1BestSelling.productCode, data.products.top1BestSelling.barcode]}
                            />{' '}
                            ({formatNumber(data.products.top1BestSelling.totalQuantitySold)} {data.products.top1BestSelling.unit || 'SP'})
                          </Text>
                        )}
                      </div>
                    </div>
                    <Segmented
                      size="small"
                      value={productMetric}
                      onChange={(val) => setProductMetric(val as ProductMetric)}
                      options={[
                        { label: 'Số lượng bán', value: 'quantity' },
                        { label: 'Thành tiền', value: 'amount' },
                        { label: 'Số phiếu', value: 'receipts' },
                        { label: 'Giảm giá', value: 'discount' },
                      ]}
                    />
                  </div>

                  {productRows.length === 0 ? (
                    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có dữ liệu sản phẩm" className="relative z-10 my-6" />
                  ) : (
                    <div className="relative z-10 mt-4 space-y-4">
                      <Row gutter={[16, 16]} align="middle">
                        <Col xs={24} xl={14}>
                          {productLineOptions && <HighchartsReact highcharts={Highcharts} options={productLineOptions} />}
                        </Col>
                        <Col xs={24} xl={10}>
                          {productDonutOptions && <HighchartsReact highcharts={Highcharts} options={productDonutOptions} />}
                        </Col>
                      </Row>

                      <SmartTable
                        size="small"
                        immutableRows
                        responsiveExpanded={!screens.md}
                        rowDraggable={false}
                        rowKey="key"
                        columns={productColumns}
                        dataSource={productRows}
                        pagination={false}
                      />
                    </div>
                  )}
                </Card>
              </motion.div>

              {/* Row 5: Employees (`employees`: Line + Donut with dataLabels + SmartTable) */}
              <motion.div
                initial={reduceMotion ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.32 }}
              >
                <Card
                  className="group relative overflow-hidden rounded-2xl transition-shadow hover:shadow-md"
                  style={{ borderColor: token.colorBorderSecondary, backgroundColor: token.colorBgContainer }}
                  styles={{ body: { padding: 20, position: 'relative', zIndex: 1 } }}
                >
                  <CardArtwork src="/images/overview-card-bg.jpg" />
                  <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="flex h-7 w-7 items-center justify-center rounded-lg"
                        style={{ backgroundColor: `${PALETTE.indigo}16`, color: PALETTE.indigo }}
                      >
                        <UserCheck className="h-4 w-4" />
                      </span>
                      <Text strong className="text-base font-semibold">
                        Xếp hạng nhân viên ({employeeRows.length} nhân viên)
                      </Text>
                    </div>
                    <Segmented
                      size="small"
                      value={empTab}
                      onChange={(val) => setEmpTab(val as EmployeeTab)}
                      options={[
                        { label: 'Doanh thu cao nhất', value: 'revenue' },
                        { label: 'Nhiều hóa đơn nhất', value: 'invoices' },
                        { label: 'HĐ giá trị cao nhất', value: 'highest' },
                      ]}
                    />
                  </div>

                  {employeeRows.length === 0 ? (
                    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có dữ liệu nhân viên" className="relative z-10 my-6" />
                  ) : (
                    <div className="relative z-10 mt-4 space-y-4">
                      <Row gutter={[16, 16]} align="middle">
                        <Col xs={24} xl={14}>
                          {employeeLineOptions && <HighchartsReact highcharts={Highcharts} options={employeeLineOptions} />}
                        </Col>
                        <Col xs={24} xl={10}>
                          {employeeDonutOptions && <HighchartsReact highcharts={Highcharts} options={employeeDonutOptions} />}
                        </Col>
                      </Row>

                      <SmartTable
                        size="small"
                        immutableRows
                        responsiveExpanded={!screens.md}
                        rowDraggable={false}
                        rowKey="key"
                        columns={employeeColumns}
                        dataSource={employeeRows}
                        pagination={false}
                      />
                    </div>
                  )}
                </Card>
              </motion.div>

              {/* Row 6: `dailyStoreStats` Line Chart + SmartTable */}
              <Card
                className="group relative overflow-hidden rounded-2xl transition-shadow hover:shadow-md"
                style={{ borderColor: token.colorBorderSecondary, backgroundColor: token.colorBgContainer }}
                styles={{ body: { padding: 20, position: 'relative', zIndex: 1 } }}
              >
                <CardArtwork src="/images/overview-filter-bg.jpg" />
                <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <Text strong className="text-base font-semibold">
                      Thống kê theo ngày và cửa hàng ({storeStatsChart.storeCount} cửa hàng)
                    </Text>
                    <Text type="secondary" className="block text-xs">
                      {storeStatsChart.multiDay
                        ? 'Mỗi đường biểu diễn 1 cửa hàng qua các ngày (bấm vào tên cửa hàng ở chú thích bên dưới để bật/tắt đường)'
                        : `Biểu đồ đường toàn bộ ${storeStatsChart.storeCount} cửa hàng trong ngày ${dailySeries[0]?.label ?? ''}`}
                    </Text>
                  </div>
                  <Segmented
                    size="small"
                    value={storeMetric}
                    onChange={(val) => setStoreMetric(val as StoreMetric)}
                    options={[
                      { label: 'Doanh thu', value: 'revenue' },
                      { label: 'SL bán', value: 'quantity' },
                      { label: 'Giảm giá', value: 'discount' },
                      { label: 'Số phiếu', value: 'receipts' },
                    ]}
                  />
                </div>

                <div className="relative z-10 mt-3">
                  {storeStatsChart.options ? (
                    <HighchartsReact highcharts={Highcharts} options={storeStatsChart.options} />
                  ) : (
                    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có dữ liệu cửa hàng theo ngày" />
                  )}
                </div>

                <div className="relative z-10 mt-5 border-t pt-4" style={{ borderColor: token.colorBorderSecondary }}>
                  <SmartTable
                    size="small"
                    immutableRows
                    responsiveExpanded={!screens.md}
                    rowDraggable={false}
                    rowKey="key"
                    columns={dailyStoreColumns}
                    dataSource={dailyStoreRows}
                    pagination={{ pageSize: 10, showSizeChanger: true, pageSizeOptions: ['10', '20', '50', '100'] }}
                  />
                </div>
              </Card>
            </div>
          )}

          {/* Drawer xem chi tiết hóa đơn (60vw trên md+ giống ProductStockDrawer + dùng SmartTable) */}
          <Drawer
            placement="right"
            size={screens.md ? '60vw' : '100%'}
            styles={{ header: { flexWrap: 'wrap', gap: 8 } }}
            open={drawerReceipt !== null}
            onClose={() => setDrawerReceipt(null)}
            title={
              <span style={{ display: 'block', overflowWrap: 'anywhere' }}>
                {drawerReceipt ? `Chi tiết phiếu bán [${drawerReceipt.receiptNo}]` : 'Chi tiết phiếu bán'}
              </span>
            }
          >
            {drawerReceipt && (
              <div className="space-y-4">
                <div
                  className="grid grid-cols-1 gap-3 rounded-xl border p-4 sm:grid-cols-2 lg:grid-cols-3"
                  style={{ borderColor: token.colorBorderSecondary }}
                >
                  <div>
                    <Text type="secondary" className="block text-[11px]">Cửa hàng · Mã CH / Số CT</Text>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs sm:text-sm">
                      <Text strong className="select-text text-xs sm:text-sm">{drawerReceipt.storeDisplayName}</Text>
                      <BracketCodes codes={[drawerReceipt.siteNo, drawerReceipt.receiptNo]} />
                    </div>
                  </div>
                  <div>
                    <Text type="secondary" className="block text-[11px]">Nhân viên bán hàng</Text>
                    <div className="flex flex-wrap items-center gap-1 text-xs sm:text-sm">
                      {drawerReceipt.employeeCode && <BracketCodes codes={[drawerReceipt.employeeCode]} />}
                      <Text strong className="select-text text-xs sm:text-sm">{drawerReceipt.employeeDisplayName}</Text>
                    </div>
                  </div>
                  <div>
                    <Text type="secondary" className="block text-[11px]">Nghiệp vụ / Hình thức</Text>
                    <Text strong className="text-xs sm:text-sm">
                      {drawerReceipt.businessCaseDisplayName} · {drawerReceipt.businessTypeDisplayName}
                    </Text>
                  </div>
                  <div>
                    <Text type="secondary" className="block text-[11px]">Giá trị phiếu</Text>
                    <Text strong className="text-sm font-bold text-rose-600 dark:text-rose-400">
                      {formatCurrency(drawerReceipt.receiptValue)}
                    </Text>
                  </div>
                  <div>
                    <Text type="secondary" className="block text-[11px]">Tổng số lượng</Text>
                    <Text strong className="text-xs sm:text-sm">{formatNumber(drawerReceipt.totalQuantity)} sản phẩm</Text>
                  </div>
                  <div>
                    <Text type="secondary" className="block text-[11px]">Tổng giảm giá</Text>
                    <Text strong className="text-xs sm:text-sm">{formatCurrency(drawerReceipt.totalDiscount)}</Text>
                  </div>
                </div>

                <SmartTable
                  size="small"
                  immutableRows
                  responsiveExpanded={!screens.md}
                  rowDraggable={false}
                  rowKey="key"
                  columns={receiptDetailColumns}
                  dataSource={receiptDetailRows}
                  pagination={false}
                />
              </div>
            )}
          </Drawer>
        </div>
      )}
    </PageContainer>
  );
};

export default OverviewPage;
