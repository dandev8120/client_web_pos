import { useMemo } from 'react';
import { Card, Empty, Typography, theme } from 'antd';
import Highcharts from 'highcharts/es-modules/masters/highcharts.src.js';
import { HighchartsReact } from 'highcharts-react-official';
import 'highcharts/es-modules/masters/modules/heatmap.src.js';
import dayjs from 'dayjs';
import type { Metric } from '@/utils/prometheus';

interface Sample { at: number; metrics: Metric[] }
const COLUMNS = 30;
export const HEATMAP_WINDOW_MS = COLUMNS * 60_000;
const ROWS = 6;
const MINUTE_MS = 60_000;

function formatRequestTooltip(this: Highcharts.Point): string {
  const custom = this.options.custom;
  if (!custom) return 'Chưa có mẫu đo';
  return dayjs(custom.at).format('HH:mm:ss') + '<br/>' + custom.count +
    ' request / ' + custom.seconds.toFixed(1) + ' giây<br/>' +
    (custom.count / custom.seconds).toFixed(2) + ' request/giây';
}

export function MonitoringRequestHeatmap({ snapshots }: Readonly<{ snapshots: readonly Sample[] }>) {
  const { token } = theme.useToken();
  const options = useMemo<Highcharts.Options>(() => {
    const latest = snapshots.at(-1)?.at ?? Date.now();
    const end = Math.floor(latest / MINUTE_MS) * MINUTE_MS;
    const start = end - (COLUMNS - 1) * MINUTE_MS;
    const observations = new Map<number, { count: number; seconds: number; at: number }>();
    for (let i = 1; i < snapshots.length; i++) {
      const before = snapshots[i - 1];
      const sample = snapshots[i];
      const counters = sample.metrics.filter((m) => m.name === 'http_server_request_duration_seconds_count');
      const previous = new Map(before.metrics.filter((m) =>
        m.name === 'http_server_request_duration_seconds_count').map((m) => [
          JSON.stringify(Object.entries(m.labels).sort(([a], [b]) => a.localeCompare(b))), m.value,
        ]));
      if (!counters.length || !previous.size) continue;
      let count = 0;
      let reset = false;
      for (const counter of counters) {
        const key = JSON.stringify(Object.entries(counter.labels).sort(([a], [b]) => a.localeCompare(b)));
        const old = previous.get(key);
        if (old == null) { reset = true; break; }
        if (counter.value < old) { reset = true; break; }
        count += counter.value - old;
      }
      const seconds = (sample.at - before.at) / 1000;
      if (reset || seconds <= 0) continue;
      const x = Math.floor((sample.at - start) / MINUTE_MS);
      const y = Math.floor((sample.at % MINUTE_MS) / 10_000);
      if (x < 0 || x >= COLUMNS) continue;
      observations.set(x * ROWS + y, { count, seconds, at: sample.at });
    }
    return {
      chart: { type: 'heatmap', height: 190, backgroundColor: 'transparent', animation: false },
      title: { text: undefined }, credits: { enabled: false }, legend: { enabled: false },
      xAxis: { categories: Array.from({ length: COLUMNS }, (_, i) => dayjs(start + i * MINUTE_MS).format('HH:mm')),
        tickInterval: 5, lineWidth: 0, tickLength: 0 },
      yAxis: { categories: ['00–09', '10–19', '20–29', '30–39', '40–49', '50–59'],
        title: { text: 'Giây' }, reversed: true, gridLineWidth: 0 },
      colorAxis: { min: 0, minColor: token.colorPrimaryBg, maxColor: token.colorPrimary },
      tooltip: { formatter: formatRequestTooltip },
      series: [{ type: 'heatmap', name: 'Request thực tế', borderWidth: 3, borderColor: token.colorBgContainer,
        borderRadius: 4, marker: { width: 14, height: 14 }, nullColor: token.colorFillQuaternary,
        data: Array.from({ length: COLUMNS * ROWS }, (_, i) => {
          const observed = observations.get(i);
          return { x: Math.floor(i / ROWS), y: i % ROWS, value: observed?.count ?? null, custom: observed };
        }) }],
    };
  }, [snapshots, token]);
  return <Card size="small" title="Dot Matrix Heatmap · HTTP requests">
    <Typography.Text type="secondary">30 phút gần nhất · Mỗi ô là một mẫu đo, ô trống chưa có dữ liệu. Dữ liệu thu thập từ khi mở trang.</Typography.Text>
    {snapshots.length < 2 ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Đang chờ đủ hai mẫu đo" /> :
      <div style={{ overflowX: 'auto' }}><div style={{ minWidth: 480, maxWidth: 760 }}><HighchartsReact highcharts={Highcharts} options={options} /></div></div>}
  </Card>;
}
