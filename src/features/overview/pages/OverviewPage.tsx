import { renderBranchOption } from '@/features/catalogs/components/CatalogOptionContent';
import { message } from '@/components/feedback/toastMessage';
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
import { animate, motion, useReducedMotion } from 'motion/react';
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
  Progress,
  Row,
  Segmented,
  Select,
  Spin,
  Tag,
  Tooltip,
  Typography,
  theme,
} from 'antd';
import React, { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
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

const LOCALE = 'vi-VN';
const CURRENCY_SYMBOL = '₫';
const NUMBER_FORMATTER = new Intl.NumberFormat(LOCALE);
const DATE_LABEL_FORMAT = 'DD/MM/YYYY';
const DATE_KEY_FORMAT = 'YYYY-MM-DD';
const IS_COARSE_POINTER =
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;

const ARTWORK = {
  hero: '/images/overview-hero-bg.jpg',
  emerald: '/images/overview-card-emerald.jpg',
  amber: '/images/overview-card-amber.jpg',
  filter: '/images/overview-filter-bg.jpg',
  plain: '/images/overview-card-bg.jpg',
} as const;

const CHART_HEIGHT = { hero: 315, trend: 315, ranking: 265, daily: 335, receipt: 200, spark: 68 } as const;

const MOTION = {
  enterDuration: 0.35,
  enterOffset: 14,
  stagger: 0.08,
  hoverLift: -2,
  countUpSeconds: 0.9,
  chartAnimationMs: 420,
} as const;

/** Numbers start counting only after the chart has drawn. */
const countDelay = (order = 0) => MOTION.chartAnimationMs / 1000 + order * MOTION.stagger;
const CHART_READY_FALLBACK_MS = 1500;
const LAZY_ROOT_MARGIN = '240px';
const TOP_STORES_COUNT = 3;
const DONUT_TOP_N = 4;

const BODY_BASE: React.CSSProperties = { position: 'relative', zIndex: 1 };
const BODY_COLUMN: React.CSSProperties = { height: '100%', display: 'flex', flexDirection: 'column' };
const BODY_METRIC: React.CSSProperties = { ...BODY_COLUMN, justifyContent: 'space-between' };

const HERO_REVENUE_STYLE: React.CSSProperties = {
  fontSize: 'clamp(2.25rem, 4vw, 3.75rem)',
  lineHeight: 1.1,
  fontWeight: 800,
  letterSpacing: '-0.02em',
};
const HERO_DISCOUNT_STYLE: React.CSSProperties = {
  color: PALETTE.amber,
  fontSize: 'clamp(1.5rem, 2.4vw, 2.25rem)',
  lineHeight: 1.15,
  fontWeight: 700,
};
const METRIC_VALUE_STYLE: React.CSSProperties = {
  fontSize: 'clamp(1.75rem, 2.2vw, 2.5rem)',
  lineHeight: 1.15,
  fontWeight: 800,
  letterSpacing: '-0.01em',
};
const TILE_VALUE_STYLE: React.CSSProperties = { fontSize: '1.5rem', lineHeight: 1.15, fontWeight: 800 };

interface OverviewFilters {
  maSites?: string[];
  dateRange?: [Dayjs | null, Dayjs | null] | null;
}

type HeroMetricGroup = 'money' | 'volume';
type StoreMetric = 'revenue' | 'quantity' | 'discount' | 'receipts';
type ProductMetric = 'quantity' | 'amount' | 'receipts' | 'discount';
type EmployeeTab = 'revenue' | 'invoices' | 'highest';
type SummaryDonutTab = 'share' | 'trend';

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

const formatNumber = (value: number) => NUMBER_FORMATTER.format(value);
const formatCurrency = (value: number) => `${formatNumber(value)} ${CURRENCY_SYMBOL}`;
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

interface Metrics {
  revenue: number;
  quantity: number;
  discount: number;
  receipts: number;
  retail: number;
  wholesale: number;
  exchange: number;
}
interface DayAggregate extends Metrics {
  dateKey: string;
  label: string;
  storeCount: number;
}
interface StoreAggregate extends Metrics {
  label: string;
}
interface Aggregates {
  dailySeries: DayAggregate[];
  storeSeries: StoreAggregate[];
  totals: Metrics;
}

const createMetrics = (): Metrics => ({
  revenue: 0,
  quantity: 0,
  discount: 0,
  receipts: 0,
  retail: 0,
  wholesale: 0,
  exchange: 0,
});

function addRow(target: Metrics, row: DailyStoreOverviewResponse) {
  const breakdown = row.receiptBreakdown;
  target.revenue += row.totalRevenue;
  target.quantity += row.totalQuantitySold;
  target.discount += row.totalDiscount;
  target.receipts += breakdown.totalCount;
  target.retail += breakdown.retailExportCount;
  target.wholesale += breakdown.wholesaleExportCount;
  target.exchange += breakdown.exchangeImportCount;
}

const EMPTY_AGGREGATES: Aggregates = { dailySeries: [], storeSeries: [], totals: createMetrics() };
const dateInfoCache = new Map<string, { key: string; label: string }>();

function getDateInfo(statDate: string) {
  let info = dateInfoCache.get(statDate);
  if (!info) {
    const parsed = dayjs(statDate);
    info = { key: parsed.format(DATE_KEY_FORMAT), label: parsed.format(DATE_LABEL_FORMAT) };
    dateInfoCache.set(statDate, info);
  }
  return info;
}

/** One pass over the rows builds the daily series, the per-store series and the grand totals. */
function aggregateStats(rows: DailyStoreOverviewResponse[]): Aggregates {
  if (rows.length === 0) return EMPTY_AGGREGATES;
  const dayMap = new Map<string, Metrics & { dateKey: string; label: string; stores: Set<string> }>();
  const storeMap = new Map<string, StoreAggregate>();
  const totals = createMetrics();

  for (const row of rows) {
    const { key: dateKey, label: dateLabel } = getDateInfo(row.statDate);
    const code = getStoreCode(row);

    let day = dayMap.get(dateKey);
    if (!day) {
      day = { ...createMetrics(), dateKey, label: dateLabel, stores: new Set<string>() };
      dayMap.set(dateKey, day);
    }
    addRow(day, row);
    day.stores.add(code ?? row.storeDisplayName);

    const storeKey = `${code ?? ''}::${row.storeDisplayName}`;
    let store = storeMap.get(storeKey);
    if (!store) {
      store = { ...createMetrics(), label: code ? `${row.storeDisplayName} [${code}]` : row.storeDisplayName };
      storeMap.set(storeKey, store);
    }
    addRow(store, row);
    addRow(totals, row);
  }

  const dailySeries = [...dayMap.values()]
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey))
    .map(({ stores, ...rest }) => ({ ...rest, storeCount: stores.size }));
  const storeSeries = [...storeMap.values()].sort((a, b) => b.revenue - a.revenue);
  return { dailySeries, storeSeries, totals };
}

const dayRange = (from: () => Dayjs, to: () => Dayjs) => (): [Dayjs, Dayjs] => [from(), to()];

/**
 * Counts up by writing straight into the DOM node (no React re-render per frame).
 * Stays at 0 until `start` flips true, so numbers can wait for the chart.
 */
function CountUpNumber({
  value,
  isCurrency = false,
  reduceMotion = false,
  start = true,
  delay = 0,
}: Readonly<{ value: number; isCurrency?: boolean; reduceMotion?: boolean; start?: boolean; delay?: number }>) {
  const ref = useRef<HTMLSpanElement>(null);
  const shownRef = useRef(reduceMotion ? value : 0);
  const format = isCurrency ? formatCurrency : formatNumber;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reduceMotion) {
      shownRef.current = value;
      el.textContent = format(value);
      return;
    }
    if (!start) {
      el.textContent = format(Math.round(shownRef.current));
      return;
    }
    const controls = animate(shownRef.current, value, {
      duration: MOTION.countUpSeconds,
      delay,
      ease: 'easeOut',
      onUpdate: (latest) => {
        shownRef.current = latest;
        el.textContent = format(Math.round(latest));
      },
    });
    return () => controls.stop();
  }, [delay, format, reduceMotion, start, value]);

  return <span ref={ref} />;
}

function BracketCodes({ codes }: Readonly<{ codes: Array<string | null | undefined> }>) {
  const valid = codes.filter((c): c is string => Boolean(c && c.trim()));
  if (valid.length === 0) return <Text type="secondary">—</Text>;
  return (
    <span className="select-text font-mono text-[15px] font-medium text-indigo-600 dark:text-indigo-400">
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

const TopStoresMini = memo(function TopStoresMini({
  items,
  color,
  token,
}: Readonly<{
  items: Array<{ label: string; revenue: number }>;
  color: string;
  token: ReturnType<typeof theme.useToken>['token'];
}>) {
  const max = Math.max(...items.map((i) => i.revenue), 1);
  return (
    <div className="flex h-[68px] flex-col justify-end gap-1 pb-1">
      {items.map((item, idx) => (
        <div key={`${item.label}-${idx}`} className="flex items-center gap-2 text-[11px]">
          <span className="w-3 shrink-0 text-center font-semibold tabular-nums" style={{ color }}>
            {idx + 1}
          </span>
          <div
            className="relative h-4 min-w-0 flex-1 overflow-hidden rounded"
            style={{ backgroundColor: token.colorFillQuaternary }}
            title={`${item.label}: ${formatCurrency(item.revenue)}`}
          >
            <div
              className="absolute inset-y-0 left-0 rounded"
              style={{ width: `${Math.max(6, (item.revenue / max) * 100)}%`, backgroundColor: `${color}30` }}
            />
            <span className="relative z-10 block truncate px-1.5 leading-4">{item.label}</span>
          </div>
        </div>
      ))}
    </div>
  );
});

/** Artwork zooms + brightens on card hover (pure CSS, compositor only). */
const CardArtwork = memo(function CardArtwork({ src }: Readonly<{ src: string }>) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 bg-cover bg-right-bottom bg-no-repeat opacity-80 transition-[transform,opacity] duration-700 group-hover:scale-[1.06] group-hover:opacity-100 motion-reduce:transition-none motion-reduce:group-hover:scale-100 dark:opacity-15 dark:group-hover:opacity-25"
      style={{
        backgroundImage: `url('${src}')`,
        WebkitMaskImage: 'linear-gradient(125deg, rgba(0,0,0,0.08) 25%, rgba(0,0,0,1) 82%)',
        maskImage: 'linear-gradient(125deg, rgba(0,0,0,0.08) 25%, rgba(0,0,0,1) 82%)',
      }}
    />
  );
});

interface SectionCardProps {
  artwork: string;
  index?: number;
  padding?: number;
  fullHeight?: boolean;
  lift?: boolean;
  bodyStyle?: React.CSSProperties;
  children: React.ReactNode;
}

/**
 * One card for the whole page: staggered entrance, optional hover lift, artwork zoom and a
 * cursor spotlight. The spotlight only writes two CSS variables inside requestAnimationFrame,
 * so moving the mouse never triggers a React render.
 */
const SectionCard = memo(function SectionCard({
  artwork,
  index = 0,
  padding = 20,
  fullHeight = false,
  lift = false,
  bodyStyle,
  children,
}: Readonly<SectionCardProps>) {
  const { token } = theme.useToken();
  const reduceMotion = Boolean(useReducedMotion());
  const rafRef = useRef(0);

  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  const handlePointerMove = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (reduceMotion || event.pointerType !== 'mouse') return;
      const el = event.currentTarget;
      const { clientX, clientY } = event;
      cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(() => {
        const rect = el.getBoundingClientRect();
        el.style.setProperty('--mx', `${((clientX - rect.left) / rect.width) * 100}%`);
        el.style.setProperty('--my', `${((clientY - rect.top) / rect.height) * 100}%`);
      });
    },
    [reduceMotion],
  );

  const cardStyle = useMemo<React.CSSProperties>(
    () => ({ borderColor: token.colorBorderSecondary, backgroundColor: token.colorBgContainer }),
    [token.colorBgContainer, token.colorBorderSecondary],
  );
  const styles = useMemo(
    () => ({ body: { ...BODY_BASE, padding, ...bodyStyle } }),
    [bodyStyle, padding],
  );
  const spotlightStyle = useMemo<React.CSSProperties>(
    () => ({
      background: `radial-gradient(420px circle at var(--mx, 50%) var(--my, 50%), color-mix(in srgb, ${token.colorPrimary} 12%, transparent), transparent 62%)`,
    }),
    [token.colorPrimary],
  );

  return (
    <motion.div
      className={fullHeight ? 'h-full' : undefined}
      initial={reduceMotion ? false : { opacity: 0, y: MOTION.enterOffset }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: MOTION.enterDuration, delay: reduceMotion ? 0 : index * MOTION.stagger }}
      whileHover={lift && !reduceMotion ? { y: MOTION.hoverLift, transition: { duration: 0.2, delay: 0 } } : undefined}
    >
      <Card
        className={`group relative overflow-hidden rounded-2xl transition-shadow hover:shadow-md${fullHeight ? ' h-full' : ''}`}
        style={cardStyle}
        styles={styles}
        onPointerMove={handlePointerMove}
      >
        <CardArtwork src={artwork} />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100 motion-reduce:hidden"
          style={spotlightStyle}
        />
        {children}
      </Card>
    </motion.div>
  );
});

/** Fires once, the first time the element gets within `rootMargin` of the viewport. */
function useInViewOnce<T extends Element>(rootMargin = LAZY_ROOT_MARGIN) {
  const ref = useRef<T>(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || inView) return;
    if (typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [inView, rootMargin]);

  return [ref, inView] as const;
}

/** Charts below the fold are only created when scrolled near; a fixed-height skeleton avoids layout jumps. */
const LazyChart = memo(function LazyChart({
  options,
  eager = false,
}: Readonly<{ options: Highcharts.Options; eager?: boolean }>) {
  const { token } = theme.useToken();
  const [ref, inView] = useInViewOnce<HTMLDivElement>();
  const height = Number(options.chart?.height ?? CHART_HEIGHT.hero);
  return (
    <div ref={ref} style={{ minHeight: height }}>
      {eager || inView ? (
        <HighchartsReact highcharts={Highcharts} options={options} />
      ) : (
        <div
          aria-hidden="true"
          className="animate-pulse rounded-xl motion-reduce:animate-none"
          style={{ height, backgroundColor: token.colorFillQuaternary }}
        />
      )}
    </div>
  );
});

const BusinessTypeTiles = memo(function BusinessTypeTiles({
  items,
  reduceMotion,
  start,
}: Readonly<{ items: DonutSliceItem[]; reduceMotion: boolean; start: boolean }>) {
  const { token } = theme.useToken();
  return (
    <div className="mt-3 grid grid-cols-3 gap-2">
      {items.map((item, idx) => (
        <div
          key={item.name}
          className="min-w-0 rounded-xl border px-2.5 py-2"
          style={{
            borderColor: token.colorBorderSecondary,
            backgroundColor: `color-mix(in srgb, ${token.colorBgContainer} 85%, transparent)`,
          }}
        >
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: item.color }} />
            <Text type="secondary" className="truncate text-[11px]" title={item.name}>
              {item.name}
            </Text>
          </div>
          <Text strong className="mt-0.5 block tabular-nums" style={{ ...TILE_VALUE_STYLE, color: item.color }}>
            <CountUpNumber value={item.value} reduceMotion={reduceMotion} start={start} delay={countDelay(idx)} />
          </Text>
        </div>
      ))}
    </div>
  );
});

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
  onLoad?: () => void;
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
    onLoad,
  } = params;

  const singleSeries = series.length === 1;

  return {
    chart: {
      type: singleSeries ? 'areaspline' : 'spline',
      height,
      backgroundColor: 'transparent',
      animation: !reduceMotion,
      events: onLoad ? { load: onLoad } : undefined,
      spacing: compact ? [4, 2, 2, 2] : [10, 8, 4, 2],
      style: { fontFamily: token.fontFamily },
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
          return label.length > 34 ? `${label.slice(0, 32)}…` : label;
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
      backgroundColor: token.colorBgSpotlight,
      borderColor: token.colorBgSpotlight,
      borderRadius: 10,
      shadow: true,
      style: { color: token.colorTextLightSolid, fontSize: '12px' },
      formatter: function () {
        const rawIdx = typeof this.x === 'number' ? this.x : (this.points?.[0]?.index ?? 0);
        const rawLabel = categories[rawIdx] ?? String(this.x ?? '');
        const isDateOrRanked = /^\d{2}\/\d{2}\/\d{4}$/.test(rawLabel) || rawLabel.startsWith('#');
        const headerText = isDateOrRanked ? rawLabel : `#${rawIdx + 1} · ${rawLabel}`;
        const headerHtml = `<div style="max-width:360px;white-space:normal;line-height:1.35;font-weight:600;opacity:.85;">${escapeHtml(headerText)}</div>`;

        if (this.points && this.points.length > 0) {
          const rows = this.points.map((p) => {
            const val = Number(p.y || 0);
            const formatted = isCurrency ? formatCurrency(val) : formatNumber(val);
            return `<div style="display:flex;justify-content:space-between;gap:14px;margin-top:4px;">
              <span><span style="color:${p.color}">●</span> ${escapeHtml(p.series.name)}</span>
              <b>${formatted}</b>
            </div>`;
          });
          return `<div style="padding:2px 4px;">${headerHtml}${rows.join('')}</div>`;
        }
        const val = Number(this.y || 0);
        const formatted = isCurrency ? formatCurrency(val) : formatNumber(val);
        return `<div style="padding:2px 4px;">
          ${headerHtml}
          <div style="margin-top:4px;"><span style="color:${this.color}">●</span> ${escapeHtml(this.series.name)}: <b>${formatted}</b></div>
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
      series: { animation: { duration: reduceMotion ? 0 : MOTION.chartAnimationMs } },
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

const VariableRadiusDonut = memo(function VariableRadiusDonut({
  items,
  isCurrency,
  unitLabel,
  centerValue,
  centerLabel,
  reduceMotion,
  token,
  showZeroItems = true,
}: Readonly<{
  items: DonutSliceItem[];
  isCurrency: boolean;
  unitLabel: string;
  centerValue?: string;
  centerLabel?: string;
  reduceMotion: boolean;
  token: ReturnType<typeof theme.useToken>['token'];
  showZeroItems?: boolean;
}>) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const activeItems = items.filter((i) => i.value > 0);
  const zeroItems = items.filter((i) => i.value <= 0);
  const total = activeItems.reduce((sum, i) => sum + i.value, 0);
  if (total <= 0) return null;

  const W = 420;
  const H = 230;
  const cx = W / 2;
  const cy = H / 2;
  const innerR = 40;
  const minOuterR = 52;
  const maxOuterR = 68;
  const labelGap = 30;
  const maxVal = Math.max(...activeItems.map((i) => i.value));

  const polar = (r: number, deg: number) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
  };
  const formatValue = (value: number) =>
    isCurrency ? formatCurrency(value) : `${formatNumber(value)}${unitLabel ? ` ${unitLabel}` : ''}`;
  const truncate = (text: string, max = 20) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

  let angleCursor = 0;
  const slices = activeItems.map((item, idx) => {
    const pct = (item.value / total) * 100;
    const sweep = Math.max(4, (item.value / total) * 360);
    const startAngle = angleCursor;
    const endAngle = idx === activeItems.length - 1 ? 360 : angleCursor + sweep;
    angleCursor = endAngle;

    const outerR = minOuterR + (item.value / maxVal) * (maxOuterR - minOuterR);
    const isFull = endAngle - startAngle >= 359.5;
    const p1 = polar(outerR, startAngle);
    const p2 = polar(outerR, endAngle - 0.8);
    const p3 = polar(innerR, endAngle - 0.8);
    const p4 = polar(innerR, startAngle);
    const largeArc = endAngle - startAngle > 180 ? 1 : 0;

    const d = isFull
      ? [
          `M ${cx} ${cy - outerR}`,
          `A ${outerR} ${outerR} 0 1 1 ${cx - 0.01} ${cy - outerR}`,
          `L ${cx - 0.01} ${cy - innerR}`,
          `A ${innerR} ${innerR} 0 1 0 ${cx} ${cy - innerR} Z`,
        ].join(' ')
      : [
          `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
          `A ${outerR} ${outerR} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
          `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
          `A ${innerR} ${innerR} 0 ${largeArc} 0 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)} Z`,
        ].join(' ');

    return { ...item, pct, d, outerR, mid: (startAngle + endAngle) / 2 };
  });

  // Leader-line labels outside the ring, spread apart so they never overlap
  const labels = slices.map((slice) => {
    const side: 1 | -1 = slice.mid < 180 ? 1 : -1;
    const anchor = polar(slice.outerR + 2, slice.mid);
    const elbow = polar(slice.outerR + 12, slice.mid);
    return { slice, side, anchor, elbow, y: Math.min(Math.max(elbow.y, 18), H - 18) };
  });
  ([1, -1] as const).forEach((side) => {
    const group = labels.filter((l) => l.side === side).sort((x, y) => x.y - y.y);
    group.forEach((l, k) => {
      if (k > 0 && l.y - group[k - 1].y < labelGap) l.y = group[k - 1].y + labelGap;
    });
    for (let k = group.length - 1; k >= 0; k--) {
      const maxY = H - 18 - (group.length - 1 - k) * labelGap;
      if (group[k].y > maxY) group[k].y = maxY;
    }
  });
  const labelEndX = (side: 1 | -1) => cx + side * (maxOuterR + 24);

  return (
    <div className="w-full">
      <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto block h-auto w-full max-w-[540px] overflow-visible">
        {slices.map((slice, idx) => {
          const isHovered = hoveredIdx === idx;
          return (
            <Tooltip key={slice.name} title={`${slice.name}: ${formatValue(slice.value)} (${slice.pct.toFixed(1)}%)`}>
              <motion.path
                d={slice.d}
                fill={slice.color}
                stroke={token.colorBgContainer}
                strokeWidth={2}
                style={{ transformOrigin: `${cx}px ${cy}px`, cursor: 'pointer' }}
                initial={reduceMotion ? false : { scale: 0.75, opacity: 0 }}
                animate={{ scale: isHovered ? 1.05 : 1, opacity: 1 }}
                transition={{ duration: 0.35, delay: reduceMotion ? 0 : idx * 0.06 }}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
              />
            </Tooltip>
          );
        })}

        {labels.map(({ slice, side, anchor, elbow, y }) => {
          const endX = labelEndX(side);
          const textX = endX + side * 4;
          const textAnchor = side === 1 ? 'start' : 'end';
          return (
            <g key={`label-${slice.name}`} style={{ pointerEvents: 'none' }}>
              <polyline
                points={`${anchor.x.toFixed(1)},${anchor.y.toFixed(1)} ${elbow.x.toFixed(1)},${elbow.y.toFixed(1)} ${endX.toFixed(1)},${y.toFixed(1)}`}
                fill="none"
                stroke={slice.color}
                strokeWidth={1}
              />
              <text x={textX} y={y - 2} textAnchor={textAnchor} fontSize={10.5} fontWeight={600} fill={token.colorText}>
                <title>{slice.name}</title>
                {truncate(slice.name)}
              </text>
              <text x={textX} y={y + 11} textAnchor={textAnchor} fontSize={10} fill={token.colorTextSecondary}>
                {formatValue(slice.value)} · {slice.pct.toFixed(1)}%
              </text>
            </g>
          );
        })}

        {(centerValue || centerLabel) && (
          <g style={{ pointerEvents: 'none' }} textAnchor="middle">
            {centerValue && (
              <text x={cx} y={centerLabel ? cy + 2 : cy + 7} fontSize={21} fontWeight={800} fill={token.colorText}>
                {centerValue}
              </text>
            )}
            {centerLabel && (
              <text x={cx} y={cy + 15} fontSize={9.5} fill={token.colorTextSecondary}>
                {centerLabel}
              </text>
            )}
          </g>
        )}
      </svg>

      {showZeroItems && zeroItems.length > 0 && (
        <div className="mt-1 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px]" style={{ color: token.colorTextSecondary }}>
          {zeroItems.map((item) => (
            <span key={item.name} className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: item.color }} />
              {item.name}: {formatValue(0)} (0%)
            </span>
          ))}
        </div>
      )}
    </div>
  );
});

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
  const [summaryDonutTab, setSummaryDonutTab] = useState<SummaryDonutTab>('share');
  const [productMetric, setProductMetric] = useState<ProductMetric>('quantity');
  const [empTab, setEmpTab] = useState<EmployeeTab>('revenue');
  const [storeMetric, setStoreMetric] = useState<StoreMetric>('revenue');
  const [drawerReceipt, setDrawerReceipt] = useState<HighestValueReceiptResponse | null>(null);
  const [chartReady, setChartReady] = useState(false);

  const acAccess = useFunctionAccessSet([OVERVIEW_VIEW, OVERVIEW_FILTER]);

  // Numbers wait for the hero chart's `load` event; the timer is only a safety net.
  useEffect(() => {
    if (!data) return;
    const timer = window.setTimeout(() => setChartReady(true), CHART_READY_FALLBACK_MS);
    return () => window.clearTimeout(timer);
  }, [data]);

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
    setChartReady(false);

    void fetchOverviewData(query)
      .then((result) => {
        if (active) setData(result);
      })
      .catch((requestError: unknown) => {
        if (active) {
          const errorMessage =
            requestError instanceof Error ? requestError.message : t('ov_load_failed_desc');
          setError(errorMessage);
          message.error({ title: t('ov_load_failed_title'), description: errorMessage });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [query, reloadKey, t]);

  const handleSearch = (values: OverviewFilters) => {
    const sites = values.maSites?.map((site) => site.trim()).filter(Boolean) || [];
    const from = values.dateRange?.[0];
    const to = values.dateRange?.[1];

    const params = new URLSearchParams();
    params.set('searched', '1');
    if (sites.length > 0) params.set('storeId', sites.join(','));
    if (from?.isValid()) params.set('fromDate', from.format(DATE_KEY_FORMAT));
    if (to?.isValid()) params.set('toDate', to.format(DATE_KEY_FORMAT));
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

  const handleHeroChartLoad = useCallback(() => setChartReady(true), []);

  const heroMetricOptions = useMemo(
    () => [
      { label: t('ov_money_tab'), value: 'money' },
      { label: t('ov_volume_tab'), value: 'volume' },
    ],
    [t],
  );
  const heroAxisOptions = useMemo(
    () => [
      { label: t('ov_by_day'), value: 'daily' },
      { label: t('ov_by_store'), value: 'stores' },
    ],
    [t],
  );
  const summaryTabOptions = useMemo(
    () => [
      { label: t('ov_receipt_types'), value: 'share' },
      { label: t('ov_trend_tab'), value: 'trend' },
    ],
    [t],
  );
  const productMetricOptions = useMemo(
    () => [
      { label: t('ov_qty_sold'), value: 'quantity' },
      { label: t('ov_line_amount'), value: 'amount' },
      { label: t('ov_receipt_count_col'), value: 'receipts' },
      { label: t('ov_discount'), value: 'discount' },
    ],
    [t],
  );
  const employeeTabOptions = useMemo(
    () => [
      { label: t('ov_emp_tab_revenue'), value: 'revenue' },
      { label: t('ov_emp_tab_invoices'), value: 'invoices' },
      { label: t('ov_emp_tab_highest'), value: 'highest' },
    ],
    [t],
  );
  const storeMetricOptions = useMemo(
    () => [
      { label: t('ov_revenue'), value: 'revenue' },
      { label: t('ov_qty_sold'), value: 'quantity' },
      { label: t('ov_discount'), value: 'discount' },
      { label: t('ov_total_receipts'), value: 'receipts' },
    ],
    [t],
  );
  // Preset ranges are functions, so "today" is evaluated when picked, not on every render.
  const datePresets = useMemo(
    () => [
      { label: t('ofb_today'), value: dayRange(() => dayjs().startOf('day'), () => dayjs().endOf('day')) },
      {
        label: t('ofb_yesterday'),
        value: dayRange(() => dayjs().subtract(1, 'day').startOf('day'), () => dayjs().subtract(1, 'day').endOf('day')),
      },
      { label: t('ofb_days_3'), value: dayRange(() => dayjs().subtract(2, 'day').startOf('day'), () => dayjs().endOf('day')) },
      { label: t('ofb_days_7'), value: dayRange(() => dayjs().subtract(6, 'day').startOf('day'), () => dayjs().endOf('day')) },
      { label: t('ofb_this_week'), value: dayRange(() => dayjs().startOf('week'), () => dayjs().endOf('week')) },
      { label: t('ofb_this_month'), value: dayRange(() => dayjs().startOf('month'), () => dayjs().endOf('month')) },
      {
        label: t('ofb_last_month'),
        value: dayRange(
          () => dayjs().subtract(1, 'month').startOf('month'),
          () => dayjs().subtract(1, 'month').endOf('month'),
        ),
      },
    ],
    [t],
  );

  const { dailySeries, storeSeries, totals } = useMemo(
    () => aggregateStats(data?.dailyStoreStats ?? []),
    [data?.dailyStoreStats],
  );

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
            { name: t('ov_revenue'), color: PALETTE.indigo, data: heroSource.map((d) => d.revenue) },
            { name: t('ov_discount'), color: PALETTE.amber, data: heroSource.map((d) => d.discount) },
          ]
        : [
            { name: t('ov_qty_sold'), color: PALETTE.blue, data: heroSource.map((d) => d.quantity) },
            { name: t('ov_total_receipts'), color: PALETTE.emerald, data: heroSource.map((d) => d.receipts) },
          ],
      isCurrency: isMoney,
      height: CHART_HEIGHT.hero,
      rotateLabels: resolvedHeroAxis === 'stores',
      showLegend: true,
      reduceMotion,
      token,
      onLoad: handleHeroChartLoad,
    });
  }, [handleHeroChartLoad, heroMetric, heroSource, reduceMotion, resolvedHeroAxis, t, token]);

  // Business types (`Bán lẻ`, `Bán sỉ`, `Nhập đổi`) — real data from `summary.receiptBreakdown` & `dailyStoreStats`
  useEffect(() => {
    if (data && !heroLineOptions) setChartReady(true);
  }, [data, heroLineOptions]);

  const summaryDonutItems = useMemo<DonutSliceItem[]>(() => {
    if (!data) return [];
    const rb = data.summary.receiptBreakdown;
    return [
      { name: t('ov_retail_export'), value: rb.retailExportCount || totals.retail, color: PALETTE.indigo },
      { name: t('ov_wholesale_export'), value: rb.wholesaleExportCount || totals.wholesale, color: PALETTE.amber },
      { name: t('ov_exchange_import'), value: rb.exchangeImportCount || totals.exchange, color: PALETTE.rose },
    ];
  }, [data, t, totals]);

  const businessTypeLineOptions = useMemo<Highcharts.Options | null>(() => {
    const axisSource = dailySeries.length > 1 ? dailySeries : storeSeries;
    if (axisSource.length === 0) return null;
    return buildLineChartOptions({
      categories: axisSource.map((d) => d.label),
      series: [
        { name: t('ov_retail_export'), color: PALETTE.indigo, data: axisSource.map((d) => d.retail) },
        { name: t('ov_wholesale_export'), color: PALETTE.amber, data: axisSource.map((d) => d.wholesale) },
        { name: t('ov_exchange_import'), color: PALETTE.rose, data: axisSource.map((d) => d.exchange) },
      ],
      isCurrency: false,
      height: CHART_HEIGHT.trend,
      rotateLabels: dailySeries.length <= 1,
      showLegend: true,
      reduceMotion,
      token,
    });
  }, [dailySeries, reduceMotion, storeSeries, t, token]);

  // 4 Summary Cards — strictly real data only (no invented lines for QR payments or single-day store count)
  const summaryMetricCards = useMemo(() => {
    if (!data) return [];
    const s = data.summary;
    const axisSource = dailySeries.length > 1 ? dailySeries : storeSeries;
    const categories = axisSource.map((d) => d.label);
    const payRateNum = s.totalInvoices > 0 ? Number(((s.totalPaymentSuccess / s.totalInvoices) * 100).toFixed(1)) : 0;

    return [
      {
        key: 'inv',
        title: t('ov_invoices_and_receipts'),
        numericValue: s.totalInvoices,
        sub: t('ov_invoices_and_receipts_sub', {
          total: formatNumber(s.receiptBreakdown.totalCount),
          retail: formatNumber(s.receiptBreakdown.retailExportCount),
          wholesale: formatNumber(s.receiptBreakdown.wholesaleExportCount),
          exchange: formatNumber(s.receiptBreakdown.exchangeImportCount),
        }),
        color: PALETTE.indigo,
        bg: ARTWORK.amber,
        icon: <Receipt className="h-4 w-4" />,
        progressPercent: null as number | null,
        chartOptions: buildLineChartOptions({
          categories,
          series: [{ name: t('ov_total_receipts'), color: PALETTE.indigo, data: axisSource.map((d) => d.receipts) }],
          isCurrency: false,
          height: CHART_HEIGHT.spark,
          compact: true,
          showLegend: false,
          reduceMotion,
          token,
        }),
      },
      {
        key: 'qty',
        title: t('ov_total_qty_sold'),
        numericValue: s.totalQuantitySold,
        sub: t('ov_total_qty_sold_sub'),
        color: PALETTE.blue,
        bg: ARTWORK.filter,
        icon: <ShoppingBag className="h-4 w-4" />,
        progressPercent: null as number | null,
        chartOptions: buildLineChartOptions({
          categories,
          series: [{ name: t('ov_total_qty_sold'), color: PALETTE.blue, data: axisSource.map((d) => d.quantity) }],
          isCurrency: false,
          height: CHART_HEIGHT.spark,
          compact: true,
          showLegend: false,
          reduceMotion,
          token,
        }),
      },
      {
        key: 'pay',
        title: t('ov_qr_payment_success'),
        numericValue: s.totalPaymentSuccess,
        sub: t('ov_qr_payment_sub', { rate: payRateNum, total: formatNumber(s.totalInvoices) }),
        color: PALETTE.emerald,
        bg: ARTWORK.emerald,
        icon: <CheckCircle2 className="h-4 w-4" />,
        progressPercent: payRateNum,
        chartOptions: null as Highcharts.Options | null,
      },
      {
        key: 'store',
        title: t('ov_active_stores'),
        numericValue: s.totalSellingStores,
        sub: t('ov_stores_with_sales'),
        color: PALETTE.rose,
        bg: ARTWORK.plain,
        icon: <Store className="h-4 w-4" />,
        progressPercent: null as number | null,
        chartOptions: null as Highcharts.Options | null,
      },
    ];
  }, [dailySeries, data, reduceMotion, storeSeries, t, token]);

  // `highestValueReceipt` Line Chart
  const highestReceiptLineOptions = useMemo<Highcharts.Options | null>(() => {
    const details = data?.highestValueReceipt?.details ?? [];
    if (details.length === 0) return null;
    return buildLineChartOptions({
      categories: details.map((d, i) => `#${i + 1} ${d.productCode ? `[${d.productCode}] ` : ''}${d.productDisplayName}`),
      series: [
        { name: t('ov_unit_price'), color: PALETTE.indigo, data: details.map((d) => d.unitPrice) },
        { name: t('ov_net_amount'), color: PALETTE.rose, data: details.map((d) => d.netAmount) },
        { name: t('ov_discount'), color: PALETTE.amber, data: details.map((d) => d.discountAmount) },
      ],
      isCurrency: true,
      height: CHART_HEIGHT.receipt,
      rotateLabels: true,
      showLegend: true,
      reduceMotion,
      token,
    });
  }, [data?.highestValueReceipt?.details, reduceMotion, t, token]);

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
      quantity: { label: t('ov_qty_sold'), color: PALETTE.emerald, isCurrency: false, pick: (p) => p.totalQuantitySold },
      amount: { label: t('ov_line_amount'), color: PALETTE.indigo, isCurrency: true, pick: (p) => p.totalLineAmount },
      receipts: { label: t('ov_receipt_count_col'), color: PALETTE.blue, isCurrency: false, pick: (p) => p.totalReceipts },
      discount: { label: t('ov_discount'), color: PALETTE.amber, isCurrency: true, pick: (p) => p.totalDiscount },
    };
    const active = cfg[productMetric];
    return buildLineChartOptions({
      categories: productRows.map((p) => `#${p.rank} ${p.productDisplayName}`),
      series: [{ name: active.label, color: active.color, data: productRows.map(active.pick) }],
      isCurrency: active.isCurrency,
      height: CHART_HEIGHT.ranking,
      rotateLabels: true,
      showLegend: false,
      reduceMotion,
      token,
    });
  }, [productMetric, productRows, reduceMotion, t, token]);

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

    const top4 = productRows.slice(0, DONUT_TOP_N).map((p, i) => ({
      name: `${p.productCode ? `[${p.productCode}] ` : ''}${p.productDisplayName}`,
      value: pick(p),
      color: CHART_COLORS[i],
    }));
    const rest = productRows.slice(DONUT_TOP_N).reduce((sum, p) => sum + pick(p), 0);
    if (rest > 0) top4.push({ name: t('ov_other_products'), value: rest, color: PALETTE.slate });
    return top4;
  }, [productMetric, productRows, t]);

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
        series: [{ name: t('ov_col_invoice_count'), color: PALETTE.emerald, data: employeeRows.map((e) => e.totalInvoices) }],
        isCurrency: false,
        height: CHART_HEIGHT.ranking,
        rotateLabels: true,
        showLegend: false,
        reduceMotion,
        token,
      });
    }
    return buildLineChartOptions({
      categories,
      series: [
        { name: t('ov_total_revenue'), color: PALETTE.indigo, data: employeeRows.map((e) => e.totalRevenue) },
        { name: t('ov_emp_tab_highest'), color: PALETTE.rose, data: employeeRows.map((e) => e.highestInvoiceValue) },
      ],
      isCurrency: true,
      height: CHART_HEIGHT.ranking,
      rotateLabels: true,
      showLegend: true,
      reduceMotion,
      token,
    });
  }, [empTab, employeeRows, reduceMotion, t, token]);

  const employeeDonutItems = useMemo<DonutSliceItem[]>(() => {
    if (employeeRows.length === 0) return [];
    const pick = (e: EmployeeTableRow) =>
      empTab === 'invoices' ? e.totalInvoices : empTab === 'highest' ? e.highestInvoiceValue : e.totalRevenue;
    const top4 = employeeRows.slice(0, DONUT_TOP_N).map((e, i) => ({
      name: `${e.employeeCode ? `[${e.employeeCode}] ` : ''}${e.employeeDisplayName}`,
      value: pick(e),
      color: CHART_COLORS[i],
    }));
    const rest = employeeRows.slice(DONUT_TOP_N).reduce((sum, e) => sum + pick(e), 0);
    if (rest > 0) top4.push({ name: t('ov_other_employees'), value: rest, color: PALETTE.slate });
    return top4;
  }, [empTab, employeeRows, t]);

  // `dailyStoreStats` Line Chart & SmartTable rows
  const storeStatsChart = useMemo(() => {
    if (!data?.dailyStoreStats.length || dailySeries.length === 0) {
      return { storeCount: 0, multiDay: false, options: null as Highcharts.Options | null };
    }

    if (dailySeries.length === 1) {
      const cfg: Record<StoreMetric, { label: string; color: string; isCurrency: boolean; pick: (s: (typeof storeSeries)[number]) => number }> = {
        revenue: { label: t('ov_revenue'), color: PALETTE.indigo, isCurrency: true, pick: (s) => s.revenue },
        quantity: { label: t('ov_qty_sold'), color: PALETTE.blue, isCurrency: false, pick: (s) => s.quantity },
        discount: { label: t('ov_discount'), color: PALETTE.amber, isCurrency: true, pick: (s) => s.discount },
        receipts: { label: t('ov_total_receipts'), color: PALETTE.emerald, isCurrency: false, pick: (s) => s.receipts },
      };
      const active = cfg[storeMetric];
      return {
        storeCount: storeSeries.length,
        multiDay: false,
        options: buildLineChartOptions({
          categories: storeSeries.map((s) => s.label),
          series: [{ name: active.label, color: active.color, data: storeSeries.map(active.pick) }],
          isCurrency: active.isCurrency,
          height: CHART_HEIGHT.hero,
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
      const dateKey = getDateInfo(row.statDate).key;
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
        height: CHART_HEIGHT.daily,
        showLegend: true,
        scrollableLegend: true,
        reduceMotion,
        token,
      }),
    };
  }, [dailySeries, data?.dailyStoreStats, reduceMotion, storeMetric, storeSeries, t, token]);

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
        title: t('ov_col_rank'),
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
        title: t('ov_col_product_codes'),
        dataIndex: 'productCode',
        width: 280,
        searchable: true,
        searchText: (r) => formatProductCodePair(r.productCode, r.barcode),
        exportValue: (r) => formatProductCodePair(r.productCode, r.barcode),
        render: (_, r) => <BracketCodes codes={[r.productCode, r.barcode]} />,
      },
      {
        key: 'productDisplayName',
        title: t('ov_col_product_name'),
        dataIndex: 'productDisplayName',
        width: 250,
        searchable: true,
        ellipsis: true,
        render: (val: string) => <Text strong className="text-xs">{val}</Text>,
      },
      {
        key: 'unit',
        title: t('ov_col_unit'),
        dataIndex: 'unit',
        width: 80,
        align: 'center',
        render: (val?: string | null) => val || '—',
      },
      {
        key: 'sellingPrice',
        title: t('ov_unit_price'),
        dataIndex: 'sellingPrice',
        width: 120,
        align: 'right',
        sorter: (a, b) => a.sellingPrice - b.sellingPrice,
        render: (val: number) => formatCurrency(val),
      },
      {
        key: 'totalQuantitySold',
        title: t('ov_qty_sold'),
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
        title: t('ov_receipt_count_col'),
        dataIndex: 'totalReceipts',
        width: 105,
        align: 'right',
        sorter: (a, b) => a.totalReceipts - b.totalReceipts,
        render: (val: number) => formatNumber(val),
      },
      {
        key: 'totalDiscount',
        title: t('ov_discount'),
        dataIndex: 'totalDiscount',
        width: 120,
        align: 'right',
        sorter: (a, b) => a.totalDiscount - b.totalDiscount,
        render: (val: number) => formatCurrency(val),
      },
      {
        key: 'totalLineAmount',
        title: t('ov_line_amount'),
        dataIndex: 'totalLineAmount',
        width: 140,
        align: 'right',
        sorter: (a, b) => a.totalLineAmount - b.totalLineAmount,
        render: (val: number) => <Text strong>{formatCurrency(val)}</Text>,
      },
    ],
    [t],
  );

  const employeeColumns = useMemo<SmartTableColumn<EmployeeTableRow>[]>(
    () => [
      {
        key: 'rank',
        title: t('ov_col_rank'),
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
        title: t('ov_col_employee'),
        dataIndex: 'employeeDisplayName',
        width: 265,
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
            <span className="select-text text-[13px] font-semibold">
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
        title: t('ov_total_revenue'),
        dataIndex: 'totalRevenue',
        width: 150,
        align: 'right',
        sorter: (a, b) => a.totalRevenue - b.totalRevenue,
        render: (val: number) => <Text strong>{formatCurrency(val)}</Text>,
      },
      {
        key: 'totalInvoices',
        title: t('ov_col_invoice_count'),
        dataIndex: 'totalInvoices',
        width: 110,
        align: 'right',
        sorter: (a, b) => a.totalInvoices - b.totalInvoices,
        render: (val: number) => formatNumber(val),
      },
      {
        key: 'highestInvoiceValue',
        title: t('ov_emp_tab_highest'),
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
        title: t('ov_col_store_receipt'),
        width: 330,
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
              <Text strong className="select-text text-[13px]">{row.highestValueReceipt.storeDisplayName}</Text>
              <BracketCodes codes={[row.highestValueReceipt.siteNo, row.highestValueReceipt.receiptNo]} />
            </div>
          ) : (
            '—'
          ),
      },
      {
        key: 'actions',
        title: t('ov_col_actions'),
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
              {t('ov_view_receipt')}
            </Button>
          ) : null,
      },
    ],
    [t],
  );

  const dailyStoreColumns = useMemo<SmartTableColumn<DailyStoreTableRow>[]>(
    () => [
      {
        key: 'statDate',
        title: t('ov_col_date'),
        dataIndex: 'statDate',
        width: 115,
        searchable: true,
        searchText: (r) => dayjs(r.statDate).format(DATE_LABEL_FORMAT),
        exportValue: (r) => dayjs(r.statDate).format(DATE_LABEL_FORMAT),
        sorter: (a, b) => a.statDate.localeCompare(b.statDate),
        render: (val: string) => dayjs(val).format(DATE_LABEL_FORMAT),
      },
      {
        key: 'storeDisplayName',
        title: t('ov_col_store_name'),
        dataIndex: 'storeDisplayName',
        width: 240,
        searchable: true,
        ellipsis: true,
        sorter: (a, b) => a.storeDisplayName.localeCompare(b.storeDisplayName),
      },
      {
        key: 'storeCode',
        title: t('ov_col_store_code'),
        dataIndex: 'storeCode',
        width: 115,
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
        title: t('ov_revenue'),
        dataIndex: 'totalRevenue',
        width: 150,
        align: 'right',
        sorter: (a, b) => a.totalRevenue - b.totalRevenue,
        render: (val: number) => <Text strong>{formatCurrency(val)}</Text>,
      },
      {
        key: 'totalQuantitySold',
        title: t('ov_qty_sold'),
        dataIndex: 'totalQuantitySold',
        width: 105,
        align: 'right',
        sorter: (a, b) => a.totalQuantitySold - b.totalQuantitySold,
        render: (val: number) => formatNumber(val),
      },
      {
        key: 'totalDiscount',
        title: t('ov_discount'),
        dataIndex: 'totalDiscount',
        width: 135,
        align: 'right',
        sorter: (a, b) => a.totalDiscount - b.totalDiscount,
        render: (val: number) => formatCurrency(val),
      },
      {
        key: 'totalCount',
        title: t('ov_total_receipts'),
        width: 110,
        align: 'right',
        exportValue: (r) => r.receiptBreakdown.totalCount,
        sorter: (a, b) => a.receiptBreakdown.totalCount - b.receiptBreakdown.totalCount,
        render: (_, row) => formatNumber(row.receiptBreakdown.totalCount),
      },
      {
        key: 'breakdown',
        title: t('ov_col_breakdown'),
        width: 195,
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
    [t],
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
        title: t('ov_col_product_codes'),
        dataIndex: 'productCode',
        width: 280,
        searchable: true,
        searchText: (r) => formatProductCodePair(r.productCode, r.barcode),
        exportValue: (r) => formatProductCodePair(r.productCode, r.barcode),
        render: (_, r) => <BracketCodes codes={[r.productCode, r.barcode]} />,
      },
      {
        key: 'productDisplayName',
        title: t('ov_col_product_name'),
        dataIndex: 'productDisplayName',
        width: 230,
        searchable: true,
        ellipsis: true,
        render: (val: string) => <Text strong className="text-xs">{val}</Text>,
      },
      {
        key: 'unit',
        title: t('ov_col_unit'),
        dataIndex: 'unit',
        width: 75,
        align: 'center',
        render: (val?: string | null) => val || '—',
      },
      {
        key: 'quantity',
        title: t('ov_qty'),
        dataIndex: 'quantity',
        width: 80,
        align: 'right',
        sorter: (a, b) => a.quantity - b.quantity,
        render: (val: number) => formatNumber(val),
      },
      {
        key: 'unitPrice',
        title: t('ov_unit_price'),
        dataIndex: 'unitPrice',
        width: 120,
        align: 'right',
        sorter: (a, b) => a.unitPrice - b.unitPrice,
        render: (val: number) => formatCurrency(val),
      },
      {
        key: 'lineTotal',
        title: t('ov_line_amount'),
        dataIndex: 'lineTotal',
        width: 125,
        align: 'right',
        sorter: (a, b) => a.lineTotal - b.lineTotal,
        render: (val: number) => formatCurrency(val),
      },
      {
        key: 'discountAmount',
        title: t('ov_discount'),
        dataIndex: 'discountAmount',
        width: 115,
        align: 'right',
        sorter: (a, b) => a.discountAmount - b.discountAmount,
        render: (val: number) => formatCurrency(val),
      },
      {
        key: 'netAmount',
        title: t('ov_net_amount'),
        dataIndex: 'netAmount',
        width: 130,
        align: 'right',
        sorter: (a, b) => a.netAmount - b.netAmount,
        render: (val: number) => <Text strong>{formatCurrency(val)}</Text>,
      },
    ],
    [t],
  );

  return (
    <PageContainer noCard>
      {!acAccess[OVERVIEW_VIEW] ? (
        <Navigate to={errorPath(403)} replace />
      ) : (
        <div className="flex flex-col gap-5 sm:gap-6">
          {acAccess[OVERVIEW_FILTER] && (
            <Card
              className="rounded-2xl shadow-xs"
              style={{ borderColor: token.colorBorderSecondary, backgroundColor: token.colorBgContainer, marginBottom: 4 }}
              styles={{ body: { padding: '18px 20px' } }}
            >
              <Form form={form} layout="vertical" initialValues={{ maSites: [] }} onFinish={handleSearch}>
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
                      notFoundContent={siteLoading ? t('ov_loading_stores') : t('ov_no_stores')}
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
                      inputReadOnly={IS_COARSE_POINTER}
                      className="w-full"
                      format={DATE_LABEL_FORMAT}
                      placeholder={[t('ofb_from'), t('ofb_to')]}
                      placement="bottomLeft"
                      classNames={{ popup: { root: 'mobile-responsive-picker' } }}
                      presets={datePresets}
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
                      {t('refresh')}
                    </Button>
                    <Button type="primary" htmlType="submit" icon={<SearchOutlined />}>
                      {t('ofb_submit')}
                    </Button>
                  </div>
                </div>
              </Form>
            </Card>
          )}

          {loading && (
            <div className="flex min-h-[240px] items-center justify-center rounded-2xl border" style={{ borderColor: token.colorBorderSecondary, backgroundColor: token.colorBgContainer }}>
              <Spin />
            </div>
          )}

          {!loading && error && (
            <Card className="rounded-2xl shadow-xs" style={{ borderColor: token.colorBorderSecondary }}>
              <Empty description={error}>
                <Button size="small" icon={<ReloadOutlined />} onClick={() => setReloadKey((key) => key + 1)}>
                  {t('ov_retry')}
                </Button>
              </Empty>
            </Card>
          )}

          {!loading && !error && !data && (
            <Card className="rounded-2xl shadow-xs" style={{ borderColor: token.colorBorderSecondary }}>
              <Empty description={t('no_data')} />
            </Card>
          )}

          {!loading && data && (
            <div className="flex flex-col gap-5 sm:gap-6">
              {/* Row 1: 4 summary metric cards (strictly real data) */}
              <Row gutter={[16, 16]}>
                {summaryMetricCards.map((card, idx) => (
                  <Col key={card.key} xs={24} sm={12} xl={6}>
                    <SectionCard artwork={card.bg} index={idx} padding={16} fullHeight lift bodyStyle={BODY_METRIC}>
                      <div>
                        <div className="relative z-10 flex items-center justify-between gap-2">
                          <Text type="secondary" className="text-[13px] font-medium">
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
                          <Text strong className="block tabular-nums" style={METRIC_VALUE_STYLE}>
                            <CountUpNumber
                              value={card.numericValue}
                              reduceMotion={reduceMotion}
                              start={chartReady}
                              delay={countDelay(idx + 2)}
                            />
                          </Text>
                          <Text type="secondary" className="mt-0.5 block truncate text-[11px]" title={card.sub}>
                            {card.sub}
                          </Text>
                        </div>
                      </div>

                      <div className="relative z-10 mt-3">
                        {card.chartOptions ? (
                          <LazyChart options={card.chartOptions} />
                        ) : card.progressPercent !== null ? (
                          <div className="flex h-[68px] flex-col justify-end pb-1">
                            <Progress
                              percent={card.progressPercent}
                              strokeColor={card.color}
                              size={['100%', 8]}
                              showInfo={false}
                            />
                            <div
                              className="mt-1.5 flex items-center justify-between text-[11px]"
                              style={{ color: token.colorTextSecondary }}
                            >
                              <span>{t('ov_qr_payment_success')}</span>
                              <span className="font-semibold tabular-nums" style={{ color: card.color }}>
                                {card.progressPercent}%
                              </span>
                            </div>
                          </div>
                        ) : card.key === 'store' && storeSeries.length > 0 ? (
                          <TopStoresMini items={storeSeries.slice(0, TOP_STORES_COUNT)} color={card.color} token={token} />
                        ) : (
                          <div className="h-[68px]" />
                        )}
                      </div>
                    </SectionCard>
                  </Col>
                ))}
              </Row>

              {/* Row 2: hero line chart + business-type donut/trend */}
              <Row gutter={[16, 16]} align="stretch">
                <Col xs={24} xl={16}>
                  <SectionCard artwork={ARTWORK.hero} index={4} fullHeight>
                    <div className="relative z-10 flex flex-wrap items-start justify-between gap-3">
                      <div className="flex flex-wrap items-end gap-x-10 gap-y-3">
                        <div>
                          <Text type="secondary" className="block text-sm font-medium">
                            {t('ov_total_revenue')}
                          </Text>
                          <Text strong className="block tabular-nums" style={HERO_REVENUE_STYLE}>
                            <CountUpNumber
                              value={data.summary.totalRevenue}
                              isCurrency
                              reduceMotion={reduceMotion}
                              start={chartReady}
                              delay={countDelay(0)}
                            />
                          </Text>
                        </div>
                        <div>
                          <Text type="secondary" className="block text-sm font-medium">
                            {t('ov_total_discount')}
                          </Text>
                          <Text strong className="block tabular-nums" style={HERO_DISCOUNT_STYLE}>
                            <CountUpNumber
                              value={data.summary.totalDiscount}
                              isCurrency
                              reduceMotion={reduceMotion}
                              start={chartReady}
                              delay={countDelay(1)}
                            />
                          </Text>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Segmented
                          size="small"
                          value={heroMetric}
                          onChange={(val) => setHeroMetric(val as HeroMetricGroup)}
                          options={heroMetricOptions}
                        />
                        <Segmented
                          size="small"
                          value={resolvedHeroAxis}
                          onChange={(val) => setHeroView(val as 'daily' | 'stores')}
                          options={heroAxisOptions}
                        />
                      </div>
                    </div>

                    <div className="relative z-10 mt-3">
                      {heroLineOptions ? (
                        <LazyChart options={heroLineOptions} eager />
                      ) : (
                        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('ov_no_chart_data')} />
                      )}
                    </div>
                  </SectionCard>
                </Col>

                <Col xs={24} xl={8}>
                  <SectionCard artwork={ARTWORK.emerald} index={5} fullHeight bodyStyle={BODY_COLUMN}>
                    <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
                      <Text strong className="text-base font-semibold">
                        {t('ov_donut_title')}
                      </Text>
                      <Segmented
                        size="small"
                        value={summaryDonutTab}
                        onChange={(val) => setSummaryDonutTab(val as SummaryDonutTab)}
                        options={summaryTabOptions}
                      />
                    </div>

                    <div className="relative z-10 mt-2 flex flex-1 flex-col justify-center">
                      {summaryDonutTab === 'share' ? (
                        summaryDonutItems.some((i) => i.value > 0) ? (
                          <>
                            <VariableRadiusDonut
                              showZeroItems={false}
                              items={summaryDonutItems}
                              isCurrency={false}
                              unitLabel={t('ov_receipt_unit')}
                              centerValue={formatNumber(summaryDonutItems.reduce((sum, item) => sum + item.value, 0))}
                              centerLabel={t('ov_total_receipts')}
                              reduceMotion={reduceMotion}
                              token={token}
                            />
                            <BusinessTypeTiles items={summaryDonutItems} reduceMotion={reduceMotion} start={chartReady} />
                          </>
                        ) : (
                          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('no_data')} />
                        )
                      ) : businessTypeLineOptions ? (
                        <LazyChart options={businessTypeLineOptions} eager />
                      ) : (
                        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('no_data')} />
                      )}
                    </div>
                  </SectionCard>
                </Col>
              </Row>

              {/* Row 3: highest value receipt */}
              <SectionCard artwork={ARTWORK.amber} index={6}>
                <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="flex h-7 w-7 items-center justify-center rounded-lg"
                      style={{ backgroundColor: `${PALETTE.rose}16`, color: PALETTE.rose }}
                    >
                      <FileText className="h-4 w-4" />
                    </span>
                    <Text strong className="text-base font-semibold">
                      {t('ov_highest_receipt_title')}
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
                      {t('ov_view_receipt_lines_count', { count: data.highestValueReceipt.details.length })}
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
                          {t('ov_staff_short')}:{' '}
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
                          <Text type="secondary" className="block text-[11px]">{t('ov_receipt_value')}</Text>
                          <Text strong className="text-lg font-bold text-rose-600 dark:text-rose-400">
                            {formatCurrency(data.highestValueReceipt.receiptValue)}
                          </Text>
                        </div>
                        <div>
                          <Text type="secondary" className="block text-[11px]">{t('ov_total_qty')}</Text>
                          <Text strong className="text-lg font-bold">
                            {formatNumber(data.highestValueReceipt.totalQuantity)}
                          </Text>
                        </div>
                        <div>
                          <Text type="secondary" className="block text-[11px]">{t('ov_total_discount')}</Text>
                          <Text strong className="text-lg font-bold">
                            {formatCurrency(data.highestValueReceipt.totalDiscount)}
                          </Text>
                        </div>
                      </div>
                    </div>

                    {highestReceiptLineOptions && <LazyChart options={highestReceiptLineOptions} />}
                  </div>
                ) : (
                  <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('ov_no_receipt_data')} />
                )}
              </SectionCard>

              {/* Row 4: products */}
              <SectionCard artwork={ARTWORK.emerald} index={7}>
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
                        {t('ov_top_products_title', { count: productRows.length })}
                      </Text>
                      {data.products.top1BestSelling && (
                        <Text type="secondary" className="select-text block text-xs">
                          {t('ov_top_1_label')}: <b>{data.products.top1BestSelling.productDisplayName}</b>{' '}
                          <BracketCodes
                            codes={[data.products.top1BestSelling.productCode, data.products.top1BestSelling.barcode]}
                          />{' '}
                          ({formatNumber(data.products.top1BestSelling.totalQuantitySold)} {data.products.top1BestSelling.unit || t('ov_product_unit_short')})
                        </Text>
                      )}
                    </div>
                  </div>
                  <Segmented
                    size="small"
                    value={productMetric}
                    onChange={(val) => setProductMetric(val as ProductMetric)}
                    options={productMetricOptions}
                  />
                </div>

                {productRows.length === 0 ? (
                  <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('ov_no_product_data')} className="relative z-10 my-6" />
                ) : (
                  <div className="relative z-10 mt-4 space-y-4">
                    <Row gutter={[16, 16]} align="middle">
                      <Col xs={24} xl={14}>
                        {productLineOptions && <LazyChart options={productLineOptions} />}
                      </Col>
                      <Col xs={24} xl={10}>
                        <VariableRadiusDonut
                          items={productDonutItems}
                          isCurrency={productMetric === 'amount' || productMetric === 'discount'}
                          unitLabel={productMetric === 'receipts' ? t('ov_receipt_unit') : productMetric === 'quantity' ? t('ov_product_unit_short') : ''}
                          reduceMotion={reduceMotion}
                          token={token}
                        />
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
              </SectionCard>

              {/* Row 5: employees */}
              <SectionCard artwork={ARTWORK.plain} index={8}>
                <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="flex h-7 w-7 items-center justify-center rounded-lg"
                      style={{ backgroundColor: `${PALETTE.indigo}16`, color: PALETTE.indigo }}
                    >
                      <UserCheck className="h-4 w-4" />
                    </span>
                    <Text strong className="text-base font-semibold">
                      {t('ov_top_employees_title', { count: employeeRows.length })}
                    </Text>
                  </div>
                  <Segmented
                    size="small"
                    value={empTab}
                    onChange={(val) => setEmpTab(val as EmployeeTab)}
                    options={employeeTabOptions}
                  />
                </div>

                {employeeRows.length === 0 ? (
                  <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('ov_no_employee_data')} className="relative z-10 my-6" />
                ) : (
                  <div className="relative z-10 mt-4 space-y-4">
                    <Row gutter={[16, 16]} align="middle">
                      <Col xs={24} xl={14}>
                        {employeeLineOptions && <LazyChart options={employeeLineOptions} />}
                      </Col>
                      <Col xs={24} xl={10}>
                        <VariableRadiusDonut
                          items={employeeDonutItems}
                          isCurrency={empTab !== 'invoices'}
                          unitLabel={empTab === 'invoices' ? t('ov_invoice_unit') : ''}
                          reduceMotion={reduceMotion}
                          token={token}
                        />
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
              </SectionCard>

              {/* Row 6: daily store stats */}
              <SectionCard artwork={ARTWORK.filter} index={9}>
                <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <Text strong className="text-base font-semibold">
                      {t('ov_daily_store_stats_title', { count: storeStatsChart.storeCount })}
                    </Text>
                    <Text type="secondary" className="block text-xs">
                      {storeStatsChart.multiDay
                        ? t('ov_daily_store_multi_hint')
                        : t('ov_daily_store_single_hint', {
                            count: storeStatsChart.storeCount,
                            date: dailySeries[0]?.label ?? '',
                          })}
                    </Text>
                  </div>
                  <Segmented
                    size="small"
                    value={storeMetric}
                    onChange={(val) => setStoreMetric(val as StoreMetric)}
                    options={storeMetricOptions}
                  />
                </div>

                <div className="relative z-10 mt-3">
                  {storeStatsChart.options ? (
                    <LazyChart options={storeStatsChart.options} />
                  ) : (
                    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('ov_no_store_daily_data')} />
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
              </SectionCard>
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
                {drawerReceipt ? t('ov_drawer_title_with_no', { no: drawerReceipt.receiptNo }) : t('ov_drawer_title')}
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
                    <Text type="secondary" className="block text-[11px]">{t('ov_drawer_store_label')}</Text>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs sm:text-sm">
                      <Text strong className="select-text text-xs sm:text-sm">{drawerReceipt.storeDisplayName}</Text>
                      <BracketCodes codes={[drawerReceipt.siteNo, drawerReceipt.receiptNo]} />
                    </div>
                  </div>
                  <div>
                    <Text type="secondary" className="block text-[11px]">{t('ov_drawer_employee_label')}</Text>
                    <div className="flex flex-wrap items-center gap-1 text-xs sm:text-sm">
                      {drawerReceipt.employeeCode && <BracketCodes codes={[drawerReceipt.employeeCode]} />}
                      <Text strong className="select-text text-xs sm:text-sm">{drawerReceipt.employeeDisplayName}</Text>
                    </div>
                  </div>
                  <div>
                    <Text type="secondary" className="block text-[11px]">{t('ov_drawer_business_label')}</Text>
                    <Text strong className="text-xs sm:text-sm">
                      {drawerReceipt.businessCaseDisplayName} · {drawerReceipt.businessTypeDisplayName}
                    </Text>
                  </div>
                  <div>
                    <Text type="secondary" className="block text-[11px]">{t('ov_receipt_value')}</Text>
                    <Text strong className="text-sm font-bold text-rose-600 dark:text-rose-400">
                      {formatCurrency(drawerReceipt.receiptValue)}
                    </Text>
                  </div>
                  <div>
                    <Text type="secondary" className="block text-[11px]">{t('ov_total_qty')}</Text>
                    <Text strong className="text-xs sm:text-sm">{t('ov_products_unit_suffix', { count: formatNumber(drawerReceipt.totalQuantity) })}</Text>
                  </div>
                  <div>
                    <Text type="secondary" className="block text-[11px]">{t('ov_total_discount')}</Text>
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