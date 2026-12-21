import {
  renderStoreOption,
  renderProductOption,
  renderBarcodeOption,
} from '@/features/catalogs/components/CatalogOptionContent';
import { formatThousands } from '@/utils/text';
import { PAGE_TOUR_TARGETS } from '@/constants/pageTours';
import React, { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { Form, Row, Col, InputNumber, Select, Button, Tooltip, Spin } from 'antd';
import {
  SearchOutlined,
  FilterOutlined,
  ReloadOutlined,
  UpOutlined,
  DownOutlined,
  ShopOutlined,
  InboxOutlined,
  BarcodeOutlined,
  TagsOutlined,
} from '@ant-design/icons';
import { motion } from 'motion/react';
import {
  SALES_PRODUCTS_SEARCH_ADVANCED,
  SALES_PRODUCTS_SEARCH_RESET,
  SALES_PRODUCTS_SEARCH_SUBMIT,
} from '@/constants/functionCodes';
import { getFunctionTitleByCode } from '@/utils/accessControlSelectors';
import { useTranslation } from 'react-i18next';
import {
  siteService,
  TENANT_BRANCHES_STORAGE_KEY,
  TENANT_BRANCHES_UPDATED_EVENT,
  TenantBranch,
} from '@/services/siteService';
import {
  stockMetaService,
  STOCK_MAHHBC_STORAGE_KEY,
  STOCK_MAKHO_STORAGE_KEY,
  STOCK_MAHHBC_UPDATED_EVENT,
  STOCK_MAKHO_UPDATED_EVENT,
  StockMaHHBC,
} from '@/services/stockMetaService';

const BarcodeScannerModal = lazy(() => import('./BarcodeScannerModal'));

interface StockFilterBarProps {
  form: any;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onSearch: (values?: any) => void;
  onReset: () => void;
  /** functionCodes bị cấm hiện — cha (Products page) resolve quyền rồi truyền xuống. */
  hiddenActions?: string[];
}

const labelWrap = (icon: React.ReactNode, text: string) => (
  <span className="bg-white px-1 font-semibold text-slate-700 text-[11px] uppercase tracking-wider">
    {icon} {text}
  </span>
);

export const StockFilterBar: React.FC<StockFilterBarProps> = ({
  form,
  isExpanded,
  onToggleExpand,
  onSearch,
  onReset,
  hiddenActions,
}) => {
  const { t, i18n } = useTranslation();
  const [scannerOpen, setScannerOpen] = useState(false);
  const addScannedCodes = useCallback((codes: string[]) => {
    const current = form.getFieldValue('maBC') as string[] | undefined;
    const values = current ?? [];
    const next = [...new Set([...values, ...codes])];
    if (next.length !== values.length) form.setFieldValue('maBC', next);
  }, [form]);
  const isActionHidden = (code: string) => Boolean(hiddenActions?.includes(code));

  const [tenantBranches, setTenantBranches] = useState<TenantBranch[]>(() => siteService.getTenantBranches());
  const [maHHBCList, setMaHHBCList] = useState<StockMaHHBC[]>(() => stockMetaService.getStockMaHHBC());
  const [maKhoList, setMaKhoList] = useState<string[]>(() => stockMetaService.getStockMaKho());

  useEffect(() => {
    const syncBranches = () => setTenantBranches(siteService.getTenantBranches());
    const syncMaHHBC = () => setMaHHBCList(stockMetaService.getStockMaHHBC());
    const syncMaKho = () => setMaKhoList(stockMetaService.getStockMaKho());
    const onStorage = (e: StorageEvent) => {
      if (!e.key || e.key === TENANT_BRANCHES_STORAGE_KEY) syncBranches();
      if (!e.key || e.key === STOCK_MAHHBC_STORAGE_KEY) syncMaHHBC();
      if (!e.key || e.key === STOCK_MAKHO_STORAGE_KEY) syncMaKho();
    };
    window.addEventListener(TENANT_BRANCHES_UPDATED_EVENT, syncBranches);
    window.addEventListener(STOCK_MAHHBC_UPDATED_EVENT, syncMaHHBC);
    window.addEventListener(STOCK_MAKHO_UPDATED_EVENT, syncMaKho);
    window.addEventListener('storage', onStorage);
    syncBranches();
    if (tenantBranches.length === 0)
      siteService
        .refreshTenantBranches()
        .then(syncBranches)
        .catch((error) => console.warn('StockFilterBar: Không tải được danh sách cửa hàng.', error));
    // Cache rỗng → refresh nền (best-effort, lỗi thì thôi)
    if (maHHBCList.length === 0)
      stockMetaService
        .refreshStockMaHHBC(false)
        .then(syncMaHHBC)
        .catch(() => {});
    if (maKhoList.length === 0)
      stockMetaService
        .refreshStockMaKho()
        .then(syncMaKho)
        .catch(() => {});
    return () => {
      window.removeEventListener(TENANT_BRANCHES_UPDATED_EVENT, syncBranches);
      window.removeEventListener(STOCK_MAHHBC_UPDATED_EVENT, syncMaHHBC);
      window.removeEventListener(STOCK_MAKHO_UPDATED_EVENT, syncMaKho);
      window.removeEventListener('storage', onStorage);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const siteOptions = useMemo(
    () =>
      tenantBranches.map((branch) => {
        const maNhomSite = branch.maNhomSite || branch.nhomSite?.maNhomSite || '';
        const tenSite = branch.tenSite || t('ofb_no_store_name');
        return {
          value: branch.maSite,
          label: `${branch.maSite}(${tenSite})`,
          searchText: `${maNhomSite} ${branch.maSite} ${tenSite} ${branch.nhomSite?.tenNhomSite || ''}`,
          branch: { ...branch, maNhomSite, tenSite },
        };
      }),
    [t, tenantBranches],
  );

  const maKhoOptions = useMemo(
    () =>
      maKhoList.map((maKho) => ({
        value: maKho,
        label: maKho,
        searchText: maKho,
      })),
    [maKhoList],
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
    <Form form={form} layout="vertical" onFinish={(values) => onSearch(values)}>
      {/* Hàng chính: Mã kho -> Mã cửa hàng -> Mã hàng hóa -> Mã barcode */}
      <Row gutter={[16, 16]}>
        <Col data-tour={PAGE_TOUR_TARGETS.warehouse} xs={24} sm={12} md={6} lg={6}>
          <Form.Item
            name="maKho"
            label={labelWrap(<InboxOutlined className="mr-1 text-blue-500" />, t('sfb_warehouse'))}
            className="floating-label-wrap"
          >
            <Select
              mode="tags"
              placeholder={t('sfb_warehouse_ph')}
              allowClear
              showSearch
              tokenSeparators={[',', ' ']}
              maxTagCount="responsive"
              popupMatchSelectWidth={320}
              options={maKhoOptions}
              optionFilterProp="searchText"
              optionLabelProp="label"
            />
          </Form.Item>
        </Col>

        <Col data-tour={PAGE_TOUR_TARGETS.site} xs={24} sm={12} md={6} lg={6}>
          <Form.Item
            name="maSites"
            label={labelWrap(<ShopOutlined className="mr-1 text-blue-500" />, t('ofb_store'))}
            className="floating-label-wrap"
          >
            <Select
              mode="tags"
              placeholder={t('ofb_store_ph')}
              allowClear
              showSearch
              tokenSeparators={[',', ' ']}
              maxTagCount="responsive"
              popupMatchSelectWidth={420}
              options={siteOptions}
              optionFilterProp="searchText"
              optionLabelProp="label"
              optionRender={renderStoreOption}
            />
          </Form.Item>
        </Col>

        <Col data-tour={PAGE_TOUR_TARGETS.product} xs={24} sm={12} md={6} lg={6}>
          <Form.Item
            name="maHH"
            label={labelWrap(<TagsOutlined className="mr-1 text-emerald-500" />, t('ofb_product'))}
            className="floating-label-wrap"
          >
            <Select
              mode="tags"
              placeholder={t('sfb_product_ph')}
              allowClear
              showSearch
              tokenSeparators={[',', ' ']}
              maxTagCount="responsive"
              popupMatchSelectWidth={420}
              options={maHHOptions}
              optionFilterProp="searchText"
              optionLabelProp="label"
              optionRender={renderProductOption}
            />
          </Form.Item>
        </Col>

        <Col data-tour={PAGE_TOUR_TARGETS.barcode} xs={24} sm={12} md={6} lg={6}>
          <Form.Item
            name="maBC"
            label={labelWrap(
              <BarcodeOutlined
                className="mr-1 pointer-events-auto cursor-pointer text-amber-500"
                role="button"
                tabIndex={0}
                aria-label={t('barcode_scan_title')}
                title={t('barcode_scan_title')}
                onMouseDown={(event) => { event.preventDefault(); event.stopPropagation(); }}
                onClick={(event) => { event.preventDefault(); event.stopPropagation(); setScannerOpen(true); }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    event.stopPropagation();
                    setScannerOpen(true);
                  }
                }}
              />,
              t('ofb_barcode'),
            )}
            className="floating-label-wrap"
          >
            <Select
              mode="tags"
              placeholder={t('sfb_barcode_ph')}
              allowClear
              showSearch
              tokenSeparators={[',', ' ']}
              maxTagCount="responsive"
              popupMatchSelectWidth={420}
              options={maBCOptions}
              optionFilterProp="searchText"
              optionLabelProp="label"
              optionRender={renderBarcodeOption}
            />
          </Form.Item>
        </Col>
      </Row>

      {/* Mở rộng: chỉ còn Mã nhóm + Khoảng đơn giá */}
      {isExpanded && (
        <motion.div
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          className="pt-4 mt-4 border-t border-slate-100 bg-slate-50/60 p-4 rounded-xl space-y-3"
        >
          <div className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">{t('ofb_advanced')}</div>
          <Row gutter={[12, 12]}>
            <Col xs={24} sm={12} md={12}>
              <Form.Item
                name="maNhom"
                label={
                  <span className="bg-[#f8fafc] px-1 text-slate-700 text-[11px] font-medium">{t('sfb_group')}</span>
                }
                className="floating-label-wrap"
              >
                <Select
                  mode="tags"
                  placeholder={t('sfb_group_ph')}
                  allowClear
                  tokenSeparators={[',', ' ']}
                  maxTagCount="responsive"
                />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12} md={6}>
              <Form.Item
                name="donGiaMin"
                label={
                  <span className="bg-[#f8fafc] px-1 text-slate-700 text-[11px] font-medium">
                    {t('sfb_price_from')}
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
            <Col xs={24} sm={12} md={6}>
              <Form.Item
                name="donGiaMax"
                label={
                  <span className="bg-[#f8fafc] px-1 text-slate-700 text-[11px] font-medium">{t('sfb_price_to')}</span>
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
          </Row>
        </motion.div>
      )}

      <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 pt-3 border-t border-slate-100 mt-3">
        {!isActionHidden(SALES_PRODUCTS_SEARCH_ADVANCED) && (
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
          {!isActionHidden(SALES_PRODUCTS_SEARCH_RESET) && (
            <Tooltip title={t('ofb_clear_tip')}>
              <Button
                icon={<ReloadOutlined className="text-slate-600" />}
                onClick={onReset}
                className="hover:border-slate-400 whitespace-nowrap"
              >
                {getFunctionTitleByCode(SALES_PRODUCTS_SEARCH_RESET, t('sfb_reset'), i18n.language)}
              </Button>
            </Tooltip>
          )}

          {!isActionHidden(SALES_PRODUCTS_SEARCH_SUBMIT) && (
            <Button
              type="primary"
              htmlType="submit"
              data-tour={PAGE_TOUR_TARGETS.submit}
              className="bg-blue-600 font-medium px-5 whitespace-nowrap"
              icon={<SearchOutlined />}
            >
              {getFunctionTitleByCode(SALES_PRODUCTS_SEARCH_SUBMIT, t('sfb_submit'), i18n.language)}
            </Button>
          )}
        </div>
      </div>
      {scannerOpen && (
        <Suspense fallback={<Spin fullscreen />}>
          <BarcodeScannerModal onClose={() => setScannerOpen(false)} onScan={addScannedCodes} />
        </Suspense>
      )}
    </Form>
  );
};
