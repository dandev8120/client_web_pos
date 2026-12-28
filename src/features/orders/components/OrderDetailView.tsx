import { ProductStockDrawer, useProductStockDetail } from '@/features/products/components/ProductStockDrawer';
import { keyedEntries } from '@/utils/text';
import { workflowStrokeWidth } from '@/utils/workflow';
import { copyToClipboard } from '@/utils/clipboard';
import { downloadBlob } from '@/utils/fileDownload';
import { parseInvoiceReference } from '@/utils/invoiceReference';
import { orderService } from '@/services/orderService';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Divider, Tooltip, theme } from 'antd';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { getBezierPath, Position } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  FileTextOutlined,
  FilePdfOutlined,
  CopyOutlined,
  PrinterOutlined,
  UpOutlined,
  DownOutlined,
  GiftOutlined,
  TableOutlined,
  TeamOutlined,
  SyncOutlined,
  NodeIndexOutlined,
  CodeOutlined,
  CheckOutlined,
} from '@ant-design/icons';
import { OrderSummaryRow } from '@/types/orderModels';
import type { InvoiceRepresentationFile } from '@/types/invoiceContracts';
import { cleanSiteCode, getOrderDetailFull, parseDiscountCodesToLines } from '@/utils/orderMapping';
import { openVatPortal, copyVatPortalLink } from '@/services/vatPortalService';
import { StatusIndicator } from './StatusIndicator';
import { FunctionGate, useFunctionAccessSet } from '@/features/access-control/components/FunctionGate';
import { message } from '@/components/feedback/toastMessage';
import { getFunctionTitleByCode } from '@/utils/accessControlSelectors';

import { useTranslation } from 'react-i18next';
import {
  SALES_ORDERS_DETAIL,
  SALES_ORDERS_DETAIL_SYNC,
  SALES_ORDERS_DETAIL_VAT_PORTAL_OPEN,
  SALES_ORDERS_DETAIL_INVOICE_INFO,
  SALES_ORDERS_DETAIL_PRODUCTS,
  SALES_ORDERS_DETAIL_SHIFT_INFO,
  SALES_ORDERS_DETAIL_ACTIVITY_LOGS,
  SALES_ORDERS_DETAIL_DATA,
  SALES_ORDERS_DETAIL_PRINT,
  SALES_ORDERS_DETAIL_VAT_DOWNLOAD,
  SALES_PRODUCTS_DETAIL,
} from '@/constants/functionCodes';

interface OrderDetailViewProps {
  order: OrderSummaryRow;
  onSync: () => void;
  onPrint: (order: OrderSummaryRow) => void;
}

const PdfPreviewModal = React.lazy(() =>
  import('@/components/dialogs/PdfPreviewModal').then((module) => ({ default: module.PdfPreviewModal })),
);

// Workflow activity log: số node, thời gian chạy mỗi node và thời gian tín hiệu đi qua dây nối (ms).
const WORKFLOW_STEP_COUNT = 5;
const WORKFLOW_STEP_MS = 850;
const WORKFLOW_WIRE_MS = 450;
// Key toast loading khi chạy thử (dùng để dismiss chắc chắn, không trông chờ update cùng id).
const WF_TOAST_RUNNING_KEY = 'wf-run';
const WF_TOAST_DONE_KEY = 'wf-done';

const MEMBERSHIP_CLASSES = new Map([
  ['Platinum', 'bg-purple-50 text-purple-700 border-purple-100'],
  ['Kim cương', 'bg-purple-50 text-purple-700 border-purple-100'],
  ['Vàng', 'bg-amber-50 text-amber-700 border-amber-100'],
]);
const membershipClass = (rank: string) => MEMBERSHIP_CLASSES.get(rank) ?? 'bg-slate-50 text-slate-600 border-slate-200';

const DetailRow = ({ label, value }: Readonly<{ label: string; value: React.ReactNode }>) => (
  <div className="flex justify-between items-start gap-2 sm:gap-4 py-1.5 text-xs border-b border-slate-50 last:border-0">
    <span className="text-slate-500 shrink-0 font-medium">{label}</span>
    <span className="text-slate-700 font-semibold text-right break-words max-w-[65%]">{value}</span>
  </div>
);

function workflowCardClass(isExecuting: boolean, isDone: boolean): string {
  if (isExecuting) return 'border-amber-400 ring-2 ring-amber-200 shadow-lg';
  return isDone ? 'border-emerald-300' : 'border-slate-200/90';
}

export const OrderDetailView: React.FC<OrderDetailViewProps> = ({ order, onSync, onPrint }) => {
  const { t, i18n } = useTranslation();
  const lang = i18n?.language;
  const detail = getOrderDetailFull(order);
  const stockDetail = useProductStockDetail();
  const [stockTrigger, setStockTrigger] = useState<'sku' | 'barcode'>('sku');
  const [invoiceLoading, setInvoiceLoading] = useState<'current' | 'original' | 'preview' | null>(null);
  const [invoicePreview, setInvoicePreview] = useState<InvoiceRepresentationFile | null>(null);
  const invoiceRequest = useRef(0);
  useEffect(() => {
    setInvoiceLoading(null);
    setInvoicePreview(null);
    return () => {
      // eslint-disable-next-line react-hooks/exhaustive-deps -- cleanup co chu dich: vo hieu hoa request dang bay
      invoiceRequest.current++;
    };
  }, [order.key]);
  const closeStockDetail = stockDetail.closeDetail;
  useEffect(() => {
    closeStockDetail();
  }, [order.key, closeStockDetail]);

  // Deep UI permission set cho 6 CARD + 3 ACTION của trang chi tiết.
  const detailAccess = useFunctionAccessSet([
    SALES_PRODUCTS_DETAIL,
    SALES_ORDERS_DETAIL,
    SALES_ORDERS_DETAIL_SYNC,
    SALES_ORDERS_DETAIL_VAT_PORTAL_OPEN,
    SALES_ORDERS_DETAIL_VAT_DOWNLOAD,
    SALES_ORDERS_DETAIL_INVOICE_INFO,
    SALES_ORDERS_DETAIL_PRODUCTS,
    SALES_ORDERS_DETAIL_SHIFT_INFO,
    SALES_ORDERS_DETAIL_ACTIVITY_LOGS,
    SALES_ORDERS_DETAIL_DATA,
  ]);

  const handleVatInvoice = async (action: 'current' | 'original' | 'preview') => {
    if (invoiceLoading) return;
    const requestId = ++invoiceRequest.current;
    const reference = action === 'original' ? detail.receiptVoucher.originalUuid : detail.receiptVoucher.uuid;
    const invoiceNumber = action === 'original' ? detail.order.invoiceId : detail.order.invoiceNo;
    setInvoiceLoading(action);
    try {
      const file = await orderService.downloadVatByReference(reference, invoiceNumber);
      if (requestId !== invoiceRequest.current) return;
      setInvoicePreview(file);
    } catch (error) {
      if (requestId === invoiceRequest.current)
        message.error(
          t('otm_vat_download_fail', { msg: error instanceof Error ? error.message : t('otm_unknown_error') }),
        );
    } finally {
      if (requestId === invoiceRequest.current) setInvoiceLoading(null);
    }
  };

  const invoiceValue = (value: string, action: 'current' | 'original') => {
    const reference = action === 'original' ? detail.receiptVoucher.originalUuid : detail.receiptVoucher.uuid;
    const content = <span className="select-text font-mono font-bold text-slate-800">{value}</span>;
    return detailAccess[SALES_ORDERS_DETAIL_VAT_DOWNLOAD] && parseInvoiceReference(reference) ? (
      <span
        role="link"
        tabIndex={0}
        className="inline-flex cursor-text select-text items-center gap-1"
        aria-label={value}
        aria-busy={invoiceLoading === action}
        aria-disabled={invoiceLoading !== null}
        onClick={(event) => {
          event.stopPropagation();
          if (event.detail === 3) void handleVatInvoice(action);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.repeat) {
            event.preventDefault();
            void handleVatInvoice(action);
          }
        }}
      >
        {content}
        {invoiceLoading === action && <SyncOutlined spin />}
      </span>
    ) : (
      content
    );
  };

  const promoLines = useMemo(() => {
    const raw = String(
      detail.rawJsonb?.promotions?.promotionNote || (order as unknown as Record<string, unknown>).promotionNote || '',
    ).trim();
    if (!raw || raw === 'Không' || raw === 'N/A') return [];
    return parseDiscountCodesToLines(raw);
  }, [detail.rawJsonb, order]);

  // Fallback hoàn toàn từ API khi không có promotionNote:
  // discountsList thật, cuối cùng là tổng discount (không code cứng).
  const promoFallback = useMemo(() => {
    if (promoLines.length > 0) return [] as { name: string; code: string; value: number }[];
    const list = (order?.discountsList || []).filter(Boolean);
    if (list.length > 0) {
      return list.map((code) => ({ name: String(code), code: String(code), value: 0 }));
    }
    if ((order?.discount || 0) > 0) {
      return [
        {
          name: order?.promotion && order.promotion !== 'Không' ? String(order.promotion) : t('od_discount_name'),
          code: '',
          value: Number(order.discount || 0),
        },
      ];
    }
    return [] as { name: string; code: string; value: number }[];
  }, [promoLines.length, order?.discountsList, order.discount, order.promotion, t]);

  const [collapsedCards, setCollapsedCards] = useState<{ [key: string]: boolean }>({});
  const [vatBusy, setVatBusy] = useState(false);
  // Workflow activity log (n8n style):
  // - executingStep: node đang chạy
  // - completedSteps: các node đã chạy xong trong lần test hiện tại (hiện dấu tick)
  // - activeWireSegment: đoạn dây đang có tín hiệu chạy qua (giữa node n và n+1)
  // - workflowRunning: đang trong một lần chạy thử (bật lớp phủ dây, chặn bấm chồng)
  // - workflowFrom: node bắt đầu của lần chạy hiện tại (các đoạn dây phía trước coi như đã sáng)
  const [executingStep, setExecutingStep] = useState<number | null>(null);
  const [completedSteps, setCompletedSteps] = useState<number[]>([]);
  const [activeWireSegment, setActiveWireSegment] = useState<number | null>(null);
  const [workflowRunning, setWorkflowRunning] = useState(false);
  const [workflowFrom, setWorkflowFrom] = useState(1);
  const workflowRunIdRef = useRef(0);
  const workflowContainerRef = useRef<HTMLDivElement>(null);
  const [workflowConnections, setWorkflowConnections] = useState<{ segment: number; path: string }[]>([]);
  const reduceMotion = useReducedMotion();
  const { token: workflowToken } = theme.useToken();

  const canViewActivityLogs = detailAccess[SALES_ORDERS_DETAIL_ACTIVITY_LOGS];

  useEffect(() => {
    const container = workflowContainerRef.current;
    if (!container) return;
    const nodes = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-workflow-node]'));
    const pointOf = (node: HTMLElement, bottom: boolean) => {
      let x = node.offsetWidth / 2;
      let y = bottom ? node.offsetHeight + 2 : -2;
      let current: HTMLElement | null = node;
      while (current && current !== container) {
        x += current.offsetLeft;
        y += current.offsetTop;
        current = current.offsetParent as HTMLElement | null;
      }
      return { x, y };
    };
    const measure = () => {
      const next = nodes.slice(0, -1).map((node, index) => {
        const from = pointOf(node, true);
        const to = pointOf(nodes[index + 1], false);
        const [path] = getBezierPath({
          sourceX: from.x,
          sourceY: from.y,
          targetX: to.x,
          targetY: to.y,
          sourcePosition: Position.Bottom,
          targetPosition: Position.Top,
        });
        return { segment: Number(node.dataset.workflowNode), path };
      });
      setWorkflowConnections((previous) =>
        previous.length === next.length && previous.every((item, index) => item.path === next[index].path)
          ? previous
          : next,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    nodes.forEach((node) => {
      if (node.parentElement?.parentElement) observer.observe(node.parentElement.parentElement);
    });
    return () => observer.disconnect();
  }, [collapsedCards.logs, canViewActivityLogs, order.id]);

  // Rời trang giữa lúc đang chạy thì dừng vòng lặp, không set state nữa.
  useEffect(
    () => () => {
      workflowRunIdRef.current = -1;
    },
    [],
  );

  // Đổi sang đơn khác (component tái sử dụng, không unmount) thì hủy vòng chạy
  // cũ và xóa tick/flag của đơn trước để không kẹt state.
  const orderId = order?.id;
  useEffect(() => {
    workflowRunIdRef.current++;
    setCompletedSteps([]);
    setExecutingStep(null);
    setActiveWireSegment(null);
    setWorkflowRunning(false);
  }, [orderId]);

  const toggleCard = (key: string) => {
    setCollapsedCards((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleRunFromStep = async (startNum: number) => {
    if (workflowRunning) return;
    const runId = ++workflowRunIdRef.current;
    const alive = () => workflowRunIdRef.current === runId;
    const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

    setWorkflowRunning(true);
    setWorkflowFrom(startNum);
    // Prefill các bước trước điểm bắt đầu để dây/node hiển thị liền mạch.
    setCompletedSteps(Array.from({ length: startNum - 1 }, (_, i) => i + 1));
    setActiveWireSegment(null);
    message.loading({ content: t('od_wf_running', { n: startNum }), key: WF_TOAST_RUNNING_KEY });

    try {
      for (let curr = startNum; curr <= WORKFLOW_STEP_COUNT; curr++) {
        // 1. Node đang chạy
        setExecutingStep(curr);
        await wait(WORKFLOW_STEP_MS);
        if (!alive()) return;

        // 2. Node xong: đánh dấu hoàn thành
        setCompletedSteps((prev) => Array.from(new Set([...prev, curr])));
        setExecutingStep(null);

        // 3. Tín hiệu chạy dọc dây sang node kế tiếp
        if (curr < WORKFLOW_STEP_COUNT) {
          setActiveWireSegment(curr);
          await wait(WORKFLOW_WIRE_MS);
          if (!alive()) return;
          setActiveWireSegment(null);
        }
      }
    } finally {
      // Chỉ lần chạy hiện tại mới được dọn flag (tránh đè lần chạy mới hơn).
      if (alive()) {
        setExecutingStep(null);
        setActiveWireSegment(null);
        setWorkflowRunning(false);
      }
    }
    if (!alive()) return;

    // Dismiss loading rồi báo toast mới key riêng: chắc chắn hiển thị,
    // không phụ thuộc cơ chế update cùng id của thư viện toast.
    message.dismiss(WF_TOAST_RUNNING_KEY);
    message.success({ content: t('od_wf_done'), key: WF_TOAST_DONE_KEY });
  };

  // Mở cổng VAT: dùng chung service với action bảng Orders (chỉ khác quyền gate).
  const handleOpenVatPortal = async () => {
    if (vatBusy) return;
    setVatBusy(true);
    try {
      await openVatPortal(order, lang);
    } finally {
      setVatBusy(false);
    }
  };

  // Nút VAT đa năng: click mở cổng, chuột phải / giữ lâu sao chép link.
  const vatPressTimer = useRef<number | null>(null);
  const vatLongPressed = useRef(false);

  const clearVatPressTimer = () => {
    if (vatPressTimer.current !== null) {
      window.clearTimeout(vatPressTimer.current);
      vatPressTimer.current = null;
    }
  };

  const copyVatLinkOnly = async () => {
    if (vatBusy) return;
    setVatBusy(true);
    try {
      await copyVatPortalLink(order, lang);
    } finally {
      setVatBusy(false);
    }
  };

  const startVatPress = () => {
    vatLongPressed.current = false;
    clearVatPressTimer();
    vatPressTimer.current = window.setTimeout(() => {
      vatLongPressed.current = true;
      void copyVatLinkOnly();
    }, 600);
  };

  const cancelVatPress = () => {
    clearVatPressTimer();
  };

  const handleVatContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    clearVatPressTimer();
    vatLongPressed.current = true;
    void copyVatLinkOnly();
  };

  const handleVatClick = () => {
    // Giữ lâu vừa kích hoạt copy thì bỏ qua click mở cổng đi kèm.
    if (vatLongPressed.current) {
      vatLongPressed.current = false;
      return;
    }
    void handleOpenVatPortal();
  };

  const isPOSOrder =
    (detail?.order?.salesChannel || '').includes('POS') || String(order?.storeId || '').startsWith('ST-');

  const renderPromotionDetails = () => {
    if (promoLines.length > 0) {
      return (
        <div className="bg-rose-50/70 text-rose-900 p-3 rounded-xl border border-rose-200/80 font-mono text-xs space-y-1 shadow-sm">
          <div className="text-[12px] uppercase text-rose-700 font-sans font-bold border-b border-rose-200/60 pb-1 mb-1.5 flex justify-between">
            <span>{t('od_promo_applied')}</span>
            <span className="text-rose-600 font-semibold">
              {promoLines.length} {t('od_lines')}
            </span>
          </div>
          <div className="space-y-0.5">
            {keyedEntries(promoLines, String).map(({ item: line, key }) => (
              <div
                key={key}
                className="hover:bg-rose-100/70 px-1.5 py-0.5 rounded text-rose-800 font-medium tracking-wide"
              >
                {line}
              </div>
            ))}
          </div>
        </div>
      );
    }
    if (promoFallback.length > 0) {
      return (
        <div className="space-y-2">
          {keyedEntries(promoFallback, (promo) => `${promo.code}|${promo.name}`).map(({ item: promo, key }) => (
            <div
              key={key}
              className="bg-rose-50/40 hover:bg-rose-50 border border-rose-100/50 rounded-lg p-3 flex justify-between items-center text-xs transition-colors"
            >
              <div>
                <div className="font-bold text-rose-700">{promo.name}</div>
                {promo.code ? (
                  <div className="text-[12px] text-rose-400 font-mono mt-0.5">
                    {t('od_promo_code')} {promo.code}
                  </div>
                ) : null}
              </div>
              {promo.value > 0 ? (
                <span className="text-rose-600 font-bold">-{promo.value.toLocaleString('vi-VN')} đ</span>
              ) : null}
            </div>
          ))}
        </div>
      );
    }
    return (
      <div className="text-slate-500 italic text-xs py-3 bg-slate-50 border border-dashed border-slate-200 rounded-lg text-center w-full">
        {t('od_no_promo')}
      </div>
    );
  };
  const renderCustomerInvoiceInfo = () => (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6 pt-2">
      {/* Customer block */}
      <div className="space-y-2 sm:space-y-3">
        <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider border-b border-slate-100 pb-2">
          {t('od_customer_info')}
        </h4>
        <div className="space-y-1 text-xs">
          <DetailRow
            label={t('od_cust_id')}
            value={<span className="font-mono text-slate-700">{detail.customer.customerId}</span>}
          />
          <DetailRow
            label={t('od_cust_name')}
            value={<span className="font-bold text-slate-800">{detail.customer.fullName}</span>}
          />
          <DetailRow label={t('od_cust_phone')} value={detail.customer.phone} />
          <DetailRow
            label={t('od_cust_email')}
            value={
              detail.customer.email === 'Không có dữ liệu' ? (
                <span className="text-slate-500 italic">{t('od_no_data')}</span>
              ) : (
                detail.customer.email
              )
            }
          />
          <DetailRow
            label={t('od_cust_district')}
            value={
              detail.customer.address === 'Không có dữ liệu' ? (
                <span className="text-slate-500 italic">{t('od_no_data')}</span>
              ) : (
                detail.customer.address
              )
            }
          />
          <DetailRow
            label={t('od_reg_date')}
            value={
              detail.rawJsonb?.customer?.registrationDate ? (
                String(detail.rawJsonb.customer.registrationDate).replace('T', ' ')
              ) : (
                <span className="text-slate-500 italic">{t('od_no_data')}</span>
              )
            }
          />
          <DetailRow
            label={t('od_member_rank')}
            value={
              <span
                className={`px-2 py-0.5 rounded text-[12px] font-bold border ${membershipClass(detail.customer.memberRank)}`}
              >
                {detail.customer.memberRank}
              </span>
            }
          />
        </div>
      </div>

      {/* Invoice & Buyer block */}
      <div className="space-y-2 sm:space-y-3">
        <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider border-b border-slate-100 pb-2">
          {t('od_vat_info')}
        </h4>
        <div className="space-y-1 text-xs">
          <DetailRow
            label={t('od_buyer_name')}
            value={
              detail.vat.fullName === 'Không có dữ liệu' ? (
                <span className="text-slate-500 italic">{t('od_no_data')}</span>
              ) : (
                detail.vat.fullName
              )
            }
          />
          <DetailRow
            label={t('od_buyer_company')}
            value={
              detail.vat.companyName === 'Không có dữ liệu' ? (
                <span className="text-slate-500 italic">{t('od_no_data')}</span>
              ) : (
                detail.vat.companyName
              )
            }
          />
          <DetailRow
            label={t('od_buyer_tax')}
            value={
              detail.vat.taxCode === 'Không có dữ liệu' ? (
                <span className="text-slate-500 italic">{t('od_no_data')}</span>
              ) : (
                <span className="font-mono text-slate-700">{detail.vat.taxCode}</span>
              )
            }
          />
          <DetailRow
            label={t('od_buyer_address')}
            value={
              detail.vat.companyAddress === 'Không có dữ liệu' ? (
                <span className="text-slate-500 italic">{t('od_no_data')}</span>
              ) : (
                detail.vat.companyAddress
              )
            }
          />
          <DetailRow
            label={t('od_buyer_phone')}
            value={
              detail.vat.phone === 'Không có dữ liệu' ? (
                <span className="text-slate-500 italic">{t('od_no_data')}</span>
              ) : (
                detail.vat.phone
              )
            }
          />
          <DetailRow
            label={t('od_buyer_email')}
            value={
              detail.vat.invoiceEmail === 'Không có dữ liệu' ? (
                <span className="text-slate-500 italic">{t('od_no_data')}</span>
              ) : (
                detail.vat.invoiceEmail
              )
            }
          />
          <DetailRow
            label={t('od_buyer_code')}
            value={
              detail.vat.enterpriseRelCode ? (
                <span className="font-mono text-slate-700">{detail.vat.enterpriseRelCode}</span>
              ) : (
                <span className="text-slate-500 italic">{t('od_no_data')}</span>
              )
            }
          />
        </div>
      </div>
    </div>
  );

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Quick Top Actions Header Card */}
      <div className="bg-white rounded-xl border border-slate-200 p-3.5 sm:p-5 shadow-sm flex flex-col md:flex-row justify-between items-start md:items-center gap-3 sm:gap-4">
        <div className="flex flex-wrap items-center gap-2 sm:gap-4">
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-slate-500 font-semibold">{t('od_sap_sync')}</span>
            <StatusIndicator status={order.sapStatus} type="sap" />
          </div>
          <Divider orientation="vertical" className="bg-slate-200 h-4 hidden sm:inline-block" />
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-slate-500 font-semibold">{t('od_status')}</span>
            <StatusIndicator status={order.status} type="order" />
          </div>
          <Divider orientation="vertical" className="bg-slate-200 h-4 hidden sm:inline-block" />
          {detailAccess[SALES_ORDERS_DETAIL_SYNC] && (
            <Tooltip title={t('od_resync')}>
              <Button
                size="small"
                type="text"
                icon={<SyncOutlined className="text-blue-500" />}
                onClick={onSync}
              >
                {getFunctionTitleByCode(SALES_ORDERS_DETAIL_SYNC, t('od_sync'), lang)}
              </Button>
            </Tooltip>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
          {detailAccess[SALES_ORDERS_DETAIL_VAT_PORTAL_OPEN] && (
            <Button
              type="primary"
              loading={vatBusy}
              className="bg-blue-600 hover:bg-blue-700 font-medium text-xs flex-1 sm:flex-initial select-none"
              icon={<FileTextOutlined />}
              onClick={handleVatClick}
              onContextMenu={handleVatContextMenu}
              onMouseDown={startVatPress}
              onMouseUp={cancelVatPress}
              onMouseLeave={cancelVatPress}
              onTouchStart={startVatPress}
              onTouchMove={cancelVatPress}
              onTouchEnd={cancelVatPress}
            >
              {getFunctionTitleByCode(SALES_ORDERS_DETAIL_VAT_PORTAL_OPEN, t('od_vat_portal'), lang)}
            </Button>
          )}

          <FunctionGate functionCode={SALES_ORDERS_DETAIL_PRINT}>
            <Button
              icon={<PrinterOutlined />}
              type="primary"
              className="bg-emerald-700 hover:bg-emerald-800 font-semibold text-xs flex-1 sm:flex-initial"
              onClick={() => {
                if (onPrint) onPrint(order);
              }}
            >
              {getFunctionTitleByCode(SALES_ORDERS_DETAIL_PRINT, t('od_print_invoice'), lang)}
            </Button>
          </FunctionGate>
          <FunctionGate functionCode={SALES_ORDERS_DETAIL_VAT_DOWNLOAD}>
            <Button
              icon={<FilePdfOutlined />}
              loading={invoiceLoading === 'preview'}
              disabled={
                !parseInvoiceReference(detail.receiptVoucher.uuid) ||
                (invoiceLoading !== null && invoiceLoading !== 'preview')
              }
              onClick={() => void handleVatInvoice('preview')}
            >
              {getFunctionTitleByCode(SALES_ORDERS_DETAIL_VAT_DOWNLOAD, t('od_vat_invoice'), lang)}
            </Button>
          </FunctionGate>
        </div>
      </div>

      {/* Main Grid Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-[3fr_1fr] gap-4 sm:gap-6">
        {/* Left Column - Invoice & Items details (8 out of 12) */}
        <div className="min-w-0 space-y-4 sm:space-y-6">
          {/* 1. Hóa Đơn Bán Lẻ Centric Document Card — gate SALES_ORDERS_DETAIL_INVOICE_INFO */}
          {detailAccess[SALES_ORDERS_DETAIL_INVOICE_INFO] && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="flex justify-between items-center px-4 sm:px-5 py-3.5 bg-slate-50 border-b border-slate-100 cursor-pointer select-none">
                <button
                  className="flex items-center gap-2 flex-1 min-w-0 text-left bg-transparent border-0 p-0 cursor-pointer"
                  type="button"
                  aria-expanded={!collapsedCards.invoiceMeta}
                  onClick={() => toggleCard('invoiceMeta')}
                >
                  <FileTextOutlined className="text-blue-600 text-base" />
                  <span className="font-bold text-slate-800 text-xs uppercase tracking-wider">
                    {getFunctionTitleByCode(SALES_ORDERS_DETAIL_INVOICE_INFO, t('od_invoice_info'), lang)}
                  </span>
                </button>
                <Button
                  type="text"
                  size="small"
                  icon={collapsedCards.invoiceMeta ? <DownOutlined /> : <UpOutlined />}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleCard('invoiceMeta');
                  }}
                />
              </div>

              <AnimatePresence initial={false}>
                {!collapsedCards.invoiceMeta && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.2 }}
                  >
                    <div className="p-4 sm:p-6 border-t border-slate-100 space-y-4 sm:space-y-6">
                      {/* Store Header & Receipt Header Info */}
                      <div className="flex flex-col md:flex-row gap-6 pb-4 sm:pb-6 border-b border-slate-100">
                        {/* Store info - Hóa đơn bán lẻ */}
                        <div className="space-y-2 flex-1 min-w-0">
                          <div className="flex items-center gap-3">
                            <img
                              src={detail.store.logo}
                              alt="Logo"
                              className="w-10 h-10 sm:w-12 sm:h-12 rounded-lg object-cover border border-slate-200 shrink-0"
                              referrerPolicy="no-referrer"
                            />
                            <div>
                              <h3 className="font-bold text-slate-800 text-sm">
                                {t('od_invoice')} {detail.receiptVoucher.voucherType}
                              </h3>
                              <p className="text-xs text-slate-500 font-semibold">{detail.store.name}</p>
                            </div>
                          </div>
                          <div className="text-sm text-slate-600 space-y-1.5 pt-1">
                            <div>
                              <span className="font-bold text-slate-800">{t('od_company_name')}</span>{' '}
                              {detail.store.name}
                            </div>
                            <div>
                              <span className="font-bold text-slate-800">{t('od_company_address')}</span>{' '}
                              {detail.store.addressLine}
                            </div>
                            <div>
                              <span className="font-bold text-slate-800">{t('od_store_code')}</span> {detail.store.site}
                            </div>
                            <div>
                              <span className="font-bold text-slate-800">{t('od_store_name')}</span>{' '}
                              {detail.store.branch}
                            </div>
                            <div>
                              <span className="font-bold text-slate-800">{t('od_store_address')}</span>{' '}
                              {detail.store.address}
                            </div>
                            <div className="flex flex-wrap gap-x-4 gap-y-1">
                              <div>
                                <span className="font-bold text-slate-800">{t('od_tax_code')}</span>{' '}
                                {detail.store.taxCode}
                              </div>
                              <div>
                                <span className="font-bold text-slate-800">{t('od_invoice_code')}</span>{' '}
                                {detail.store.invoiceCode}
                              </div>
                              <div>
                                <span className="font-bold text-slate-800">{t('od_vat_rate')}</span>{' '}
                                {detail.store.vatPercentage} %
                              </div>
                            </div>
                            <div>
                              <span className="font-bold text-slate-800">{t('od_email')}</span> {detail.store.email}
                            </div>
                          </div>
                        </div>
                        {/* Receipt Meta Info - Phiếu thu */}
                        <div className="bg-slate-50/80 p-3.5 sm:p-4 rounded-xl border border-slate-100/80 space-y-2 w-full md:w-72 shrink-0">
                          <div className="text-xs font-bold text-slate-700 border-b border-slate-200/60 pb-1.5 mb-2 uppercase tracking-wide flex justify-between items-center">
                            <span>{t('od_receipt')}</span>
                            <span className="text-xs bg-blue-50 text-blue-600 px-2 py-0.5 rounded font-semibold">
                              {detail.receiptVoucher.voucherType}
                            </span>
                          </div>
                          <div className="flex justify-between text-xs">
                            <span className="text-slate-500">{t('od_type')}</span>
                            <span className="font-semibold text-slate-700">{detail.receiptVoucher.voucherType}</span>
                          </div>
                          <div className="flex justify-between text-xs">
                            <span className="text-slate-500">{t('od_case')}</span>
                            <span className="font-mono font-medium text-slate-700">
                              {detail.receiptVoucher.caseCode}
                            </span>
                          </div>
                          <div className="flex justify-between text-xs">
                            <span className="text-slate-500">{t('od_doc_no')}</span>
                            <span className="font-mono font-bold text-blue-600">
                              {detail.receiptVoucher.documentNo}
                            </span>
                          </div>
                          <div className="flex justify-between text-xs">
                            <span className="text-slate-500">{t('od_uuid_out')}</span>
                            <span className="font-mono font-bold text-slate-800" title={detail.receiptVoucher.uuid}>
                              {detail.receiptVoucher.uuid}
                            </span>
                          </div>
                          <div className="flex justify-between text-xs">
                            <span className="text-slate-500">{t('od_uuid_in')}</span>
                            <span
                              className="font-mono font-bold text-slate-800"
                              title={detail.receiptVoucher.originalUuid}
                            >
                              {detail.receiptVoucher.originalUuid}
                            </span>
                          </div>
                          <div className="flex justify-between text-xs">
                            <span className="text-slate-500">{t('od_inv_out')}</span>
                            <div className="min-w-0 text-right">
                              {invoiceValue(detail.order.invoiceNo || t('od_not_issued'), 'current')}
                              {detail.order.statusInvoice && (
                                <div className="select-text text-slate-500">{detail.order.statusInvoice}</div>
                              )}
                            </div>
                          </div>
                          <div className="flex justify-between text-xs">
                            <span className="text-slate-500">{t('od_inv_in')}</span>
                            <div className="min-w-0 text-right">
                              {invoiceValue(detail.order.invoiceId, 'original')}
                              {detail.order.statusOriginalInvoiceId && (
                                <div className="select-text text-slate-500">{detail.order.statusOriginalInvoiceId}</div>
                              )}
                            </div>
                          </div>
                          <div className="flex justify-between text-xs">
                            <span className="text-slate-500">{t('od_channel')}</span>
                            <span className="font-semibold text-slate-700">{detail.receiptVoucher.salesChannel}</span>
                          </div>
                          <div className="flex justify-between text-xs">
                            <span className="text-slate-500">{t('od_time')}</span>
                            <span className="font-semibold text-slate-600">{detail.receiptVoucher.createdAt}</span>
                          </div>
                        </div>
                      </div>

                      {/* Customer & VAT / Invoice Info blocks */}
                      {renderCustomerInvoiceInfo()}

                      {!isPOSOrder && (
                        <div className="pt-3 border-t border-slate-100">
                          <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider border-b border-slate-100 pb-2 mb-2">
                            {t('od_shipping_info')}
                          </h4>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                            <div className="space-y-1">
                              <DetailRow label={t('od_recipient')} value={detail.delivery.recipientName} />
                              <DetailRow label={t('od_recipient_phone')} value={detail.delivery.recipientPhone} />
                              <DetailRow label={t('od_carrier')} value={detail.delivery.carrier} />
                            </div>
                            <div className="space-y-1">
                              <DetailRow label={t('od_ship_address')} value={detail.delivery.deliveryAddress} />
                              <DetailRow
                                label={t('od_tracking')}
                                value={<span className="font-mono text-slate-700">{detail.delivery.trackingNo}</span>}
                              />
                              <DetailRow label={t('od_ship_fee')} value={detail.delivery.shippingFee} />
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}

          {/* 2. Products List Card — gate SALES_ORDERS_DETAIL_PRODUCTS */}
          {detailAccess[SALES_ORDERS_DETAIL_PRODUCTS] && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="flex justify-between items-center px-4 sm:px-5 py-3.5 bg-slate-50 border-b border-slate-100 cursor-pointer select-none">
                <button
                  className="flex items-center gap-2 flex-1 min-w-0 text-left bg-transparent border-0 p-0 cursor-pointer"
                  type="button"
                  aria-expanded={!collapsedCards.products}
                  onClick={() => toggleCard('products')}
                >
                  <TableOutlined className="text-blue-600 text-base" />
                  <span className="font-bold text-slate-800 text-xs uppercase tracking-wider">
                    {getFunctionTitleByCode(SALES_ORDERS_DETAIL_PRODUCTS, t('od_products'), lang)}
                  </span>
                </button>
                <Button
                  type="text"
                  size="small"
                  icon={collapsedCards.products ? <DownOutlined /> : <UpOutlined />}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleCard('products');
                  }}
                />
              </div>

              <AnimatePresence initial={false}>
                {!collapsedCards.products && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.2 }}
                  >
                    <div className="p-4 sm:p-6 border-t border-slate-100 space-y-4 sm:space-y-6">
                      {/* Responsive table wrapper for touch devices */}
                      <div
                        className="overflow-x-auto border border-slate-100 rounded-xl bg-white w-full min-w-0"
                        style={{ maxWidth: '100%', overscrollBehaviorX: 'contain' }}
                      >
                        <table className="w-full min-w-[1100px] table-auto text-center border-collapse text-xs">
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold uppercase tracking-wider text-[12px]">
                              <th className="px-2 py-3 text-center rounded-tl-lg">{t('od_col_sku')}</th>
                              <th className="px-2 py-3 text-center">Barcode</th>
                              <th className="px-2 py-3 text-center">{t('od_col_product')}</th>
                              <th className="px-2 py-3 text-center">{t('od_col_category')}</th>
                              <th className="px-2 py-3 text-center">{t('od_col_unit')}</th>
                              <th className="px-2 py-3 text-center">{t('od_col_qty')}</th>
                              <th className="px-2 py-3 text-center">{t('od_col_price')}</th>
                              <th className="px-2 py-3 text-center">{t('od_col_disc_pct')}</th>
                              <th className="px-2 py-3 text-center">{t('od_col_disc')}</th>
                              <th className="px-2 py-3 text-center">{t('od_col_vat')}</th>
                              <th className="px-2 py-3 text-center">{t('od_col_total')}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 text-slate-600 font-medium">
                            {keyedEntries(detail.items, (item) => `${item.sku}|${item.barcode}|${item.unit}`).map(
                              ({ item, key }, idx) => (
                                <tr
                                  key={key}
                                  className={`hover:bg-blue-50/60 transition-colors ${idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/70'}`}
                                >
                                  <td className="px-2 py-3 text-center">
                                    {detailAccess[SALES_PRODUCTS_DETAIL] ? (
                                      <Button
                                        type="link"
                                        size="small"
                                        loading={
                                          stockDetail.loading &&
                                          stockTrigger === 'sku' &&
                                          stockDetail.target?.maHH === item.sku &&
                                          stockDetail.target?.maBC === item.barcode
                                        }
                                        onClick={() => {
                                          setStockTrigger('sku');
                                          void stockDetail.openDetail({
                                            maSite: cleanSiteCode(order.storeId),
                                            maKho: '3000',
                                            maHH: item.sku,
                                            maBC: item.barcode,
                                          });
                                        }}
                                      >
                                        {item.sku}
                                      </Button>
                                    ) : (
                                      <span className="whitespace-nowrap">{item.sku}</span>
                                    )}
                                  </td>
                                  <td className="px-2 py-3 text-center">
                                    {detailAccess[SALES_PRODUCTS_DETAIL] ? (
                                      <Button
                                        type="link"
                                        size="small"
                                        loading={
                                          stockDetail.loading &&
                                          stockTrigger === 'barcode' &&
                                          stockDetail.target?.maHH === item.sku &&
                                          stockDetail.target?.maBC === item.barcode
                                        }
                                        onClick={() => {
                                          setStockTrigger('barcode');
                                          void stockDetail.openDetail({
                                            maSite: cleanSiteCode(order.storeId),
                                            maKho: '3000',
                                            maHH: item.sku,
                                            maBC: item.barcode,
                                          });
                                        }}
                                      >
                                        {item.barcode}
                                      </Button>
                                    ) : (
                                      <span className="whitespace-nowrap">{item.barcode}</span>
                                    )}
                                  </td>
                                  <td className="px-2 py-3 font-bold text-slate-800 text-xs">{item.productName}</td>
                                  <td className="px-2 py-3 text-center">
                                    <span className="bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded font-mono text-[12px]">
                                      {item.category}
                                    </span>
                                  </td>
                                  <td className="px-2 py-3 text-center text-slate-500 text-xs">{item.unit}</td>
                                  <td className="px-2 py-3 text-center">
                                    <span className="bg-slate-100 text-slate-700 px-2 py-0.5 rounded font-bold text-xs">
                                      {item.quantity}
                                    </span>
                                  </td>
                                  <td className="px-2 py-3 text-center font-semibold text-slate-700 text-xs">
                                    {item.price.toLocaleString('vi-VN')} đ
                                  </td>
                                  <td className="px-2 py-3 text-center">
                                    <span className="bg-rose-100 text-rose-700 px-2 py-0.5 rounded font-semibold text-xs">
                                      {item.discountPercentage}%
                                    </span>
                                  </td>
                                  <td className="px-2 py-3 text-center text-rose-700 font-semibold text-xs">
                                    -{item.discount.toLocaleString('vi-VN')} đ
                                  </td>
                                  <td className="px-2 py-3 text-center text-slate-500 text-xs">
                                    {item.vat.toLocaleString('vi-VN')} đ
                                  </td>
                                  <td className="px-2 py-3 text-center">
                                    <span className="bg-blue-600 text-white px-2 py-0.5 rounded font-bold text-xs">
                                      {item.total.toLocaleString('vi-VN')} đ
                                    </span>
                                  </td>
                                </tr>
                              ),
                            )}
                          </tbody>
                        </table>
                      </div>

                      {/* Calculations & Multiple Promotions Panel */}
                      <div className="flex flex-col md:flex-row items-start gap-6 pt-4 border-t border-slate-100">
                        {/* Multiple Promotions block */}
                        <div className="w-full md:flex-1 min-w-0 space-y-3">
                          <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center justify-between border-b border-slate-100 pb-2">
                            <span className="flex items-center gap-1.5">
                              <GiftOutlined className="text-rose-500 animate-bounce" />
                              <span>{t('od_promo')}</span>
                            </span>
                            {promoLines.length > 0 && (
                              <Button
                                type="text"
                                size="small"
                                icon={<CopyOutlined className="text-xs text-rose-500 hover:text-rose-700" />}
                                onClick={() => {
                                  void copyToClipboard(promoLines.join('\n'));
                                }}
                                className="p-0 text-[12px] text-rose-600 font-semibold hover:bg-rose-50 px-1.5 rounded"
                              >
                                {t('od_copy_code')}
                              </Button>
                            )}
                          </h4>

                          {/* Render promotionNote từ API, line-by-line */}
                          {renderPromotionDetails()}
                        </div>

                        {/* Right Side: Totals Summary block */}
                        <div className="w-full md:flex-1 min-w-0 space-y-3 text-sm">
                          <div className="flex justify-between py-1 border-b border-slate-50">
                            <span className="text-slate-500 font-medium">{t('od_total_qty')}</span>
                            <span className="text-slate-700 font-semibold">{detail.totals.totalQuantity}</span>
                          </div>
                          <div className="flex justify-between py-1 border-b border-slate-50">
                            <span className="text-slate-500 font-medium">{t('od_subtotal')}</span>
                            <span className="text-slate-700 font-semibold">{detail.totals.subtotal}</span>
                          </div>
                          {detail.totals.discountTotal !== '0 ₫' && (
                            <div className="flex justify-between py-1 border-b border-slate-50 text-rose-600">
                              <span className="font-medium">{t('od_discount_total')}</span>
                              <span className="font-bold">-{detail.totals.discountTotal}</span>
                            </div>
                          )}
                          <div className="flex justify-between py-1 border-b border-slate-50">
                            <span className="text-slate-500 font-medium">{t('od_vat_total')}</span>
                            <span className="text-slate-700 font-semibold">{detail.totals.vatTotal}</span>
                          </div>
                          <div className="border-t border-dashed border-slate-200 pt-3 my-2 flex justify-between items-center">
                            <span className="font-bold text-slate-800">{t('od_grand_total')}</span>
                            <span className="text-blue-600 font-extrabold">{detail.totals.totalAmount}</span>
                          </div>
                          <div className="text-sm text-slate-500 italic bg-slate-50 p-2 rounded border border-slate-100/80">
                            <span className="font-semibold text-slate-600">{t('od_in_words')}</span>{' '}
                            {detail.rawJsonb?.receiptTotals?.totalAmountWithTaxInWords || t('od_no_data')}
                          </div>

                          <div className="bg-slate-50/50 rounded-xl p-3 border border-slate-100/80 mt-3 space-y-2">
                            <div className="text-sm font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200 pb-1.5 flex justify-between items-center">
                              <span>{t('od_pay_method')}</span>
                              <span className="font-mono text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded text-xs">
                                TM/ATM/CK/QR
                              </span>
                            </div>
                            {detail.payment.splits && detail.payment.splits.length > 0 ? (
                              <div className="space-y-1.5 border-b border-dashed border-slate-100 pb-2">
                                {keyedEntries(
                                  detail.payment.splits,
                                  (split) => `${split.method}|${split.reference}`,
                                ).map(({ item: s, key }) => (
                                  <div key={key} className="flex justify-between items-center text-sm">
                                    <div className="flex flex-col">
                                      <span className="font-semibold text-slate-700">{s.method}</span>
                                      {s.reference !== 'N/A' && (
                                        <span className="text-xs text-slate-500 font-mono">Ref: {s.reference}</span>
                                      )}
                                    </div>
                                    <span className="font-bold text-slate-800">
                                      {s.amount.toLocaleString('vi-VN')} đ
                                    </span>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div className="flex justify-between border-b border-dashed border-slate-100 pb-2 text-sm">
                                <span className="text-slate-500">{t('od_pay_shape')}</span>
                                <span className="font-bold text-slate-700">{detail.payment.method}</span>
                              </div>
                            )}
                            <div className="pt-1.5 space-y-1">
                              <div className="flex justify-between text-sm">
                                <span className="text-slate-500">{t('od_paid')}</span>
                                <span className="font-bold text-blue-600">{detail.payment.amountPaid}</span>
                              </div>
                              <div className="flex justify-between text-sm">
                                <span className="text-slate-500">{t('od_change')}</span>
                                <span className="font-semibold text-slate-800">{detail.payment.changeAmount}</span>
                              </div>
                              <div className="flex justify-between pt-1 border-t border-dashed border-slate-200 text-sm">
                                <span className="text-slate-500">{t('od_pay_status')}</span>
                                <span className="font-bold text-emerald-700">{detail.payment.paymentStatus}</span>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}
        </div>

        {/* Right Column - Management & Operation Logs (4 out of 12) */}
        <div className="min-w-0 space-y-4 sm:space-y-6">
          {/* 3. Internal Management Info Card — gate SALES_ORDERS_DETAIL_SHIFT_INFO */}
          {detailAccess[SALES_ORDERS_DETAIL_SHIFT_INFO] && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="flex justify-between items-center px-4 sm:px-5 py-3.5 bg-slate-50 border-b border-slate-100 cursor-pointer select-none">
                <button
                  className="flex items-center gap-2 flex-1 min-w-0 text-left bg-transparent border-0 p-0 cursor-pointer"
                  type="button"
                  aria-expanded={!collapsedCards.management}
                  onClick={() => toggleCard('management')}
                >
                  <TeamOutlined className="text-blue-600 text-base" />
                  <span className="font-bold text-slate-800 text-xs uppercase tracking-wider">
                    {getFunctionTitleByCode(SALES_ORDERS_DETAIL_SHIFT_INFO, t('od_shift_info'), lang)}
                  </span>
                </button>
                <Button
                  type="text"
                  size="small"
                  icon={collapsedCards.management ? <DownOutlined /> : <UpOutlined />}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleCard('management');
                  }}
                />
              </div>

              <AnimatePresence initial={false}>
                {!collapsedCards.management && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.2 }}
                  >
                    <div className="p-4 sm:p-5 border-t border-slate-100 space-y-1 text-xs">
                      <DetailRow
                        label={t('od_wf_doc_date')}
                        value={
                          detail.rawJsonb?.activity_log?.receipt?.receiptDate ||
                          detail.rawJsonb?.activityLog?.receipt?.receiptDate ||
                          detail.receiptVoucher.createdAt
                        }
                      />
                      <DetailRow label={t('od_cashier')} value={detail.employees.cashier} />
                      <DetailRow label={t('od_staff')} value={detail.employees.salesStaff} />
                      <DetailRow label={t('od_shift')} value={detail.employees.workShift} />
                      <DetailRow label={t('od_extra')} value={detail.lastError} />
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}

          {/* 4. Multi-Stage Workflow Activity Log Card — gate SALES_ORDERS_DETAIL_ACTIVITY_LOGS */}
          {detailAccess[SALES_ORDERS_DETAIL_ACTIVITY_LOGS] && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="flex justify-between items-center px-4 sm:px-5 py-3.5 bg-slate-50 border-b border-slate-100 cursor-pointer select-none">
                <button
                  className="flex items-center gap-2 flex-1 min-w-0 text-left bg-transparent border-0 p-0 cursor-pointer"
                  type="button"
                  aria-expanded={!collapsedCards.logs}
                  onClick={() => toggleCard('logs')}
                >
                  <NodeIndexOutlined className="text-blue-600 text-base" />
                  <span className="font-bold text-slate-800 text-xs uppercase tracking-wider">
                    {getFunctionTitleByCode(SALES_ORDERS_DETAIL_ACTIVITY_LOGS, t('od_activity_logs'), lang)}
                  </span>
                </button>
                <Button
                  type="text"
                  size="small"
                  icon={collapsedCards.logs ? <DownOutlined /> : <UpOutlined />}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleCard('logs');
                  }}
                />
              </div>

              <AnimatePresence initial={false}>
                {!collapsedCards.logs && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.2 }}
                  >
                    <div className="p-3 sm:p-5 border-t border-slate-200/80 bg-white rounded-b-xl relative overflow-hidden">
                      {/* Animated Workflow: hiệu ứng minh họa thứ tự dữ liệu được lưu,
                        trạng thái từng node đọc từ activity log API (về sau mỗi forceRefresh). */}
                      {(() => {
                        const actLog = detail.rawJsonb?.activity_log || detail.rawJsonb?.activityLog || {};
                        const receipt = actLog.receipt || {};
                        const payment = actLog.payment || {};
                        const invoice = actLog.invoice || {};
                        const billPrinting = actLog.billPrinting || {};
                        const sapSync = actLog.sapSync || {};

                        const steps = [
                          {
                            key: 'receipt',
                            num: 1,
                            title: t('od_wf_1'),
                            nodeType: t('od_wf_order_received'),
                            headerBg: 'bg-[#EA4B35]',
                            badgeText: 'TRIGGER',
                            icon: (
                              <svg
                                aria-hidden="true"
                                focusable="false"
                                width="18"
                                height="18"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="white"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              >
                                <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />
                              </svg>
                            ),
                            statusText: '200 OK',
                            isSuccess: true,
                            rawPayload: receipt,
                            subItems: [
                              {
                                label: t('od_wf_doc_date'),
                                time: receipt.receiptDate || detail.receiptVoucher.createdAt,
                              },
                            ],
                          },
                          {
                            key: 'payment',
                            num: 2,
                            title: t('od_wf_2'),
                            nodeType: t('od_wf_payment_processing'),
                            headerBg: 'bg-blue-600',
                            badgeText: 'ACTION',
                            icon: (
                              <svg
                                aria-hidden="true"
                                focusable="false"
                                width="18"
                                height="18"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="white"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              >
                                <rect x="1" y="4" width="22" height="16" rx="2" ry="2" />
                                <line x1="1" y1="10" x2="23" y2="10" />
                              </svg>
                            ),
                            statusText: '200 OK',
                            isSuccess: true,
                            rawPayload: payment,
                            subItems: [
                              {
                                label: t('od_wf_init'),
                                time: payment.createdAt || detail.history.systemLogs.paymentTime,
                              },
                              { label: t('od_wf_confirm'), time: payment.lastUpdatedAt || payment.createdAt },
                            ],
                          },
                          {
                            key: 'invoice',
                            num: 3,
                            title: t('od_wf_3'),
                            nodeType: t('od_wf_invoice_processing'),
                            headerBg: 'bg-purple-600',
                            badgeText: 'ACTION',
                            icon: (
                              <svg
                                aria-hidden="true"
                                focusable="false"
                                width="18"
                                height="18"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="white"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              >
                                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                                <polyline points="14 2 14 8 20 8" />
                                <line x1="16" y1="13" x2="8" y2="13" />
                                <line x1="16" y1="17" x2="8" y2="17" />
                                <polyline points="10 9 9 9 8 9" />
                              </svg>
                            ),
                            statusText: '200 OK',
                            isSuccess: true,
                            rawPayload: invoice,
                            subItems: [
                              {
                                label: t('od_wf_init'),
                                time: invoice.createdAt || detail.history.systemLogs.createdTime,
                              },
                              {
                                label: t('od_wf_request'),
                                time: invoice.entryDate || detail.history.systemLogs.eInvoiceSentTime,
                              },
                              { label: t('od_wf_result'), time: invoice.lastUpdatedAt || invoice.updatedAt },
                            ],
                          },
                          {
                            key: 'billPrinting',
                            num: 4,
                            title: t('od_wf_4'),
                            nodeType: t('od_wf_print_processing'),
                            headerBg: 'bg-cyan-600',
                            badgeText: 'ACTION',
                            icon: (
                              <svg
                                aria-hidden="true"
                                focusable="false"
                                width="18"
                                height="18"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="white"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              >
                                <polyline points="6 9 6 2 18 2 18 9" />
                                <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
                                <rect x="6" y="14" width="12" height="8" />
                              </svg>
                            ),
                            statusText: '200 OK',
                            isSuccess: true,
                            rawPayload: billPrinting,
                            subItems: [
                              {
                                label: t('od_wf_print_time'),
                                time: billPrinting.printedDate || detail.receiptVoucher.createdAt,
                              },
                            ],
                          },
                          {
                            key: 'sapSync',
                            num: 5,
                            title: t('od_wf_5'),
                            nodeType: t('od_wf_stock_processing'),
                            headerBg:
                              sapSync.status === true || order.sapStatus === 'sync' ? 'bg-emerald-600' : 'bg-rose-600',
                            badgeText: 'INTEGRATION',
                            icon: (
                              <svg
                                aria-hidden="true"
                                focusable="false"
                                width="18"
                                height="18"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="white"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                className={sapSync.status === false && order.sapStatus !== 'sync' ? 'animate-spin' : ''}
                              >
                                <polyline points="23 4 23 10 17 10" />
                                <polyline points="1 20 1 14 7 14" />
                                <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
                              </svg>
                            ),
                            statusText: sapSync.status === true || order.sapStatus === 'sync' ? '200 OK' : '500 ERROR',
                            isSuccess: sapSync.status === true || order.sapStatus === 'sync',
                            rawPayload: sapSync,
                            subItems: [
                              {
                                label: t('od_wf_status'),
                                time:
                                  sapSync.status === true || order.sapStatus === 'sync'
                                    ? t('od_wf_synced')
                                    : t('od_wf_pending'),
                              },
                              {
                                label: t('od_wf_sync_time'),
                                time: sapSync.createdTime || detail.history.systemLogs.sapSyncTime,
                              },
                            ],
                          },
                        ];

                        // Đoạn dây giữa node seg và seg+1 đã "sáng" chưa (trong lúc chạy thử).
                        const isSegmentLit = (seg: number) =>
                          seg < workflowFrom ||
                          completedSteps.includes(seg + 1) ||
                          executingStep === seg + 1 ||
                          activeWireSegment === seg;

                        return (
                          <div ref={workflowContainerRef} className="relative max-w-2xl mx-auto py-2">
                            <svg
                              className="absolute inset-0 w-full h-full overflow-visible pointer-events-none"
                              aria-hidden="true"
                            >
                              {workflowConnections.map((connection) => {
                                const lit = isSegmentLit(connection.segment);
                                const traveling = activeWireSegment === connection.segment;
                                return (
                                  <g
                                    key={connection.segment}
                                    className={`react-flow__edge${!workflowRunning || lit ? ' animated' : ''}`}
                                  >
                                    <path
                                      d={connection.path}
                                      className="react-flow__edge-path"
                                      style={{
                                        fill: 'none',
                                        stroke: lit ? workflowToken.colorPrimary : workflowToken.colorBorder,
                                        strokeWidth: workflowStrokeWidth(traveling, lit),
                                        pointerEvents: 'none',
                                        animation: reduceMotion ? 'none' : undefined,
                                      }}
                                    />
                                  </g>
                                );
                              })}
                            </svg>

                            {/* Render n8n Node Cards Stack */}
                            <div className="space-y-6 relative z-10">
                              {steps.map((step) => {
                                const isExecuting = executingStep === step.num;
                                const isDone = completedSteps.includes(step.num);

                                return (
                                  <motion.div
                                    key={step.key}
                                    initial={{ opacity: 0, y: 15 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    transition={{ duration: 0.25 }}
                                    className="relative flex items-center gap-4 group"
                                  >
                                    {/* Left Node Handle Pin & Icon */}
                                    <div className="relative shrink-0 z-20">
                                      <Tooltip title={t('od_wf_run', { n: step.num })} placement="right">
                                        <button
                                          type="button"
                                          data-workflow-node={step.num}
                                          aria-label={t('od_wf_run', { n: step.num })}
                                          onClick={() => void handleRunFromStep(step.num)}
                                          disabled={workflowRunning && !isExecuting}
                                          className={`w-10 h-10 rounded-xl ${step.headerBg} flex items-center justify-center cursor-pointer shadow-md hover:scale-110 active:scale-95 transition-all duration-200 border-2 disabled:opacity-60 disabled:hover:scale-100 disabled:cursor-not-allowed ${isExecuting ? 'border-amber-300 ring-4 ring-amber-200 animate-pulse' : 'border-white'}`}
                                        >
                                          {isExecuting ? (
                                            <SyncOutlined spin className="text-white text-base animate-spin" />
                                          ) : (
                                            step.icon
                                          )}
                                        </button>
                                      </Tooltip>

                                      {/* Dấu tick khi node chạy xong */}
                                      {isDone && !isExecuting && (
                                        <motion.span
                                          initial={{ scale: 0 }}
                                          animate={{ scale: 1 }}
                                          transition={{ type: 'spring', stiffness: 500, damping: 18 }}
                                          className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-emerald-500 border-2 border-white flex items-center justify-center text-white text-[8px] z-40"
                                        >
                                          <CheckOutlined />
                                        </motion.span>
                                      )}

                                      {/* n8n Output Connection Port Pin */}
                                      <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-slate-300 border-2 border-white shadow-2xs z-30 group-hover:bg-[#FF6D5A] transition-colors" />
                                      {/* n8n Input Connection Port Pin */}
                                      <div className="absolute -top-2 left-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-slate-300 border-2 border-white shadow-2xs z-30 group-hover:bg-[#FF6D5A] transition-colors" />
                                    </div>

                                    {/* n8n Node Card UI */}
                                    <div
                                      className={`flex-1 bg-white rounded-xl border ${workflowCardClass(isExecuting, isDone)} shadow-xs hover:shadow-md transition-all duration-200 overflow-hidden`}
                                    >
                                      {/* Node Card Body */}
                                      <div className="p-3 sm:p-3.5 flex flex-wrap items-center justify-between gap-3">
                                        <div>
                                          <div className="flex items-center gap-2">
                                            <span className="text-xs font-bold text-slate-800">
                                              Step {step.num}: {step.title}
                                            </span>
                                          </div>
                                          <div className="mt-1 space-y-0.5">
                                            {step.subItems.map((sub) =>
                                              sub.time ? (
                                                <p
                                                  key={sub.label}
                                                  className="text-xs text-slate-500 m-0 flex items-center gap-1.5 font-mono"
                                                >
                                                  <span className="text-slate-500">{sub.label}:</span>
                                                  <span className="font-semibold text-slate-700">{sub.time}</span>
                                                </p>
                                              ) : null,
                                            )}
                                          </div>
                                        </div>
                                      </div>
                                    </div>
                                  </motion.div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}

          {/* 5. JSON Chi tiết Card — gate SALES_ORDERS_DETAIL_DATA */}
          {detailAccess[SALES_ORDERS_DETAIL_DATA] && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="flex justify-between items-center px-4 sm:px-5 py-3.5 bg-slate-900 text-white cursor-pointer select-none">
                <button
                  className="flex items-center gap-2.5 flex-1 min-w-0 text-left bg-transparent border-0 p-0 cursor-pointer"
                  type="button"
                  aria-expanded={!collapsedCards.terminal}
                  onClick={() => toggleCard('terminal')}
                >
                  <div className="flex items-center gap-1.5 mr-1">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block" />
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" />
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
                  </div>
                  <CodeOutlined className="text-emerald-400 text-base" />
                  <span className="font-bold text-slate-100 text-xs uppercase tracking-wider font-mono">
                    {getFunctionTitleByCode(SALES_ORDERS_DETAIL_DATA, t('od_json_data'), lang)}
                  </span>
                </button>
                <div className="flex items-center gap-2">
                  <Button
                    size="small"
                    type="text"
                    icon={<CopyOutlined className="text-slate-300 text-xs" />}
                    onClick={(e) => {
                      e.stopPropagation();
                      const jsonStr = JSON.stringify(detail.rawJsonb || order, null, 2);
                      void copyToClipboard(jsonStr);
                    }}
                    className="text-slate-300 hover:text-white hover:bg-slate-800 text-xs font-mono border border-slate-700/80 rounded px-2"
                  >
                    {t('od_json_copy')}
                  </Button>
                  <Button
                    type="text"
                    size="small"
                    icon={
                      collapsedCards.terminal ? (
                        <DownOutlined className="text-slate-300" />
                      ) : (
                        <UpOutlined className="text-slate-300" />
                      )
                    }
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleCard('terminal');
                    }}
                  />
                </div>
              </div>

              <AnimatePresence initial={false}>
                {!collapsedCards.terminal && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.2 }}
                  >
                    <div className="bg-[#0D1117] p-4 text-xs font-mono relative">
                      <pre className="text-emerald-400 font-mono text-xs leading-relaxed overflow-x-auto max-h-[480px] p-3 rounded-lg bg-slate-950/90 border border-slate-800/90 shadow-inner whitespace-pre">
                        {JSON.stringify(detail.rawJsonb || order, null, 2)}
                      </pre>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}
        </div>
      </div>
      <ProductStockDrawer detail={stockDetail} />
      {invoicePreview && (
        <React.Suspense fallback={null}>
          <PdfPreviewModal
            open
            blob={invoicePreview.blob}
            fileName={invoicePreview.fileName}
            onClose={() => setInvoicePreview(null)}
            onDownload={() => {
              if (detailAccess[SALES_ORDERS_DETAIL_VAT_DOWNLOAD])
                downloadBlob(invoicePreview.blob, invoicePreview.fileName);
            }}
          />
        </React.Suspense>
      )}
    </div>
  );
};
