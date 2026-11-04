import React, { useState } from 'react';
import { Dropdown, MenuProps, Button, App } from 'antd';
import {
  EyeOutlined, DeleteOutlined,
  CopyOutlined, SyncOutlined, FileExcelOutlined, QrcodeOutlined, MoreOutlined
} from '@ant-design/icons';
import { StockItemDto } from '../../dtos/ProductDto';
import { message } from '../../services/toastMessage';
import { getFunctionTitleByCode } from '../../utils/accessControlPresets';
import {
  SALES_PRODUCTS_DETAIL, SALES_PRODUCTS_SYNC_SAP,
  SALES_PRODUCTS_TABLE_COPY, SALES_PRODUCTS_TABLE_EXPORT,
  SALES_PRODUCTS_DELETE,
} from '../../constants/accessControl';

export const fmtMoney = (val: number) => `${(Number(val) || 0).toLocaleString('vi-VN')} ₫`;
export const fmtQty = (val: number | null | undefined) => (val === null || val === undefined ? '—' : Number(val).toLocaleString('vi-VN'));

export interface UseProductColumnsProps {
  productsUiAccess: Record<string, boolean>;
  openDetail: (record: StockItemDto) => void;
  handleExportRowCsv: (record: StockItemDto) => void;
  setItems: React.Dispatch<React.SetStateAction<StockItemDto[]>>;
  setTotalCount: React.Dispatch<React.SetStateAction<number>>;
  modal: ReturnType<typeof App.useApp>['modal'];
  i18n: any;
}

interface ProductActionCellProps {
  record: StockItemDto;
  productsUiAccess: Record<string, boolean>;
  openDetail: (record: StockItemDto) => void;
  handleExportRowCsv: (record: StockItemDto) => void;
  setItems: React.Dispatch<React.SetStateAction<StockItemDto[]>>;
  setTotalCount: React.Dispatch<React.SetStateAction<number>>;
  modal: ReturnType<typeof App.useApp>['modal'];
  i18n: any;
}

const ProductActionCell: React.FC<ProductActionCellProps> = React.memo(({
  record,
  productsUiAccess,
  openDetail,
  handleExportRowCsv,
  setItems,
  setTotalCount,
  modal,
  i18n,
}) => {
  const [open, setOpen] = useState(false);

  const handleMenuClick = ({ key }: { key: string }) => {
    setOpen(false);
    if (key === 'view') {
      openDetail(record);
    } else if (key === 'sync_sap') {
      message.success(i18n.t('sp_sync_sent', { id: record.maHH }));
    } else if (key === 'copy_row') {
      navigator.clipboard.writeText(JSON.stringify(record, null, 2));
      message.success(i18n.t('sp_row_copied', { id: record.maHH }));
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
          setItems(prev => prev.filter(p => p.key !== record.key));
          setTotalCount(prev => Math.max(0, prev - 1));
          message.success(i18n.t('sp_deleted', { id: record.maHH }));
        }
      });
    }
  };

  if (!open) {
    return (
      <Button
        type="text"
        shape="circle"
        icon={<MoreOutlined className="text-slate-600" />}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
      />
    );
  }

  const menuItems: MenuProps['items'] = [
    productsUiAccess[SALES_PRODUCTS_DETAIL] && { key: 'view', label: getFunctionTitleByCode(SALES_PRODUCTS_DETAIL, i18n.t('otm_menu_view'), i18n.language), icon: <EyeOutlined className="text-blue-600" /> },
    productsUiAccess[SALES_PRODUCTS_SYNC_SAP] && { key: 'sync_sap', label: getFunctionTitleByCode(SALES_PRODUCTS_SYNC_SAP, i18n.t('otm_menu_sync_sap'), i18n.language), icon: <SyncOutlined className="text-emerald-600" /> },
    productsUiAccess[SALES_PRODUCTS_TABLE_COPY] && { key: 'copy_row', label: getFunctionTitleByCode(SALES_PRODUCTS_TABLE_COPY, i18n.t('otm_menu_copy'), i18n.language), icon: <CopyOutlined className="text-emerald-600" /> },
    productsUiAccess[SALES_PRODUCTS_TABLE_EXPORT] && { key: 'export_excel', label: getFunctionTitleByCode(SALES_PRODUCTS_TABLE_EXPORT, i18n.t('sp_menu_export'), i18n.language), icon: <FileExcelOutlined className="text-emerald-700" /> },
    { type: 'divider' },
    productsUiAccess[SALES_PRODUCTS_DELETE] && { key: 'delete', label: getFunctionTitleByCode(SALES_PRODUCTS_DELETE, i18n.t('delete'), i18n.language), icon: <DeleteOutlined />, danger: true },
  ].filter(Boolean) as MenuProps['items'];

  return (
    <Dropdown
      open={open}
      onOpenChange={setOpen}
      menu={{ items: menuItems, onClick: handleMenuClick }}
      trigger={['click']}
      placement="bottomRight"
      getPopupContainer={() => document.body}
      classNames={{ root: "smart-table-action-dropdown" }}
      styles={{ root: { zIndex: 1200, maxHeight: 'min(280px, calc(100vh - 24px))', overflowY: 'auto' } }}
    >
      <Button type="text" shape="circle" icon={<MoreOutlined className="text-slate-600" />} />
    </Dropdown>
  );
});

export const useProductColumns = ({
  productsUiAccess, openDetail, handleExportRowCsv,
  setItems, setTotalCount, modal, i18n
}: UseProductColumnsProps) => {
  return [
    {
      title: i18n.t('sp_col_site'),
      dataIndex: 'maKho',
      key: 'site',
      width: 150,
      align: 'center' as const,
      searchable: true,
      searchFields: ['maSite'],
      render: (text: string, record: StockItemDto) => (
        <span className="font-mono font-bold text-xs text-slate-800 whitespace-nowrap">{text || '—'}/{record.maSite || '—'}</span>
      )
    },
    {
      title: i18n.t('sp_col_product'),
      dataIndex: 'maHH',
      key: 'maHH',
      fixed: 'left' as const,
      width: 190,
      align: 'center' as const,
      searchable: true,
      searchFields: ['maBC', 'tenHH'],
      render: (text: string, record: StockItemDto) => (
        <div className="space-y-1 py-0.5">
          <div className="flex items-center justify-center gap-1">
            <a
              onClick={(e) => { e.preventDefault(); openDetail(record); }}
              className="font-mono font-bold text-blue-600 hover:text-blue-800 hover:underline cursor-pointer block truncate"
            >
              {text}
            </a>
            {productsUiAccess[SALES_PRODUCTS_TABLE_COPY] && (
              <CopyOutlined
                title={i18n.t('sp_copy_sku_tip')}
                className="cursor-pointer text-slate-400 hover:text-blue-600 text-[10px] shrink-0"
                onClick={(e) => {
                  e.stopPropagation();
                  navigator.clipboard.writeText(record.maHH);
                  message.success(i18n.t('sp_copied_sku', { code: record.maHH }));
                }}
              />
            )}
          </div>
          <div className="flex items-center justify-center gap-1 text-[11px] font-mono text-slate-500">
            <QrcodeOutlined className="text-slate-400" />
            <span className="truncate">{record.maBC}</span>
            {productsUiAccess[SALES_PRODUCTS_TABLE_COPY] && (
              <CopyOutlined
                title={i18n.t('sp_copy_bc_tip')}
                className="cursor-pointer text-slate-400 hover:text-blue-600 text-[10px]"
                onClick={(e) => {
                  e.stopPropagation();
                  navigator.clipboard.writeText(record.maBC);
                  message.success(i18n.t('sp_copied_bc', { code: record.maBC }));
                }}
              />
            )}
          </div>
        </div>
      )
    },
    {
      title: i18n.t('sp_col_name'),
      dataIndex: 'tenHH',
      key: 'tenHH',
      width: 250,
      align: 'center' as const,
      searchable: true,
      searchFields: ['tenNhom', 'maNhom'],
      render: (text: string, record: StockItemDto) => (
        <div className="overflow-hidden py-1 text-center">
          <div className="font-semibold text-xs text-slate-800 truncate" title={text}>{text}</div>
          <div className="text-[11px] text-slate-500 truncate mt-0.5">
            {record.tenNhom || record.maNhom} • {i18n.t('sp_uom_short')} <strong className="text-slate-700">{record.tenDVT || record.dvt}</strong>
          </div>
        </div>
      )
    },
    {
      title: i18n.t('sp_col_sys'),
      dataIndex: 'luongHeThong',
      key: 'luongHeThong',
      width: 130,
      align: 'center' as const,
      sorter: (a: StockItemDto, b: StockItemDto) => a.luongHeThong - b.luongHeThong,
      render: (val: number, record: StockItemDto) => (
        <div className="space-y-1 text-center">
          <div className="font-mono font-bold text-xs text-slate-800">{fmtQty(val)} {record.tenDVT}</div>
          {(val ?? 0) < 2 && (
            <span className="inline-block px-1.5 py-0.2 rounded text-[10px] bg-amber-50 text-amber-700 border border-amber-200 font-medium leading-none">
              {i18n.t('sp_low_stock')}
            </span>
          )}
        </div>
      )
    },
    {
      title: i18n.t('sp_col_sap'),
      dataIndex: 'luongSap',
      key: 'luongSap',
      width: 110,
      align: 'center' as const,
      sorter: (a: StockItemDto, b: StockItemDto) => (a.luongSap ?? 0) - (b.luongSap ?? 0),
      render: (val: number | null, record: StockItemDto) => (
        <span className="font-mono font-bold text-xs text-violet-700">{`${fmtQty(val ?? 0)} ${record.tenDVT}`}</span>
      )
    },
    {
      title: i18n.t('sp_col_price'),
      dataIndex: 'donGia',
      key: 'donGia',
      width: 130,
      align: 'center' as const,
      sorter: (a: StockItemDto, b: StockItemDto) => a.donGia - b.donGia,
      render: (val: number) => (
        <span className="font-bold text-blue-600 text-xs font-mono">{fmtMoney(val)}</span>
      )
    },
    {
      title: i18n.t('actions'),
      key: 'actions',
      width: 90,
      align: 'center' as const,
      fixed: 'right' as const,
      render: (_: any, record: StockItemDto) => (
        <ProductActionCell
          record={record}
          productsUiAccess={productsUiAccess}
          openDetail={openDetail}
          handleExportRowCsv={handleExportRowCsv}
          setItems={setItems}
          setTotalCount={setTotalCount}
          modal={modal}
          i18n={i18n}
        />
      )
    }
  ];
};
