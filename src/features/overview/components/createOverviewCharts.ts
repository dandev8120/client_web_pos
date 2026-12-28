import Highcharts from 'highcharts/es-modules/masters/highcharts.src.js';
import 'highcharts/es-modules/masters/highcharts-3d.src.js';
import type { EmployeeRankingItemResponse } from '@/types/overviewContracts';

interface Slice { name: string; value: number; color: string }
interface ChartTheme { colorText: string; colorTextSecondary: string; colorBorderSecondary: string; colorBgContainer: string }


const COLUMN_COLORS = ['#4f46e5', '#0891b2', '#059669', '#7c3aed', '#0284c7', '#db2777', '#0d9488', '#c026d3'];

function categoryLabels(categories: string[], theme: ChartTheme): Highcharts.XAxisLabelsOptions {
  return {
    rotation: categories.length > 4 ? -45 : 0,
    align: categories.length > 4 ? 'right' : 'center',
    y: 24,
    step: 1,
    reserveSpace: true,
    overflow: 'allow',
    style: {
      color: theme.colorTextSecondary,
      fontSize: categories.length > 60 ? '9px' : '11px',
      whiteSpace: 'nowrap',
      textOverflow: 'none',
    },
    formatter: function () { return String(this.value ?? ''); },
  };
}

function chartBase(theme: ChartTheme, reducedMotion: boolean): Highcharts.Options {
  return {
    chart: { backgroundColor: 'transparent', height: 300, animation: !reducedMotion },
    title: { text: undefined }, credits: { enabled: false },
    legend: { itemStyle: { color: theme.colorTextSecondary, fontSize: '11px' } },
    plotOptions: { series: { animation: reducedMotion ? false : { duration: 650 } } },
  };
}

export function compactChartValue(value: number): string {
  const absoluteValue = Math.abs(value);
  if (absoluteValue >= 1_000_000) return Highcharts.numberFormat(value / 1_000_000, 1) + 'M';
  if (absoluteValue >= 10_000) return Highcharts.numberFormat(value / 1_000, 0) + 'k';
  if (absoluteValue >= 1_000) return Highcharts.numberFormat(value / 1_000, 1) + 'k';
  return Highcharts.numberFormat(value, 0);
}

export function createOverview3dDonutOverlay(
  slices: Slice[],
  sliceLabel: string,
  sliceSuffix: string,
  theme: ChartTheme,
  reducedMotion: boolean,
): Highcharts.Options {
  return {
    chart: {
      backgroundColor: 'transparent',
      height: 250,
      margin: [8, 18, 8, 18],
      spacing: [4, 4, 4, 4],
      animation: !reducedMotion,
      options3d: { enabled: true, alpha: 43, beta: 0, depth: 30, viewDistance: 25 },
    },
    title: { text: undefined },
    credits: { enabled: false },
    accessibility: { enabled: false },
    legend: { enabled: false },
    plotOptions: { pie: { depth: 30 } },
    series: [{
      type: 'pie',
      name: sliceLabel,
      center: ['50%', '50%'],
      size: 160,
      innerSize: '58%',
      depth: 30,
      showInLegend: false,
      enableMouseTracking: true,
      tooltip: { headerFormat: '', pointFormat: '{point.name}: <b>{point.y:,.0f}</b>' + sliceSuffix },
      dataLabels: {
        enabled: true,
        distance: 24,
        connectorWidth: 1.5,
        connectorShape: 'crookedLine',
        softConnector: false,
        format: '<b>{point.name}</b><br/>{point.y:,.0f}' + sliceSuffix,
        style: {
          color: theme.colorText,
          fontSize: '11px',
          fontWeight: '600',
          textOutline: '2px ' + theme.colorBgContainer,
        },
      },
      data: slices.filter(({ value }) => value > 0).map(({ name, value, color }) => ({ name, y: value, color })),
    }],
  };
}

export interface OverviewComboMetric {
  name: string;
  color: string;
  unit: 'currency' | 'count';
  type: 'column' | 'line';
  data: number[];
}

/** Retain every category and caption; suppress colliding numeric labels only. */
export function createOverviewMetricCombo(
  categories: string[],
  metrics: OverviewComboMetric[],
  theme: ChartTheme,
  reducedMotion: boolean,
  height = 360,
): Highcharts.Options {
  const hasCurrency = metrics.some(metric => metric.unit === 'currency');
  const hasCount = metrics.some(metric => metric.unit === 'count');
  const mixedUnits = hasCurrency && hasCount;
  const dense = categories.length > 24;
  const axis: Highcharts.YAxisOptions = {
    min: 0,
    title: { text: undefined },
    gridLineColor: theme.colorBorderSecondary,
    gridLineDashStyle: 'Dot',
    labels: {
      style: { color: theme.colorTextSecondary, fontSize: '11px' },
      formatter: function () { return compactChartValue(Number(this.value ?? 0)); },
    },
  };
  return {
    chart: {
      zooming: { type: 'x' },
      panning: { enabled: true, type: 'x' },
      panKey: 'shift',
      height: categories.length > 40 ? Math.max(height, 500) : height,
      marginBottom: categories.length > 40 ? 190 : undefined,
      backgroundColor: 'transparent',
      animation: !reducedMotion,
      spacing: [12, 12, 12, 10],
    },
    title: { text: undefined },
    xAxis: {
      categories,
      lineColor: theme.colorBorderSecondary,
      tickLength: 0,
      crosshair: { width: 1, color: theme.colorBorderSecondary, dashStyle: 'Dot' },
      tickInterval: 1,
      labels: categoryLabels(categories, theme),
    },
    yAxis: [
      { ...axis, title: { text: hasCurrency ? '₫' : undefined } },
      ...(mixedUnits ? [{ ...axis, opposite: true, gridLineWidth: 0 }] : []),
    ],
    tooltip: { shared: true, valueDecimals: 0 },
    legend: {
      enabled: true,
      align: 'right',
      verticalAlign: 'top',
      layout: 'horizontal',
      itemDistance: 20,
      itemMarginBottom: 6,
      itemStyle: { color: theme.colorTextSecondary, fontSize: '11px', fontWeight: '500' },
    },
    plotOptions: {
      series: { animation: reducedMotion ? false : { duration: 800 } },
      column: {
        borderWidth: 0,
        borderRadius: 2,
        groupPadding: dense ? 0.08 : 0.16,
        pointPadding: dense ? 0 : 0.06,
        maxPointWidth: 38,
      },
      line: {
        lineWidth: 2,
        stickyTracking: true,
        marker: {
          enabled: !dense,
          radius: 3,
          lineWidth: 1,
          lineColor: theme.colorBgContainer,
          states: { hover: { enabled: true, radius: 5 } },
        },
      },
    },
    series: metrics.map((metric, index) => ({
      id: metric.name,
      type: metric.type,
      name: metric.name,
      color: metric.color,
      yAxis: mixedUnits && metric.unit === 'count' ? 1 : 0,
      data: metric.type === 'column' && index === 0
        ? metric.data.map((y, pointIndex) => ({ y, color: COLUMN_COLORS[pointIndex % COLUMN_COLORS.length] }))
        : metric.data,
      tooltip: { valueSuffix: metric.unit === 'currency' ? ' ₫' : '' },
      dataLabels: {
        enabled: true,
        allowOverlap: false,
        rotation: 0,
        y: metric.type === 'column' ? -4 : -10 - (index % 2) * 12,
        padding: 2,
        style: {
          color: metric.type === 'column' ? theme.colorText : metric.color,
          fontSize: '10px',
          fontWeight: '600',
          textOutline: '2px ' + theme.colorBgContainer,
        },
        formatter: function (this: Highcharts.Point) {
          return typeof this.y === 'number' && this.y !== 0 ? compactChartValue(this.y) : undefined;
        },
      },
    })),
    responsive: {
      rules: [{
        condition: { maxWidth: 640 },
        chartOptions: {
          legend: { align: 'center', itemDistance: 12 },
          xAxis: { labels: { step: 1, rotation: -45, align: 'right', y: 24 } },
        },
      }],
    },
    credits: { enabled: false },
    accessibility: { enabled: false },
  };
}

export function createOverviewDonut(items: Slice[], suffix: string, theme: ChartTheme, reducedMotion: boolean, directLabels = false): Highcharts.Options {
  const base = chartBase(theme, reducedMotion);
  return {
    ...base, legend: { ...base.legend, enabled: !directLabels, labelFormat: '{name} · {y:,.0f}' + suffix },
    chart: { ...base.chart, options3d: { enabled: true, alpha: 43, beta: 0 } },
    tooltip: { headerFormat: '', pointFormat: '{point.name}: <b>{point.y:,.0f}</b>' + suffix },
    series: [{ type: 'pie', innerSize: '56%', depth: 30, showInLegend: !directLabels,
      dataLabels: directLabels
        ? {
            enabled: true,
            distance: 24,
            connectorWidth: 1.5,
            connectorShape: 'crookedLine',
            softConnector: false,
            format: '<b>{point.name}</b><br/>{point.y:,.0f}' + suffix,
            style: {
              color: theme.colorText,
              fontSize: '11px',
              fontWeight: '600',
              textOutline: '2px ' + theme.colorBgContainer,
            },
          }
        : { enabled: false },
      data: items.map(({ name, value, color }) => ({ name, y: value, color })) }],
  };
}

// Rotate only the view. The pointer never edits the underlying financial values.
function enableRotation(this: Highcharts.Chart) {
  const chart = this;
  const target = chart.container;
  const view = chart.options.chart?.options3d;
  if (!view) return;
  let drag: { x: number; y: number; alpha: number; beta: number; id: number } | undefined;
  let frame = 0;
  const rotate = (alpha: number, beta: number) => {
    view.alpha = Math.max(-80, Math.min(80, alpha));
    view.beta = beta % 360;
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; chart.redraw(false); });
  };
  const events = new AbortController();
  const options = { signal: events.signal };
  target.style.touchAction = 'none';
  target.style.cursor = 'grab';
  target.tabIndex = 0;
  target.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0) return;
    drag = { x: e.clientX, y: e.clientY, alpha: view.alpha ?? 0, beta: view.beta ?? 0, id: e.pointerId };
    target.setPointerCapture(e.pointerId);
  }, options);
  target.addEventListener('pointermove', e => {
    if (drag?.id === e.pointerId) rotate(drag.alpha + (drag.y - e.clientY) / 3, drag.beta + (e.clientX - drag.x) / 3);
  }, options);
  target.addEventListener('lostpointercapture', () => { drag = undefined; }, options);
  target.addEventListener('keydown', e => {
    const delta: Record<string, [number, number]> = { ArrowUp: [5, 0], ArrowDown: [-5, 0], ArrowLeft: [0, -5], ArrowRight: [0, 5] };
    if (!delta[e.key]) return;
    e.preventDefault();
    rotate((view.alpha ?? 0) + delta[e.key][0], (view.beta ?? 0) + delta[e.key][1]);
  }, options);
  Highcharts.addEvent(chart, 'destroy', () => { events.abort(); cancelAnimationFrame(frame); });
}

export function createEmployeeScatter(rows: EmployeeRankingItemResponse[], labels: [string, string, string],
  colors: readonly string[], theme: ChartTheme, reducedMotion: boolean): Highcharts.Options {
  const base = chartBase(theme, reducedMotion);
  const axis = (text: string) => ({ title: { text, style: { color: theme.colorTextSecondary, fontSize: '10px' } },
    labels: { style: { color: theme.colorTextSecondary } }, gridLineColor: theme.colorBorderSecondary });
  return {
    ...base,
    chart: { ...base.chart, height: 440, margin: [20, 42, 58, 58], events: { load: enableRotation },
      options3d: { enabled: true, alpha: 14, beta: 20, depth: 145, viewDistance: 7 } },
    xAxis: axis(labels[0]), yAxis: axis(labels[1]), zAxis: axis(labels[2]),
    tooltip: { headerFormat: '', pointFormat: '<b>{point.name}</b><br/>' +
      labels[0] + ': {point.x:,.0f}<br/>' + labels[1] + ': {point.y:,.0f} ₫<br/>' + labels[2] + ': {point.z:,.0f} ₫' },
    series: [{ type: 'scatter3d', showInLegend: false, marker: { radius: 7 },
      data: rows.map((row, i) => ({ name: row.employeeDisplayName, x: row.totalInvoices,
        y: row.totalRevenue, z: row.highestInvoiceValue, color: colors[i % colors.length] })) }],
  };
}
