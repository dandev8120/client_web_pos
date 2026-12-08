import { message } from '@/components/feedback/toastMessage';
import { MonitoringRequestHeatmap, HEATMAP_WINDOW_MS } from './MonitoringRequestHeatmap';
import { downloadBlob } from '@/utils/fileDownload';
import { SmartTable } from '@/components/tables/SmartTable';
import { parsePrometheus, type Metric } from '@/utils/prometheus';
import { scalarText } from '@/utils/text';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Button,
  Card,
  Col,
  Collapse,
  Descriptions,
  Empty,
  Row,
  Segmented,
  Select,
  Space,
  Spin,
  Statistic,
  Tag,
  Typography,
} from 'antd';
import { DownloadOutlined, ReloadOutlined, UpOutlined, DownOutlined } from '@ant-design/icons';
import Highcharts from 'highcharts/es-modules/masters/highcharts.src.js';
import { HighchartsReact } from 'highcharts-react-official';
import 'highcharts/es-modules/masters/modules/treemap.src.js';
import 'highcharts/es-modules/masters/modules/heatmap.src.js';
import 'highcharts/es-modules/masters/highcharts-more.src.js';
import 'highcharts/es-modules/masters/modules/solid-gauge.src.js';
import 'highcharts/es-modules/masters/modules/accessibility.src.js';
import dayjs from 'dayjs';
import { useTranslation } from 'react-i18next';
import type { HealthCheckResult } from '@/types/monitoringTypes';
import { monitoringService } from '@/services/monitoringService';

function renderExpandIcon({ isActive }: { isActive?: boolean }) {
  return isActive ? <UpOutlined /> : <DownOutlined />;
}

function renderHealthDetails(row: { exception?: string | null; data?: unknown }) {
  return (
    <Descriptions
      size="small"
      column={1}
      items={[
        {
          key: 'exception',
          label: 'Exception',
          children: row.exception || '—',
        },
        {
          key: 'data',
          label: 'Data',
          children: <pre className="m-0 whitespace-pre-wrap">{JSON.stringify(row.data ?? {}, null, 2)}</pre>,
        },
      ]}
    />
  );
}

function renderExceptionDetails(scope: string, row: { description?: string }) {
  return (
    <Descriptions
      size="small"
      column={1}
      items={[
        { key: 'meaning', label: 'Diễn giải', children: row.description },
        { key: 'source', label: 'Dữ liệu', children: scope },
        {
          key: 'detail',
          label: 'Chi tiết từng lỗi',
          children: 'Xem tên sự kiện và chi tiết tại tab Audit logs.',
        },
      ]}
    />
  );
}

const HEALTH_STATUS_COLORS = new Map<unknown, '#22c55e' | '#f59e0b'>([
  ['healthy', '#22c55e'],
  ['degraded', '#f59e0b'],
]);

const { Text, Paragraph } = Typography;
type HealthScope = 'all' | 'live' | 'ready';
type RefreshSeconds = 10 | 15 | 30 | 60;
type Snapshot = { at: number; metrics: Metric[] };

function sampleIntervalSeconds(previous: Snapshot | undefined, latest: Snapshot | undefined): number {
  return previous && latest ? (latest.at - previous.at) / 1000 : 0;
}

const statusColor = (status?: string) =>
  ({ healthy: 'green', degraded: 'orange', unhealthy: 'red' })[status?.toLowerCase() ?? ''] ?? 'default';

const total = (metrics: Metric[], name: string) =>
  metrics.filter((m) => m.name === name).reduce((sum, m) => sum + m.value, 0);
const quantile = (metrics: Metric[], prefix: string, q: number) => {
  const buckets = Array.from(
    metrics
      .filter((m) => m.name === `${prefix}_bucket`)
      .reduce((grouped, metric) => {
        grouped.set(metric.labels.le, (grouped.get(metric.labels.le) ?? 0) + metric.value);
        return grouped;
      }, new Map<string, number>()),
  )
    .map(([le, value]) => ({ le, value }))
    .sort((a, b) => Number(a.le) - Number(b.le));
  const count = total(metrics, `${prefix}_count`);
  if (!count || !buckets.length) return 0;
  const target = count * q;
  const bucket = buckets.find((item) => item.value >= target);
  const bound = bucket?.le;
  return !bound || bound === '+Inf' ? 0 : Number(bound) * 1000;
};
const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(0)} MB`;
const durationMs = (duration?: string) => {
  if (!duration) return 0;
  const match = /^(?:(\d+)\.)?(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?$/.exec(duration);
  if (!match) return Number(duration) || 0;
  const [, days = '0', hours, minutes, seconds, fraction = '0'] = match;
  return (
    (((Number(days) * 24 + Number(hours)) * 60 + Number(minutes)) * 60 + Number(seconds) + Number(`0.${fraction}`)) *
    1000
  );
};
const chartBase: Highcharts.Options = {
  credits: { enabled: false },
  chart: {
    backgroundColor: 'transparent',
    plotBackgroundColor: '#f8fafc',
    animation: false,
    height: 300,
    style: { fontFamily: 'Inter, ui-sans-serif, system-ui' },
  },
  title: { text: undefined },
  xAxis: {
    type: 'datetime',
    lineColor: '#e2e8f0',
    tickColor: '#e2e8f0',
    labels: { format: '{value:%H:%M:%S}', style: { color: '#64748b' } },
  },
  yAxis: { title: { text: undefined }, min: 0, gridLineColor: '#e2e8f0' },
  legend: { enabled: true, itemStyle: { color: '#334155', fontWeight: '500' } },
  tooltip: { shared: true, xDateFormat: '%H:%M:%S', borderRadius: 10, shadow: true },
};

const csvCell = (value: unknown) => {
  const text = value !== null && typeof value === 'object' ? JSON.stringify(value) : scalarText(value);
  const safe = /^\s*[=+@-]/.test(text) && Number.isNaN(Number(text)) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
};

const AuditMonitoring: React.FC<{ active?: boolean }> = ({ active = true }) => {
  const { t } = useTranslation();
  const [scope, setScope] = useState<HealthScope>('all');
  const [refreshSeconds, setRefreshSeconds] = useState<RefreshSeconds>(10);
  const [health, setHealth] = useState<HealthCheckResult | null>(null);
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [heatmapSnapshots, setHeatmapSnapshots] = useState<Snapshot[]>([]);
  const lastError = useRef('');
  const setError = useCallback((value: string) => {
    if (value && value !== lastError.current) message.error(value);
    lastError.current = value;
  }, []);
  const [loading, setLoading] = useState(false);
  const inFlight = useRef(false);

  const refresh = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setLoading(true);
    try {
      const { healthResult, metricsResult } = await monitoringService.read(scope);
      const result = healthResult.data as HealthCheckResult & { data?: HealthCheckResult };
      const healthData = result?.data ?? result;
      const failures: string[] = [];
      if (healthData?.entries) setHealth(healthData);
      else failures.push(healthResult.message || 'Health check request failed.');
      if (metricsResult.success && typeof metricsResult.data === 'string') {
        const sample = { at: Date.now(), metrics: parsePrometheus(metricsResult.data) };
        setSnapshots((previous) => [...previous, sample].slice(-30));
        const heatmapSample = { ...sample, metrics: sample.metrics.filter((metric) =>
          metric.name === 'http_server_request_duration_seconds_count') };
        setHeatmapSnapshots((previous) => [
          ...previous.filter((point) => point.at >= sample.at - HEATMAP_WINDOW_MS - 60_000), heatmapSample,
        ]);
      } else failures.push(metricsResult.message || 'Metrics request failed.');
      setError(failures.join(' '));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Monitoring request failed.');
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  }, [scope, setError]);

  useEffect(() => {
    if (!active) return;
    void refresh();
    const timer = window.setInterval(() => void refresh(), refreshSeconds * 1000);
    return () => window.clearInterval(timer);
  }, [active, refresh, refreshSeconds]);

  const latest = snapshots.at(-1);
  const previous = snapshots.at(-2);
  const allMetrics = latest?.metrics ?? [];
  const entries = Object.entries(health?.entries ?? {}).map(([name, item]) => ({ key: name, name, ...item }));
  const healthyCount = entries.filter((entry) => entry.status?.toLowerCase() === 'healthy').length;
  const memoryBytes = total(allMetrics, 'dotnet_process_memory_working_set_bytes');
  const cpuCount = Math.max(1, total(allMetrics, 'dotnet_process_cpu_count'));
  const cpuTime = total(allMetrics, 'dotnet_process_cpu_time_seconds_total');
  const prevCpuTime = total(previous?.metrics ?? [], 'dotnet_process_cpu_time_seconds_total');
  const elapsedSeconds = sampleIntervalSeconds(previous, latest);
  const cpuPercent =
    elapsedSeconds > 0 ? Math.max(0, Math.min(100, ((cpuTime - prevCpuTime) / elapsedSeconds / cpuCount) * 100)) : 0;
  const requestCounts = allMetrics.filter((metric) => metric.name === 'http_server_request_duration_seconds_count');
  const requestTotal = requestCounts.reduce((sum, metric) => sum + metric.value, 0);
  const prevRequestTotal = (previous?.metrics ?? [])
    .filter((metric) => metric.name === 'http_server_request_duration_seconds_count')
    .reduce((sum, metric) => sum + metric.value, 0);
  const requestDelta = Math.max(0, requestTotal - prevRequestTotal);
  const activeRequests = total(allMetrics, 'http_server_active_requests');
  const exceptionTotal = total(allMetrics, 'dotnet_exceptions_total');
  const allocatedBytes = total(allMetrics, 'dotnet_gc_heap_total_allocated_bytes_total');

  const queuedRequests = total(allMetrics, 'kestrel_queued_requests');
  const activeConnections = total(allMetrics, 'kestrel_active_connections');
  const rateLimited = total(allMetrics, 'aspnetcore_rate_limiting_requests_total');
  const failedAuth = allMetrics
    .filter(
      (m) =>
        m.name === 'aspnetcore_authentication_authenticate_duration_seconds_count' &&
        m.labels.aspnetcore_authentication_result === 'failure',
    )
    .reduce((sum, m) => sum + m.value, 0);
  const p95LatencyMs = quantile(allMetrics, 'http_server_request_duration_seconds', 0.95);
  const tlsFailures = allMetrics
    .filter((metric) => metric.name === 'kestrel_tls_handshake_duration_seconds_count' && metric.labels.error_type)
    .reduce((sum, metric) => sum + metric.value, 0);
  const tlsFailureRows = allMetrics
    .filter((metric) => metric.name === 'kestrel_tls_handshake_duration_seconds_count' && metric.labels.error_type)
    .map((metric, index) => ({
      key: `${metric.labels.server_address}:${metric.labels.server_port}-${index}`,
      endpoint: `${metric.labels.server_address || 'server'}:${metric.labels.server_port || '—'}`,
      error: metric.labels.error_type?.split('.').at(-1) || 'TLS error',
      count: metric.value,
      network: `${metric.labels.network_transport || 'network'} · IPv${metric.labels.network_type?.endsWith('6') ? '6' : '4'}`,
    }));
  const avgLatencyMs = (() => {
    const sums = allMetrics
      .filter((m) => m.name === 'http_server_request_duration_seconds_sum')
      .reduce((a, m) => a + m.value, 0);
    const counts = requestCounts.reduce((a, m) => a + m.value, 0);
    return counts ? (sums / counts) * 1000 : 0;
  })();

  const processOptions = useMemo<Highcharts.Options>(
    () => ({
      ...chartBase,
      title: { text: undefined },
      yAxis: [
        { title: { text: 'CPU (%)' }, max: 100, min: 0, gridLineColor: '#e2e8f0' },
        { title: { text: 'Memory (MB)' }, opposite: true, min: 0, gridLineWidth: 0 },
      ],
      series: [
        {
          type: 'areaspline',
          name: 'CPU usage',
          color: '#2563eb',
          fillOpacity: 0.1,
          lineWidth: 3,
          yAxis: 0,
          data: snapshots.map((point) => {
            const priorIndex = snapshots.indexOf(point) - 1;
            if (priorIndex < 0) return [point.at, 0] as [number, number];
            const prior = snapshots[priorIndex];
            const seconds = (point.at - prior.at) / 1000;
            const cpu =
              ((total(point.metrics, 'dotnet_process_cpu_time_seconds_total') -
                total(prior.metrics, 'dotnet_process_cpu_time_seconds_total')) /
                Math.max(seconds, 0.001) /
                Math.max(1, total(point.metrics, 'dotnet_process_cpu_count'))) *
              100;
            return [point.at, Math.max(0, Math.min(100, cpu))] as [number, number];
          }),
        },
        {
          type: 'spline',
          name: 'Working memory',
          color: '#8b5cf6',
          lineWidth: 3,
          yAxis: 1,
          data: snapshots.map(
            (point) =>
              [point.at, total(point.metrics, 'dotnet_process_memory_working_set_bytes') / 1024 / 1024] as [
                number,
                number,
              ],
          ),
        },
      ],
    }),
    [snapshots],
  );

  const requestOptions = useMemo<Highcharts.Options>(() => {
    const topRoutes = (latest?.metrics ?? [])
      .filter((m) => m.name === 'http_server_request_duration_seconds_count' && m.labels.http_route)
      .sort((a, b) => b.value - a.value)
      .slice(0, 6);
    const series = topRoutes.map((route) => ({
      type: 'spline' as const,
      name: route.labels.http_route!,
      data: snapshots.map((point, index) => {
        const count = point.metrics
          .filter((m) => m.name === route.name && m.labels.http_route === route.labels.http_route)
          .reduce((sum, m) => sum + m.value, 0);
        const prior = snapshots[index - 1];
        const previousCount =
          prior?.metrics
            .filter((m) => m.name === route.name && m.labels.http_route === route.labels.http_route)
            .reduce((sum, m) => sum + m.value, 0) ?? count;
        return [point.at, Math.max(0, count - previousCount)] as [number, number];
      }),
    }));
    const latencySeries: Highcharts.SeriesSplineOptions = {
      type: 'spline',
      name: t('monitor_response_latency'),
      yAxis: 1,
      color: '#f97316',
      lineWidth: 3,
      marker: { enabled: true, radius: 3 },
      data: snapshots.map((point) => [point.at, quantile(point.metrics, 'http_server_request_duration_seconds', 0.95)]),
    };
    return {
      ...chartBase,
      chart: { ...chartBase.chart, zooming: { type: 'x' } },
      yAxis: [
        { title: { text: `Requests / ${refreshSeconds} sec` }, min: 0 },
        { title: { text: 'P95 latency (ms)' }, min: 0, opposite: true, gridLineWidth: 0 },
      ],
      tooltip: { shared: true, xDateFormat: '%H:%M:%S', valueDecimals: 0 },
      plotOptions: {
        spline: { marker: { enabled: false } },
        areaspline: { marker: { enabled: false }, fillOpacity: 0.08 },
      },
      series: [
        ...series.map((item) => ({ ...item, type: 'areaspline' as const, yAxis: 0, lineWidth: 2 })),
        latencySeries,
      ],
    };
  }, [latest, refreshSeconds, snapshots, t]);

  const healthOptions = useMemo<Highcharts.Options>(
    () => ({
      ...chartBase,
      chart: { ...chartBase.chart, type: 'bar' },
      title: { text: 'Dependency check duration' },
      xAxis: { categories: entries.map((entry) => entry.name), title: { text: undefined } },
      yAxis: { title: { text: 'Milliseconds' }, min: 0 },
      legend: { enabled: false },
      series: [
        {
          type: 'bar',
          name: 'Duration (ms)',
          data: entries.map((entry) => ({
            y: durationMs(entry.duration),
            color: HEALTH_STATUS_COLORS.get(entry.status?.toLowerCase()) ?? '#ef4444',
          })),
        },
      ],
    }),
    [entries],
  );

  const previousExceptions = previous?.metrics.filter((metric) => metric.name === 'dotnet_exceptions_total') ?? [];
  const exceptionRows = allMetrics
    .filter((metric) => metric.name === 'dotnet_exceptions_total')
    .map((metric, index) => {
      const type = metric.labels.error_type || 'Other';
      const oldCount = previousExceptions
        .filter((item) => item.labels.error_type === type)
        .reduce((sum, item) => sum + item.value, 0);
      const descriptions: Record<string, string> = {
        OperationCanceledException: 'Thao tác bị hủy trước khi hoàn tất. Thường do timeout hoặc client ngắt request.',
        SecurityTokenExpiredException: 'JWT hết hạn; người dùng cần đăng nhập hoặc làm mới token.',
        IOException: 'Lỗi đọc/ghi dữ liệu. Metrics không lưu nội dung lỗi hoặc stack trace.',
        ArgumentException: 'Một hàm nhận tham số không hợp lệ.',
        JsonReaderException: t('business_data_invalid_description'),
        ConnectionResetException: 'Kết nối mạng bị đóng/reset ở đầu bên kia.',
      };
      return {
        key: `${type}-${index}`,
        type,
        count: metric.value,
        recent: Math.max(0, metric.value - oldCount),
        description: descriptions[type] || 'Loại exception đã được đếm; metrics không lưu chi tiết từng lần.',
      };
    })
    .sort((a, b) => b.count - a.count);

  const errorDonutOptions = useMemo<Highcharts.Options>(
    () => ({
      ...chartBase,
      chart: { ...chartBase.chart, type: 'pie', height: 260 },
      title: { text: undefined },
      tooltip: { pointFormat: '<b>{point.y}</b> events · {point.percentage:.1f}%' },
      plotOptions: {
        pie: {
          innerSize: '62%',
          borderWidth: 2,
          borderColor: '#fff',
          dataLabels: {
            enabled: true,
            format: '{point.name}<br/><b>{point.y}</b>',
            distance: 14,
            style: { fontSize: '11px', textOutline: 'none' },
          },
        },
      },
      series: [
        {
          type: 'pie',
          name: 'Exceptions',
          data: exceptionRows.slice(0, 8).map((row, i) => ({
            name: row.type.split('.').at(-1) || row.type,
            y: row.count,
            color: ['#f43f5e', '#f97316', '#eab308', '#8b5cf6', '#06b6d4', '#3b82f6', '#64748b', '#10b981'][i],
          })),
        },
      ],
    }),
    [exceptionRows],
  );

  const dependencyTreemapOptions = useMemo<Highcharts.Options>(
    () => ({
      ...chartBase,
      chart: { ...chartBase.chart, height: 250 },
      colorAxis: { min: 0, minColor: '#dcfce7', maxColor: '#ef4444' },
      legend: { enabled: false },
      tooltip: {
        pointFormat: '<b>{point.name}</b><br/>Duration: {point.value:.0f} ms<br/>Status: {point.statusLabel}',
      },
      plotOptions: {
        treemap: {
          layoutAlgorithm: 'squarified',
          dataLabels: {
            enabled: true,
            format: '<b>{point.name}</b><br/>{point.value:.0f} ms',
            style: { textOutline: 'none', fontSize: '12px' },
          },
          borderRadius: 8,
          borderWidth: 3,
          borderColor: '#fff',
        },
      },
      series: [
        {
          type: 'treemap',
          name: 'Dependencies',
          data: entries.map((entry) => ({
            name: entry.name,
            value: Math.max(1, durationMs(entry.duration)),
            color: HEALTH_STATUS_COLORS.get(entry.status?.toLowerCase()) ?? '#ef4444',
            statusLabel: entry.status || 'Unknown',
          })),
        },
      ],
    }),
    [entries],
  );

  const errorHeatmapOptions = useMemo<Highcharts.Options>(() => {
    const types = exceptionRows.slice(0, 8);
    const points = types.flatMap((row, y) =>
      snapshots.map((snapshot, x) => {
        const current = snapshot.metrics
          .filter((m) => m.name === 'dotnet_exceptions_total' && (m.labels.error_type || 'Other') === row.type)
          .reduce((sum, m) => sum + m.value, 0);
        const prior =
          snapshots[x - 1]?.metrics
            .filter((m) => m.name === 'dotnet_exceptions_total' && (m.labels.error_type || 'Other') === row.type)
            .reduce((sum, m) => sum + m.value, 0) ?? current;
        return [x, y, Math.max(0, current - prior)] as [number, number, number];
      }),
    );
    return {
      ...chartBase,
      chart: { ...chartBase.chart, type: 'heatmap', height: 300 },
      xAxis: {
        categories: snapshots.map((point) => dayjs(point.at).format('HH:mm:ss')),
        title: { text: `Lần lấy mẫu · ${refreshSeconds}s` },
        labels: { step: Math.max(1, Math.ceil(snapshots.length / 8)), rotation: -35 },
      },
      yAxis: {
        categories: types.map((row) => row.type.split('.').at(-1) || row.type),
        title: { text: undefined },
        reversed: true,
      },
      colorAxis: {
        min: 0,
        stops: [
          [0, '#f1f5f9'],
          [0.25, '#fde68a'],
          [0.65, '#fb7185'],
          [1, '#9f1239'],
        ],
      },
      legend: { enabled: false },
      tooltip: {
        headerFormat: '',
        pointFormat: '<b>{point.yCategory}</b><br/>{point.xCategory}<br/><b>{point.value}</b> new',
      },
      series: [
        {
          type: 'heatmap',
          name: 'New exceptions',
          borderWidth: 2,
          borderColor: '#fff',
          data: points,
          dataLabels: { enabled: true, format: '{point.value}', style: { textOutline: 'none', fontSize: '10px' } },
        },
      ],
    };
  }, [exceptionRows, refreshSeconds, snapshots]);

  const systemRadarOptions = useMemo<Highcharts.Options>(
    () => ({
      ...chartBase,
      chart: { ...chartBase.chart, polar: true, type: 'area', height: 290 },
      pane: { size: '78%' },
      xAxis: {
        categories: ['CPU', 'Memory', 'Latency', 'Errors', 'Queue', 'Connections'],
        tickmarkPlacement: 'on',
        lineWidth: 0,
      },
      yAxis: {
        min: 0,
        max: 100,
        tickInterval: 25,
        gridLineInterpolation: 'polygon',
        title: { text: undefined },
        labels: { format: '{value}%' },
      },
      legend: { enabled: false },
      tooltip: {
        shared: true,
        pointFormat: '<span style="color:{series.color}">●</span> {series.name}: <b>{point.y:.0f}%</b><br/>',
      },
      series: [
        {
          type: 'area',
          name: 'System load',
          data: [
            cpuPercent,
            Math.min(100, (memoryBytes / (1024 * 1024 * 1024)) * 100),
            Math.min(100, p95LatencyMs / 20),
            Math.min(100, exceptionTotal),
            Math.min(100, queuedRequests),
            Math.min(100, activeConnections),
          ],
          pointPlacement: 'on',
          color: '#6366f1',
          fillOpacity: 0.2,
          lineWidth: 2,
        },
      ],
    }),
    [activeConnections, cpuPercent, exceptionTotal, memoryBytes, p95LatencyMs, queuedRequests],
  );

  const healthGaugeOptions = useMemo<Highcharts.Options>(
    () => ({
      ...chartBase,
      chart: { ...chartBase.chart, type: 'solidgauge', height: 240, spacing: [5, 5, 5, 5] },
      title: { text: undefined },
      pane: {
        center: ['50%', '62%'],
        size: '100%',
        startAngle: -110,
        endAngle: 110,
        background: [
          { outerRadius: '100%', innerRadius: '72%', backgroundColor: '#e2e8f0', borderWidth: 0, shape: 'arc' },
        ],
      },
      yAxis: {
        min: 0,
        max: 100,
        lineWidth: 0,
        tickPositions: [],
        stops: [
          [0.5, '#ef4444'],
          [0.8, '#f59e0b'],
          [1, '#22c55e'],
        ],
        title: { text: undefined },
      },
      tooltip: { enabled: false },
      plotOptions: {
        solidgauge: {
          rounded: true,
          dataLabels: {
            y: -18,
            borderWidth: 0,
            useHTML: true,
            format: `<div style="text-align:center"><span style="font-size:30px;font-weight:700;color:#0f172a">${entries.length ? Math.round((healthyCount / entries.length) * 100) : 0}%</span><br/><span style="font-size:12px;color:#64748b">DEPENDENCY HEALTH</span></div>`,
          },
        },
      },
      series: [
        {
          type: 'solidgauge',
          name: 'Health',
          data: [entries.length ? (healthyCount / entries.length) * 100 : 0],
          innerRadius: '72%',
          radius: '100%',
        },
      ],
    }),
    [entries.length, healthyCount],
  );

  const resourceBarOptions = useMemo<Highcharts.Options>(
    () => ({
      ...chartBase,
      chart: { ...chartBase.chart, type: 'bar', height: 180, marginLeft: 105 },
      xAxis: { categories: ['CPU', 'Memory', 'P95 latency', 'Queue'], title: { text: undefined }, lineWidth: 0 },
      yAxis: { min: 0, max: 100, title: { text: undefined }, labels: { format: '{value}%' }, gridLineColor: '#e2e8f0' },
      legend: { enabled: false },
      tooltip: { pointFormat: '<b>{point.y:.1f}%</b>' },
      plotOptions: {
        bar: {
          borderRadius: 8,
          pointWidth: 20,
          dataLabels: { enabled: true, format: '{point.y:.0f}%', style: { textOutline: 'none', fontWeight: '600' } },
        },
      },
      series: [
        {
          type: 'bar',
          name: 'Utilization',
          data: [
            cpuPercent,
            Math.min(100, (memoryBytes / (1024 * 1024 * 1024)) * 100),
            Math.min(100, p95LatencyMs / 20),
            Math.min(100, queuedRequests),
          ],
        },
      ],
    }),
    [cpuPercent, memoryBytes, p95LatencyMs, queuedRequests],
  );

  const exportMonitoring = () => {
    const headers = ['RecordType', 'Timestamp', 'Name', 'Value', 'Unit', 'Status', 'Details', 'Labels'];
    const rows: unknown[][] = [];
    const metricUnit = (name: string) => {
      if (name.includes('bytes')) {
        return 'bytes';
      }
      if (name.includes('seconds')) {
        return 'seconds';
      }
      return 'count';
    };

    snapshots.forEach((snapshot) =>
      snapshot.metrics.forEach((metric) =>
        rows.push([
          'MetricSample',
          dayjs(snapshot.at).toISOString(),
          metric.name,
          metric.value,
          metricUnit(metric.name),
          '',
          '',
          metric.labels,
        ]),
      ),
    );
    entries.forEach((entry) =>
      rows.push([
        'Dependency',
        health?.checkedAt || '',
        entry.name,
        durationMs(entry.duration),
        'ms',
        entry.status || 'unknown',
        entry.description || entry.exception || '',
        entry.data || {},
      ]),
    );
    exceptionRows.forEach((row) =>
      rows.push([
        'Exception',
        latest ? dayjs(latest.at).toISOString() : '',
        row.type,
        row.count,
        'total occurrences',
        '',
        `New since previous sample: ${row.recent}. ${row.description}`,
        '',
      ]),
    );
    rows.push(
      ['Summary', latest ? dayjs(latest.at).toISOString() : '', 'CPU', cpuPercent, '%', '', '', ''],
      ['Summary', latest ? dayjs(latest.at).toISOString() : '', 'Working memory', memoryBytes, 'bytes', '', '', ''],
      [
        'Summary',
        latest ? dayjs(latest.at).toISOString() : '',
        'Requests since previous sample',
        requestDelta,
        'requests',
        '',
        '',
        '',
      ],
      ['Summary', latest ? dayjs(latest.at).toISOString() : '', 'P95 latency', p95LatencyMs, 'ms', '', '', ''],
      [
        'Summary',
        latest ? dayjs(latest.at).toISOString() : '',
        'Health status',
        health?.status || 'unknown',
        '',
        '',
        '',
        '',
      ],
    );

    const csv = [headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
    downloadBlob(
      new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }),
      `system-monitoring-${dayjs().format('YYYYMMDD-HHmmss')}.csv`,
    );
  };

  const renderHealthEntries = () => {
    if (entries.length) {
      return (
        <>
          <div className="mb-3 flex flex-wrap gap-2">
            {entries.map((entry) => (
              <Tag key={entry.key} color={statusColor(entry.status)}>
                {entry.name}: {entry.status}
              </Tag>
            ))}
          </div>
          <div className="mb-1 grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-emerald-50 p-3">
              <Text type="secondary">Ready services</Text>
              <div className="text-xl font-semibold text-emerald-700">
                {healthyCount} / {entries.length}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <Text type="secondary">Total check time</Text>
              <div className="text-xl font-semibold text-slate-700">{health?.totalDuration || '—'}</div>
            </div>
          </div>
          <HighchartsReact highcharts={Highcharts} options={healthOptions} />
          <SmartTable
            allowBatchExport={false}
            responsiveExpanded={false}
            size="small"
            pagination={false}
            rowKey="key"
            dataSource={entries}
            columns={[
              {
                title: 'Dependency',
                dataIndex: 'name',
              },
              {
                title: 'Status',
                dataIndex: 'status',
                render: (value: string) => <Tag color={statusColor(value)}>{value || 'Unknown'}</Tag>,
              },
              {
                title: 'Duration',
                dataIndex: 'duration',
              },
              {
                title: 'Details',
                dataIndex: 'description',
                render: (value: string, row: any) => value || row.exception || '—',
              },
            ]}
            expandable={{
              expandedRowRender: renderHealthDetails,
            }}
          />
        </>
      );
    }
    if (health) {
      return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No checks for this scope." />;
    }
    return <Spin />;
  };

  const latencyClass = (latency: number) => {
    if (latency > 1000) {
      return 'red';
    }
    if (latency > 500) {
      return 'orange';
    }
    return 'green';
  };

  const renderRuntimeStatistics = () => (
    <Card size="small" className="rounded-xl border-0 shadow-sm">
      <Row gutter={[12, 8]}>
        <Col xs={12} sm={8} lg={4}>
          <Statistic
            title="Health"
            value={health?.status || '—'}
            styles={{
              content: {
                color: health?.status?.toLowerCase() === 'healthy' ? '#16a34a' : '#dc2626',
                fontSize: 19,
              },
            }}
            suffix={health ? `${healthyCount}/${entries.length}` : ''}
          />
        </Col>
        <Col xs={12} sm={8} lg={4}>
          <Statistic title="CPU" value={cpuPercent} precision={1} suffix="%" />
        </Col>
        <Col xs={12} sm={8} lg={4}>
          <Statistic title="RAM" value={memoryBytes / 1024 / 1024} precision={0} suffix="MB" />
        </Col>
        <Col xs={12} sm={8} lg={4}>
          <Statistic title={`Requests/${refreshSeconds}s`} value={previous ? requestDelta : '—'} />
        </Col>
        <Col xs={12} sm={8} lg={4}>
          <Statistic title="P95 latency" value={p95LatencyMs} precision={0} suffix="ms" />
        </Col>
        <Col xs={12} sm={8} lg={4}>
          <Statistic title="Active requests" value={activeRequests} />
        </Col>
      </Row>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 border-t pt-2 text-xs text-slate-500">
        <span>Exceptions {exceptionTotal}</span>
        <span>Queued {queuedRequests}</span>
        <span>Connections {activeConnections}</span>
        <span>GC {allocatedBytes ? `${(allocatedBytes / 1024 / 1024).toFixed(0)} MB` : '—'}</span>
        <span>Auth failures {failedAuth}</span>
        <span>Rate limit {rateLimited}</span>
      </div>
    </Card>
  );

  return (
    <div className="space-y-4">
      <Card size="small">
        <Space wrap className="w-full" align="center">
          <Segmented<HealthScope>
            value={scope}
            onChange={setScope}
            options={[
              { label: 'All checks', value: 'all' },
              { label: 'Liveness', value: 'live' },
              { label: 'Readiness', value: 'ready' },
            ]}
          />
          <Select
            aria-label="Live refresh interval"
            value={refreshSeconds}
            onChange={(value) => setRefreshSeconds(value as RefreshSeconds)}
            options={[10, 15, 30, 60].map((seconds) => ({ label: `Live · ${seconds}s`, value: seconds }))}
            className="w-32"
          />
          <Button icon={<ReloadOutlined />} loading={loading} onClick={() => void refresh()}>
            Refresh
          </Button>
          <Button icon={<DownloadOutlined />} onClick={exportMonitoring} disabled={!latest}>
            Export chi tiết
          </Button>
          <Text type="secondary">Updated: {latest ? dayjs(latest.at).format('HH:mm:ss') : '—'}</Text>
        </Space>
      </Card>

      <MonitoringRequestHeatmap snapshots={heatmapSnapshots} />

      {renderRuntimeStatistics()}

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={12}>
          <Card
            className="h-full overflow-hidden rounded-2xl border-0 shadow-sm"
            title={<span className="font-semibold">Application resources</span>}
            extra={<Tag color={cpuPercent > 80 ? 'red' : 'blue'}>CPU {cpuPercent.toFixed(1)}%</Tag>}
          >
            <div className="mb-1 grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-blue-50 p-3">
                <Text type="secondary">Processor</Text>
                <div className="text-xl font-semibold text-blue-700">{cpuPercent.toFixed(1)}%</div>
              </div>
              <div className="rounded-xl bg-violet-50 p-3">
                <Text type="secondary">Memory in use</Text>
                <div className="text-xl font-semibold text-violet-700">{mb(memoryBytes)}</div>
              </div>
            </div>
            {snapshots.length ? <HighchartsReact highcharts={Highcharts} options={processOptions} /> : <Spin />}
          </Card>
        </Col>
        <Col xs={24} xl={12}>
          <Card
            className="h-full overflow-hidden rounded-2xl border-0 shadow-sm"
            title={<span className="font-semibold">{t('monitor_requests_title')}</span>}
            extra={<Tag color={latencyClass(p95LatencyMs)}>P95 {p95LatencyMs ? `${p95LatencyMs} ms` : '—'}</Tag>}
          >
            <div className="mb-1 grid grid-cols-3 gap-3">
              <div className="rounded-xl bg-cyan-50 p-3">
                <Text type="secondary">Requests / {refreshSeconds}s</Text>
                <div className="text-xl font-semibold text-cyan-700">{previous ? requestDelta : '—'}</div>
              </div>
              <div className="rounded-xl bg-sky-50 p-3">
                <Text type="secondary">In progress</Text>
                <div className="text-xl font-semibold text-sky-700">{activeRequests}</div>
              </div>
              <div className="rounded-xl bg-orange-50 p-3">
                <Text type="secondary">Average</Text>
                <div className="text-xl font-semibold text-orange-700">{avgLatencyMs.toFixed(0)} ms</div>
              </div>
            </div>
            {snapshots.length ? <HighchartsReact highcharts={Highcharts} options={requestOptions} /> : <Spin />}
          </Card>
        </Col>
      </Row>

      <Row gutter={[12, 12]}>
        <Col xs={24} xl={12}>
          <Card
            className="h-full rounded-2xl border-0 shadow-sm"
            title="Connected services"
            extra={
              <Space>
                <Tag color={statusColor(health?.status)}>{health?.status || 'Unknown'}</Tag>
                {health?.totalDuration && <Text type="secondary">Total {health.totalDuration}</Text>}
              </Space>
            }
          >
            {health?.checkedAt && (
              <Paragraph type="secondary" className="mb-2">
                Checked {dayjs(health.checkedAt).format('DD/MM/YYYY HH:mm:ss')}
              </Paragraph>
            )}
            {renderHealthEntries()}
          </Card>
        </Col>
        <Col xs={24} xl={12}>
          <Card className="h-full rounded-2xl border-0 shadow-sm" title="Errors & connection interruptions">
            <div className="mb-3 grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-rose-50 p-3">
                <Text type="secondary">Application exceptions</Text>
                <div className="text-xl font-semibold text-rose-700">{exceptionTotal}</div>
              </div>
              <div className="rounded-xl bg-amber-50 p-3">
                <Text type="secondary">TLS handshakes interrupted</Text>
                <div className="text-xl font-semibold text-amber-700">{tlsFailures}</div>
              </div>
            </div>
            {exceptionRows.length ? (
              <SmartTable
                allowBatchExport={false}
                responsiveExpanded={false}
                size="small"
                pagination={false}
                rowKey="key"
                dataSource={exceptionRows}
                columns={[
                  { title: 'Exception', dataIndex: 'type', render: (value: string) => value.split('.').at(-1) },
                  {
                    title: 'Tổng',
                    dataIndex: 'count',
                    width: 100,
                    sorter: (a, b) => a.count - b.count,
                    defaultSortOrder: 'descend',
                  },
                  {
                    title: `Mới · ${refreshSeconds}s`,
                    dataIndex: 'recent',
                    width: 120,
                    render: (value: number) => <Tag color={value ? 'red' : 'green'}>{value}</Tag>,
                  },
                ]}
                expandable={{ expandedRowRender: renderExceptionDetails.bind(null, t('monitor_count_scope')) }}
              />
            ) : (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có exception metrics." />
            )}
            {tlsFailureRows.length > 0 && (
              <>
                <div className="mb-2 flex items-center gap-2">
                  <Tag color="gold">{tlsFailures} lần</Tag>
                  <Text type="secondary">TLS handshake bị hủy</Text>
                </div>
                <SmartTable
                  allowBatchExport={false}
                  responsiveExpanded={false}
                  size="small"
                  pagination={false}
                  rowKey="key"
                  dataSource={tlsFailureRows}
                  columns={[
                    { title: 'Máy chủ', dataIndex: 'endpoint' },
                    { title: 'Kết nối', dataIndex: 'network' },
                    {
                      title: 'Lỗi',
                      dataIndex: 'error',
                      render: (value: string) =>
                        value === 'OperationCanceledException' ? 'Client ngắt kết nối' : value,
                    },
                    { title: 'Số lần', dataIndex: 'count', width: 75 },
                  ]}
                />
              </>
            )}
            <Text type="secondary" className="mt-3 block">
              Bộ nhớ hiện dùng: {mb(memoryBytes)} · dữ liệu giữ 5 phút. {t('monitor_error_scope')}
            </Text>
          </Card>
        </Col>
      </Row>

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={8}>
          <Card
            className="h-full rounded-2xl border-0 shadow-sm"
            title="System health profile"
            extra={
              <Tag color={health?.status?.toLowerCase() === 'healthy' ? 'green' : 'orange'}>
                {health?.status || 'Waiting'}
              </Tag>
            }
          >
            <Row gutter={8} align="middle">
              <Col xs={10}>
                <HighchartsReact highcharts={Highcharts} options={healthGaugeOptions} />
              </Col>
              <Col xs={14}>
                <HighchartsReact highcharts={Highcharts} options={systemRadarOptions} />
              </Col>
            </Row>
            <HighchartsReact highcharts={Highcharts} options={resourceBarOptions} />
          </Card>
        </Col>
        <Col xs={24} xl={8}>
          <Card
            className="h-full rounded-2xl border-0 shadow-sm"
            title="Dependency footprint"
            extra={<Text type="secondary">diện tích = thời gian kiểm tra</Text>}
          >
            {entries.length ? (
              <HighchartsReact highcharts={Highcharts} options={dependencyTreemapOptions} />
            ) : (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No dependency data." />
            )}
            <div className="mt-2 flex flex-wrap gap-2">
              <Tag color="green">Healthy</Tag>
              <Tag color="orange">Degraded</Tag>
              <Tag color="red">Unhealthy</Tag>
            </div>
          </Card>
        </Col>
        <Col xs={24} xl={8}>
          <Card
            className="h-full rounded-2xl border-0 shadow-sm"
            title="Exception mix"
            extra={<Tag color={exceptionTotal ? 'red' : 'green'}>{exceptionTotal.toLocaleString()} total</Tag>}
          >
            {exceptionRows.length ? (
              <HighchartsReact highcharts={Highcharts} options={errorDonutOptions} />
            ) : (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No exception metrics." />
            )}
            <Text type="secondary">Tỷ trọng các loại exception từ metrics.</Text>
          </Card>
        </Col>
        <Col xs={24}>
          <Card
            className="rounded-2xl border-0 shadow-sm"
            title="Exception activity matrix"
            extra={<Text type="secondary">Mỗi ô = số exception mới trong lần lấy mẫu</Text>}
          >
            {snapshots.length > 1 && exceptionRows.length ? (
              <HighchartsReact highcharts={Highcharts} options={errorHeatmapOptions} />
            ) : (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="Cần ít nhất hai lần lấy mẫu để hiển thị hoạt động."
              />
            )}
          </Card>
        </Col>
      </Row>

      <Collapse
        expandIconPlacement="end"
        expandIcon={renderExpandIcon}
        items={[
          {
            key: 'raw',
            label: 'Dữ liệu kỹ thuật (Prometheus) · chỉ dành cho kiểm tra sâu',
            children: (
              <>
                <Paragraph type="secondary">
                  Metric tên lạ là mã nội bộ phục vụ giám sát. Ví dụ TLS handshake bị hủy nghĩa là kết nối HTTPS chưa
                  hoàn tất; thường do client đóng kết nối sớm.
                </Paragraph>
                <pre className="max-h-[50vh] overflow-auto rounded-lg bg-slate-950 p-4 text-xs text-slate-100">
                  {latest?.metrics
                    .map(
                      (metric) =>
                        `${metric.name}{${Object.entries(metric.labels)
                          .map(([key, value]) => ''.concat(key, '="').concat(value, '"'))
                          .join(',')}} ${metric.value}`,
                    )
                    .join('\n') || 'Chưa có dữ liệu metrics.'}
                </pre>
              </>
            ),
          },
        ]}
      />
    </div>
  );
};

export default React.memo(AuditMonitoring);
