import Highcharts from 'highcharts/es-modules/masters/highcharts.src.js';
import 'highcharts/es-modules/masters/highcharts-3d.src.js';

interface Metric {
  name: string;
  value: number;
  color: string;
}

export interface ComboCategory {
  name: string;
  revenue: number;
  count: number;
  color: string;
}

export interface OverviewChartTheme {
  colorText: string;
  colorTextSecondary: string;
  colorBorderSecondary: string;
  colorBgContainer: string;
  number: Intl.NumberFormat;
  reducedMotion: boolean;
  fontFamily: string;
}

function compactAxisValue(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `${Highcharts.numberFormat(value / 1_000_000_000, 1)}B`;
  if (abs >= 1_000_000) return `${Highcharts.numberFormat(value / 1_000_000, 1)}M`;
  if (abs >= 10_000) return `${Highcharts.numberFormat(value / 1_000, 0)}k`;
  if (abs >= 1_000) return `${Highcharts.numberFormat(value / 1_000, 1)}k`;
  return Highcharts.numberFormat(value, 0);
}

function baseOptions(theme: OverviewChartTheme): Highcharts.Options {
  return {
    chart: {
      backgroundColor: 'transparent',
      height: 280,
      style: { fontFamily: theme.fontFamily },
      animation: !theme.reducedMotion,
    },
    title: { text: undefined },
    credits: { enabled: false },
    accessibility: { enabled: false },
    legend: { enabled: false },
    tooltip: {
      backgroundColor: theme.colorBgContainer,
      borderColor: theme.colorBorderSecondary,
      borderWidth: 1,
      shadow: { color: 'rgba(15, 23, 42, 0.12)', offsetX: 0, offsetY: 6, opacity: 1, width: 16 },
      style: { color: theme.colorText, fontSize: '12.5px' },
      borderRadius: 10,
      padding: 10,
      headerFormat: '',
      pointFormatter() {
        return `<span style="color:${this.color}">●</span> <b>${this.name}</b>: ${theme.number.format(this.y ?? 0)}`;
      },
    },
    plotOptions: {
      series: {
        animation: theme.reducedMotion ? false : { duration: 550 },
        states: { inactive: { opacity: 0.72 } },
      },
    },
  };
}

/** Dual-axis column (revenue ₫) + spline (count) combo chart for business types. */
export function createSummaryCombo(
  categories: ComboCategory[],
  revenueSeriesName: string,
  countSeriesName: string,
  theme: OverviewChartTheme,
): Highcharts.Options {
  const base = baseOptions(theme);
  const revenueData = categories.map((item) => ({
    name: item.name,
    y: item.revenue,
    color: {
      linearGradient: { x1: 0, y1: 0, x2: 0, y2: 1 },
      stops: [
        [0, item.color],
        [1, String(Highcharts.color(item.color).setOpacity(0.68).get('rgba'))],
      ] as Highcharts.GradientColorStopObject[],
    },
  }));
  const countData = categories.map((item) => ({
    name: item.name,
    y: item.count,
    color: item.color,
  }));

  return {
    ...base,
    chart: {
      ...base.chart,
      height: 292,
      marginTop: 28,
      marginBottom: 62,
      spacing: [8, 10, 6, 8],
    },
    xAxis: {
      categories: categories.map((c) => c.name),
      lineColor: theme.colorBorderSecondary,
      tickLength: 0,
      crosshair: { width: 1, color: theme.colorBorderSecondary, dashStyle: 'Dot' },
      labels: {
        style: { color: theme.colorTextSecondary, fontSize: '12px', fontWeight: '600' },
      },
    },
    yAxis: [
      {
        title: { text: '₫', style: { color: '#5b52e8', fontSize: '11px', fontWeight: '600' } },
        min: 0,
        tickAmount: 5,
        gridLineColor: theme.colorBorderSecondary,
        gridLineDashStyle: 'Dot',
        labels: {
          style: { color: '#5b52e8', fontSize: '11px' },
          formatter() { return compactAxisValue(Number(this.value)); },
        },
      },
      {
        opposite: true,
        title: { text: undefined },
        min: 0,
        tickAmount: 5,
        gridLineWidth: 0,
        labels: {
          style: { color: '#10b981', fontSize: '11px' },
          formatter() { return compactAxisValue(Number(this.value)); },
        },
      },
    ],
    legend: {
      enabled: true,
      align: 'center',
      verticalAlign: 'bottom',
      layout: 'horizontal',
      itemDistance: 20,
      y: 6,
      itemStyle: { color: theme.colorTextSecondary, fontSize: '11.5px', fontWeight: '500' },
    },
    tooltip: {
      ...base.tooltip,
      shared: true,
      useHTML: true,
      formatter() {
        const idx = typeof this.x === 'number' ? this.x : (this.points?.[0]?.index ?? 0);
        const item = categories[idx];
        if (!item) return '';
        return `<div style="line-height:1.6;">
          <div style="font-weight:700;margin-bottom:2px;">
            <span style="color:${item.color}">●</span> ${item.name}
          </div>
          <div>${revenueSeriesName}: <b>${theme.number.format(item.revenue)} ₫</b></div>
          <div>${countSeriesName}: <b>${theme.number.format(item.count)}</b></div>
        </div>`;
      },
    },
    series: [
      {
        type: 'column',
        name: revenueSeriesName,
        color: '#5b52e8',
        yAxis: 0,
        maxPointWidth: 68,
        borderWidth: 0,
        borderRadius: 10,
        data: revenueData,
        dataLabels: {
          enabled: true,
          crop: false,
          overflow: 'allow',
          y: -6,
          formatter() { return compactAxisValue(Number(this.y ?? 0)); },
          style: {
            fontSize: '12px',
            fontWeight: '700',
            textOutline: `2px ${theme.colorBgContainer}`,
            color: theme.colorText,
          },
        },
      },
      {
        type: 'spline',
        name: countSeriesName,
        color: '#10b981',
        yAxis: 1,
        lineWidth: 2.5,
        marker: {
          enabled: true,
          radius: 5,
          lineWidth: 2,
          lineColor: theme.colorBgContainer,
        },
        data: countData,
        dataLabels: {
          enabled: true,
          crop: false,
          overflow: 'allow',
          y: -12,
          formatter() { return theme.number.format(Number(this.y ?? 0)); },
          style: {
            fontSize: '11.5px',
            fontWeight: '700',
            textOutline: `2px ${theme.colorBgContainer}`,
            color: '#059669',
          },
        },
      },
    ],
    responsive: {
      rules: [{
        condition: { maxWidth: 460 },
        chartOptions: {
          chart: { height: 248, marginBottom: 68 },
          yAxis: [{ labels: { enabled: false } }, { labels: { enabled: false } }],
          xAxis: { labels: { style: { fontSize: '11px' } } },
        },
      }],
    },
  };
}

export function createBusinessDonut(slices: Metric[], theme: OverviewChartTheme): Highcharts.Options {
  const base = baseOptions(theme);
  return {
    ...base,
    chart: {
      ...base.chart,
      height: 214,
      spacing: [2, 4, 2, 4],
      options3d: { enabled: true, alpha: 42, beta: 0, depth: 28, viewDistance: 25 },
    },
    plotOptions: { ...base.plotOptions, pie: { depth: 28 } },
    series: [{
      type: 'pie',
      size: '84%',
      innerSize: '58%',
      borderWidth: 0,
      startAngle: -32,
      slicedOffset: 4,
      tooltip: {
        pointFormatter() {
          return `<span style="color:${this.color}">●</span> <b>${this.name}</b>: ${theme.number.format(this.y ?? 0)} (${this.percentage?.toFixed(1)}%)`;
        },
      },
      dataLabels: {
        enabled: true,
        distance: 14,
        connectorWidth: 1.25,
        connectorShape: 'crookedLine',
        softConnector: false,
        padding: 2,
        formatter() {
          if ((this.percentage ?? 0) < 3) return undefined;
          return `${this.name}<br/><b>${this.percentage?.toFixed(1)}%</b>`;
        },
        style: {
          color: theme.colorText,
          fontSize: '11.5px',
          fontWeight: '600',
          textOutline: `2px ${theme.colorBgContainer}`,
        },
      },
      data: slices.filter((slice) => slice.value > 0).map(({ name, value, color }) => ({ name, y: value, color })),
    }],
    responsive: {
      rules: [{
        condition: { maxWidth: 340 },
        chartOptions: {
          chart: { height: 196 },
          plotOptions: { pie: { dataLabels: { enabled: false } } },
        },
      }],
    },
  };
}
