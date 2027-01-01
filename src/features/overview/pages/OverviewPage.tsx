import OverviewDashboard from '../components/OverviewDashboard';
import styles from '../Overview.module.css';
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
import { fetchOverviewData, fetchOverviewDetails } from '@/services/overviewService';
import type { OverviewResponse, OverviewRequest, OverviewDetailsResponse } from '@/types/overviewContracts';
import { CalendarOutlined, ReloadOutlined, ShopOutlined } from '@ant-design/icons';
import dayjs, { type Dayjs } from 'dayjs';
import quarterOfYear from 'dayjs/plugin/quarterOfYear';
import 'dayjs/locale/vi';
import 'dayjs/locale/en-gb';
import enGB from 'antd/es/date-picker/locale/en_GB';
import { Button, DatePicker, Empty, Segmented, Select, Spin, theme } from 'antd';
import React, { useEffect, useEffectEvent, useMemo, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import PageContainer from '@/components/common/PageContainer';

dayjs.extend(quarterOfYear);

const PERIODS = ['day', 'week', 'month', 'quarter', 'year'] as const;
type Period = (typeof PERIODS)[number];
const DATE_KEY_FORMAT = 'YYYY-MM-DD';
const REQUEST_DATE_FORMAT = 'YYYY-MM-DDTHH:mm:ss.SSS';
const IS_COARSE_POINTER =
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;

function getDateKey(params: URLSearchParams): string | null {
  const month = params.get('month');
  const legacyDate = params.get('fromDate') ?? params.get('toDate');
  const date = params.get('date') ?? (month ? `${month}-01` : legacyDate?.slice(0, 10));
  if (date && /^[1-9]\d{3}-\d{2}-\d{2}$/.test(date) && dayjs(date).format(DATE_KEY_FORMAT) === date) {
    return date;
  }
  return null;
}

function formatWeek(date: Dayjs) {
  const monday = date.locale('en-gb').startOf('week');
  const sunday = monday.add(6, 'day');
  return `${monday.format(monday.year() === sunday.year() ? 'DD/MM' : 'DD/MM/YYYY')} – ${sunday.format('DD/MM/YYYY')}`;
}

const OverviewPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { token } = theme.useToken();
  const panelTheme = {
    '--ink': token.colorText,
    '--muted': token.colorTextSecondary,
    '--primary': token.colorPrimary,
    '--orange': token.colorWarningText,
    '--teal': token.colorSuccessText,
    '--surface': token.colorBgContainer,
    '--stroke': token.colorBorderSecondary,
    '--radius': `${token.borderRadiusLG}px`,
  } as React.CSSProperties;
  const [searchParams, setSearchParams] = useSearchParams();
  const periodParam = PERIODS.find((item) => item === searchParams.get('period')) ?? null;
  const dateKey = getDateKey(searchParams);
  const activePeriod: Period = periodParam ?? 'day';
  // Keep Monday as the first reporting day for both interface languages.
  const date = useMemo(() => (dateKey ? dayjs(dateKey).locale('en-gb') : null), [dateKey]);
  const formats = {
    day: 'DD/MM/YYYY',
    week: formatWeek,
    month: 'MM/YYYY',
    quarter: (value: Dayjs) => `${t('ov_quarter')} ${value.quarter()}/${value.year()}`,
    year: 'YYYY',
  };
  const storeParam = searchParams.get('storeId') ?? '';
  const storeIds = useMemo(() => storeParam.split(',').map((site) => site.trim()).filter(Boolean), [storeParam]);
  const hasFilter = Boolean(periodParam || dateKey || storeIds.length > 0);
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [detailState, setDetailState] = useState<{
    summary: OverviewResponse;
    details: OverviewDetailsResponse | null;
    error: string;
  } | null>(null);
  const [detailRetry, setDetailRetry] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [tenantBranches, setTenantBranches] = useState<TenantBranch[]>(() => siteService.getTenantBranches());
  const [siteLoading, setSiteLoading] = useState(false);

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
          label: `${branch.maSite}(${siteName})`,
          searchText: `${groupCode} ${branch.maSite} ${siteName} ${branch.nhomSite?.tenNhomSite || ''}`,
          branch: { ...branch, maNhomSite: groupCode, tenSite: siteName },
        };
      }),
    [t, tenantBranches],
  );

  const updateFilters = (nextPeriod: Period | null, nextDate: Dayjs | null, sites: string[]) => {
    const params = new URLSearchParams(searchParams);
    params.delete('searched');
    params.delete('fromDate');
    params.delete('toDate');
    params.delete('month');
    if (nextPeriod && nextDate) {
      params.set('period', nextPeriod);
      params.set('date', nextDate.format(DATE_KEY_FORMAT));
    } else if (nextPeriod) {
      params.set('period', nextPeriod);
      params.set('date', dayjs().format(DATE_KEY_FORMAT));
    } else if (nextDate) {
      params.set('period', 'day');
      params.set('date', nextDate.format(DATE_KEY_FORMAT));
    } else {
      params.delete('period');
      params.delete('date');
    }
    if (sites.length) params.set('storeId', sites.join(','));
    else params.delete('storeId');
    setSearchParams(params, { replace: true });
  };

  // Keep partial or legacy URL params (?month=..., ?period=... without date, ?date=... without period) in sync with controls.
  useEffect(() => {
    const hasLegacy = searchParams.has('month') || searchParams.has('fromDate') || searchParams.has('toDate') || searchParams.has('searched');
    const missingDate = Boolean(periodParam && !dateKey);
    const missingPeriod = Boolean(!periodParam && dateKey);
    if (!hasLegacy && !missingDate && !missingPeriod) return;

    const inferredPeriod: Period | null =
      periodParam ?? (searchParams.has('month') ? 'month' : dateKey ? 'day' : null);
    const inferredDate = dateKey ? dayjs(dateKey) : inferredPeriod ? dayjs() : null;
    updateFilters(inferredPeriod, inferredDate, storeIds);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateKey, periodParam, searchParams, storeIds]);

  const reportError = useEffectEvent((requestError: unknown) => {
    const description = requestError instanceof Error ? requestError.message : t('ov_load_failed_desc');
    setError(description);
    message.error({ title: t('ov_load_failed_title'), description });
  });

  const canFilter = acAccess[OVERVIEW_VIEW] && acAccess[OVERVIEW_FILTER];
  useEffect(() => {
    if (!data) return;
    const controller = new AbortController();
    void fetchOverviewDetails(data.danhSachChungTu ?? '', controller.signal)
      .then((details) => {
        if (!controller.signal.aborted) setDetailState({ summary: data, details, error: '' });
      })
      .catch((requestError: unknown) => {
        if (!controller.signal.aborted) {
          setDetailState({
            summary: data,
            details: null,
            error: requestError instanceof Error ? requestError.message : t('ov_load_failed_desc'),
          });
        }
      });
    return () => controller.abort();
  }, [data, detailRetry, t]);
  useEffect(() => {
    setError('');
    setData(null);
    if (!canFilter || !hasFilter) {
      setLoading(false);
      return;
    }

    setLoading(true);
    const controller = new AbortController();
    const { signal } = controller;
    const effectiveDate = date ?? dayjs().locale('en-gb');
    const query: OverviewRequest = {
      ...(periodParam || dateKey
        ? {
            fromDate: effectiveDate.startOf(activePeriod).format(REQUEST_DATE_FORMAT),
            toDate: effectiveDate.endOf(activePeriod).format(REQUEST_DATE_FORMAT),
          }
        : {}),
      ...(storeIds.length > 0 && { maSite: storeIds }),
    };

    queueMicrotask(async () => {
      if (signal.aborted) return;
      try {
        const result = await fetchOverviewData(query, signal);
        if (!signal.aborted) setData(result);
      } catch (requestError) {
        if (!signal.aborted) reportError(requestError);
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    });

    return () => controller.abort();
  }, [activePeriod, canFilter, date, dateKey, hasFilter, periodParam, storeIds, reloadKey]);

  return (
    <PageContainer noCard>
      {!acAccess[OVERVIEW_VIEW] ? (
        <Navigate to={errorPath(403)} replace />
      ) : (
        <div className={styles.overview} style={panelTheme}>
          {canFilter && (
            <div className={`${styles.panel} ${styles.filters}`}>
              <Select<string[]>
                aria-label={t('ofb_store')}
                className={styles.stores}
                prefix={<ShopOutlined />}
                mode="tags"
                value={storeIds}
                onChange={(sites) => updateFilters(periodParam, date, sites)}
                loading={siteLoading}
                placeholder={t('ofb_store')}
                notFoundContent={siteLoading ? t('ov_loading_stores') : t('ov_no_stores')}
                allowClear
                tokenSeparators={[',', ' ']}
                maxTagCount="responsive"
                popupMatchSelectWidth={420}
                styles={{ popup: { root: { maxWidth: 'calc(100vw - 32px)' } } }}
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
              <Segmented<Period | ''>
                aria-label={t('ov_period')}
                className={styles.periods}
                options={PERIODS.map((value) => ({ value, label: t(`ov_${value}`) }))}
                value={periodParam ?? ''}
                onChange={(value) => {
                  if (value) updateFilters(value, date, storeIds);
                }}
                block
              />
              <DatePicker
                key={activePeriod}
                aria-label={t(`ov_${activePeriod}`)}
                className={styles.calendar}
                picker={activePeriod === 'day' ? 'date' : activePeriod}
                locale={activePeriod === 'week' && i18n.language.startsWith('en') ? enGB : undefined}
                format={formats[activePeriod]}
                value={date}
                allowClear
                inputReadOnly={IS_COARSE_POINTER || activePeriod === 'week' || activePeriod === 'quarter'}
                onChange={(value) => {
                  updateFilters(value ? activePeriod : null, value, storeIds);
                }}
                suffixIcon={<CalendarOutlined />}
                placement="bottomRight"
                classNames={{ popup: { root: 'mobile-responsive-picker' } }}
              />
              <Button
                className={styles.refreshBtn}
                aria-label={t('refresh')}
                title={t('refresh')}
                disabled={!hasFilter}
                icon={<ReloadOutlined spin={loading} />}
                onClick={() => setReloadKey((key) => key + 1)}
              />
            </div>
          )}

          {loading && (
            <div className={`${styles.panel} ${styles.status}`}>
              <Spin />
            </div>
          )}

          {!loading && error && (
            <div className={`${styles.panel} ${styles.status}`}>
              <Empty description={error}>
                <Button size="small" icon={<ReloadOutlined />} onClick={() => setReloadKey((key) => key + 1)}>
                  {t('ov_retry')}
                </Button>
              </Empty>
            </div>
          )}

          {!loading && !error && !data && (
            <div className={`${styles.panel} ${styles.status}`}>
              <Empty description={t('no_data')} />
            </div>
          )}

          {!loading && data && (
            <>
              <OverviewDashboard
                summary={data}
                details={detailState?.summary === data ? detailState.details : null}
                detailLoading={detailState?.summary !== data}
              />
              {detailState?.summary === data && detailState.error && (
                <div className={`${styles.panel} ${styles.status}`}>
                  <Empty description={detailState.error}>
                    <Button size="small" icon={<ReloadOutlined />} onClick={() => {
                      setDetailState(null);
                      setDetailRetry((key) => key + 1);
                    }}>
                      {t('ov_retry')}
                    </Button>
                  </Empty>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </PageContainer>
  );
};

export default OverviewPage;
