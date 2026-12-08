import {
  renderReportBranchOption,
  renderReportProductOption,
  renderReportBarcodeOption,
} from '@/features/catalogs/components/CatalogOptionContent';
import { isEmailAddress } from '@/utils/text';
import React, { useEffect, useMemo, useState } from 'react';
import { Form, Row, Col, Select, DatePicker, InputNumber, Button } from 'antd';
import type { FormInstance } from 'antd';
import {
  ReloadOutlined,
  FileExcelOutlined,
  ShopOutlined,
  CalendarOutlined,
  FilterOutlined,
  AppstoreOutlined,
  FlagOutlined,
  ShoppingOutlined,
  BarcodeOutlined,
  DollarOutlined,
  MailOutlined,
  TagsOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { useTranslation } from 'react-i18next';

import { getFunctionTitleByCode } from '@/utils/accessControlSelectors';
import { REPORTS_SUMMARY_EXPORT } from '@/constants/functionCodes';
import {
  siteService,
  TENANT_BRANCHES_STORAGE_KEY,
  TENANT_BRANCHES_UPDATED_EVENT,
  TenantBranch,
} from '@/services/siteService';
import {
  valuesService,
  VALUES_VUVIEC_STORAGE_KEY,
  VALUES_VUVIEC_UPDATED_EVENT,
  VALUES_LHKD_STORAGE_KEY,
  VALUES_LHKD_UPDATED_EVENT,
  ValuesVuViec,
  ValuesLHKD,
} from '@/services/valuesService';
import {
  stockMetaService,
  STOCK_MAHHBC_STORAGE_KEY,
  STOCK_MAHHBC_UPDATED_EVENT,
  StockMaHHBC,
} from '@/services/stockMetaService';
import { ReportTabKey, ReceiptReportType, InvoiceReportType } from '@/types/reportContracts';
import { resolveReportPeriodUtc } from '@/services/reportScheduleService';
import type { ReportPeriodPreset } from '@/services/reportScheduleService';

interface ReportFilterBarProps {
  form: FormInstance;
  activeTab: ReportTabKey;
  tabAccess: Record<ReportTabKey, boolean>;
  canExport: boolean;
  isLoading?: boolean;
  onFinish: (values?: any) => void;
  onReset: () => void;
  scheduleMode?: boolean;
  schedulePeriod?: ReportPeriodPreset;
  scheduleRange?: [string, string];
  scheduleRunAt?: Date;
  scheduleTimeZone?: string;
  onSchedulePeriodChange?: (period: ReportPeriodPreset, range?: [string, string]) => void;
  onValuesChange?: (changed: any, values: any) => void;
}

/** Lọc option theo searchText custom (chuẩn antd 6: showSearch.filterOption). */
function filterBySearchText(input: string, option?: any): boolean {
  const text = String(option?.searchText ?? option?.label ?? '');
  return text.toLowerCase().includes(input.toLowerCase());
}

export const ReportFilterBar: React.FC<ReportFilterBarProps> = ({
  form,
  activeTab,
  tabAccess,
  canExport,
  isLoading,
  onFinish,
  onReset,
  scheduleMode = false,
  schedulePeriod,
  scheduleRange,
  scheduleRunAt = new Date(),
  scheduleTimeZone,
  onSchedulePeriodChange,
  onValuesChange,
}) => {
  const { t, i18n } = useTranslation();
  const [tenantBranches, setTenantBranches] = useState<TenantBranch[]>(() => siteService.getTenantBranches());
  const [vuViecList, setVuViecList] = useState<ValuesVuViec[]>(() => valuesService.getValuesVuViecs());
  const [lhkdList, setLhkdList] = useState<ValuesLHKD[]>(() => valuesService.getValuesLHKDs());
  const [maHHBCList, setMaHHBCList] = useState<StockMaHHBC[]>(() => stockMetaService.getStockMaHHBC());
  const schedulePresets = (
    [
      { key: 'today', label: t('rpt_today'), value: periodRange('today') },
      { key: 'yesterday', label: t('rpt_yesterday'), value: periodRange('yesterday') },
      { key: 'last_3_days', label: t('rpt_days_3'), value: periodRange('last_3_days') },
      { key: 'last_7_days', label: t('rpt_days_7'), value: periodRange('last_7_days') },
      { key: 'this_week', label: t('rpt_this_week'), value: periodRange('this_week') },
      { key: 'this_month', label: t('rpt_this_month'), value: periodRange('this_month') },
      { key: 'previous_month', label: t('rpt_last_month'), value: periodRange('previous_month') },
      { key: 'this_quarter', label: t('rps_this_quarter'), value: periodRange('this_quarter') },
      { key: 'previous_quarter', label: t('rps_previous_quarter'), value: periodRange('previous_quarter') },
    ] satisfies { key: ReportPeriodPreset; label: string; value: [dayjs.Dayjs, dayjs.Dayjs] }[]
  ).filter(({ value }) => value[0].isValid() && value[1].isValid() && !value[0].isAfter(value[1]));
  function periodRange(period: Exclude<ReportPeriodPreset, 'fixed_range'>): [dayjs.Dayjs, dayjs.Dayjs] {
    const [from, to] = resolveReportPeriodUtc(period, scheduleRunAt, undefined, scheduleTimeZone);
    return [dayjs(from), dayjs(to)];
  }

  useEffect(() => {
    const syncBranches = () => setTenantBranches(siteService.getTenantBranches());
    const syncVuViecs = () => setVuViecList(valuesService.getValuesVuViecs());
    const syncLHKDs = () => setLhkdList(valuesService.getValuesLHKDs());
    const syncMaHHBC = () => setMaHHBCList(stockMetaService.getStockMaHHBC());
    const handleStorage = (event: StorageEvent) => {
      if (!event.key || event.key === TENANT_BRANCHES_STORAGE_KEY) syncBranches();
      if (!event.key || event.key === VALUES_VUVIEC_STORAGE_KEY) syncVuViecs();
      if (!event.key || event.key === VALUES_LHKD_STORAGE_KEY) syncLHKDs();
      if (!event.key || event.key === STOCK_MAHHBC_STORAGE_KEY) syncMaHHBC();
    };
    window.addEventListener(TENANT_BRANCHES_UPDATED_EVENT, syncBranches);
    window.addEventListener(VALUES_VUVIEC_UPDATED_EVENT, syncVuViecs);
    window.addEventListener(VALUES_LHKD_UPDATED_EVENT, syncLHKDs);
    window.addEventListener(STOCK_MAHHBC_UPDATED_EVENT, syncMaHHBC);
    window.addEventListener('storage', handleStorage);
    syncBranches();
    // Cache rỗng → refresh nền (best-effort, lỗi thì thôi)
    if (tenantBranches.length === 0)
      siteService
        .refreshTenantBranches()
        .then(syncBranches)
        .catch(() => {});
    if (maHHBCList.length === 0)
      stockMetaService
        .refreshStockMaHHBC(false)
        .then(syncMaHHBC)
        .catch(() => {});
    if (vuViecList.length === 0)
      valuesService
        .refreshValuesVuViecs()
        .then(syncVuViecs)
        .catch(() => {});
    if (lhkdList.length === 0)
      valuesService
        .refreshValuesLHKDs()
        .then(syncLHKDs)
        .catch(() => {});
    return () => {
      window.removeEventListener(TENANT_BRANCHES_UPDATED_EVENT, syncBranches);
      window.removeEventListener(VALUES_VUVIEC_UPDATED_EVENT, syncVuViecs);
      window.removeEventListener(VALUES_LHKD_UPDATED_EVENT, syncLHKDs);
      window.removeEventListener(STOCK_MAHHBC_UPDATED_EVENT, syncMaHHBC);
      window.removeEventListener('storage', handleStorage);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const siteOptions = useMemo(() => {
    return tenantBranches.map((branch) => {
      const maNhomSite = branch.maNhomSite || branch.nhomSite?.maNhomSite || '';
      const tenSite = branch.tenSite || t('rpt_no_store_name');
      return {
        value: branch.maSite,
        label: `${branch.maSite}(${tenSite})`,
        searchText: `${maNhomSite} ${branch.maSite} ${tenSite} ${branch.nhomSite?.tenNhomSite || ''}`,
        branch: { ...branch, maNhomSite, tenSite },
      };
    });
  }, [tenantBranches, t]);

  const lhkdOptions = useMemo(
    () =>
      lhkdList.map((item) => ({
        value: item.maLH,
        label: item.tenLH || item.maLH,
        searchText: `${item.maLH} ${item.tenLH || ''}`,
      })),
    [lhkdList],
  );

  const vuViecOptions = useMemo(
    () =>
      vuViecList
        .filter((item) => item.tenVV && item.tenVV.trim() !== '')
        .map((item) => ({
          value: item.maVV,
          label: (item.tenVV as string).trim(),
          searchText: `${item.maVV} ${item.tenVV || ''}`,
        })),
    [vuViecList],
  );

  const maHHOptions = useMemo(
    () =>
      maHHBCList.map((item) => ({
        value: item.maHH,
        label: `${item.maHH} (${item.maBC || '—'})${item.tenHH ? ' — '.concat(item.tenHH, '') : ''}`,
        searchText: `${item.maHH} ${item.maBC} ${item.tenHH}`,
        item,
      })),
    [maHHBCList],
  );

  const maBCOptions = useMemo(() => {
    const seen = new Set<string>();
    return maHHBCList
      .filter((item) => {
        if (!item.maBC || seen.has(item.maBC)) return false;
        seen.add(item.maBC);
        return true;
      })
      .map((item) => ({
        value: item.maBC,
        label: `${item.maBC} (${item.maHH})${item.tenHH ? ' — '.concat(item.tenHH, '') : ''}`,
        searchText: `${item.maBC} ${item.maHH} ${item.tenHH}`,
        item,
      }));
  }, [maHHBCList]);

  return (
    <Form
      form={form}
      layout="vertical"
      onFinish={(values) => onFinish(values)}
      onValuesChange={onValuesChange}
      initialValues={{ receiptReportType: ReceiptReportType.Receipt, invoiceReportType: InvoiceReportType.Receipt }}
    >
      <Row gutter={[16, 16]}>
        {/* Hàng cơ sở (mọi tab): cửa hàng + khoảng ngày — chia đều 2 cột */}
        <Col xs={24} md={12}>
          <Form.Item
            name="maSites"
            label={
              <span className="bg-white px-1 font-semibold text-slate-700 text-[11px] uppercase tracking-wider">
                <ShopOutlined className="mr-1 text-blue-500" />
                {t('rpt_store')}
              </span>
            }
            className="floating-label-wrap"
          >
            <Select
              mode="tags"
              placeholder={t('rpt_store_ph')}
              allowClear
              showSearch={{ filterOption: filterBySearchText }}
              tokenSeparators={[',', ' ']}
              maxTagCount="responsive"
              popupMatchSelectWidth={420}
              options={siteOptions}
              optionLabelProp="label"
              optionRender={renderReportBranchOption}
            />
          </Form.Item>
        </Col>
        {!scheduleMode && (
          <Col xs={24} md={12}>
            <Form.Item
              name="dateRange"
              label={
                <span className="bg-white px-1 font-semibold text-slate-700 text-[11px] uppercase tracking-wider">
                  <CalendarOutlined className="mr-1 text-purple-500" />
                  {t('rpt_period')}
                </span>
              }
              className="floating-label-wrap"
            >
              <DatePicker.RangePicker
                className="w-full"
                format="DD/MM/YYYY"
                placeholder={[t('rpt_from'), t('rpt_to')]}
                placement="bottomLeft"
                classNames={{ popup: { root: 'mobile-responsive-picker' } }}
                presets={[
                  { label: t('rpt_today'), value: [dayjs().startOf('day'), dayjs().endOf('day')] },
                  {
                    label: t('rpt_yesterday'),
                    value: [dayjs().subtract(1, 'day').startOf('day'), dayjs().subtract(1, 'day').endOf('day')],
                  },
                  { label: t('rpt_days_3'), value: [dayjs().subtract(2, 'day').startOf('day'), dayjs().endOf('day')] },
                  { label: t('rpt_days_7'), value: [dayjs().subtract(6, 'day').startOf('day'), dayjs().endOf('day')] },
                  { label: t('rpt_this_week'), value: [dayjs().startOf('week'), dayjs().endOf('week')] },
                  { label: t('rpt_this_month'), value: [dayjs().startOf('month'), dayjs().endOf('month')] },
                  {
                    label: t('rpt_last_month'),
                    value: [dayjs().subtract(1, 'month').startOf('month'), dayjs().subtract(1, 'month').endOf('month')],
                  },
                ]}
              />
            </Form.Item>
          </Col>
        )}
        {scheduleMode && (
          <Col xs={24} md={12}>
            <Form.Item
              label={
                <span className="bg-white px-1 font-semibold text-slate-700 text-[11px] uppercase tracking-wider">
                  <CalendarOutlined className="mr-1 text-purple-500" />
                  {t('rpt_period')}
                </span>
              }
              className="floating-label-wrap"
            >
              <DatePicker.RangePicker
                className="w-full"
                format="DD/MM/YYYY"
                value={(() => {
                  const rollingPeriod =
                    schedulePeriod && schedulePeriod !== 'fixed_range' ? schedulePeriod : 'yesterday';
                  const range =
                    schedulePeriod === 'fixed_range' && scheduleRange
                      ? scheduleRange
                      : resolveReportPeriodUtc(rollingPeriod, scheduleRunAt, undefined, scheduleTimeZone);
                  return range[0] && range[1] && range[0] <= range[1] ? [dayjs(range[0]), dayjs(range[1])] : null;
                })()}
                placeholder={[t('rpt_from'), t('rpt_to')]}
                placement="bottomLeft"
                classNames={{ popup: { root: 'mobile-responsive-picker' } }}
                presets={schedulePresets.map(({ key, label, value }) => ({
                  label,
                  value,
                  onClick: () => onSchedulePeriodChange?.(key),
                }))}
                onChange={(range) => {
                  if (range?.[0] && range?.[1]) {
                    const from = range[0].format('YYYY-MM-DD');
                    const to = range[1].format('YYYY-MM-DD');
                    const matched = schedulePresets.find(
                      ({ value }) => value[0].format('YYYY-MM-DD') === from && value[1].format('YYYY-MM-DD') === to,
                    );
                    onSchedulePeriodChange?.(matched?.key ?? 'fixed_range', matched ? undefined : [from, to]);
                  } else onSchedulePeriodChange?.('yesterday');
                }}
              />
            </Form.Item>
          </Col>
        )}
        {/* Email nhận báo cáo (mọi tab) + loại báo cáo */}
        {!scheduleMode && (
          <Col xs={24} md={12}>
            <Form.Item
              name="recipientEmail"
              label={
                <span className="bg-white px-1 font-semibold text-slate-700 text-[11px] uppercase tracking-wider">
                  <MailOutlined className="mr-1 text-amber-500" />
                  {t('rpt_email')}
                </span>
              }
              className="floating-label-wrap"
              rules={[
                {
                  validator: (_, value) => {
                    let list: any[];
                    if (Array.isArray(value)) {
                      list = value;
                    } else if (value) {
                      list = [value];
                    } else {
                      list = [];
                    }
                    const bad = list.map((s) => String(s).trim()).filter((s) => s !== '' && !isEmailAddress(s));
                    return bad.length > 0
                      ? Promise.reject(new Error(t('rpt_email_invalid', { emails: bad.join(', ') })))
                      : Promise.resolve();
                  },
                },
              ]}
            >
              <Select
                mode="tags"
                placeholder={t('rpt_email_ph')}
                allowClear
                tokenSeparators={[',', ';', ' ']}
                maxTagCount="responsive"
                open={false}
              />
            </Form.Item>
          </Col>
        )}
        {activeTab === 'receipt' && tabAccess.receipt && (
          <Col xs={24} md={12}>
            <Form.Item
              name="receiptReportType"
              label={
                <span className="bg-white px-1 font-semibold text-slate-700 text-[11px] uppercase tracking-wider">
                  <FilterOutlined className="mr-1 text-teal-500" />
                  {t('rpt_report_kind')}
                </span>
              }
              className="floating-label-wrap"
            >
              <Select
                allowClear={false}
                options={[
                  { value: ReceiptReportType.Receipt, label: t('rpt_kind_receipt') },
                  { value: ReceiptReportType.All, label: t('rpt_kind_all') },
                  { value: ReceiptReportType.Detail, label: t('rpt_kind_detail') },
                ]}
              />
            </Form.Item>
          </Col>
        )}
        {activeTab === 'invoice' && tabAccess.invoice && (
          <Col xs={24} md={12}>
            <Form.Item
              name="invoiceReportType"
              label={
                <span className="bg-white px-1 font-semibold text-slate-700 text-[11px] uppercase tracking-wider">
                  <FilterOutlined className="mr-1 text-teal-500" />
                  {t('rpt_report_kind')}
                </span>
              }
              className="floating-label-wrap"
            >
              <Select
                allowClear={false}
                options={[
                  { value: InvoiceReportType.Receipt, label: t('rpt_kind_invoice_receipt') },
                  { value: InvoiceReportType.Detail, label: t('rpt_kind_invoice_detail') },
                ]}
              />
            </Form.Item>
          </Col>
        )}
        {activeTab === 'voucher' && tabAccess.voucher && (
          <Col xs={24} md={12}>
            <Form.Item
              name="codes"
              label={
                <span className="bg-white px-1 font-semibold text-slate-700 text-[11px] uppercase tracking-wider">
                  <TagsOutlined className="mr-1 text-orange-500" />
                  {t('rpt_codes')}
                </span>
              }
              className="floating-label-wrap"
            >
              <Select
                mode="tags"
                placeholder={t('rpt_codes_ph')}
                allowClear
                tokenSeparators={[',', ' ']}
                maxTagCount="responsive"
              />
            </Form.Item>
          </Col>
        )}
        {/* Tab Biên nhận: select trước (danh mục/hàng hóa), khoảng tiền sau — mỗi hàng 2 ô đều nhau */}
        {activeTab === 'receipt' && tabAccess.receipt && (
          <>
            <Col xs={24} md={12}>
              <Form.Item
                name="maLH"
                label={
                  <span className="bg-white px-1 font-semibold text-slate-700 text-[11px] uppercase tracking-wider">
                    <AppstoreOutlined className="mr-1 text-cyan-600" />
                    {t('rpt_lhkd')}
                  </span>
                }
                className="floating-label-wrap"
              >
                <Select
                  mode="tags"
                  maxCount={1}
                  placeholder={t('rpt_lhkd_ph')}
                  allowClear
                  showSearch={{ filterOption: filterBySearchText }}
                  tokenSeparators={[',', ' ']}
                  maxTagCount="responsive"
                  popupMatchSelectWidth={420}
                  options={lhkdOptions}
                  optionLabelProp="label"
                />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item
                name="maVV"
                label={
                  <span className="bg-white px-1 font-semibold text-slate-700 text-[11px] uppercase tracking-wider">
                    <FlagOutlined className="mr-1 text-lime-600" />
                    {t('rpt_vuviec')}
                  </span>
                }
                className="floating-label-wrap"
              >
                <Select
                  mode="tags"
                  maxCount={1}
                  placeholder={t('rpt_vuviec_ph')}
                  allowClear
                  showSearch={{ filterOption: filterBySearchText }}
                  tokenSeparators={[',', ' ']}
                  maxTagCount="responsive"
                  popupMatchSelectWidth={420}
                  options={vuViecOptions}
                  optionLabelProp="label"
                />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item
                name="maHH"
                label={
                  <span className="bg-white px-1 font-semibold text-slate-700 text-[11px] uppercase tracking-wider">
                    <ShoppingOutlined className="mr-1 text-blue-500" />
                    {t('rpt_product')}
                  </span>
                }
                className="floating-label-wrap"
              >
                <Select
                  mode="tags"
                  placeholder={t('rpt_product_ph')}
                  allowClear
                  showSearch={{ filterOption: filterBySearchText }}
                  tokenSeparators={[',', ' ']}
                  maxTagCount="responsive"
                  popupMatchSelectWidth={420}
                  options={maHHOptions}
                  optionLabelProp="label"
                  optionRender={renderReportProductOption}
                />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item
                name="maBC"
                label={
                  <span className="bg-white px-1 font-semibold text-slate-700 text-[11px] uppercase tracking-wider">
                    <BarcodeOutlined className="mr-1 text-emerald-500" />
                    {t('rpt_barcode')}
                  </span>
                }
                className="floating-label-wrap"
              >
                <Select
                  mode="tags"
                  placeholder={t('rpt_barcode_ph')}
                  allowClear
                  showSearch={{ filterOption: filterBySearchText }}
                  tokenSeparators={[',', ' ']}
                  maxTagCount="responsive"
                  popupMatchSelectWidth={420}
                  options={maBCOptions}
                  optionLabelProp="label"
                  optionRender={renderReportBarcodeOption}
                />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item
                label={
                  <span className="bg-white px-1 font-semibold text-slate-700 text-[11px] uppercase tracking-wider">
                    <DollarOutlined className="mr-1 text-green-600" />
                    {t('rpt_paid_range')}
                  </span>
                }
                className="floating-label-wrap"
              >
                <div className="flex items-center gap-2">
                  <Form.Item name="thucThuMin" noStyle>
                    <InputNumber style={{ width: '100%' }} placeholder="0" />
                  </Form.Item>
                  <span className="text-slate-400 shrink-0">→</span>
                  <Form.Item name="thucThuMax" noStyle>
                    <InputNumber style={{ width: '100%' }} placeholder={t('rpt_max')} />
                  </Form.Item>
                </div>
              </Form.Item>
            </Col>
          </>
        )}
      </Row>
      {!scheduleMode && (
        <div className="flex flex-wrap items-center justify-center gap-2 pt-3 border-t border-slate-100 mt-3">
          <Button icon={<ReloadOutlined className="text-slate-600" />} onClick={onReset}>
            {t('rpt_reset')}
          </Button>
          {canExport && (
            <Button
              type="primary"
              icon={<FileExcelOutlined />}
              onClick={() => onFinish()}
              loading={isLoading}
              className="bg-blue-600 font-medium px-5"
            >
              {getFunctionTitleByCode(REPORTS_SUMMARY_EXPORT, t('rpt_export'), i18n.language)}
            </Button>
          )}
        </div>
      )}
    </Form>
  );
};
