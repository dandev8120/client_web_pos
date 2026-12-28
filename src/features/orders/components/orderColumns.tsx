import { downloadBlob } from '@/utils/fileDownload';
import { keyedEntries } from '@/utils/text';
import { PAGE_TOUR_TARGETS } from '@/constants/pageTours';
import {
  CheckCircleOutlined,
  CopyOutlined,
  DeleteOutlined,
  DownloadOutlined,
  EyeOutlined,
  FileExcelOutlined,
  MoreOutlined,
  PrinterOutlined,
  QrcodeOutlined,
  ReloadOutlined,
  SyncOutlined,
} from '@ant-design/icons';
import { App, Button, Dropdown, Flex, MenuProps, Tag, Tooltip, Typography } from 'antd';
import React, { useRef, useState, useTransition } from 'react';
import type { i18n as I18n } from 'i18next';
import type { SmartTableColumn } from '@/components/tables/SmartTable';
import { useTranslation } from 'react-i18next';
import {
  SALES_ORDERS_TABLE_COLUMN_INVOICE,
  SALES_ORDERS_TABLE_COLUMN_CASE,
  SALES_ORDERS_TABLE_COLUMN_CUSTOMER,
  SALES_ORDERS_TABLE_COLUMN_EMPLOYEE,
  SALES_ORDERS_TABLE_COLUMN_QUANTITY,
  SALES_ORDERS_TABLE_COLUMN_DISCOUNT,
  SALES_ORDERS_TABLE_COLUMN_PROMOTION,
  SALES_ORDERS_TABLE_COLUMN_NET_AMOUNT,
  SALES_ORDERS_TABLE_COPY,
  SALES_ORDERS_TABLE_DELETE,
  SALES_ORDERS_TABLE_VAT_DOWNLOAD,
  SALES_ORDERS_TABLE_EXPORT,
  SALES_ORDERS_TABLE_VAT_PORTAL_OPEN,
  SALES_ORDERS_TABLE_PRINT,
  SALES_ORDERS_TABLE_RECEIPT_SYNC,
  SALES_ORDERS_TABLE_SAP_SYNC,
  SALES_ORDERS_TABLE_VIEW,
} from '@/constants/functionCodes';
import { orderService } from '@/services/orderService';
import { message } from '@/components/feedback/toastMessage';
import { openVatPortal } from '@/services/vatPortalService';
import { getFunctionTitleByCode } from '@/utils/accessControlSelectors';
import { copyToClipboard } from '@/utils/clipboard';
import { formatOrderRowToText, parseDiscountCodesToLines, parsePaymentDetails } from '@/utils/orderMapping';
import { OrderSummaryRow } from '@/types/orderModels';
import { StatusIndicator, statusKey } from './StatusIndicator';

const { Text } = Typography;

function OrderCell({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <Flex vertical justify="center" align="center" gap={4} style={{ minWidth: 0, width: '100%', minHeight: 80 }}>
      {children}
    </Flex>
  );
}

const clippedText: React.CSSProperties = {
  minWidth: 0,
  maxWidth: '100%',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
};

function ReceiptLink({
  record,
  onOpen,
}: Readonly<{ record: OrderSummaryRow; onOpen: (record: OrderSummaryRow) => void }>) {
  const [opening, startOpening] = useTransition();
  const value = `${record.storeId}/${record.id}`;
  return (
    <Button
      data-tour={PAGE_TOUR_TARGETS.detail}
      type="link"
      size="small"
      loading={opening}
      disabled={opening}
      title={value}
      onClick={(event) => {
        event.preventDefault();
        startOpening(() => onOpen(record));
      }}
    >
      <Tag color="blue" variant="outlined">
        {value}
      </Tag>
    </Button>
  );
}

function transactionStatusColor(status: string) {
  if (status === 'SUCCESS') return 'success';
  if (['CANCELED', 'CANCELLED', 'FAILED'].includes(status)) return 'error';
  return status ? 'warning' : 'default';
}

function shiftColor(shift: string | null | undefined) {
  if (shift === 'CA SÁNG') return 'warning';
  if (['CA TỐI', 'CA CHIỀU'].includes(shift ?? '')) return 'geekblue';
  return 'default';
}

function QuickCopy({ value }: Readonly<{ value: string }>) {
  const { t } = useTranslation();
  const label = t('otc_copy_txn');
  return (
    <Tooltip title={label}>
      <Button
        type="text"
        size="small"
        shape="circle"
        icon={<CopyOutlined />}
        aria-label={`${label}: ${value}`}
        onClick={(event) => {
          event.stopPropagation();
          void copyToClipboard(value);
        }}
      />
    </Tooltip>
  );
}

export interface OrderColumnsOptions {
  onRefreshRow: (
    record: OrderSummaryRow,
    permission: typeof SALES_ORDERS_TABLE_RECEIPT_SYNC | typeof SALES_ORDERS_TABLE_SAP_SYNC,
  ) => Promise<void>;
  page: number;
  pageSize: number;
  ordersUiAccess: Record<string, boolean>;
  canPrintInvoice: boolean;
  canCancelOrder: boolean;
  downloadingVatKey: string | null;
  setDownloadingVatKey: (key: string | null) => void;
  setPrintOrder: (order: OrderSummaryRow | null) => void;
  setIsPrintModalOpen: (open: boolean) => void;
  handleOpenDetail: (record: OrderSummaryRow) => void;
  modal: ReturnType<typeof App.useApp>['modal'];
  i18n: I18n;
  onPreviewVat?: (record: OrderSummaryRow) => void;
}

interface OrderActionCellProps {
  onRefreshRow: OrderColumnsOptions['onRefreshRow'];
  record: OrderSummaryRow;
  ordersUiAccess: Record<string, boolean>;
  canPrintInvoice: boolean;
  canCancelOrder: boolean;
  downloadingVatKey: string | null;
  setDownloadingVatKey: (key: string | null) => void;
  setPrintOrder: (order: OrderSummaryRow | null) => void;
  setIsPrintModalOpen: (open: boolean) => void;
  handleOpenDetail: (record: OrderSummaryRow) => void;
  modal: ReturnType<typeof App.useApp>['modal'];
  i18n: I18n;
}

function buildOrderMenuItems({
  ordersUiAccess,
  downloadingVatKey,
  record,
  i18n,
}: Pick<OrderActionCellProps, 'ordersUiAccess' | 'downloadingVatKey' | 'record' | 'i18n'>): MenuProps['items'] {
  return [
    ordersUiAccess[SALES_ORDERS_TABLE_VIEW] && {
      key: 'view',
      label: getFunctionTitleByCode(SALES_ORDERS_TABLE_VIEW, i18n.t('otm_menu_view'), i18n.language),
      icon: <EyeOutlined />,
    },
    ordersUiAccess[SALES_ORDERS_TABLE_PRINT] && {
      key: 'print',
      label: getFunctionTitleByCode(SALES_ORDERS_TABLE_PRINT, i18n.t('otm_menu_print'), i18n.language),
      icon: <PrinterOutlined />,
    },
    ordersUiAccess[SALES_ORDERS_TABLE_VAT_DOWNLOAD] && {
      key: 'download_vat',
      label: getFunctionTitleByCode(SALES_ORDERS_TABLE_VAT_DOWNLOAD, i18n.t('otm_menu_download_vat'), i18n.language),
      icon: <DownloadOutlined />,
      disabled: downloadingVatKey === record.key,
    },
    ordersUiAccess[SALES_ORDERS_TABLE_COPY] && {
      key: 'copy_row',
      label: getFunctionTitleByCode(SALES_ORDERS_TABLE_COPY, i18n.t('otm_menu_copy'), i18n.language),
      icon: <CopyOutlined />,
    },
    {
      type: 'divider',
    },
    ordersUiAccess[SALES_ORDERS_TABLE_SAP_SYNC] && {
      key: 'sync_sap',
      label: getFunctionTitleByCode(SALES_ORDERS_TABLE_SAP_SYNC, i18n.t('otm_menu_sync_sap'), i18n.language),
      icon: <SyncOutlined />,
    },
    ordersUiAccess[SALES_ORDERS_TABLE_RECEIPT_SYNC] && {
      key: 'sync_bill',
      label: getFunctionTitleByCode(SALES_ORDERS_TABLE_RECEIPT_SYNC, i18n.t('otm_menu_sync_bill'), i18n.language),
      icon: <ReloadOutlined />,
    },
    ordersUiAccess[SALES_ORDERS_TABLE_VAT_PORTAL_OPEN] && {
      key: 'allow_vat',
      label: getFunctionTitleByCode(SALES_ORDERS_TABLE_VAT_PORTAL_OPEN, i18n.t('otm_menu_vat'), i18n.language),
      icon: <CheckCircleOutlined />,
    },
    ordersUiAccess[SALES_ORDERS_TABLE_EXPORT] && {
      key: 'export_excel',
      label: getFunctionTitleByCode(SALES_ORDERS_TABLE_EXPORT, i18n.t('otm_menu_export'), i18n.language),
      icon: <FileExcelOutlined />,
    },
    {
      type: 'divider',
    },
    ordersUiAccess[SALES_ORDERS_TABLE_DELETE] && {
      key: 'delete',
      label: getFunctionTitleByCode(SALES_ORDERS_TABLE_DELETE, i18n.t('delete'), i18n.language),
      icon: <DeleteOutlined />,
      danger: true,
    },
  ].filter(Boolean) as MenuProps['items'];
}

const OrderActionCell: React.FC<OrderActionCellProps> = React.memo(
  ({
    record,
    ordersUiAccess,
    canPrintInvoice,
    canCancelOrder,
    downloadingVatKey,
    setDownloadingVatKey,
    setPrintOrder,
    setIsPrintModalOpen,
    handleOpenDetail,
    modal,
    i18n,
    onRefreshRow,
  }) => {
    const [open, setOpen] = useState(false);
    const [syncing, setSyncing] = useState(false);
    const syncRunning = useRef(false);

    const handleMenuClick = ({ key }: { key: string }) => {
      setOpen(false);
      const rowActionRequiredAccess: Record<string, string> = {
        view: SALES_ORDERS_TABLE_VIEW,
        print: SALES_ORDERS_TABLE_PRINT,
        download_vat: SALES_ORDERS_TABLE_VAT_DOWNLOAD,
        copy_row: SALES_ORDERS_TABLE_COPY,
        sync_sap: SALES_ORDERS_TABLE_SAP_SYNC,
        sync_bill: SALES_ORDERS_TABLE_RECEIPT_SYNC,
        allow_vat: SALES_ORDERS_TABLE_VAT_PORTAL_OPEN,
        export_excel: SALES_ORDERS_TABLE_EXPORT,
      };
      const requiredCode = rowActionRequiredAccess[key];
      if (requiredCode && !ordersUiAccess[requiredCode] && requiredCode !== SALES_ORDERS_TABLE_EXPORT) {
        message.error(i18n.t('otm_no_perm'));
        return;
      }
      switch (key) {
        case 'view': {
          handleOpenDetail(record);
          break;
        }
        case 'print': {
          if (!canPrintInvoice) {
            message.error(i18n.t('otm_no_print_perm'));
            return;
          }
          setPrintOrder(record);
          setIsPrintModalOpen(true);
          break;
        }
        case 'download_vat': {
          if (record.invoiceNo === 'Chưa xuất') {
            message.warning(i18n.t('otm_no_vat_invoice'));
            return;
          }
          setDownloadingVatKey(record.key);
          orderService
            .downLoadVAT(String(record.storeId), String(record.id), record.invoiceNo)
            .then(({ blob, fileName }) => {
              downloadBlob(blob, fileName);
              message.success(i18n.t('otm_vat_downloaded', { id: record.id }));
            })
            .catch((err: Error) => {
              message.error(i18n.t('otm_vat_download_fail', { msg: err.message || i18n.t('otm_unknown_error') }));
            })
            .finally(() => {
              setDownloadingVatKey(null);
            });
          break;
        }
        case 'copy_row': {
          const rowText = formatOrderRowToText(record, i18n?.language);
          void copyToClipboard(rowText);
          break;
        }
        case 'delete': {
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
              message.success(i18n.t('otm_deleted', { id: record.id }));
            },
          });
          break;
        }
        case 'sync_sap':
        case 'sync_bill': {
          if (syncRunning.current) return;
          syncRunning.current = true;
          setSyncing(true);
          void onRefreshRow(
            record,
            key === 'sync_sap' ? SALES_ORDERS_TABLE_SAP_SYNC : SALES_ORDERS_TABLE_RECEIPT_SYNC,
          ).finally(() => {
            syncRunning.current = false;
            setSyncing(false);
          });
          break;
        }
        case 'allow_vat': {
          void openVatPortal(record, i18n?.language);
          break;
        }
        case 'export_excel': {
          const csvData = [
            [
              i18n.t('otc_store'),
              i18n.t('otc_receipt'),
              i18n.t('otc_invoice_no'),
              i18n.t('otc_csv_qr'),
              i18n.t('otc_customer'),
              i18n.t('otc_csv_custcode'),
              i18n.t('otc_csv_phone'),
              i18n.t('otc_employee'),
              i18n.t('otc_qty'),
              i18n.t('otc_discount'),
              i18n.t('otc_promo'),
              i18n.t('otc_total'),
              i18n.t('otc_shift'),
              i18n.t('otc_case'),
              i18n.t('otc_csv_time'),
              i18n.t('otc_sap'),
              i18n.t('otc_order_status'),
            ],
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
              record.status || i18n.t('otc_completed'),
            ],
          ];
          const csvContent =
            'data:text/csv;charset=utf-8,\uFEFF' + csvData.map((e) => e.map((val) => `"${val}"`).join(',')).join('\n');
          const encodedUri = encodeURI(csvContent);
          const link = document.createElement('a');
          link.setAttribute('href', encodedUri);
          link.setAttribute('download', `Order_Detail_${record.id}.csv`);
          document.body.appendChild(link);
          link.click();
          link.remove();
          message.success(i18n.t('otm_csv_exported', { id: record.id }));
          break;
        }
      }
    };

    if (!open) {
      return (
        <Button
          type="text"
          size="small"
          shape="circle"
          loading={syncing}
          disabled={syncing}
          icon={<MoreOutlined />}
          data-tour={PAGE_TOUR_TARGETS.actions}
          onClick={(e) => {
            e.stopPropagation();
            setOpen(true);
          }}
        />
      );
    }

    const items: MenuProps['items'] = buildOrderMenuItems({ ordersUiAccess, downloadingVatKey, record, i18n });

    return (
      <Dropdown
        open={open}
        onOpenChange={setOpen}
        menu={{ items, onClick: handleMenuClick }}
        trigger={['click']}
        placement="bottomRight"
        getPopupContainer={() => document.body}
        classNames={{ root: 'smart-table-action-dropdown' }}
        styles={{
          root: {
            zIndex: 1200,
            maxHeight: 'min(280px, calc(100vh - 24px))',
            overflowY: 'auto',
          },
        }}
      >
        <Button data-tour={PAGE_TOUR_TARGETS.actions} type="text" size="small" shape="circle" icon={<MoreOutlined />} />
      </Dropdown>
    );
  },
);

export const createOrderColumns = ({
  page,
  pageSize,
  ordersUiAccess,
  canPrintInvoice,
  canCancelOrder,
  downloadingVatKey,
  setDownloadingVatKey,
  setPrintOrder,
  setIsPrintModalOpen,
  handleOpenDetail,
  modal,
  i18n,
  onPreviewVat,
  onRefreshRow,
}: OrderColumnsOptions): SmartTableColumn<OrderSummaryRow>[] => {
  return [
    {
      title: 'STT',
      key: 'stt',
      exportValue: (_record: OrderSummaryRow, index: number) => (page - 1) * pageSize + index + 1,
      width: 60,
      fixed: 'left' as const,
      align: 'center' as const,
      resizable: false,
      render: (_: unknown, __: OrderSummaryRow, index: number) => (
        <OrderCell>
          <Text type="secondary">{(page - 1) * pageSize + index + 1}</Text>
        </OrderCell>
      ),
    },
    {
      title: i18n.t('otc_store_receipt'),
      dataIndex: 'id',
      key: 'id',
      searchFields: ['storeId'],
      searchText: (record: OrderSummaryRow) => [record.storeId, record.id, `${record.storeId}/${record.id}`],
      width: 250,
      fixed: 'left' as const,
      align: 'center' as const,
      searchable: true,
      resizable: false,
      render: (text: string, record: OrderSummaryRow) => (
        <OrderCell>
          <Flex justify="center" align="center" gap={4} wrap={false}>
            <ReceiptLink record={record} onOpen={handleOpenDetail} />
            <QuickCopy value={`${record.storeId}/${text}`} />
          </Flex>
        </OrderCell>
      ),
    },
    {
      title: <span data-tour={PAGE_TOUR_TARGETS.invoice}>{getFunctionTitleByCode(SALES_ORDERS_TABLE_COLUMN_INVOICE, i18n.t('otc_invoice_no'), i18n.language)}</span>,
      dataIndex: 'invoiceNo',
      key: 'invoiceNo',
      width: 190,
      align: 'center' as const,
      searchable: true,
      searchFields: ['invoiceNo', 'statusInvoice', 'statusVAT'],
      searchText: (record: OrderSummaryRow) => [
        record.invoiceNo && record.invoiceNo !== 'Chưa xuất' ? record.invoiceNo : i18n.t('otc_not_issued'),
        record.statusInvoice ?? '',
        record.statusVAT == null ? [] : ['VAT: ', record.statusVAT ? 'True' : 'False'],
      ],
      resizable: true,
      render: (text: string, record: OrderSummaryRow) => {
        const hasInvoice = text && text !== 'Chưa xuất';
        const vatTitle = record.statusVAT == null ? undefined : String(record.statusVAT);
        return (
          <OrderCell>
            {record.statusInvoice && (
              <Tag color="orange" className="select-text">{record.statusInvoice}</Tag>
            )}
            {!hasInvoice ? (
              <Tooltip title={vatTitle}>
                <Tag color={record.statusVAT ? 'success' : 'default'} variant="outlined" title={vatTitle}>
                  {i18n.t('otc_not_issued')}
                </Tag>
              </Tooltip>
            ) : (
              <Flex justify="center" align="center" gap={4} wrap={false}>
                <Tooltip title={vatTitle}>
                  <span
                    role="link"
                    tabIndex={0}
                    className="inline-flex cursor-text select-text items-center"
                    aria-label={text}
                    aria-disabled={downloadingVatKey !== null}
                    aria-busy={downloadingVatKey === record.key}
                    onClick={(event) => {
                      event.stopPropagation();
                      if (event.detail === 3 && downloadingVatKey === null) onPreviewVat?.(record);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && !event.repeat && downloadingVatKey === null) {
                        event.preventDefault();
                        event.stopPropagation();
                        onPreviewVat?.(record);
                      }
                    }}
                  >
                    <Tag color={record.statusVAT ? 'success' : 'default'} variant="outlined" style={{ userSelect: 'text' }}>
                      {text}
                    </Tag>
                    {downloadingVatKey === record.key && <SyncOutlined spin />}
                  </span>
                </Tooltip>
                <QuickCopy value={text} />
              </Flex>
            )}
          </OrderCell>
        );
      },
    },
    {
      title: i18n.t('otc_qr_txn'),
      dataIndex: 'qrDetails',
      key: 'qrDetails',
      width: 330,
      align: 'center' as const,
      searchFields: ['paymentMethod', 'bankCode', 'transactionCode', 'transactionStatus'],
      resizable: true,
      render: (_: unknown, record: OrderSummaryRow) => {
        const payment = parsePaymentDetails(record);

        const { paymentMethod, bankCode, transactionCode, transactionStatus, rawList } = payment;
        const method = [paymentMethod, bankCode].filter(Boolean).join(' / ');

        return (
          <Tooltip title={rawList.length ? rawList.join('\n') : undefined}>
            <OrderCell>
              <Tooltip title={transactionStatus}>
                <Tag
                  color={transactionStatusColor(transactionStatus)}
                  variant="outlined"
                  icon={<QrcodeOutlined />}
                  title={transactionStatus}
                  style={{ maxWidth: '100%' }}
                  styles={{ content: { overflow: 'hidden', textOverflow: 'ellipsis' } }}
                >
                  {method || '—'}
                </Tag>
              </Tooltip>
              <Text strong style={clippedText} title={transactionCode}>
                {transactionCode || '—'}
              </Text>
            </OrderCell>
          </Tooltip>
        );
      },
    },
    {
      title: getFunctionTitleByCode(SALES_ORDERS_TABLE_COLUMN_CUSTOMER, i18n.t('otc_customer'), i18n.language),
      dataIndex: 'customer',
      key: 'customer',
      width: 240,
      align: 'center' as const,
      searchable: true,
      searchFields: ['customerCode', 'phone'],
      searchText: (record: OrderSummaryRow) => [
        record.customer,
        record.customerCode,
        record.phone || i18n.t('otc_no_phone'),
      ],
      resizable: true,
      render: (text: string, record: OrderSummaryRow) => (
        <OrderCell>
          {record.customerCode && (
            <Tag color="blue" variant="outlined">
              {record.customerCode}
            </Tag>
          )}
          <Text strong style={clippedText} title={text}>
            {text}
          </Text>
          <Text type="secondary" style={clippedText} title={record.phone || i18n.t('otc_no_phone')}>
            {record.phone ? record.phone : i18n.t('otc_no_phone')}
          </Text>
        </OrderCell>
      ),
    },
    {
      title: getFunctionTitleByCode(SALES_ORDERS_TABLE_COLUMN_EMPLOYEE, i18n.t('otc_employee'), i18n.language),
      dataIndex: 'employee',
      key: 'employee',
      width: 170,
      align: 'center' as const,
      resizable: true,
      render: (text: string, record: OrderSummaryRow) => (
        <OrderCell>
          {record.employeeCode && (
            <Tag color="blue" variant="outlined">
              {record.employeeCode}
            </Tag>
          )}
          <Text strong style={clippedText} title={text}>
            {text}
          </Text>
        </OrderCell>
      ),
    },
    {
      title: getFunctionTitleByCode(SALES_ORDERS_TABLE_COLUMN_QUANTITY, i18n.t('otc_qty'), i18n.language),
      dataIndex: 'quantity',
      key: 'quantity',
      width: 110,
      align: 'center' as const,
      resizable: true,
      render: (value: number) => (
        <OrderCell>
          <Tag variant="outlined">
            <strong>{value}</strong>
          </Tag>
        </OrderCell>
      ),
    },
    {
      title: getFunctionTitleByCode(SALES_ORDERS_TABLE_COLUMN_DISCOUNT, i18n.t('otc_discount'), i18n.language),
      dataIndex: 'totalDiscount',
      key: 'totalDiscount',
      width: 150,
      align: 'center' as const,
      resizable: true,
      render: (_value: number, record: OrderSummaryRow) => {
        const val = record.totalDiscount ?? record.lineDiscount ?? record.discount ?? 0;
        return (
          <OrderCell>
            <Text strong={Boolean(val)}>{val ? `${val.toLocaleString('vi-VN')} ₫` : '0 ₫'}</Text>
          </OrderCell>
        );
      },
    },
    {
      title: getFunctionTitleByCode(SALES_ORDERS_TABLE_COLUMN_PROMOTION, i18n.t('otc_promo'), i18n.language),
      dataIndex: 'promotionNote',
      key: 'promotionNote',
      ellipsis: { showTitle: false },
      width: 200,
      align: 'center' as const,
      resizable: true,
      render: (_value: number, record: OrderSummaryRow) => {
        let rawStr = record.promotionNote || '';
        if (!rawStr || rawStr === 'Không') {
          if (record.promotion && record.promotion !== 'Không') {
            rawStr = record.promotion;
          } else if (record.discountsList && record.discountsList.length > 0) {
            rawStr = record.discountsList.join(',');
          }
        }

        if (!rawStr || rawStr === 'Không') {
          return <OrderCell>{i18n.t('otc_no_promo')}</OrderCell>;
        }

        const lines = parseDiscountCodesToLines(rawStr);

        return (
          <OrderCell>
            {keyedEntries(lines, String).map(({ item: line, key }) => (
              <Flex
                key={key}
                justify="center"
                align="center"
                gap={4}
                wrap={false}
                style={{ minWidth: 0, width: '100%' }}
              >
                <Tag
                  color="blue"
                  variant="outlined"
                  title={line}
                  style={{
                    minWidth: 0,
                    maxWidth: 'calc(100% - 28px)',
                    marginInlineEnd: 0,
                    overflow: 'hidden',
                    flex: '0 1 auto',
                  }}
                  styles={{
                    content: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 },
                  }}
                >
                  {line}
                </Tag>
                <span style={{ flex: '0 0 24px' }}>
                  <QuickCopy value={line} />
                </span>
              </Flex>
            ))}
          </OrderCell>
        );
      },
    },
    {
      title: getFunctionTitleByCode(SALES_ORDERS_TABLE_COLUMN_NET_AMOUNT, i18n.t('otc_total'), i18n.language),
      dataIndex: 'total',
      key: 'total',
      width: 170,
      align: 'center' as const,
      resizable: true,
      sorter: (a: OrderSummaryRow, b: OrderSummaryRow) => a.total - b.total,
      render: (value: number) => (
        <OrderCell>
          <Text strong>{value.toLocaleString('vi-VN')} ₫</Text>
        </OrderCell>
      ),
    },
    {
      title: getFunctionTitleByCode(SALES_ORDERS_TABLE_COLUMN_CASE, i18n.t('otc_case'), i18n.language),
      dataIndex: 'caseCode',
      key: 'caseCode',
      width: 100,
      align: 'center' as const,
      resizable: true,
      render: (text: string) => (
        <OrderCell>
          <Text>{text || 'N/A'}</Text>
        </OrderCell>
      ),
    },
    {
      title: i18n.t('otc_time'),
      dataIndex: 'time',
      key: 'time',
      width: 210,
      align: 'center' as const,
      resizable: true,
      render: (text: string, record: OrderSummaryRow) => (
        <OrderCell>
          <Tooltip title={record.shiftName}>
            <Tag variant="outlined" title={record.shiftName ?? undefined} color={shiftColor(record.shiftName)}>
              {text}
            </Tag>
          </Tooltip>
        </OrderCell>
      ),
    },
    {
      title: i18n.t('status'),
      dataIndex: 'status',
      key: 'status',
      exportValue: (record: OrderSummaryRow) =>
        [
          i18n.t(`otc_status_${statusKey(record.sapStatus, 'sap')}`),
          i18n.t(`otc_status_${statusKey(record.status, 'order')}`),
        ].join(' / '),
      width: 200,
      align: 'center' as const,
      resizable: true,
      render: (status: unknown, record: OrderSummaryRow) => (
        <OrderCell>
          <StatusIndicator status={record.sapStatus} type="sap" tableStyle showLabel />
          <StatusIndicator status={status} type="order" tableStyle showLabel />
        </OrderCell>
      ),
    },
    ...([
      SALES_ORDERS_TABLE_VIEW,
      SALES_ORDERS_TABLE_PRINT,
      SALES_ORDERS_TABLE_VAT_DOWNLOAD,
      SALES_ORDERS_TABLE_COPY,
      SALES_ORDERS_TABLE_SAP_SYNC,
      SALES_ORDERS_TABLE_RECEIPT_SYNC,
      SALES_ORDERS_TABLE_VAT_PORTAL_OPEN,
      SALES_ORDERS_TABLE_EXPORT,
      SALES_ORDERS_TABLE_DELETE,
    ].some((code) => ordersUiAccess[code])
      ? [
          {
            title: i18n.t('actions'),
            key: 'action',
            exportable: false,
            fixed: 'right' as const,
            align: 'center' as const,
            width: 90,
            render: (_: unknown, record: OrderSummaryRow) => (
              <OrderCell>
                <OrderActionCell
                  record={record}
                  ordersUiAccess={ordersUiAccess}
                  canPrintInvoice={canPrintInvoice}
                  canCancelOrder={canCancelOrder}
                  downloadingVatKey={downloadingVatKey}
                  setDownloadingVatKey={setDownloadingVatKey}
                  setPrintOrder={setPrintOrder}
                  setIsPrintModalOpen={setIsPrintModalOpen}
                  handleOpenDetail={handleOpenDetail}
                  modal={modal}
                  i18n={i18n}
                  onRefreshRow={onRefreshRow}
                />
              </OrderCell>
            ),
          },
        ]
      : []),
  ];
};
