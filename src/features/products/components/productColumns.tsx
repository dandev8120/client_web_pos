import type { SmartTableColumn } from '@/components/tables/SmartTable';
import { PAGE_TOUR_TARGETS } from '@/constants/pageTours';
import '@/components/tables/salesTableCells.css';
import {
  CopyOutlined,
  DeleteOutlined,
  EyeOutlined,
  FileExcelOutlined,
  MoreOutlined,
  QrcodeOutlined,
  SyncOutlined,
} from '@ant-design/icons';
import { App, Button, Dropdown, MenuProps } from 'antd';
import React, { useRef, useState } from 'react';
import type { i18n as I18n } from 'i18next';
import {
  SALES_PRODUCTS_DELETE,
  SALES_PRODUCTS_DETAIL,
  SALES_PRODUCTS_SAP_SYNC,
  SALES_PRODUCTS_TABLE_COPY,
  SALES_PRODUCTS_TABLE_EXPORT,
} from '@/constants/functionCodes';
import { StockItemDto } from '@/types/productContracts';
import { message } from '@/components/feedback/toastMessage';
import { getFunctionTitleByCode } from '@/utils/accessControlSelectors';
import { copyToClipboard } from '@/utils/clipboard';

export const fmtMoney = (val: number) => `${(Number(val) || 0).toLocaleString('vi-VN')} ₫`;
export const fmtQty = (val: number | null | undefined) =>
  val === null || val === undefined ? '—' : Number(val).toLocaleString('vi-VN');

export interface ProductColumnsOptions {
  compact?: boolean;
  productsUiAccess: Record<string, boolean>;
  openDetail: (record: StockItemDto) => void;
  handleExportRowCsv: (record: StockItemDto) => void;
  handleSyncSap: (record: StockItemDto) => Promise<void>;
  setItems: React.Dispatch<React.SetStateAction<StockItemDto[]>>;
  setTotalCount: React.Dispatch<React.SetStateAction<number>>;
  modal: ReturnType<typeof App.useApp>['modal'];
  i18n: I18n;
}

interface ProductActionCellProps {
  record: StockItemDto;
  productsUiAccess: Record<string, boolean>;
  openDetail: (record: StockItemDto) => void;
  handleExportRowCsv: (record: StockItemDto) => void;
  handleSyncSap: (record: StockItemDto) => Promise<void>;
  setItems: React.Dispatch<React.SetStateAction<StockItemDto[]>>;
  setTotalCount: React.Dispatch<React.SetStateAction<number>>;
  modal: ReturnType<typeof App.useApp>['modal'];
  i18n: I18n;
}

const ProductActionCell: React.FC<ProductActionCellProps> = React.memo(
  ({
    record,
    productsUiAccess,
    openDetail,
    handleExportRowCsv,
    handleSyncSap,
    setItems,
    setTotalCount,
    modal,
    i18n,
  }) => {
    const [open, setOpen] = useState(false);
    const [syncing, setSyncing] = useState(false);
    const syncInFlight = useRef(false);

    const handleMenuClick = async ({ key }: { key: string }) => {
      setOpen(false);
      if (key === 'view') {
        openDetail(record);
      } else if (key === 'sync_sap') {
        if (syncInFlight.current) return;
        syncInFlight.current = true;
        setSyncing(true);
        try {
          await handleSyncSap(record);
        } finally {
          syncInFlight.current = false;
          setSyncing(false);
        }
      } else if (key === 'copy_row') {
        void copyToClipboard(JSON.stringify(record, null, 2));
      } else if (key === 'export_excel') {
        handleExportRowCsv(record);
      } else if (key === 'delete') {
        modal.confirm({
          title: i18n.t('sp_delete_title', { id: record.maHH }),
          content: i18n.t('sp_delete_content'),
          okText: getFunctionTitleByCode(SALES_PRODUCTS_DELETE, i18n.t('delete'), i18n.language),
          okType: 'danger',
          cancelText: i18n.t('cancel'),
          onOk() {
            setItems((prev) => prev.filter((p) => p.key !== record.key));
            setTotalCount((prev) => Math.max(0, prev - 1));
            message.success(i18n.t('sp_deleted', { id: record.maHH }));
          },
        });
      }
    };

    if (!open) {
      return (
        <Button
          type="text"
          shape="circle"
          loading={syncing}
          data-tour={PAGE_TOUR_TARGETS.actions}
          disabled={syncing}
          icon={<MoreOutlined className="text-slate-600" />}
          onClick={(e) => {
            e.stopPropagation();
            setOpen(true);
          }}
        />
      );
    }

    const menuItems: MenuProps['items'] = [
      productsUiAccess[SALES_PRODUCTS_DETAIL] && {
        key: 'view',
        label: getFunctionTitleByCode(SALES_PRODUCTS_DETAIL, i18n.t('otm_menu_view'), i18n.language),
        icon: <EyeOutlined className="text-blue-600" />,
      },
      productsUiAccess[SALES_PRODUCTS_SAP_SYNC] && {
        key: 'sync_sap',
        label: getFunctionTitleByCode(SALES_PRODUCTS_SAP_SYNC, i18n.t('otm_menu_sync_sap'), i18n.language),
        icon: <SyncOutlined className="text-emerald-600" />,
      },
      productsUiAccess[SALES_PRODUCTS_TABLE_COPY] && {
        key: 'copy_row',
        label: getFunctionTitleByCode(SALES_PRODUCTS_TABLE_COPY, i18n.t('otm_menu_copy'), i18n.language),
        icon: <CopyOutlined className="text-emerald-600" />,
      },
      productsUiAccess[SALES_PRODUCTS_TABLE_EXPORT] && {
        key: 'export_excel',
        label: getFunctionTitleByCode(SALES_PRODUCTS_TABLE_EXPORT, i18n.t('sp_menu_export'), i18n.language),
        icon: <FileExcelOutlined className="text-emerald-700" />,
      },
      { type: 'divider' },
      productsUiAccess[SALES_PRODUCTS_DELETE] && {
        key: 'delete',
        label: getFunctionTitleByCode(SALES_PRODUCTS_DELETE, i18n.t('delete'), i18n.language),
        icon: <DeleteOutlined />,
        danger: true,
      },
    ].filter(Boolean) as MenuProps['items'];

    return (
      <Dropdown
        open={open}
        onOpenChange={setOpen}
        menu={{ items: menuItems, onClick: handleMenuClick }}
        trigger={['click']}
        placement="bottomRight"
        getPopupContainer={() => document.body}
        classNames={{ root: 'smart-table-action-dropdown' }}
        styles={{ root: { zIndex: 1200, maxHeight: 'min(280px, calc(100vh - 24px))', overflowY: 'auto' } }}
      >
        <Button
          data-tour={PAGE_TOUR_TARGETS.actions}
          type="text"
          shape="circle"
          icon={<MoreOutlined className="text-slate-600" />}
        />
      </Dropdown>
    );
  },
);

export const createProductColumns = ({
  compact = false,
  productsUiAccess,
  openDetail,
  handleExportRowCsv,
  handleSyncSap,
  setItems,
  setTotalCount,
  modal,
  i18n,
}: ProductColumnsOptions): SmartTableColumn<StockItemDto>[] => {
  return [
    {
      title: i18n.t('sp_col_site'),
      dataIndex: 'maKho',
      key: 'site',
      responsive: ['md'],
      width: 150,
      align: 'center' as const,
      searchable: true,
      searchFields: ['maSite'],
      searchText: (record: StockItemDto) => [record.maKho || '—', '/', record.maSite || '—'],
      render: (text: string, record: StockItemDto) => (
        <span className="whitespace-nowrap sales-cell-primary">
          {text || '—'}/{record.maSite || '—'}
        </span>
      ),
    },
    {
      title: i18n.t('sp_col_product'),
      dataIndex: 'maHH',
      key: 'maHH',
      fixed: 'left' as const,
      width: compact ? 140 : 190,
      align: 'center' as const,
      searchable: true,
      searchFields: ['maBC', 'tenHH'],
      searchText: (record: StockItemDto) => [record.maHH, record.maBC],
      render: (text: string, record: StockItemDto) => (
        <div className="space-y-1 py-0.5">
          <div className="flex items-center justify-center gap-1">
            <button
              data-tour={PAGE_TOUR_TARGETS.detail}
              type="button"
              onClick={(e) => {
                e.preventDefault();
                openDetail(record);
              }}
              className="native-action-inline text-blue-600 hover:text-blue-800 hover:underline cursor-pointer block truncate sales-cell-link"
            >
              {text}
            </button>
            {productsUiAccess[SALES_PRODUCTS_TABLE_COPY] && (
              <CopyOutlined
                title={i18n.t('sp_copy_sku_tip')}
                className="cursor-pointer hover:text-blue-600 shrink-0 sales-cell-secondary"
                onClick={(e) => {
                  e.stopPropagation();
                  void copyToClipboard(record.maHH);
                }}
              />
            )}
          </div>
          <div className="flex items-center justify-center gap-1 sales-cell-secondary">
            <QrcodeOutlined className="text-slate-400" />
            <span className="truncate">{record.maBC}</span>
            {productsUiAccess[SALES_PRODUCTS_TABLE_COPY] && (
              <CopyOutlined
                title={i18n.t('sp_copy_bc_tip')}
                className="cursor-pointer hover:text-blue-600 sales-cell-secondary"
                onClick={(e) => {
                  e.stopPropagation();
                  void copyToClipboard(record.maBC);
                }}
              />
            )}
          </div>
        </div>
      ),
    },
    {
      title: i18n.t('sp_col_name'),
      dataIndex: 'tenHH',
      key: 'tenHH',
      responsive: ['md'],
      width: 250,
      align: 'center' as const,
      searchable: true,
      searchFields: ['tenNhom', 'maNhom'],
      searchText: (record: StockItemDto) => [
        record.tenHH,
        record.tenNhom || record.maNhom,
        ' • ',
        i18n.t('sp_uom_short'),
        ' ',
        record.tenDVT || record.dvt,
      ],
      render: (text: string, record: StockItemDto) => (
        <div className="overflow-hidden py-1 text-center">
          <div className="truncate sales-cell-primary" title={text}>
            {text}
          </div>
          <div className="truncate mt-0.5 sales-cell-secondary">
            {record.tenNhom || record.maNhom} • {i18n.t('sp_uom_short')}{' '}
            <strong className="text-slate-700">{record.tenDVT || record.dvt}</strong>
          </div>
        </div>
      ),
    },
    {
      title: i18n.t('sp_col_sap'),
      dataIndex: 'luongSap',
      key: 'luongSap',
      responsive: ['md'],
      width: 110,
      align: 'center' as const,
      sorter: (a: StockItemDto, b: StockItemDto) => (a.luongSap ?? 0) - (b.luongSap ?? 0),
      render: (val: number | null, record: StockItemDto) => (
        <span className="sales-cell-primary">{`${fmtQty(val ?? 0)} ${record.tenDVT}`}</span>
      ),
    },
    {
      title: i18n.t('sp_col_price'),
      dataIndex: 'donGia',
      key: 'donGia',
      responsive: ['md'],
      width: 130,
      align: 'center' as const,
      sorter: (a: StockItemDto, b: StockItemDto) => a.donGia - b.donGia,
      render: (val: number) => <span className="sales-cell-primary">{fmtMoney(val)}</span>,
    },
    {
      title: compact ? <MoreOutlined aria-label={i18n.t('actions')} /> : i18n.t('actions'),
      key: 'actions',
      width: compact ? 48 : 90,
      align: 'center' as const,
      fixed: 'right' as const,
      render: (_: unknown, record: StockItemDto) => (
        <ProductActionCell
          record={record}
          productsUiAccess={productsUiAccess}
          openDetail={openDetail}
          handleExportRowCsv={handleExportRowCsv}
          handleSyncSap={handleSyncSap}
          setItems={setItems}
          setTotalCount={setTotalCount}
          modal={modal}
          i18n={i18n}
        />
      ),
    },
  ];
};
