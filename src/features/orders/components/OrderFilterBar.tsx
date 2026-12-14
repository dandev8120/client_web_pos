import {
  renderBranchOption,
  renderEmployeeOption,
  renderProductOption,
  renderBarcodeOption,
} from '@/features/catalogs/components/CatalogOptionContent';
import { formatThousands } from '@/utils/text';
import { PAGE_TOUR_TARGETS } from '@/constants/pageTours';
import React, { useEffect, useMemo, useState } from 'react';
import { Form, Row, Col, Input, InputNumber, Select, DatePicker, Button, Tooltip } from 'antd';
import {
  SearchOutlined,
  FilterOutlined,
  ReloadOutlined,
  UpOutlined,
  DownOutlined,
  ShopOutlined,
  UserOutlined,
  FileTextOutlined,
  CalendarOutlined,
  PhoneOutlined,
  IdcardOutlined,
  ShoppingOutlined,
  BarcodeOutlined,
  TagsOutlined,
  DollarOutlined,
  CreditCardOutlined,
  GiftOutlined,
  PercentageOutlined,
  WalletOutlined,
  AppstoreOutlined,
  FlagOutlined,
  NumberOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import {
  siteService,
  TENANT_BRANCHES_STORAGE_KEY,
  TENANT_BRANCHES_UPDATED_EVENT,
  TenantBranch,
} from '@/services/siteService';
import {
  stockMetaService,
  STOCK_MAHHBC_STORAGE_KEY,
  STOCK_MAHHBC_UPDATED_EVENT,
  StockMaHHBC,
} from '@/services/stockMetaService';
import {
  valuesService,
  VALUES_VUVIEC_STORAGE_KEY,
  VALUES_VUVIEC_UPDATED_EVENT,
  VALUES_LHKD_STORAGE_KEY,
  VALUES_LHKD_UPDATED_EVENT,
  VALUES_NHANVIEN_STORAGE_KEY,
  VALUES_NHANVIEN_UPDATED_EVENT,
  ValuesVuViec,
  ValuesLHKD,
  ValuesNhanVien,
} from '@/services/valuesService';
import {
  SALES_ORDERS_SEARCH_RESET,
  SALES_ORDERS_SEARCH_ADVANCED,
  SALES_ORDERS_SEARCH_SUBMIT,
} from '@/constants/functionCodes';
import { getFunctionTitleByCode } from '@/utils/accessControlSelectors';
import { useTranslation } from 'react-i18next';

/** Lọc option theo searchText custom (thay optionFilterProp đã deprecated). */
function filterBySearchText(input: string, option?: any): boolean {
  const text = String(option?.searchText ?? option?.label ?? '');
  return text.toLowerCase().includes(input.toLowerCase());
}

interface OrderFilterBarProps {
  form: any;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onSearch: (values?: any) => void;
  onReset: () => void;
  /** functionCodes bị cấm hiện — cha (Orders page) resolve quyền rồi truyền xuống. */
  hiddenActions?: string[];
}

export const OrderFilterBar: React.FC<OrderFilterBarProps> = ({
  form,
  isExpanded,
  onToggleExpand,
  onSearch,
  onReset,
  hiddenActions,
}) => {
  const { t, i18n } = useTranslation();
  const [tenantBranches, setTenantBranches] = useState<TenantBranch[]>(() => siteService.getTenantBranches());
  // Master mã hàng/barcode dùng chung với StockFilterBar để gợi ý (tags, nhập tay vẫn được).
  const [maHHBCList, setMaHHBCList] = useState<StockMaHHBC[]>(() => stockMetaService.getStockMaHHBC());
  // Danh mục dùng chung từ Values API (cache localStorage y như siteService).
  const [vuViecList, setVuViecList] = useState<ValuesVuViec[]>(() => valuesService.getValuesVuViecs());
  const [lhkdList, setLhkdList] = useState<ValuesLHKD[]>(() => valuesService.getValuesLHKDs());
  const [nhanVienList, setNhanVienList] = useState<ValuesNhanVien[]>(() => valuesService.getValuesNhanViens());
  const isActionHidden = (code: string) => Boolean(hiddenActions?.includes(code));

  useEffect(() => {
    const syncTenantBranches = () => {
      setTenantBranches(siteService.getTenantBranches());
    };
    const syncMaHHBC = () => {
      setMaHHBCList(stockMetaService.getStockMaHHBC());
    };
    const syncVuViecs = () => {
      setVuViecList(valuesService.getValuesVuViecs());
    };
    const syncLHKDs = () => {
      setLhkdList(valuesService.getValuesLHKDs());
    };
    const syncNhanViens = () => {
      setNhanVienList(valuesService.getValuesNhanViens());
    };

    const handleStorage = (event: StorageEvent) => {
      if (!event.key || event.key === TENANT_BRANCHES_STORAGE_KEY) {
        syncTenantBranches();
      }
      if (!event.key || event.key === STOCK_MAHHBC_STORAGE_KEY) {
        syncMaHHBC();
      }
      if (!event.key || event.key === VALUES_VUVIEC_STORAGE_KEY) {
        syncVuViecs();
      }
      if (!event.key || event.key === VALUES_LHKD_STORAGE_KEY) {
        syncLHKDs();
      }
      if (!event.key || event.key === VALUES_NHANVIEN_STORAGE_KEY) {
        syncNhanViens();
      }
    };

    window.addEventListener(TENANT_BRANCHES_UPDATED_EVENT, syncTenantBranches);
    window.addEventListener(STOCK_MAHHBC_UPDATED_EVENT, syncMaHHBC);
    window.addEventListener(VALUES_VUVIEC_UPDATED_EVENT, syncVuViecs);
    window.addEventListener(VALUES_LHKD_UPDATED_EVENT, syncLHKDs);
    window.addEventListener(VALUES_NHANVIEN_UPDATED_EVENT, syncNhanViens);
    window.addEventListener('storage', handleStorage);
    syncTenantBranches();
    if (tenantBranches.length === 0)
      siteService
        .refreshTenantBranches()
        .then(syncTenantBranches)
        .catch((error) => console.warn('OrderFilterBar: Không tải được danh sách cửa hàng.', error));
    // Cache rỗng → refresh nền (best-effort, lỗi thì thôi)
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
    if (nhanVienList.length === 0)
      valuesService
        .refreshValuesNhanViens()
        .then(syncNhanViens)
        .catch(() => {});

    return () => {
      window.removeEventListener(TENANT_BRANCHES_UPDATED_EVENT, syncTenantBranches);
      window.removeEventListener(STOCK_MAHHBC_UPDATED_EVENT, syncMaHHBC);
      window.removeEventListener(VALUES_VUVIEC_UPDATED_EVENT, syncVuViecs);
      window.removeEventListener(VALUES_LHKD_UPDATED_EVENT, syncLHKDs);
      window.removeEventListener(VALUES_NHANVIEN_UPDATED_EVENT, syncNhanViens);
      window.removeEventListener('storage', handleStorage);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const siteOptions = useMemo(() => {
    return tenantBranches.map((branch) => {
      const maNhomSite = branch.maNhomSite || branch.nhomSite?.maNhomSite || '';
      const tenSite = branch.tenSite || t('ofb_no_store_name');
      const label = `${branch.maSite}(${tenSite})`;

      return {
        value: branch.maSite,
        label,
        searchText: `${maNhomSite} ${branch.maSite} ${tenSite} ${branch.nhomSite?.tenNhomSite || ''}`,
        branch: {
          ...branch,
          maNhomSite,
          tenSite,
        },
      };
    });
  }, [t, tenantBranches]);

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

  const lhkdOptions = useMemo(
    () =>
      lhkdList.map((item) => ({
        value: item.maLH,
        label: item.tenLH || item.maLH,
        searchText: `${item.maLH} ${item.tenLH || ''}`,
        item,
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
          item,
        })),
    [vuViecList],
  );

  const nhanVienOptions = useMemo(
    () =>
      nhanVienList.map((item) => ({
        value: item.manv,
        label: item.tenNV ? `${item.manv} (${item.tenNV})` : item.manv,
        searchText: `${item.manv} ${item.tenNV || ''}`,
        item,
      })),
    [nhanVienList],
  );

  return (
    <div className="bg-white p-4 sm:p-5 rounded-xl border border-slate-100 shadow-sm mb-4 space-y-4">
      <Form form={form} layout="vertical" onFinish={(values) => onSearch(values)}>
        {/* Priority Filter Row: Primary Criteria */}
        <Row gutter={[16, 16]}>
          <Col data-tour={PAGE_TOUR_TARGETS.site} xs={24} sm={12} md={6} lg={6}>
            <Form.Item
              name="maSites"
              label={
                <span className="bg-white px-1 font-semibold text-slate-700 text-[11px] uppercase tracking-wider">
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
                showSearch={{ filterOption: filterBySearchText }}
                optionLabelProp="label"
                optionRender={renderBranchOption}
              />
            </Form.Item>
          </Col>

          <Col data-tour={PAGE_TOUR_TARGETS.receipt} xs={24} sm={12} md={6} lg={6}>
            <Form.Item
              name="soCTus"
              label={
                <span className="bg-white px-1 font-semibold text-slate-700 text-[11px] uppercase tracking-wider">
                  <FileTextOutlined className="mr-1 text-emerald-500" />
                  {t('ofb_receipt')}
                </span>
              }
              className="floating-label-wrap"
            >
              <Select
                mode="tags"
                placeholder={t('ofb_receipt_ph')}
                allowClear
                tokenSeparators={[',', ' ']}
                maxTagCount="responsive"
              />
            </Form.Item>
          </Col>

          <Col xs={24} sm={12} md={6} lg={6}>
            <Form.Item
              name="maNV"
              label={
                <span className="bg-white px-1 font-semibold text-slate-700 text-[11px] uppercase tracking-wider">
                  <UserOutlined className="mr-1 text-amber-500" />
                  {t('ofb_staff')}
                </span>
              }
              className="floating-label-wrap"
            >
              <Select
                mode="tags"
                maxCount={1}
                placeholder={t('ofb_staff_ph')}
                allowClear
                showSearch={{ filterOption: filterBySearchText }}
                tokenSeparators={[',', ' ']}
                maxTagCount="responsive"
                popupMatchSelectWidth={420}
                options={nhanVienOptions}
                optionLabelProp="label"
                optionRender={renderEmployeeOption}
              />
            </Form.Item>
          </Col>

          <Col data-tour={PAGE_TOUR_TARGETS.date} xs={24} sm={12} md={6} lg={6}>
            <Form.Item
              name="dateRange"
              label={
                <span className="bg-white px-1 font-semibold text-slate-700 text-[11px] uppercase tracking-wider">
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
                    value: [dayjs().subtract(1, 'day').startOf('day'), dayjs().subtract(1, 'day').endOf('day')],
                  },
                  { label: t('ofb_days_3'), value: [dayjs().subtract(2, 'day').startOf('day'), dayjs().endOf('day')] },
                  { label: t('ofb_days_7'), value: [dayjs().subtract(6, 'day').startOf('day'), dayjs().endOf('day')] },
                  { label: t('ofb_this_week'), value: [dayjs().startOf('week'), dayjs().endOf('week')] },
                  { label: t('ofb_this_month'), value: [dayjs().startOf('month'), dayjs().endOf('day')] },
                  {
                    label: t('ofb_last_month'),
                    value: [dayjs().subtract(1, 'month').startOf('month'), dayjs().subtract(1, 'month').endOf('month')],
                  },
                ]}
              />
            </Form.Item>
          </Col>
        </Row>

        {/* Advanced Filters Panel */}
        {isExpanded && (
          <div className="pt-4 mt-4 border-t border-slate-100 bg-slate-50/60 p-4 rounded-xl space-y-3">
            <div className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">{t('ofb_advanced')}</div>

            <Row gutter={[12, 12]}>
              {/* Danh mục giao dịch */}
              <Col xs={24} sm={12} md={6} lg={6}>
                <Form.Item
                  name="maLH"
                  label={
                    <span className="bg-[#f8fafc] px-1 text-slate-700 text-[11px] font-medium">
                      <AppstoreOutlined className="mr-1 text-cyan-600" />
                      {t('ofb_lhkd')}
                    </span>
                  }
                  className="floating-label-wrap"
                >
                  <Select
                    mode="tags"
                    maxCount={1}
                    placeholder={t('ofb_lhkd_ph')}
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
              <Col xs={24} sm={12} md={6} lg={6}>
                <Form.Item
                  name="maVV"
                  label={
                    <span className="bg-[#f8fafc] px-1 text-slate-700 text-[11px] font-medium">
                      <FlagOutlined className="mr-1 text-lime-600" />
                      {t('ofb_vuviec')}
                    </span>
                  }
                  className="floating-label-wrap"
                >
                  <Select
                    mode="tags"
                    maxCount={1}
                    placeholder={t('ofb_vuviec_ph')}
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
              {/* Hàng hóa */}
              <Col xs={24} sm={12} md={6} lg={6}>
                <Form.Item
                  name="maHH"
                  label={
                    <span className="bg-[#f8fafc] px-1 text-slate-700 text-[11px] font-medium">
                      <ShoppingOutlined className="mr-1 text-blue-500" />
                      {t('ofb_product')}
                    </span>
                  }
                  className="floating-label-wrap"
                >
                  <Select
                    mode="tags"
                    placeholder={t('ofb_product_ph')}
                    allowClear
                    tokenSeparators={[',', ' ']}
                    maxTagCount="responsive"
                    popupMatchSelectWidth={420}
                    options={maHHOptions}
                    showSearch={{ filterOption: filterBySearchText }}
                    optionLabelProp="label"
                    optionRender={renderProductOption}
                  />
                </Form.Item>
              </Col>
              <Col xs={24} sm={12} md={6} lg={6}>
                <Form.Item
                  name="maBC"
                  label={
                    <span className="bg-[#f8fafc] px-1 text-slate-700 text-[11px] font-medium">
                      <BarcodeOutlined className="mr-1 text-emerald-500" />
                      {t('ofb_barcode')}
                    </span>
                  }
                  className="floating-label-wrap"
                >
                  <Select
                    mode="tags"
                    placeholder={t('ofb_barcode_ph')}
                    allowClear
                    tokenSeparators={[',', ' ']}
                    maxTagCount="responsive"
                    popupMatchSelectWidth={420}
                    options={maBCOptions}
                    showSearch={{ filterOption: filterBySearchText }}
                    optionLabelProp="label"
                    optionRender={renderBarcodeOption}
                  />
                </Form.Item>
              </Col>
              {/* Định danh khách hàng */}
              <Col xs={24} sm={12} md={6} lg={6}>
                <Form.Item
                  name="maKH"
                  label={
                    <span className="bg-[#f8fafc] px-1 text-slate-700 text-[11px] font-medium">
                      <IdcardOutlined className="mr-1 text-amber-500" />
                      {t('ofb_customer')}
                    </span>
                  }
                  className="floating-label-wrap"
                >
                  <Input placeholder={t('ofb_customer_ph')} allowClear />
                </Form.Item>
              </Col>
              <Col xs={24} sm={12} md={6} lg={6}>
                <Form.Item
                  name="dienThoai"
                  label={
                    <span className="bg-[#f8fafc] px-1 text-slate-700 text-[11px] font-medium">
                      <PhoneOutlined className="mr-1 text-sky-500" />
                      {t('ofb_phone')}
                    </span>
                  }
                  className="floating-label-wrap"
                >
                  <Input placeholder={t('ofb_phone_ph')} allowClear />
                </Form.Item>
              </Col>
              <Col xs={24} sm={12} md={6} lg={6}>
                <Form.Item
                  name="mst"
                  label={
                    <span className="bg-[#f8fafc] px-1 text-slate-700 text-[11px] font-medium">
                      <NumberOutlined className="mr-1 text-slate-500" />
                      {t('ofb_taxcode')}
                    </span>
                  }
                  className="floating-label-wrap"
                  rules={[
                    {
                      validator: (_, value) => {
                        const raw = String(value ?? '').trim();
                        if (!raw) return Promise.resolve();
                        const digits = raw.replace(/[\s-]/g, '');
                        if (!/^\d+$/.test(digits)) return Promise.reject(new Error(t('ofb_taxcode_numeric')));
                        if (digits.length < 10) return Promise.reject(new Error(t('ofb_taxcode_min')));
                        return Promise.resolve();
                      },
                    },
                  ]}
                >
                  <Input placeholder={t('ofb_taxcode_ph')} allowClear maxLength={14} inputMode="numeric" />
                </Form.Item>
              </Col>
              {/* Chiết khấu */}
              <Col xs={24} sm={12} md={6} lg={6}>
                <Form.Item
                  name="loaiCK"
                  label={
                    <span className="bg-[#f8fafc] px-1 text-slate-700 text-[11px] font-medium">
                      <TagsOutlined className="mr-1 text-purple-500" />
                      {t('ofb_disc_type')}
                    </span>
                  }
                  className="floating-label-wrap"
                >
                  <Input placeholder={t('ofb_disc_type_ph')} allowClear />
                </Form.Item>
              </Col>
              <Col xs={24} sm={12} md={6} lg={6}>
                <Form.Item
                  name="chietKhauMin"
                  label={
                    <span className="bg-[#f8fafc] px-1 text-slate-700 text-[11px] font-medium">
                      <PercentageOutlined className="mr-1 text-orange-500" />
                      {t('ofb_disc_min')}
                    </span>
                  }
                  className="floating-label-wrap"
                >
                  <InputNumber className="w-full" style={{ width: '100%' }} placeholder="0" />
                </Form.Item>
              </Col>
              <Col xs={24} sm={12} md={6} lg={6}>
                <Form.Item
                  name="chietKhauMax"
                  label={
                    <span className="bg-[#f8fafc] px-1 text-slate-700 text-[11px] font-medium">
                      <PercentageOutlined className="mr-1 text-orange-500" />
                      {t('ofb_disc_max')}
                    </span>
                  }
                  className="floating-label-wrap"
                >
                  <InputNumber className="w-full" style={{ width: '100%' }} placeholder={t('ofb_max')} />
                </Form.Item>
              </Col>
              {/* Khoảng tiền */}
              <Col xs={24} sm={12} md={6} lg={6}>
                <Form.Item
                  name="thucThuMin"
                  label={
                    <span className="bg-[#f8fafc] px-1 text-slate-700 text-[11px] font-medium">
                      <DollarOutlined className="mr-1 text-green-600" />
                      {t('ofb_paid_min')}
                    </span>
                  }
                  className="floating-label-wrap"
                >
                  <InputNumber
                    className="w-full"
                    style={{ width: '100%' }}
                    placeholder="0"
                    formatter={(value) => formatThousands(value)}
                  />
                </Form.Item>
              </Col>
              <Col xs={24} sm={12} md={6} lg={6}>
                <Form.Item
                  name="thucThuMax"
                  label={
                    <span className="bg-[#f8fafc] px-1 text-slate-700 text-[11px] font-medium">
                      <DollarOutlined className="mr-1 text-green-600" />
                      {t('ofb_paid_max')}
                    </span>
                  }
                  className="floating-label-wrap"
                >
                  <InputNumber
                    className="w-full"
                    style={{ width: '100%' }}
                    placeholder={t('ofb_max')}
                    formatter={(value) => formatThousands(value)}
                  />
                </Form.Item>
              </Col>
              <Col xs={24} sm={12} md={6} lg={6}>
                <Form.Item
                  name="tienTheMin"
                  label={
                    <span className="bg-[#f8fafc] px-1 text-slate-700 text-[11px] font-medium">
                      <CreditCardOutlined className="mr-1 text-indigo-500" />
                      {t('ofb_card_min')}
                    </span>
                  }
                  className="floating-label-wrap"
                >
                  <InputNumber className="w-full" style={{ width: '100%' }} placeholder="0" />
                </Form.Item>
              </Col>
              <Col xs={24} sm={12} md={6} lg={6}>
                <Form.Item
                  name="tienPhieuMin"
                  label={
                    <span className="bg-[#f8fafc] px-1 text-slate-700 text-[11px] font-medium">
                      <GiftOutlined className="mr-1 text-rose-500" />
                      {t('ofb_voucher_min')}
                    </span>
                  }
                  className="floating-label-wrap"
                >
                  <InputNumber className="w-full" style={{ width: '100%' }} placeholder="0" />
                </Form.Item>
              </Col>
              {/* Từ khóa thanh toán / hóa đơn */}
              <Col xs={24} sm={12} md={6} lg={6}>
                <Form.Item
                  name="paymentKeyword"
                  label={
                    <span className="bg-white px-1 font-semibold text-slate-700 text-[11px] uppercase tracking-wider">
                      <WalletOutlined className="mr-1 text-teal-500" />
                      {t('ofb_pay_kw')}
                    </span>
                  }
                  className="floating-label-wrap"
                >
                  <Select
                    mode="tags"
                    placeholder={t('ofb_pay_ph')}
                    allowClear
                    tokenSeparators={[',', ' ']}
                    maxTagCount="responsive"
                  />
                </Form.Item>
              </Col>
              <Col xs={24} sm={12} md={6} lg={6}>
                <Form.Item
                  name="invoiceKeyword"
                  label={
                    <span className="bg-white px-1 font-semibold text-slate-700 text-[11px] uppercase tracking-wider">
                      <FileTextOutlined className="mr-1 text-emerald-400" />
                      {t('ofb_inv_kw')}
                    </span>
                  }
                  className="floating-label-wrap"
                >
                  <Select
                    mode="tags"
                    placeholder={t('ofb_inv_ph')}
                    allowClear
                    tokenSeparators={[',', ' ']}
                    maxTagCount="responsive"
                  />
                </Form.Item>
              </Col>
            </Row>
          </div>
        )}

        {/* Bottom Form Action Buttons */}
        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 pt-3 border-t border-slate-100 mt-3">
          {!isActionHidden(SALES_ORDERS_SEARCH_ADVANCED) && (
            <Button
              type="text"
              icon={<FilterOutlined />}
              onClick={onToggleExpand}
              data-tour={PAGE_TOUR_TARGETS.advanced}
              className={`transition-colors text-xs font-medium shrink-0 ${isExpanded ? 'text-blue-600 bg-blue-50' : 'text-slate-600 bg-slate-50'}`}
            >
              <span className="whitespace-nowrap">{isExpanded ? t('ofb_basic') : t('ofb_advanced_btn')}</span>
              {isExpanded ? <UpOutlined /> : <DownOutlined />}
            </Button>
          )}

          <div className="flex items-center gap-2 shrink-0 ml-auto">
            {!isActionHidden(SALES_ORDERS_SEARCH_RESET) && (
              <Tooltip title={t('ofb_clear_tip')}>
                <Button
                  icon={<ReloadOutlined className="text-slate-600" />}
                  onClick={onReset}
                  className="hover:border-slate-400 whitespace-nowrap"
                >
                  {getFunctionTitleByCode(SALES_ORDERS_SEARCH_RESET, t('ofb_reset'), i18n.language)}
                </Button>
              </Tooltip>
            )}

            {!isActionHidden(SALES_ORDERS_SEARCH_SUBMIT) && (
              <Button
                type="primary"
                htmlType="submit"
                data-tour={PAGE_TOUR_TARGETS.submit}
                className="bg-blue-600 font-medium px-5 whitespace-nowrap"
                icon={<SearchOutlined />}
              >
                {getFunctionTitleByCode(SALES_ORDERS_SEARCH_SUBMIT, t('ofb_submit'), i18n.language)}
              </Button>
            )}
          </div>
        </div>
      </Form>
    </div>
  );
};
