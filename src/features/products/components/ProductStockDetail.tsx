import React from 'react';
import { Avatar, Tag, theme } from 'antd';
import { BoxPlotOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import dayjs from 'dayjs';
import type { StockItemDto } from '@/types/productContracts';
import { ProductImageGallery } from './ProductImageGallery';
import './ProductStockDetail.css';
import { useStockImages } from '../hooks/useStockImages';

interface ProductStockDetailProps {
  stock: StockItemDto;
  formatMoney: (value: number) => string;
  formatQuantity: (value: number | null | undefined) => string;
}

export const ProductStockDetail: React.FC<ProductStockDetailProps> = ({ stock: d, formatMoney, formatQuantity }) => {
  const { t } = useTranslation();
  const { token } = theme.useToken();
  const gallery = useStockImages(d.images);
  const promo = Boolean(d.chietKhauHangCham?.trim());
  const quantity = `${formatQuantity(d.luongSap ?? 0)} ${d.tenDVT}`;
  const row = (label: string, value: React.ReactNode, className = '') => (
    <div className="product-stock-detail__row" key={label}>
      <dt>{t(label)}</dt>
      <dd className={className}>{value || '—'}</dd>
    </div>
  );

  return (
    <article
      className="product-stock-detail"
      style={
        {
          '--stock-text': token.colorText,
          '--stock-muted': token.colorTextSecondary,
          '--stock-border': token.colorBorderSecondary,
          '--stock-surface': token.colorBgContainer,
          '--stock-fill': token.colorFillAlter,
          '--stock-primary': token.colorPrimary,
          '--stock-success': token.colorSuccessText,
          '--stock-sap': token.colorInfoText,
        } as React.CSSProperties
      }
    >
      <header className="product-stock-detail__header">
        <Avatar shape="square" size={56} src={gallery.images[0]} icon={<BoxPlotOutlined />} />
        <div className="product-stock-detail__intro">
          <h2>{d.tenHH || '—'}</h2>
          <div className="product-stock-detail__tags">
            <Tag color="blue">{d.maBC || '—'}</Tag>
            <Tag>{d.maHH || '—'}</Tag>
            {promo && <Tag color="magenta">{t('sp_promo_tag')}</Tag>}
          </div>
        </div>
      </header>

      <div className="product-stock-detail__top">
        <ProductImageGallery key={d.key} {...gallery} productName={d.tenHH || d.maHH} />
      </div>

      <div className="product-stock-detail__sections">
        <div className="product-stock-detail__left">
          <section className="product-stock-detail__panel">
            <h3>{t('sp_d_ident')}</h3>
            <dl>
              {row('sp_d_warehouse', d.maKho, 'product-stock-detail__code')}
              {row('ofb_store_code', d.maSite, 'product-stock-detail__code')}
              {row('sp_d_product', d.maHH, 'product-stock-detail__code')}
              {row('sp_d_product_name', d.tenHH)}
              {row('sp_d_barcode', d.maBC, 'product-stock-detail__code')}
              {row('sp_d_barcode9', d.ma_BC, 'product-stock-detail__code')}
            </dl>
          </section>
          <section className="product-stock-detail__panel">
            <h3>{t('sp_d_time')}</h3>
            <dl>
              {row('sp_d_created', d.ngayTaoMa ? dayjs(d.ngayTaoMa).format('DD/MM/YYYY') : '—')}
              {row('sp_d_synced_at', d.timeSapSync ? dayjs(d.timeSapSync).format('DD/MM/YYYY HH:mm:ss') : '—')}
            </dl>
          </section>
        </div>
        <section className="product-stock-detail__panel">
          <h3>{t('sp_d_class')}</h3>
          <dl>
            {row('sp_d_group', d.maNhom, 'product-stock-detail__code')}
            {row('sp_d_group_name', d.tenNhom)}
            {row('sp_d_desc', d.dienDaiMaNhom)}
            {row('sp_d_price', formatMoney(d.donGia), 'product-stock-detail__price')}
            {row('sp_d_discount', promo ? d.chietKhauHangCham : t('sp_none'))}
            {row('sp_d_sap_qty', quantity, 'product-stock-detail__sap')}
            {row('sp_d_open', formatMoney(d.tienDau), 'product-stock-detail__money')}
            {row('sp_d_uom', d.dvt, 'product-stock-detail__code')}
            {row('sp_d_uom_name', d.tenDVT)}
          </dl>
        </section>
      </div>
    </article>
  );
};
