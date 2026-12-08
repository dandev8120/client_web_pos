import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Drawer, Empty, Grid } from 'antd';
import { BoxPlotOutlined, ReloadOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import type { StockItemDto } from '@/types/productContracts';
import { productService } from '@/services/productService';
import { DataSectionSkeleton } from '@/components/feedback/DataSectionSkeleton';
import { ProductStockDetail } from './ProductStockDetail';

type StockTarget = Pick<StockItemDto, 'maSite' | 'maKho' | 'maHH' | 'maBC'>;
const formatMoney = (value: number) => `${(Number(value) || 0).toLocaleString('vi-VN')} ₫`;
const formatQuantity = (value: number | null | undefined) =>
  value == null ? '—' : Number(value).toLocaleString('vi-VN');

export function useProductStockDetail() {
  const { t } = useTranslation();
  const generation = useRef(0);
  const targetRef = useRef<StockTarget | null>(null);
  const [target, setTarget] = useState<StockTarget | null>(null);
  const [stock, setStock] = useState<StockItemDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(
    () => () => {
      generation.current += 1;
    },
    [],
  );

  const closeDetail = useCallback(() => {
    generation.current += 1;
    targetRef.current = null;
    setTarget(null);
    setStock(null);
    setError(null);
    setLoading(false);
  }, []);

  const openDetail = useCallback(
    async (next: StockTarget, forceRefresh = false) => {
      const request = ++generation.current;
      targetRef.current = next;
      setTarget(next);
      setStock(null);
      setError(null);
      setLoading(true);
      try {
        const result = await productService.getStockDetail(next.maSite, next.maKho, next.maHH, next.maBC, forceRefresh);
        if (generation.current !== request) return;
        setStock(result);
        if (!result) setError(t('sp_detail_fail'));
      } catch (cause) {
        if (generation.current !== request) return;
        console.warn('ProductStockDrawer: Không tải được chi tiết tồn kho.', cause);
        setError(cause instanceof Error ? cause.message : t('sp_detail_fail'));
      } finally {
        if (generation.current === request) setLoading(false);
      }
    },
    [t],
  );
  const refresh = useCallback(() => {
    if (targetRef.current) void openDetail(targetRef.current, true);
  }, [openDetail]);

  return { target, stock, loading, error, openDetail, closeDetail, refresh };
}

export function ProductStockDrawer({ detail }: Readonly<{ detail: ReturnType<typeof useProductStockDetail> }>) {
  const { t } = useTranslation();
  const screens = Grid.useBreakpoint();
  return (
    <Drawer
      placement="right"
      open={detail.target !== null}
      onClose={detail.closeDetail}
      styles={{ header: { flexWrap: 'wrap', gap: 8 } }}
      size={screens.md ? '60vw' : '100%'}
      title={
        <span style={{ display: 'block', overflowWrap: 'anywhere' }}>
          <BoxPlotOutlined /> {t('sp_detail_title', { id: detail.target?.maHH || '' })}
        </span>
      }
      extra={
        <Button icon={<ReloadOutlined />} loading={detail.loading} onClick={detail.refresh}>
          {t('refresh')}
        </Button>
      }
    >
      {detail.loading && <DataSectionSkeleton rows={5} titleKey="stock_detail_loading_title" />}
      {!detail.loading && detail.error && <Empty description={detail.error} />}
      {!detail.loading && detail.stock && (
        <ProductStockDetail
          key={detail.stock.key}
          stock={detail.stock}
          formatMoney={formatMoney}
          formatQuantity={formatQuantity}
        />
      )}
    </Drawer>
  );
}
