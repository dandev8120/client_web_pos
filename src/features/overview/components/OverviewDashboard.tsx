import { Empty, theme } from 'antd';
import Highcharts from 'highcharts/es-modules/masters/highcharts.src.js';
import { HighchartsReact } from 'highcharts-react-official';
import {
  ChartColumn,
  ChartPie,
  FileText,
  Layers,
  Package,
  QrCode,
  Receipt,
  Store,
  Trophy,
  UserRound,
  Wallet,
} from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { OverviewResponse, OverviewDetailsResponse } from '@/types/overviewContracts';
import { createBusinessDonut, createSummaryCombo, type ComboCategory } from './createOverviewCharts';
import styles from '../Overview.module.css';

interface LeaderCardData {
  key: string;
  title: string;
  icon: typeof UserRound;
  tone: string;
  hasData: boolean;
  name: string;
  code: string;
  leftLabel: string;
  leftValue: string;
  rightLabel: string;
  rightValue: string;
}

export default function OverviewDashboard({ summary, details, detailLoading }: Readonly<{
  summary: OverviewResponse;
  details: OverviewDetailsResponse | null;
  detailLoading: boolean;
}>) {
  const data = {
    ...summary,
    topProductCode: details?.topProductCode ?? null,
    topProductBarcode: details?.topProductBarcode ?? null,
    topProductName: details?.topProductName ?? null,
    topProductQuantity: details?.topProductQuantity ?? 0,
    topProductRevenue: details?.topProductRevenue ?? 0,
    totalInvoices: details?.totalInvoices ?? 0,
    totalPaymentSuccess: details?.totalPaymentSuccess ?? 0,
  };
  const { t, i18n } = useTranslation();
  const { token } = theme.useToken();
  const reducedMotion = Boolean(useReducedMotion());
  const number = useMemo(() => new Intl.NumberFormat(i18n.language), [i18n.language]);
  const currency = (amount: number) => `${number.format(amount)} ₫`;

  const businessItems = useMemo(
    () => [
      { name: t('ov_retail_export'), value: data.totalRetail, revenue: data.retailRevenue, color: '#5b52e8' },
      { name: t('ov_wholesale_export'), value: data.totalWholesale, revenue: data.wholesaleRevenue, color: '#f59e0b' },
      { name: t('ov_exchange_import'), value: data.totalExchange, revenue: data.exchangeRevenue, color: '#e11d48' },
    ],
    [
      data.exchangeRevenue,
      data.retailRevenue,
      data.totalExchange,
      data.totalRetail,
      data.totalWholesale,
      data.wholesaleRevenue,
      t,
    ],
  );
  const typeTotal = useMemo(() => businessItems.reduce((sum, item) => sum + item.value, 0), [businessItems]);

  const charts = useMemo(() => {
    const chartTheme = {
      colorText: token.colorText,
      colorTextSecondary: token.colorTextSecondary,
      colorBorderSecondary: token.colorBorderSecondary,
      colorBgContainer: token.colorBgContainer,
      fontFamily: token.fontFamily,
      reducedMotion,
      number,
    };
    const comboCategories: ComboCategory[] = businessItems.map((item) => ({
      name: item.name,
      revenue: item.revenue,
      count: item.value,
      color: item.color,
    }));
    return {
      combo: {
        title: t('ov_documents_and_payments'),
        icon: ChartColumn,
        categories: comboCategories,
        options: createSummaryCombo(
          comboCategories,
          `${t('ov_emp_revenue')} (₫)`,
          t('ov_total_qty'),
          chartTheme,
        ),
      },
      donut: {
        title: t('ov_donut_title'),
        icon: ChartPie,
        points: businessItems,
        options: createBusinessDonut(businessItems, chartTheme),
      },
    };
  }, [businessItems, number, reducedMotion, t, token]);

  const qrRate = data.totalInvoices > 0 ? Math.round((data.totalPaymentSuccess / data.totalInvoices) * 100) : 0;

  const totals = [
    {
      label: t('ov_total_revenue'),
      value: currency(data.totalRevenue),
      icon: Wallet,
      tone: styles.kpiPrimary,
    },
    {
      label: t('ov_total_rows'),
      value: number.format(data.totalRows),
      icon: Layers,
      tone: styles.kpiBlue,
    },
    {
      label: t('ov_receipt_label'),
      value: number.format(data.totalReceipts),
      icon: Receipt,
      tone: styles.kpiIndigo,
    },
    {
      label: t('ov_invoices'),
      value: details ? number.format(data.totalInvoices) : detailLoading ? '…' : '—',
      icon: FileText,
      tone: styles.kpiAmber,
    },
    {
      label: t('ov_successful_qr'),
      value: details ? number.format(data.totalPaymentSuccess) : detailLoading ? '…' : '—',
      sub: data.totalInvoices > 0 ? `${qrRate}%` : undefined,
      icon: QrCode,
      tone: styles.kpiTeal,
    },
  ];

  const leaders: LeaderCardData[] = [
    {
      key: 'employee',
      title: t('ov_top_employee'),
      icon: UserRound,
      tone: styles.indigo,
      hasData: Boolean(data.topEmployeeCode || data.topEmployeeName),
      name: data.topEmployeeName || t('no_data'),
      code: data.topEmployeeCode ? `[${data.topEmployeeCode}]` : '',
      leftLabel: t('ov_receipt_label'),
      leftValue: number.format(data.topEmployeeReceipts),
      rightLabel: t('ov_emp_revenue'),
      rightValue: currency(data.topEmployeeRevenue),
    },
    {
      key: 'product',
      title: t('ov_top_product'),
      icon: Package,
      tone: styles.orange,
      hasData: Boolean(data.topProductCode || data.topProductName),
      name: detailLoading ? '…' : data.topProductName || t('no_data'),
      code: [
        data.topProductCode ? `[${data.topProductCode}]` : '',
        data.topProductBarcode ? `[${data.topProductBarcode}]` : '',
      ].filter(Boolean).join(''),
      leftLabel: t('ov_total_qty'),
      leftValue: `${number.format(data.topProductQuantity)} ${t('ov_product_unit_short')}`,
      rightLabel: t('ov_emp_revenue'),
      rightValue: currency(data.topProductRevenue),
    },
    {
      key: 'store',
      title: t('ov_top_store'),
      icon: Store,
      tone: styles.teal,
      hasData: Boolean(data.topStoreCode),
      name: data.topStoreCode ? `${t('ov_col_store_code')} [${data.topStoreCode}]` : t('no_data'),
      code: data.topStoreCode ? `[${data.topStoreCode}]` : '',
      leftLabel: t('ov_receipt_label'),
      leftValue: number.format(data.topStoreReceipts),
      rightLabel: t('ov_emp_revenue'),
      rightValue: currency(data.topStoreRevenue),
    },
  ];

  const enter = (delay: number) =>
    reducedMotion
      ? {}
      : {
          initial: { opacity: 0, y: 10 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.32, delay, ease: [0.22, 1, 0.36, 1] as const },
        };

  return (
    <>
      <motion.section className={`${styles.panel} ${styles.hero}`} aria-label={t('ov_summary_metrics')} {...enter(0)}>
        <dl className={styles.totals}>
          {totals.map(({ label, value, sub, icon: Icon, tone }) => (
            <div key={label} className={`${styles.kpiItem} ${tone}`}>
              <dt>
                <span className={styles.kpiIcon} aria-hidden>
                  <Icon size={16} />
                </span>
                <span>{label}</span>
              </dt>
              <dd title={value}>
                <span>{value}</span>
                {sub && <span className={styles.kpiSub}>{sub}</span>}
              </dd>
            </div>
          ))}
        </dl>

        <div className={styles.charts}>
          <figure>
            <figcaption>
              <span className={styles.captionIcon} aria-hidden>
                <charts.combo.icon size={16} />
              </span>
              {charts.combo.title}
            </figcaption>
            <div
              className={styles.plot}
              role="img"
              aria-label={charts.combo.categories
                .map((item) => `${item.name}: ${currency(item.revenue)}, ${number.format(item.count)}`)
                .join('; ')}
            >
              {charts.combo.categories.some((item) => item.revenue > 0 || item.count > 0)
                ? <HighchartsReact highcharts={Highcharts} options={charts.combo.options} />
                : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('ov_no_chart_data')} />}
            </div>
          </figure>

          <figure>
            <figcaption>
              <span className={styles.captionIcon} aria-hidden>
                <charts.donut.icon size={16} />
              </span>
              {charts.donut.title}
              {typeTotal > 0 && (
                <span className={styles.captionTotal}>{number.format(typeTotal)}</span>
              )}
            </figcaption>
            <div
              className={styles.plot}
              role="img"
              aria-label={businessItems.map((point) => `${point.name}: ${number.format(point.value)}`).join(', ')}
            >
              {typeTotal > 0
                ? <HighchartsReact highcharts={Highcharts} options={charts.donut.options} />
                : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('ov_no_chart_data')} />}
            </div>
            {typeTotal > 0 && (
              <ul className={styles.donutLegend}>
                {businessItems.map((item) => {
                  const pct = typeTotal > 0 ? ((item.value / typeTotal) * 100).toFixed(1) : '0.0';
                  return (
                    <li key={item.name}>
                      <span className={styles.legendDot} style={{ backgroundColor: item.color }} aria-hidden />
                      <span className={styles.legendName}>{item.name}</span>
                      <strong className={styles.legendValue}>{number.format(item.value)}</strong>
                      <span className={styles.legendRevenue}>{currency(item.revenue)}</span>
                      <span className={styles.legendPct}>{pct}%</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </figure>
        </div>
      </motion.section>

      <section className={styles.leaders} aria-label={t('ov_top_summary_title')}>
        {leaders.map((leader, index) => {
          const Icon = leader.icon;
          return (
            <motion.article
              key={leader.key}
              className={`${styles.panel} ${styles.leader} ${leader.tone}`}
              {...enter(0.06 + index * 0.05)}
            >
              <header>
                <span className={styles.icon} aria-hidden><Icon size={19} /></span>
                <h3>{leader.title}</h3>
                {leader.hasData && (
                  <span className={styles.rank}>
                    <Trophy size={12} aria-hidden />
                    {t('ov_top_1_label')}
                  </span>
                )}
              </header>

              <div className={styles.identity}>
                <strong className={leader.hasData ? undefined : styles.emptyValue} title={leader.name}>
                  {leader.name}
                </strong>
                {leader.hasData && leader.code && (
                  <span className={styles.leaderCode} title={leader.code}>{leader.code}</span>
                )}
              </div>

              {leader.hasData && (
                <div className={styles.leaderMetrics}>
                  <div>
                    <span className={styles.metricLabel}>{leader.leftLabel}</span>
                    <strong className={styles.metricValue}>{leader.leftValue}</strong>
                  </div>
                  <div className={styles.metricRight}>
                    <span className={styles.metricLabel}>{leader.rightLabel}</span>
                    <strong className={styles.metricValue}>{leader.rightValue}</strong>
                  </div>
                </div>
              )}
            </motion.article>
          );
        })}
      </section>
    </>
  );
}
