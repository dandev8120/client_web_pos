import { copyToClipboard } from '../../utils/clipboard';
import React, { useState } from 'react';
import { Dropdown, MenuProps, Button, App } from 'antd';
import {
  EyeOutlined, DeleteOutlined, DownloadOutlined, MoreOutlined,
  CopyOutlined, SyncOutlined, ReloadOutlined,
  CheckCircleOutlined, FileExcelOutlined, PrinterOutlined, QrcodeOutlined
} from '@ant-design/icons';
import { DataType } from './orderTypes';
import { StatusIndicator } from './StatusIndicator';
import { formatOrderRowToText, parseDiscountCodesToLines, parsePaymentDetails } from './orderHelpers';
import { message } from '../../services/toastMessage';
import { orderService } from '../../services/orderService';
import { openVatPortal } from '../../services/vatPortalService';
import { getFunctionTitleByCode } from '../../utils/accessControlPresets';
import {
  SALES_ORDERS_TABLE_VIEW, SALES_ORDERS_TABLE_DELETE, SALES_ORDERS_TABLE_EXPORT,
  SALES_ORDERS_TABLE_PRINT, SALES_ORDERS_TABLE_SYNC_SAP, SALES_ORDERS_TABLE_SYNC_BILL,
  SALES_ORDERS_TABLE_COPY, SALES_ORDERS_TABLE_DOWNLOAD_VAT, SALES_ORDERS_TABLE_EXPORT_VAT,
  SALES_ORDERS_TABLE_COL1, SALES_ORDERS_TABLE_COL2, SALES_ORDERS_TABLE_COL3,
  SALES_ORDERS_TABLE_COL4, SALES_ORDERS_TABLE_COL5, SALES_ORDERS_TABLE_COL6,
  SALES_ORDERS_TABLE_COL7, SALES_ORDERS_TABLE_COL8, SALES_ORDERS_TABLE_COL9,
  SALES_ORDERS_TABLE_COL10,
} from '../../constants/accessControl';

export interface UseOrderColumnsProps {
  page: number;
  pageSize: number;
  ordersUiAccess: Record<string, boolean>;
  canPrintInvoice: boolean;
  canCancelOrder: boolean;
  downloadingVatKey: string | null;
  setDownloadingVatKey: (key: string | null) => void;
  setPrintOrder: (order: DataType | null) => void;
  setIsPrintModalOpen: (open: boolean) => void;
  setDataSource: React.Dispatch<React.SetStateAction<DataType[]>>;
  handleOpenDetail: (record: DataType) => void;
  modal: ReturnType<typeof App.useApp>['modal'];
  i18n: any;
  onPreviewVat?: (record: DataType) => void;
}

interface OrderActionCellProps {
  record: DataType;
  ordersUiAccess: Record<string, boolean>;
  canPrintInvoice: boolean;
  canCancelOrder: boolean;
  downloadingVatKey: string | null;
  setDownloadingVatKey: (key: string | null) => void;
  setPrintOrder: (order: DataType | null) => void;
  setIsPrintModalOpen: (open: boolean) => void;
  setDataSource: React.Dispatch<React.SetStateAction<DataType[]>>;
  handleOpenDetail: (record: DataType) => void;
  modal: ReturnType<typeof App.useApp>['modal'];
  i18n: any;
}

const OrderActionCell: React.FC<OrderActionCellProps> = React.memo(({
  record,
  ordersUiAccess,
  canPrintInvoice,
  canCancelOrder,
  downloadingVatKey,
  setDownloadingVatKey,
  setPrintOrder,
  setIsPrintModalOpen,
  setDataSource,
  handleOpenDetail,
  modal,
  i18n,
}) => {
  const [open, setOpen] = useState(false);

  const handleMenuClick = ({ key }: { key: string }) => {
    setOpen(false);
    const rowActionRequiredAccess: Record<string, string> = {
      view: SALES_ORDERS_TABLE_VIEW,
      print: SALES_ORDERS_TABLE_PRINT,
      download_vat: SALES_ORDERS_TABLE_DOWNLOAD_VAT,
      copy_row: SALES_ORDERS_TABLE_COPY,
      sync_sap: SALES_ORDERS_TABLE_SYNC_SAP,
      sync_bill: SALES_ORDERS_TABLE_SYNC_BILL,
      allow_vat: SALES_ORDERS_TABLE_EXPORT_VAT,
      export_excel: SALES_ORDERS_TABLE_EXPORT,
    };
    const requiredCode = rowActionRequiredAccess[key];
    if (requiredCode && !ordersUiAccess[requiredCode] && requiredCode !== SALES_ORDERS_TABLE_EXPORT) {
      message.error(i18n.t('otm_no_perm'));
      return;
    }
    if (key === 'view') {
      handleOpenDetail(record);
    } else if (key === 'print') {
      if (!canPrintInvoice) {
        message.error(i18n.t('otm_no_print_perm'));
        return;
      }
      setPrintOrder(record);
      setIsPrintModalOpen(true);
    } else if (key === 'download_vat') {
      if (record.invoiceNo === 'Chưa xuất') {
        message.warning(i18n.t('otm_no_vat_invoice'));
        return;
      }
      setDownloadingVatKey(record.key);
      orderService.downLoadVAT(
        String(record.storeId),
        String(record.id)
      )
      .then(({ blob, fileName }) => {
        const url = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', fileName);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.URL.revokeObjectURL(url);
        message.success(i18n.t('otm_vat_downloaded', { id: record.id }));
      })
      .catch((err: any) => {
        message.error(i18n.t('otm_vat_download_fail', { msg: err.message || i18n.t('otm_unknown_error') }));
      })
      .finally(() => {
        setDownloadingVatKey(null);
      });
    } else if (key === 'copy_row') {
      const rowText = formatOrderRowToText(record, i18n?.language);
      void copyToClipboard(rowText, i18n.t('otm_row_copied', { id: record.id }));
    } else if (key === 'delete') {
      if (!canCancelOrder) {
        message.error(i18n.t('otm_no_delete_perm'));
        return;
      }
      modal.confirm({
        title: i18n.t('otm_delete_title', { id: record.id }),
        content: i18n.t('otm_delete_content'),
        okText: i18n.t('delete'),
        okType: 'danger',
        cancelText: i18n.t('cancel'),
        onOk() {
          setDataSource(prev => prev.filter(item => item.key !== record.key));
          message.success(i18n.t('otm_deleted', { id: record.id }));
        }
      });
    } else if (key === 'sync_sap') {
      setDataSource(prev => prev.map(item => item.key === record.key ? { ...item, sapStatus: 1 } : item));
      message.success(i18n.t('otm_sap_synced', { id: record.id }));
    } else if (key === 'sync_bill') {
      message.loading(i18n.t('otm_bill_syncing', { id: record.id }), 1);
      setTimeout(() => {
        message.success(i18n.t('otm_bill_synced', { id: record.id }));
      }, 800);
    } else if (key === 'allow_vat') {
      void openVatPortal(record, i18n?.language);
    } else if (key === 'export_excel') {
      const csvData = [
        [i18n.t('otc_store'), i18n.t('otc_receipt'), i18n.t('otc_invoice_no'), i18n.t('otc_csv_qr'), i18n.t('otc_customer'), i18n.t('otc_csv_custcode'), i18n.t('otc_csv_phone'), i18n.t('otc_employee'), i18n.t('otc_qty'), i18n.t('otc_discount'), i18n.t('otc_promo'), i18n.t('otc_total'), i18n.t('otc_shift'), i18n.t('otc_case'), i18n.t('otc_csv_time'), i18n.t('otc_sap'), i18n.t('otc_order_status')],
        [
          record.storeId,
          record.id,
          record.invoiceNo,
          record.qrDetails?.join('; ') || record.qrTransactionId || '',
          record.customer,
          record.customerCode || '',
          record.phone || '',
          record.employee,
          record.quantity,
          record.lineDiscount || 0,
          record.discount,
          record.total,
          record.shiftName || '',
          record.caseCode || '',
          record.time,
          record.sapStatus === 1 || record.sapStatus === '1' ? i18n.t('otc_synced') : i18n.t('otc_pending'),
          record.status || i18n.t('otc_completed')
        ]
      ];
      const csvContent = "data:text/csv;charset=utf-8,\uFEFF" + csvData.map(e => e.map(val => `"${val}"`).join(",")).join("\n");
      const encodedUri = encodeURI(csvContent);
      const link = document.createElement("a");
      link.setAttribute("href", encodedUri);
      link.setAttribute("download", `Order_Detail_${record.id}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      message.success(i18n.t('otm_csv_exported', { id: record.id }));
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

  const items: MenuProps['items'] = [
    ordersUiAccess[SALES_ORDERS_TABLE_VIEW] && { key: 'view', label: getFunctionTitleByCode(SALES_ORDERS_TABLE_VIEW, i18n.t('otm_menu_view'), i18n.language), icon: <EyeOutlined className="text-blue-600" /> },
    ordersUiAccess[SALES_ORDERS_TABLE_PRINT] && { key: 'print', label: getFunctionTitleByCode(SALES_ORDERS_TABLE_PRINT, i18n.t('otm_menu_print'), i18n.language), icon: <PrinterOutlined className="text-slate-600" /> },
    ordersUiAccess[SALES_ORDERS_TABLE_DOWNLOAD_VAT] && { key: 'download_vat', label: getFunctionTitleByCode(SALES_ORDERS_TABLE_DOWNLOAD_VAT, i18n.t('otm_menu_download_vat'), i18n.language), icon: <DownloadOutlined className="text-indigo-600" />, disabled: downloadingVatKey === record.key },
    ordersUiAccess[SALES_ORDERS_TABLE_COPY] && { key: 'copy_row', label: getFunctionTitleByCode(SALES_ORDERS_TABLE_COPY, i18n.t('otm_menu_copy'), i18n.language), icon: <CopyOutlined className="text-emerald-600" /> },
    { type: 'divider' },
    ordersUiAccess[SALES_ORDERS_TABLE_SYNC_SAP] && { key: 'sync_sap', label: getFunctionTitleByCode(SALES_ORDERS_TABLE_SYNC_SAP, i18n.t('otm_menu_sync_sap'), i18n.language), icon: <SyncOutlined className="text-emerald-600" /> },
    ordersUiAccess[SALES_ORDERS_TABLE_SYNC_BILL] && { key: 'sync_bill', label: getFunctionTitleByCode(SALES_ORDERS_TABLE_SYNC_BILL, i18n.t('otm_menu_sync_bill'), i18n.language), icon: <ReloadOutlined className="text-cyan-600" /> },
    ordersUiAccess[SALES_ORDERS_TABLE_EXPORT_VAT] && { key: 'allow_vat', label: getFunctionTitleByCode(SALES_ORDERS_TABLE_EXPORT_VAT, i18n.t('otm_menu_vat'), i18n.language), icon: <CheckCircleOutlined className="text-blue-600" /> },
    ordersUiAccess[SALES_ORDERS_TABLE_EXPORT] && { key: 'export_excel', label: getFunctionTitleByCode(SALES_ORDERS_TABLE_EXPORT, i18n.t('otm_menu_export'), i18n.language), icon: <FileExcelOutlined className="text-emerald-700" /> },
    { type: 'divider' },
    ordersUiAccess[SALES_ORDERS_TABLE_DELETE] && { key: 'delete', label: getFunctionTitleByCode(SALES_ORDERS_TABLE_DELETE, i18n.t('delete'), i18n.language), icon: <DeleteOutlined />, danger: true },
  ].filter(Boolean) as MenuProps['items'];

  return (
    <Dropdown
      open={open}
      onOpenChange={setOpen}
      menu={{ items, onClick: handleMenuClick }}
      trigger={['click']}
      placement="bottomRight"
      getPopupContainer={() => document.body}
      classNames={{ root: "smart-table-action-dropdown" }}
      styles={{
        root: {
          zIndex: 1200,
          maxHeight: 'min(280px, calc(100vh - 24px))',
          overflowY: 'auto',
        }
      }}
    >
      <Button type="text" shape="circle" icon={<MoreOutlined className="text-slate-600" />} />
    </Dropdown>
  );
});

export const useOrderColumns = ({
  page, pageSize, ordersUiAccess, canPrintInvoice, canCancelOrder,
  downloadingVatKey, setDownloadingVatKey, setPrintOrder, setIsPrintModalOpen,
  setDataSource, handleOpenDetail, modal, i18n, onPreviewVat
}: UseOrderColumnsProps) => {
  return [
    {
      title: 'STT',
      key: 'stt',
      width: 60,
      fixed: 'left' as const,
      align: 'center' as const,
      resizable: false,
      render: (_: any, __: any, index: number) => (
        <span className="text-xs font-mono font-medium text-slate-500">
          {(page - 1) * pageSize + index + 1}
        </span>
      ),
    },
    {
      title: i18n.t('otc_store'),
      dataIndex: 'storeId',
      key: 'storeId',
      searchText: (record: DataType) => record.storeId,
      width: 130,
      fixed: 'left' as const,
      align: 'center' as const,
      searchable: true,
      resizable: false,
      render: (text: string) => (
        <span className="inline-block font-mono text-xs px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
          {text}
        </span>
      )
    },
    {
      title: i18n.t('otc_receipt'),
      dataIndex: 'id',
      key: 'id',
      searchText: (record: DataType) => record.id,
      width: 190,
      fixed: 'left' as const,
      align: 'center' as const,
      searchable: true,
      resizable: false,
      render: (text: string, record: DataType) => (
        <a 
          onClick={(e) => {
            e.preventDefault();
            handleOpenDetail(record);
          }}
          className="font-mono font-bold text-blue-600 hover:text-blue-800 hover:underline cursor-pointer inline-block whitespace-nowrap"
          title={text}
        >
          {text}
        </a>
      ),
    },
    {
      title: getFunctionTitleByCode(SALES_ORDERS_TABLE_COL1, i18n.t('otc_invoice_no'), i18n.language),
      dataIndex: 'invoiceNo',
      key: 'invoiceNo',
      align: 'center' as const,
      searchable: true,
      searchFields: ['invoiceNo', 'statusVAT'],
      searchText: (record: DataType) => [
        record.invoiceNo && record.invoiceNo !== 'Chưa xuất' ? record.invoiceNo : i18n.t('otc_not_issued'),
        record.statusVAT == null ? [] : ['VAT: ', record.statusVAT ? 'True' : 'False'],
      ],
      resizable: true,
      render: (text: string, record: DataType) => {
        const hasInvoice = text && text !== 'Chưa xuất';
        return (
          <div className="flex flex-col items-center gap-1">
            {!hasInvoice ? (
              <span className="text-amber-600 font-medium text-xs bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200 inline-block">{i18n.t('otc_not_issued')}</span>
            ) : (
              <span
                role="button"
                tabIndex={0}
                onClick={(e) => {
                  e.stopPropagation();
                  onPreviewVat?.(record);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.stopPropagation();
                    onPreviewVat?.(record);
                  }
                }}
                className="text-xs font-mono bg-blue-50 text-blue-700 hover:bg-blue-100 hover:text-blue-900 px-1.5 py-0.5 rounded border border-blue-200 inline-block whitespace-nowrap cursor-pointer transition-colors shadow-xs"
                title={`${text} - Xem trước VAT PDF`}
              >
                {text}
              </span>
            )}
            {record.statusVAT !== undefined && record.statusVAT !== null && (
              <span className={`text-[10px] px-1.5 py-0.5 rounded-sm font-medium ${record.statusVAT ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'}`}>
                VAT: {record.statusVAT ? 'True' : 'False'}
              </span>
            )}
          </div>
        );
      }
    },
    {
      title: getFunctionTitleByCode(SALES_ORDERS_TABLE_COL2, i18n.t('otc_qr_txn'), i18n.language),
      dataIndex: 'qrDetails',
      key: 'qrDetails',
      align: 'center' as const,
      searchFields: ['paymentMethod', 'bankCode', 'transactionCode', 'transactionStatus'],
      resizable: true,
      render: (_: any, record: DataType) => {
        const payment = parsePaymentDetails(record);

        if (!payment.hasInfo) {
          return <span className="text-slate-400 text-xs font-mono">N/A</span>;
        }

        const { paymentMethod, bankCode, transactionCode, transactionStatus, rawList } = payment;

        return (
          <div className="space-y-1 py-0.5 text-[11px] font-mono flex flex-col items-center">
            {(paymentMethod || bankCode) && (
              <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                <QrcodeOutlined className="text-sky-600 shrink-0 text-xs" />
                <span className="whitespace-normal break-words">
                  {paymentMethod}
                  {bankCode ? <span className="text-slate-400 font-normal"> / {bankCode}</span> : ''}
                </span>
              </div>
            )}
            {transactionCode && (
              <div className="flex items-center justify-between gap-1.5 bg-sky-50 border border-sky-200/80 px-2 py-0.5 rounded text-sky-950 w-full">
                <span className="text-[10px] text-sky-700 font-sans font-medium shrink-0">{i18n.t('otc_txn_code')}</span>
                <span className="font-bold text-sky-900 break-all flex-1 font-mono select-all text-center">{transactionCode}</span>
                <CopyOutlined
                  title={i18n.t('otc_copy_txn')}
                  className="cursor-pointer text-sky-500 hover:text-sky-700 text-[10px] shrink-0"
                  onClick={(e) => {
                    e.stopPropagation();
                    void copyToClipboard(transactionCode, i18n.t('otm_qr_copied', { code: transactionCode }));
                  }}
                />
              </div>
            )}
            {transactionStatus && (
              <div>
                <span
                  className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded ${
                    transactionStatus === 'SUCCESS' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
                    transactionStatus === 'CANCELED' || transactionStatus === 'CANCELLED' || transactionStatus === 'FAILED' ? 'bg-rose-50 text-rose-700 border border-rose-200' : 'bg-amber-50 text-amber-700 border border-amber-200'
                  }`}
                >
                  {transactionStatus}
                </span>
              </div>
            )}
            {rawList.map((item, idx) => (
              <div key={idx} className="flex items-center gap-1 text-[11px] text-slate-600 whitespace-normal break-words" title={item}>
                <span className="w-1 h-1 rounded-full bg-slate-400 shrink-0"></span>
                <span className="break-words">{item}</span>
              </div>
            ))}
          </div>
        );
      }
    },
    {
      title: getFunctionTitleByCode(SALES_ORDERS_TABLE_COL3, i18n.t('otc_customer'), i18n.language),
      dataIndex: 'customer',
      key: 'customer',
      align: 'center' as const,
      searchable: true,
      searchFields: ['customerCode', 'phone'],
      searchText: (record: DataType) => [record.customer, record.customerCode, record.phone || i18n.t('otc_no_phone')],
      resizable: true,
      render: (text: string, record: DataType) => (
        <div className="space-y-1 py-0.5 text-center flex flex-col items-center">
          <div className="text-xs font-semibold text-slate-800" title={text}>
            {text}
          </div>
          <div>
            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded border border-blue-200 bg-blue-50 text-blue-700">
              {record.customerCode}
            </span>
          </div>
          <div className="text-[11px] text-slate-500 font-mono">
            {record.phone ? record.phone : i18n.t('otc_no_phone')}
          </div>
        </div>
      ),
    },
    {
      title: getFunctionTitleByCode(SALES_ORDERS_TABLE_COL4, i18n.t('otc_employee'), i18n.language),
      dataIndex: 'employee',
      key: 'employee',
      align: 'center' as const,
      resizable: true,
      render: (text: string, record: DataType) => (
        <div className="space-y-1 py-0.5 text-center flex flex-col items-center">
          <div className="text-xs font-medium text-slate-800" title={text}>
            {text}
          </div>
          <div>
            <span className="text-[10px] px-1.5 py-0.5 rounded text-slate-600 bg-slate-100 border border-slate-200 font-mono">
              {record.employeeCode}
            </span>
          </div>
        </div>
      )
    },
    {
      title: getFunctionTitleByCode(SALES_ORDERS_TABLE_COL5, i18n.t('otc_qty'), i18n.language),
      dataIndex: 'quantity',
      key: 'quantity',
      align: 'center' as const,
      resizable: true,
      render: (value: number) => <span className="font-semibold text-xs text-slate-700 bg-slate-100 px-2 py-0.5 rounded-full">{value}</span>
    },
    {
      title: getFunctionTitleByCode(SALES_ORDERS_TABLE_COL6, i18n.t('otc_discount'), i18n.language),
      dataIndex: 'totalDiscount',
      key: 'totalDiscount',
      align: 'center' as const,
      resizable: true,
      render: (value: number, record: DataType) => {
        const val = record.totalDiscount !== undefined && record.totalDiscount !== null
          ? record.totalDiscount
          : (record.lineDiscount ?? record.discount ?? 0);
        return (
          <span className="text-slate-700 text-xs font-medium font-mono">
            {val ? `${val.toLocaleString('vi-VN')} ₫` : '0 ₫'}
          </span>
        );
      }
    },
    {
      title: getFunctionTitleByCode(SALES_ORDERS_TABLE_COL7, i18n.t('otc_promo'), i18n.language),
      dataIndex: 'promotionNote',
      key: 'promotionNote',
      align: 'center' as const,
      resizable: true,
      render: (value: string, record: DataType) => {
        let rawStr = record.promotionNote || '';
        if (!rawStr || rawStr === 'Không') {
          if (record.promotion && record.promotion !== 'Không') {
            rawStr = record.promotion;
          } else if (record.discountsList && record.discountsList.length > 0) {
            rawStr = record.discountsList.join(',');
          }
        }

        if (!rawStr || rawStr === 'Không') {
          return <span className="text-slate-400 text-xs font-mono">{i18n.t('otc_no_promo')}</span>;
        }

        const lines = parseDiscountCodesToLines(rawStr);

        return (
          <div className="flex items-start justify-between gap-1.5 bg-rose-50/80 border border-rose-200/80 text-rose-950 px-2.5 py-1.5 rounded-md group hover:bg-rose-100/80 transition-colors max-w-full mx-auto">
            <div className="font-mono text-[11px] leading-snug space-y-0.5 break-all text-left">
              {lines.map((line, idx) => (
                <div key={idx} className="hover:text-rose-600 transition-colors select-text">
                  {line}
                </div>
              ))}
            </div>
            <CopyOutlined 
              title={i18n.t('otc_copy_promo')}
              className="cursor-pointer text-rose-400 hover:text-rose-700 shrink-0 text-xs mt-0.5" 
              onClick={(e) => {
                e.stopPropagation();
                void copyToClipboard(rawStr, i18n.t('otm_promo_copied', { codes: rawStr }));
              }} 
            />
          </div>
        );
      }
    },
    {
      title: getFunctionTitleByCode(SALES_ORDERS_TABLE_COL8, i18n.t('otc_total'), i18n.language),
      dataIndex: 'total',
      key: 'total',
      align: 'center' as const,
      resizable: true,
      sorter: (a: DataType, b: DataType) => a.total - b.total,
      render: (value: number) => (
        <span className="font-bold text-blue-600 text-xs font-mono">
          {value.toLocaleString('vi-VN')} ₫
        </span>
      ),
    },
    {
      title: getFunctionTitleByCode(SALES_ORDERS_TABLE_COL9, i18n.t('otc_shift'), i18n.language),
      dataIndex: 'shiftName',
      key: 'shiftName',
      align: 'center' as const,
      resizable: true,
      render: (text: string) => (
        <span className="inline-block text-[11px] px-2 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200 font-medium">
          {text || i18n.t('otc_default_shift')}
        </span>
      )
    },
    {
      title: getFunctionTitleByCode(SALES_ORDERS_TABLE_COL10, i18n.t('otc_case'), i18n.language),
      dataIndex: 'caseCode',
      key: 'caseCode',
      align: 'center' as const,
      resizable: true,
      render: (text: string) => <code className="text-xs font-mono text-slate-600 bg-slate-50 px-1 py-0.5 rounded border border-slate-200">{text || 'N/A'}</code>
    },
    {
      title: i18n.t('otc_time'),
      dataIndex: 'time',
      key: 'time',
      align: 'center' as const,
      resizable: true,
      render: (text: string) => <span className="text-xs text-slate-500 font-mono">{text}</span>
    },
    {
      title: i18n.t('otc_sap'),
      dataIndex: 'sapStatus',
      key: 'sapStatus',
      align: 'center' as const,
      resizable: true,
      render: (status: any) => (
        <StatusIndicator status={status} type="sap" />
      )
    },
    {
      title: i18n.t('otc_order_status'),
      dataIndex: 'status',
      key: 'status',
      align: 'center' as const,
      resizable: true,
      render: (status: any) => (
        <StatusIndicator status={status} type="order" />
      )
    },
    ...(ordersUiAccess[SALES_ORDERS_TABLE_VIEW] ? [{
      title: i18n.t('actions'),
      key: 'action',
      fixed: 'right' as const,
      align: 'center' as const,
      width: 90,
      render: (_: any, record: DataType) => (
        <OrderActionCell
          record={record}
          ordersUiAccess={ordersUiAccess}
          canPrintInvoice={canPrintInvoice}
          canCancelOrder={canCancelOrder}
          downloadingVatKey={downloadingVatKey}
          setDownloadingVatKey={setDownloadingVatKey}
          setPrintOrder={setPrintOrder}
          setIsPrintModalOpen={setIsPrintModalOpen}
          setDataSource={setDataSource}
          handleOpenDetail={handleOpenDetail}
          modal={modal}
          i18n={i18n}
        />
      ),
    }] : []),
  ];
};
