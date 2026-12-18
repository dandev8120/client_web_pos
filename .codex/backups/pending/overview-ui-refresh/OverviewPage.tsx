import { renderBranchOption } from '@/features/catalogs/components/CatalogOptionContent';
import { message } from '@/components/feedback/toastMessage';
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
  OverviewData,
  OverviewEmployeeMetric,
  OverviewRequestDto,
  OverviewStoreMetric,
} from '@/types/overviewContracts';
import {
  CalendarOutlined,
  CreditCardOutlined,
  FileDoneOutlined,
  ReloadOutlined,
  SearchOutlined,
  ShopOutlined,
  ShoppingOutlined,
  TagsOutlined,
  TrophyOutlined,
} from '@ant-design/icons';
import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import Highcharts from 'highcharts/es-modules/masters/highcharts.src.js';
import { HighchartsReact } from 'highcharts-react-official';
import 'highcharts/es-modules/masters/modules/heatmap.src.js';
import {
  Button,
  Card,
  Col,
  DatePicker,
  Empty,
  Form,
  Progress,
  Row,
  Select,
  Skeleton,
  Space,
  Statistic,
  Tag,
  Typography,
  theme,
} from 'antd';
import React, { useEffect, useMemo, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import PageContainer from '@/components/common/PageContainer';

const { Text, Title } = Typography;

interface OverviewFilters {
  maSites?: string[];
  dateRange?: [Dayjs | null, Dayjs | null] | null;
}

interface ChartPointMeta {
  productName: string;
  metricName: string;
  rawValue: number;
  share: number;
}

function formatNumber(value: number): string {
  return value.toLocaleString('vi-VN');
}

function formatCurrency(value: number): string {
  return `${formatNumber(value)} ₫`;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return entities[character];
  });
}

function getPointMeta(point: Highcharts.Point): ChartPointMeta | null {
  const custom = point.options.custom;
  if (!custom || typeof custom !== 'object') return null;
  const value = custom as Record<string, unknown>;
  if (
    typeof value.productName !== 'string' ||
    typeof value.metricName !== 'string' ||
    typeof value.rawValue !== 'number' ||
    typeof value.share !== 'number'
  ) {
    return null;
  }
  return {
    productName: value.productName,
    metricName: value.metricName,
    rawValue: value.rawValue,
    share: value.share,
  };
}

function getStoreLabel(store: OverviewStoreMetric): string {
  return store.storeName || `Cửa hàng ${store.maSite}`;
}

function getEmployeeLabel(employee: OverviewEmployeeMetric): string {
  return employee.employeeName.trim() || `Mã nhân viên ${employee.maNV}`;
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

function OverviewMetricCard({
  title,
  value,
  suffix,
  icon,
  color,
  currency = false,
}: Readonly<{
  title: string;
  value: number;
  suffix?: string;
  icon: React.ReactNode;
  color: string;
  currency?: boolean;
}>) {
  return (
    <Card className="h-full rounded-2xl border-slate-100 shadow-sm" styles={{ body: { padding: 20 } }}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <Text className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</Text>
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-50 text-lg"
          style={{ color }}
        >
          {icon}
        </span>
      </div>
      <Statistic
        value={value}
        formatter={(current) => (currency ? formatCurrency(Number(current)) : formatNumber(Number(current)))}
        suffix={suffix}
        valueStyle={{ color: '#0f172a', fontWeight: 700, fontSize: 24 }}
      />
    </Card>
  );
}

function SectionHeading({ title, description }: Readonly<{ title: string; description?: string }>) {
  return (
    <div className="mb-4">
      <Title level={5} className="!mb-1 !text-slate-800">
        {title}
      </Title>
      {description && (
        <Text type="secondary" className="text-xs">
          {description}
        </Text>
      )}
    </div>
  );
}

function StoreHighlight({
  title,
  store,
  metric,
  color,
}: Readonly<{
  title: string;
  store: OverviewStoreMetric;
  metric: string;
  color: string;
}>) {
  return (
    <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <Text className="text-xs font-semibold text-slate-500">{title}</Text>
        <TrophyOutlined style={{ color }} />
      </div>
      <Text strong className="block truncate text-sm text-slate-800" title={getStoreLabel(store)}>
        {getStoreLabel(store)}
      </Text>
      <Text className="mt-1 block text-xs text-slate-500">{metric}</Text>
    </div>
  );
}

function EmployeeHighlight({
  title,
  employee,
  metric,
}: Readonly<{
  title: string;
  employee: OverviewEmployeeMetric;
  metric: string;
}>) {
  return (
    <div className="rounded-xl border border-slate-100 p-4">
      <Text className="mb-2 block text-xs font-semibold text-slate-500">{title}</Text>
      <Text strong className="block truncate text-sm text-slate-800" title={getEmployeeLabel(employee)}>
        {getEmployeeLabel(employee)}
      </Text>
      <Text className="mt-1 block text-xs text-slate-500">{metric}</Text>
    </div>
  );
}

const OverviewPage: React.FC = () => {
  const { t } = useTranslation();
  const { token } = theme.useToken();
  const [form] = Form.useForm<OverviewFilters>();
  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState<OverviewRequestDto | null>(null);
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [tenantBranches, setTenantBranches] = useState<TenantBranch[]>(() => siteService.getTenantBranches());
  const acAccess = useFunctionAccessSet([OVERVIEW_VIEW, OVERVIEW_FILTER]);

  useEffect(() => {
    const syncTenantBranches = () => setTenantBranches(siteService.getTenantBranches());
    const handleStorage = (event: StorageEvent) => {
      if (!event.key || event.key === TENANT_BRANCHES_STORAGE_KEY) syncTenantBranches();
    };
    window.addEventListener(TENANT_BRANCHES_UPDATED_EVENT, syncTenantBranches);
    window.addEventListener('storage', handleStorage);
    syncTenantBranches();
    return () => {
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
          label: `${branch.maSite} (${siteName})`,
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
    const submitted =
      searchParams.get('searched') === '1' || Boolean(storeIds.length || fromDate || toDate);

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

  const productRows = useMemo(() => {
    if (!data) return [];
    return [...data.products.topSellingProducts]
      .sort((a, b) => b.totalRevenue - a.totalRevenue)
      .slice(0, 10);
  }, [data]);

  const revenueShare = data?.summary.totalRevenue
    ? (data.stores.highestRevenueStore.totalRevenue / data.summary.totalRevenue) * 100
    : 0;
  const invoiceShare = data?.summary.totalInvoices
    ? (data.stores.highestInvoiceStore.totalInvoices / data.summary.totalInvoices) * 100
    : 0;

  const revenueCompositionOptions = useMemo<Highcharts.Options | null>(() => {
    if (!data) return null;
    const total = data.summary.totalRevenue;
    const leader = data.stores.highestRevenueStore;
    const remaining = Math.max(0, total - leader.totalRevenue);
    return {
      chart: { type: 'column', height: 300, backgroundColor: 'transparent' },
      title: { text: '' },
      xAxis: {
        categories: ['Doanh thu trong kỳ'],
        lineWidth: 0,
        labels: { style: { color: '#64748b' } },
      },
      yAxis: {
        min: 0,
        title: { text: 'Doanh thu (₫)' },
        labels: { formatter: function () { return `${(Number(this.value) / 1_000_000).toFixed(0)} tr`; } },
        stackLabels: {
          enabled: true,
          formatter: function () { return formatCurrency(Number(this.total)); },
        },
        gridLineColor: '#e2e8f0',
      },
      tooltip: {
        formatter: function () {
          return `<b>${escapeHtml(String(this.series.name))}</b><br/>${formatCurrency(Number(this.y || 0))}`;
        },
      },
      plotOptions: {
        column: {
          stacking: 'normal',
          borderRadius: 8,
          pointWidth: 76,
          dataLabels: { enabled: true, formatter: function () { return formatCurrency(Number(this.y || 0)); } },
        },
        series: { animation: { duration: 500 } },
      },
      series: [
        { type: 'column', name: getStoreLabel(leader), data: [leader.totalRevenue], color: token.colorPrimary },
        { type: 'column', name: 'Các cửa hàng còn lại', data: [remaining], color: '#cbd5e1' },
      ],
      legend: { align: 'center', verticalAlign: 'bottom' },
      credits: { enabled: false },
      accessibility: { enabled: false },
    };
  }, [data, token.colorPrimary]);

  const invoiceShareOptions = useMemo<Highcharts.Options | null>(() => {
    if (!data) return null;
    const total = data.summary.totalInvoices;
    const leader = data.stores.highestInvoiceStore;
    return {
      chart: { type: 'pie', height: 300, backgroundColor: 'transparent' },
      title: { text: '' },
      tooltip: {
        formatter: function () {
          return `<b>${escapeHtml(String(this.name || ''))}</b><br/>${formatNumber(Number(this.y || 0))} hóa đơn`;
        },
      },
      plotOptions: {
        pie: {
          innerSize: '72%',
          borderWidth: 0,
          dataLabels: { enabled: false },
          showInLegend: true,
        },
      },
      series: [
        {
          type: 'pie',
          name: 'Số hóa đơn',
          data: [
            { name: getStoreLabel(leader), y: leader.totalInvoices, color: token.colorPrimary },
            { name: 'Các cửa hàng còn lại', y: Math.max(0, total - leader.totalInvoices), color: '#e2e8f0' },
          ],
        },
      ],
      legend: { align: 'center', verticalAlign: 'bottom', itemStyle: { fontSize: '11px' } },
      credits: { enabled: false },
      accessibility: { enabled: false },
    };
  }, [data, token.colorPrimary]);

  const productRevenueOptions = useMemo<Highcharts.Options | null>(() => {
    if (!data) return null;
    const products = productRows;
    return {
      chart: { type: 'bar', height: Math.max(300, products.length * 38), backgroundColor: 'transparent' },
      title: { text: '' },
      xAxis: {
        categories: products.map((product) => product.productName),
        title: { text: '' },
        lineWidth: 0,
        labels: { style: { color: '#475569', fontSize: '11px' } },
      },
      yAxis: {
        min: 0,
        title: { text: 'Doanh thu (₫)' },
        labels: {
          formatter: function () {
            const value = Number(this.value);
            return value >= 1_000_000 ? `${(value / 1_000_000).toFixed(0)} tr` : formatNumber(value);
          },
        },
        gridLineColor: '#e2e8f0',
      },
      tooltip: {
        formatter: function () {
          const point = this.options;
          const custom = point.custom as { quantity?: number; invoices?: number } | undefined;
          return `<b>${escapeHtml(String(this.key || ''))}</b><br/>Doanh thu: ${formatCurrency(Number(this.y || 0))}<br/>Số lượng: ${formatNumber(Number(custom?.quantity || 0))}<br/>Hóa đơn: ${formatNumber(Number(custom?.invoices || 0))}`;
        },
      },
      plotOptions: {
        series: {
          color: token.colorPrimary,
          borderRadius: 5,
          pointPadding: 0.12,
          dataLabels: { enabled: false },
        },
      },
      series: [
        {
          type: 'bar',
          name: 'Doanh thu',
          data: products.map((product) => ({
            y: product.totalRevenue,
            custom: { quantity: product.totalQuantitySold, invoices: product.totalInvoices },
          })),
        },
      ],
      legend: { enabled: false },
      credits: { enabled: false },
      accessibility: { enabled: false },
    };
  }, [data, productRows, token.colorPrimary]);

  const productHeatmapOptions = useMemo<Highcharts.Options | null>(() => {
    if (!data) return null;
    const products = productRows.slice(0, 8);
    const metrics = [
      { key: 'totalQuantitySold', name: 'Số lượng bán' },
      { key: 'totalRevenue', name: 'Doanh thu' },
      { key: 'totalInvoices', name: 'Số hóa đơn' },
    ] as const;
    const maxima = metrics.map(({ key }) => Math.max(1, ...products.map((product) => product[key])));
    const points: Highcharts.PointOptionsObject[] = products.flatMap((product, row) =>
      metrics.map(({ key, name }, column) => {
        const rawValue = product[key];
        const share = rawValue / maxima[column];
        return {
          x: column,
          y: row,
          name: product.productName,
          value: share * 100,
          custom: { productName: product.productName, metricName: name, rawValue, share },
        };
      }),
    );

    return {
      chart: {
        type: 'heatmap',
        height: Math.max(260, products.length * 34 + 70),
        backgroundColor: 'transparent',
        animation: false,
      },
      title: { text: '' },
      xAxis: {
        categories: metrics.map((metric) => metric.name),
        tickLength: 0,
        lineWidth: 0,
        labels: { style: { color: '#475569', fontSize: '11px' } },
      },
      yAxis: {
        categories: products.map((product) => product.productName),
        reversed: true,
        title: { text: '' },
        gridLineWidth: 0,
        labels: { style: { color: '#475569', fontSize: '10px' } },
      },
      colorAxis: {
        min: 0,
        max: 100,
        minColor: token.colorPrimaryBg,
        maxColor: token.colorPrimary,
      },
      tooltip: {
        useHTML: true,
        formatter: function () {
          const meta = getPointMeta(this);
          if (!meta) return false;
          return `<b>${escapeHtml(meta.productName)}</b><br/>${escapeHtml(meta.metricName)}: ${formatNumber(meta.rawValue)}<br/>Tương quan trong nhóm: ${(meta.share * 100).toFixed(0)}%`;
        },
      },
      series: [
        {
          type: 'heatmap',
          name: 'Tương quan trong nhóm',
          borderWidth: 3,
          borderColor: token.colorBgContainer,
          borderRadius: 4,
          nullColor: token.colorFillQuaternary,
          data: points,
        },
      ],
      legend: { enabled: false },
      credits: { enabled: false },
      accessibility: { enabled: false },
    };
  }, [data, productRows, token.colorBgContainer, token.colorFillQuaternary, token.colorPrimary, token.colorPrimaryBg]);

  const hasData = Boolean(data);
  const fromDateLabel = data?.fromDate ? dayjs(data.fromDate).format('DD/MM/YYYY HH:mm') : '';
  const toDateLabel = data?.toDate ? dayjs(data.toDate).format('DD/MM/YYYY HH:mm') : '';

  return (
    <PageContainer title={t('overview')} subtitle={t('welcome')} noCard>
      {!acAccess[OVERVIEW_VIEW] ? (
        <Navigate to={errorPath(403)} replace />
      ) : (
        <div className="space-y-5">
          {acAccess[OVERVIEW_FILTER] && (
            <div className="mb-4 space-y-4 rounded-xl border border-slate-100 bg-white p-4 shadow-sm sm:p-5">
              <Form
                form={form}
                layout="vertical"
                initialValues={{ maSites: [] }}
                onFinish={handleSearch}
              >
                <Row gutter={[16, 16]}>
                  <Col xs={24} md={12}>
                    <Form.Item
                      name="maSites"
                      label={
                        <span className="bg-white px-1 text-[11px] font-semibold uppercase tracking-wider text-slate-700">
                          <ShopOutlined className="mr-1 text-blue-500" />
                          {t('ofb_store')}
                        </span>
                      }
                      className="floating-label-wrap"
                    >
                      <Select
                        mode="tags"
                        placeholder={t('ofb_store_ph')}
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
                  </Col>
                  <Col xs={24} md={12}>
                    <Form.Item
                      name="dateRange"
                      label={
                        <span className="bg-white px-1 text-[11px] font-semibold uppercase tracking-wider text-slate-700">
                          <CalendarOutlined className="mr-1 text-purple-500" />
                          {t('ofb_period')}
                        </span>
                      }
                      className="floating-label-wrap"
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
                            value: [
                              dayjs().subtract(1, 'day').startOf('day'),
                              dayjs().subtract(1, 'day').endOf('day'),
                            ],
                          },
                          {
                            label: t('ofb_days_3'),
                            value: [dayjs().subtract(2, 'day').startOf('day'), dayjs().endOf('day')],
                          },
                          {
                            label: t('ofb_days_7'),
                            value: [dayjs().subtract(6, 'day').startOf('day'), dayjs().endOf('day')],
                          },
                          {
                            label: t('ofb_this_week'),
                            value: [dayjs().startOf('week'), dayjs().endOf('week')],
                          },
                          {
                            label: t('ofb_this_month'),
                            value: [dayjs().startOf('month'), dayjs().endOf('month')],
                          },
                          {
                            label: t('ofb_last_month'),
                            value: [
                              dayjs().subtract(1, 'month').startOf('month'),
                              dayjs().subtract(1, 'month').endOf('month'),
                            ],
                          },
                        ]}
                      />
                    </Form.Item>
                  </Col>
                </Row>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <Text type="secondary" className="text-xs">
                    Bộ lọc không bắt buộc; có thể để trống.
                  </Text>
                  <Space>
                    <Button icon={<ReloadOutlined />} onClick={handleReset}>
                      {t('ofb_reset')}
                    </Button>
                    <Button type="primary" htmlType="submit" className="bg-blue-600" icon={<SearchOutlined />}>
                      {t('ofb_submit')}
                    </Button>
                  </Space>
                </div>
              </Form>
            </div>
          )}

          {loading && (
            <Card className="rounded-2xl border-slate-100 shadow-sm">
              <Skeleton active paragraph={{ rows: 8 }} />
            </Card>
          )}

          {!loading && error && (
            <Card className="rounded-2xl border-slate-100 shadow-sm">
              <Empty description={error}>
                <Button size="small" icon={<ReloadOutlined />} onClick={() => setReloadKey((key) => key + 1)}>
                  Thử lại
                </Button>
              </Empty>
            </Card>
          )}

          {!loading && !error && !hasData && (
            <Card className="rounded-2xl border-slate-100 shadow-sm">
              <Empty description="Nhập bộ lọc nếu cần; có thể để trống rồi nhấn Tra cứu để xem Overview." />
            </Card>
          )}

          {!loading && data && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Space wrap>
                  <Tag color="blue">{data.summary.totalSellingStores} cửa hàng có phát sinh</Tag>
                  <Text type="secondary" className="text-xs">
                    {fromDateLabel} – {toDateLabel}
                  </Text>
                </Space>
                <Button
                  type="text"
                  icon={<ReloadOutlined />}
                  onClick={() => setReloadKey((key) => key + 1)}
                  aria-label="Tải lại dữ liệu"
                />
              </div>

              <Row gutter={[16, 16]}>
                <Col xs={24} sm={12} xl={8}>
                  <OverviewMetricCard
                    title="Tổng doanh thu"
                    value={data.summary.totalRevenue}
                    icon={<ShoppingOutlined />}
                    color={token.colorPrimary}
                    currency
                  />
                </Col>
                <Col xs={24} sm={12} xl={8}>
                  <OverviewMetricCard
                    title="Tổng hóa đơn"
                    value={data.summary.totalInvoices}
                    icon={<FileDoneOutlined />}
                    color={token.colorSuccess}
                    suffix=" hóa đơn"
                  />
                </Col>
                <Col xs={24} sm={12} xl={8}>
                  <OverviewMetricCard
                    title="Sản phẩm đã bán"
                    value={data.summary.totalQuantitySold}
                    icon={<ShoppingOutlined />}
                    color={token.colorInfo}
                    suffix=" sản phẩm"
                  />
                </Col>
                <Col xs={24} sm={12} xl={8}>
                  <OverviewMetricCard
                    title="Tổng giảm giá"
                    value={data.summary.totalDiscount}
                    icon={<TagsOutlined />}
                    color={token.colorWarning}
                  />
                </Col>
                <Col xs={24} sm={12} xl={8}>
                  <OverviewMetricCard
                    title="Thanh toán thành công"
                    value={data.summary.totalPaymentSuccess}
                    icon={<CreditCardOutlined />}
                    color={token.colorSuccess}
                  />
                </Col>
                <Col xs={24} sm={12} xl={8}>
                  <OverviewMetricCard
                    title="Cửa hàng phát sinh"
                    value={data.summary.totalSellingStores}
                    icon={<ShopOutlined />}
                    color={token.colorInfo}
                    suffix=" cửa hàng"
                  />
                </Col>
              </Row>

              <Row gutter={[16, 16]}>
                <Col xs={24} xl={14}>
                  <Card className="h-full rounded-2xl border-slate-100 shadow-sm">
                    <SectionHeading
                      title="Cơ cấu doanh thu"
                      description="So sánh cửa hàng dẫn đầu doanh thu với phần doanh thu còn lại trong kỳ."
                    />
                    {revenueCompositionOptions && (
                      <HighchartsReact highcharts={Highcharts} options={revenueCompositionOptions} />
                    )}
                  </Card>
                </Col>
                <Col xs={24} xl={10}>
                  <Card className="h-full rounded-2xl border-slate-100 shadow-sm">
                    <SectionHeading
                      title="Tỷ trọng hóa đơn"
                      description={`Cửa hàng dẫn đầu: ${getStoreLabel(data.stores.highestInvoiceStore)}.`}
                    />
                    <div className="relative">
                      {invoiceShareOptions && <HighchartsReact highcharts={Highcharts} options={invoiceShareOptions} />}
                      <div className="pointer-events-none absolute inset-x-0 top-[42%] flex -translate-y-1/2 flex-col items-center">
                        <Text className="text-2xl font-bold text-slate-800">{invoiceShare.toFixed(1)}%</Text>
                        <Text type="secondary" className="text-[11px]">tổng hóa đơn</Text>
                      </div>
                    </div>
                    <Progress
                      percent={Math.max(0, Math.min(100, revenueShare))}
                      strokeColor={token.colorPrimary}
                      showInfo={false}
                      className="!mb-1"
                    />
                    <div className="flex justify-between text-xs text-slate-500">
                      <span>Tỷ trọng doanh thu cửa hàng dẫn đầu</span>
                      <strong className="text-slate-700">{revenueShare.toFixed(1)}%</strong>
                    </div>
                  </Card>
                </Col>
              </Row>

              <Row gutter={[16, 16]}>
                <Col xs={24} xl={14}>
                  <Card className="h-full rounded-2xl border-slate-100 shadow-sm">
                    <SectionHeading
                      title="Dot Matrix Heatmap · Sản phẩm"
                      description="Tương quan doanh thu, số lượng bán và số hóa đơn trong nhóm sản phẩm dẫn đầu; tooltip hiển thị giá trị gốc."
                    />
                    {productHeatmapOptions && productRows.length > 0 ? (
                      <div style={{ overflowX: 'auto' }}>
                        <div style={{ minWidth: 480, maxWidth: 760 }}>
                          <HighchartsReact highcharts={Highcharts} options={productHeatmapOptions} />
                        </div>
                      </div>
                    ) : (
                      <Empty description="Không có dữ liệu sản phẩm trong khoảng thời gian này." />
                    )}
                  </Card>
                </Col>
                <Col xs={24} xl={10}>
                  <Card className="h-full rounded-2xl border-slate-100 shadow-sm">
                    <SectionHeading
                      title="Top sản phẩm theo doanh thu"
                      description="10 sản phẩm có doanh thu cao nhất trong response."
                    />
                    {productRevenueOptions && productRows.length > 0 ? (
                      <HighchartsReact highcharts={Highcharts} options={productRevenueOptions} />
                    ) : (
                      <Empty description="Không có dữ liệu sản phẩm trong khoảng thời gian này." />
                    )}
                  </Card>
                </Col>
              </Row>

              <Card className="rounded-2xl border-slate-100 shadow-sm">
                <SectionHeading title="Sản phẩm bán chạy nhất" description="Sản phẩm đứng đầu theo dữ liệu API." />
                <div className="flex flex-wrap items-center justify-between gap-5">
                  <div className="min-w-0">
                    <Text strong className="block truncate text-base text-slate-800">
                      {data.products.bestSellingProduct.productName}
                    </Text>
                    <Text type="secondary" className="text-xs">
                      Mã hàng: {data.products.bestSellingProduct.maHH}
                    </Text>
                  </div>
                  <Space size="large" wrap>
                    <div>
                      <Text type="secondary" className="block text-xs">Số lượng bán</Text>
                      <Text strong>{formatNumber(data.products.bestSellingProduct.totalQuantitySold)}</Text>
                    </div>
                    <div>
                      <Text type="secondary" className="block text-xs">Hóa đơn</Text>
                      <Text strong>{formatNumber(data.products.bestSellingProduct.totalInvoices)}</Text>
                    </div>
                    <div>
                      <Text type="secondary" className="block text-xs">Doanh thu</Text>
                      <Text strong>{formatCurrency(data.products.bestSellingProduct.totalRevenue)}</Text>
                    </div>
                  </Space>
                </div>
              </Card>

              <Card className="rounded-2xl border-slate-100 shadow-sm">
                <SectionHeading title="Điểm nhấn cửa hàng" description="Các cửa hàng đứng đầu theo từng chỉ số API trả về." />
                <Row gutter={[12, 12]}>
                  <Col xs={24} md={8}>
                    <StoreHighlight
                      title="Nhiều hóa đơn nhất"
                      store={data.stores.highestInvoiceStore}
                      metric={`${formatNumber(data.stores.highestInvoiceStore.totalInvoices)} hóa đơn`}
                      color={token.colorPrimary}
                    />
                  </Col>
                  <Col xs={24} md={8}>
                    <StoreHighlight
                      title="Hóa đơn giá trị cao nhất"
                      store={data.stores.highestInvoiceValueStore}
                      metric={formatCurrency(data.stores.highestInvoiceValueStore.highestInvoiceValue)}
                      color={token.colorInfo}
                    />
                  </Col>
                  <Col xs={24} md={8}>
                    <StoreHighlight
                      title="Doanh thu cao nhất"
                      store={data.stores.highestRevenueStore}
                      metric={formatCurrency(data.stores.highestRevenueStore.totalRevenue)}
                      color={token.colorSuccess}
                    />
                  </Col>
                </Row>
              </Card>

              <Card className="rounded-2xl border-slate-100 shadow-sm">
                <SectionHeading title="Nhân viên nổi bật" description="Xếp hạng nhân viên theo các chỉ số trong response." />
                <Row gutter={[12, 12]}>
                  <Col xs={24} md={8}>
                    <EmployeeHighlight
                      title="Nhiều hóa đơn nhất"
                      employee={data.employees.highestInvoiceEmployee}
                      metric={`${formatNumber(data.employees.highestInvoiceEmployee.totalInvoices)} hóa đơn`}
                    />
                  </Col>
                  <Col xs={24} md={8}>
                    <EmployeeHighlight
                      title="Hóa đơn giá trị cao nhất"
                      employee={data.employees.highestInvoiceValueEmployee}
                      metric={formatCurrency(data.employees.highestInvoiceValueEmployee.highestInvoiceValue)}
                    />
                  </Col>
                  <Col xs={24} md={8}>
                    <EmployeeHighlight
                      title="Doanh thu cao nhất"
                      employee={data.employees.highestRevenueEmployee}
                      metric={formatCurrency(data.employees.highestRevenueEmployee.totalRevenue)}
                    />
                  </Col>
                </Row>
              </Card>
            </>
          )}
        </div>
      )}
    </PageContainer>
  );
};

export default OverviewPage;
