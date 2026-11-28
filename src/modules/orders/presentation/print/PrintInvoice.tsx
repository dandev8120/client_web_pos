import { downloadBlob, DOWNLOAD_REVOKE_DELAY_MS } from '@/shared/browser/fileDownload';
import { PrintDocumentPreview } from '@/shared/ui/documents/PrintDocumentPreview';
import { trimEdgeCharacter } from '@/shared/lib/text';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { pdf } from '@react-pdf/renderer';
import { Button, Modal, Space, Tabs, Tooltip } from 'antd';
import { InvoicePdfDocument, type InvoicePdfData } from './InvoicePdfDocument';
import { PdfPreviewModal } from '@/shared/ui/documents/PdfPreviewModal';
import { PrinterConfigModal } from '@/modules/printing/presentation/PrinterConfigModal';
import metadata from '../../../../../metadata.json';
import {
  DownloadOutlined,
  ExclamationCircleOutlined,
  PrinterOutlined,
  ReloadOutlined,
  SettingOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import { orderService } from '../../infrastructure/orderService';
import {
  loadPrinterConfig,
  subscribePrinterConfig,
  loadPrinterStatuses,
  resolvePrintCandidates,
  sameSideCandidates,
  sendPrintJob,
  type PrinterConfig,
  type PrinterDevice,
  type PrinterStatus,
  type PrintSide,
} from '@/modules/printing/infrastructure/printerService';
import { getOrderDetailFull } from '../../domain/orderMapping';
import { message } from '@/shared/notifications/toastMessage';
import { useTranslation } from 'react-i18next';
import { DataSectionSkeleton } from '@/shared/ui/loading/DataSectionSkeleton';
import { useDelayedLoading } from '@/shared/hooks/useDelayedLoading';

export interface PrintInvoiceProps {
  siteCode?: string;
  receiptNumber?: string;
  order?: any;
  initialDetail?: any;
  open?: boolean;
  onClose?: () => void;
  autoPrint?: boolean;
  isModal?: boolean;
  paperWidth?: PaperWidth;
}

type PaperWidth = 'k80' | 'k57';

const NO_DATA = 'Không có dữ liệu';

function isFullDetail(value: any) {
  return Boolean(value?.store && value?.order && Array.isArray(value?.items));
}

// ---------- khổ giấy ----------
// PAPER_MM = khổ giấy vật lý (cuộn 80mm / 58mm).
// PRINT_MM = vùng in được (72/48mm): preview + window.print render đúng mm này.
const PAPER_MM: Record<PaperWidth, number> = { k80: 80, k57: 58 };
const PRINT_MM: Record<PaperWidth, number> = { k80: 72, k57: 48 };

function nextRenderFrame(): Promise<void> {
  return new Promise(resolve => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}

function textValue(value: any, fallback = '—') {
  if (value === null || value === undefined) return fallback;
  const text = String(value).trim();
  if (!text || text === NO_DATA || text === 'null' || text === 'undefined') return fallback;
  return text;
}

function numberValue(value: any, fallback = 0) {
  if (value === null || value === undefined || value === '') return fallback;
  if (typeof value === 'number') return Number.isFinite(value) ? value : fallback;

  const parsed = Number(String(value).replace(/[^\d.-]/g, ''));
  return Number.isFinite(parsed) ? parsed : fallback;
}

function money(value: any) {
  const num = numberValue(value);
  return `${num.toLocaleString('vi-VN')} đ`;
}

function formatDateTime(value: any) {
  const text = textValue(value, '');
  if (!text) return '—';
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return text.replace('T', ' ');
  return date.toLocaleString('vi-VN', { hour12: false });
}

const VIETNAMESE_TENS_UNITS = new Map([[1, 'mốt'], [5, 'lăm']]);

function numberToVietnameseWords(num: number): string {
  if (!num || Number.isNaN(num)) return 'Không đồng.';

  const units = ['', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
  const scales = ['', 'ngàn', 'triệu', 'tỷ', 'ngàn tỷ', 'triệu tỷ'];

  const readThreeDigits = (value: number, showZeroHundred: boolean) => {
    const hundred = Math.floor(value / 100);
    const remainder = value % 100;
    const ten = Math.floor(remainder / 10);
    const unit = remainder % 10;
    let result = '';
    const readHundred = hundred > 0 || showZeroHundred;

    if (readHundred) result += `${units[hundred]} trăm `;
    if (ten > 1) {
      result += `${units[ten]} mươi `;
      if (unit > 0) result += `${VIETNAMESE_TENS_UNITS.get(unit) ?? units[unit]} `;
    } else if (ten === 1) {
      result += 'mười ';
      if (unit === 5) result += 'lăm ';
      else if (unit > 0) result += `${units[unit]} `;
    } else if (unit > 0) {
      if (readHundred) result += 'lẻ ';
      result += `${unit === 5 && (readHundred) ? 'lăm' : units[unit]} `;
    }

    return result.trim();
  };

  let digits = Math.abs(Math.round(num)).toString();
  const groups: number[] = [];
  while (digits.length > 0) {
    groups.push(Number(digits.slice(-3)));
    digits = digits.slice(0, -3);
  }

  const words: string[] = [];
  for (let index = groups.length - 1; index >= 0; index -= 1) {
    const group = groups[index];
    if (group > 0) {
      const scale = scales[index] ?? '';
      words.push(`${readThreeDigits(group, index < groups.length - 1)} ${scale}`.trim());
    }
  }

  const result = words.join(' ').replace(/\s+/g, ' ').trim();
  return result ? `${result.charAt(0).toUpperCase()}${result.slice(1)} đồng chẵn.` : 'Không đồng.';
}

function readPrintDateParts(value: unknown) {
  const date = new Date(textValue(value));
  if (Number.isNaN(date.getTime()))
    return {
      printDay: '...',
      printMonth: '...',
      printYear: '...'
    };
  return {
    printDay: String(date.getDate()).padStart(2, '0'),
    printMonth: String(date.getMonth() + 1).padStart(2, '0'),
    printYear: String(date.getFullYear())
  };
}

function resolvePrintPayments(rawPayments: unknown, splits: unknown): any[] {
  if (Array.isArray(rawPayments) && rawPayments.length > 0) return rawPayments;
  return Array.isArray(splits) ? splits : [];
}

export const PrintInvoice: React.FC<PrintInvoiceProps> = ({
  siteCode,
  receiptNumber,
  order,
  initialDetail,
  open = true,
  onClose,
  autoPrint = false,
  isModal = true,
  paperWidth = 'k80',
}) => {
  const [activeTab, setActiveTab] = useState<'pos' | 'vat'>('pos');
  const { t } = useTranslation();
  const [loadedOrder, setLoadedOrder] = useState<any>(order || null);
  const [isLoading, setIsLoading] = useState(false);
  const showInvoiceLoadingSkeleton = useDelayedLoading(isLoading, 400);
  const [error, setError] = useState<string | null>(null);
  const [lastRefreshAt, setLastRefreshAt] = useState('');

  const [printerModalOpen, setPrinterModalOpen] = useState(false);
  // Danh sách máy in dùng chung (service quản lý lưu trữ).
  const [printerConfig, setPrinterConfig] = useState<PrinterConfig>(() => loadPrinterConfig());
  const [printerStatuses, setPrinterStatuses] = useState<Record<string, PrinterStatus>>(() => loadPrinterStatuses());
  useEffect(() => subscribePrinterConfig(() => {
    setPrinterConfig(loadPrinterConfig());
    setPrinterStatuses(loadPrinterStatuses());
  }), []);

  const [chooserOpen, setChooserOpen] = useState(false);
  const [chooserDevices, setChooserDevices] = useState<PrinterDevice[]>([]);
  const [isPrinting, setIsPrinting] = useState(false);
  const [autoPrintRequest, setAutoPrintRequest] = useState(0);
  const [pdfBlob, setPdfBlob] = useState<Blob | null>(null);
  const [pdfPreviewOpen, setPdfPreviewOpen] = useState(false);
  const [pdfFileName, setPdfFileName] = useState('p_bill.pdf');
  const safeCopyCount = Math.min(3, Math.max(1, Number(printerConfig.copyCount) || 1));
  const autoPrintPendingRef = useRef(false);
  const autoPrintRef = useRef(autoPrint);
  const printTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const effectiveSite = textValue(siteCode || order?.storeId || order?.siteCode || order?.rawJsonb?.receiptInfo?.salesChannel, '1134').replace(/^POS\s+/i, '');
  const effectiveReceipt = textValue(receiptNumber || order?.id || order?.receiptNumber || order?.rawJsonb?.receiptInfo?.receiptNumber, '');

  const statusOf = (id: string): PrinterStatus => printerStatuses[id] || 'unknown';

  const fetchData = (forceRefresh = false) => {
    if (!effectiveReceipt || !effectiveSite) return;

    setIsLoading(true);
    setError(null);

    orderService.getReceiptDetail(effectiveSite, effectiveReceipt, forceRefresh)
      .then(result => {
        setLoadedOrder(result);
        setLastRefreshAt(new Date().toLocaleTimeString('vi-VN'));
        if (autoPrint && !forceRefresh) {
          autoPrintPendingRef.current = true;
          setAutoPrintRequest(value => value + 1);
        }
      })
      .catch(err => {
        setError(err?.message || t('pi_load_fail'));
      })
      .finally(() => {
        setIsLoading(false);
      });
  };

  useEffect(() => {
    autoPrintRef.current = autoPrint;
    if (!autoPrint) autoPrintPendingRef.current = false;
  }, [autoPrint]);

  useEffect(() => {
    if (!open) return;

    if (order) {
      setLoadedOrder(order);
    } else if (initialDetail) {
      setLoadedOrder(initialDetail);
    }

    fetchData(false);
  }, [open, effectiveSite, effectiveReceipt]);

  useEffect(() => {
    autoPrintPendingRef.current = false;
    if (printTimerRef.current) {
      clearTimeout(printTimerRef.current);
      printTimerRef.current = null;
    }
  }, [open, effectiveSite, effectiveReceipt]);

  useEffect(() => {
    if (!autoPrintRequest || !autoPrintPendingRef.current || !autoPrintRef.current) return;

    autoPrintPendingRef.current = false;
    // Chờ Modal render + font xong (200ms animation) mới window.print -> tránh in trắng trang.
    const timer = setTimeout(async () => {
      try {
        await document.fonts.ready;
        await nextRenderFrame();
        await nextRenderFrame();
        if (autoPrintRef.current) window.print();
      } catch {
        // Browser print can be cancelled; no retry is needed.
      }
    }, 450);

    printTimerRef.current = timer;
    return () => {
      clearTimeout(timer);
      if (printTimerRef.current === timer) printTimerRef.current = null;
    };
  }, [autoPrintRequest]);

  useEffect(() => () => {
    if (printTimerRef.current) clearTimeout(printTimerRef.current);
    printTimerRef.current = null;
    autoPrintPendingRef.current = false;
  }, []);

  const detail = useMemo(() => {
    if (isFullDetail(loadedOrder)) return loadedOrder;
    if (isFullDetail(initialDetail) && !loadedOrder) return initialDetail;
    return getOrderDetailFull(loadedOrder || order || initialDetail || {});
  }, [loadedOrder, order, initialDetail]);

  const raw = detail.rawJsonb || {};
  const rawTotals = raw.receiptTotals || {};
  const items = Array.isArray(detail.items) ? detail.items : [];
  const itemQuantityTotal = items.reduce((sum: number, item: any) => sum + numberValue(item.quantity), 0);
  const totalQuantity = numberValue(rawTotals.totalQuantity, numberValue(detail.order?.quantity, itemQuantityTotal));
  const subtotal = numberValue(rawTotals.totalItemAmount || rawTotals.TotalItemAmount || rawTotals.subTotal || rawTotals.subtotal || rawTotals.totalAmount || detail.totals?.subtotal);
  const discountTotal = numberValue(rawTotals.totalDiscountAmount || rawTotals.TotalDiscountAmount || rawTotals.totalDiscount || rawTotals.discountTotal || rawTotals.discountAmount || detail.totals?.discountTotal);
  const vatTotal = numberValue(rawTotals.totalVatAmount || rawTotals.TotalVatAmount || rawTotals.vatAmount || rawTotals.vatTotal || detail.totals?.vatTotal);
  const vatPercentage = raw.sellerInfo?.vatPercentage;
  const totalAmount = numberValue(rawTotals.totalAmount ?? detail.totals?.totalAmount, subtotal - discountTotal + vatTotal);
  const paidAmount = numberValue(rawTotals.customerPaidAmount ?? detail.payment?.amountPaid, totalAmount);
  const voucherAmount = numberValue(rawTotals.voucherAmount);
  const changeAmount = numberValue(rawTotals.changeAmount ?? detail.payment?.changeAmount);
  const amountInWords = textValue(rawTotals.totalAmountWithTaxInWords, numberToVietnameseWords(totalAmount));

  const seller = {
    legalName: textValue(raw.sellerInfo?.sellerLegalName || detail.store?.legalName || detail.store?.name),
    storeName: textValue(raw.sellerInfo?.storeName || detail.store?.branch),
    address: textValue(raw.sellerInfo?.storeAddress || raw.sellerInfo?.sellerAddressLine || detail.store?.address),
    taxCode: textValue(raw.sellerInfo?.sellerTaxCode || detail.store?.taxCode),
    website: textValue(raw.sellerInfo?.sellerWebsite || detail.store?.website),
    invoiceSeries: textValue(raw.sellerInfo?.invoiceSeries || detail.store?.invoiceCode),
  };

  const receipt = {
    number: textValue(raw.receiptInfo?.receiptNumber || detail.order?.orderId || effectiveReceipt),
    uuid: textValue(raw.receiptInfo?.uuid || detail.receiptVoucher?.uuid),
    invoiceNumber: textValue(raw.receiptInfo?.invoiceNumber || detail.order?.invoiceNo),
    transactionName: textValue(raw.receiptInfo?.transactionName || detail.order?.orderType),
    businessType: textValue(raw.receiptInfo?.businessType || detail.receiptVoucher?.voucherType),
    salesChannel: textValue(raw.receiptInfo?.salesChannel || detail.order?.salesChannel || effectiveSite),
    time: formatDateTime(raw.receiptInfo?.receiptTime || detail.order?.createdAt),
  };

  const customer = {
    code: textValue(raw.customer?.customerCode || detail.customer?.customerId),
    name: textValue(raw.customer?.customerName || detail.customer?.fullName),
    phone: textValue(raw.customer?.phoneNumber || detail.customer?.phone),
    email: textValue(raw.customer?.email || detail.customer?.email),
    tier: textValue(raw.customer?.membershipTier || detail.customer?.memberRank),
  };

  const buyer = {
    name: textValue(raw.invoiceInfo?.buyerName || detail.vat?.fullName),
    legalName: textValue(raw.invoiceInfo?.buyerLegalName || detail.vat?.companyName),
    taxCode: textValue(raw.invoiceInfo?.buyerTaxCode || detail.vat?.taxCode),
    address: textValue(raw.invoiceInfo?.buyerAddressLine || detail.vat?.companyAddress),
    email: textValue(raw.invoiceInfo?.buyerEmail || detail.vat?.invoiceEmail),
    phone: textValue(raw.invoiceInfo?.buyerPhoneNumber || detail.vat?.phone),
  };

  const employee = {
    code: textValue(raw.employee?.employeeCode),
    name: textValue(raw.employee?.employeeName || detail.employees?.cashier),
    shift: textValue(raw.employee?.shiftName || detail.employees?.workShift),
  };

  const payments = resolvePrintPayments(raw.payments, detail.payment?.splits);
  const paymentName = textValue(payments[0]?.paymentMethodName || payments[0]?.paymentMethodCode || payments[0]?.method || detail.payment?.method);

  // In nhanh TEXT: canh cột theo khổ giấy thật (K80=48, K57=32), nội dung mirror đúng
  // bản preview (header, chứng từ, từng món + SKU, tổng, UUID, ghi chú). ASCII không dấu
  // để mọi máy nhiệt ESC/POS đều ra chữ sạch.
  const buildPrinterText = () => {
    const W = paperWidth === 'k57' ? 32 : 48;
    const sep = '-'.repeat(W);
    const fmt = (n: any) => numberValue(n).toLocaleString('vi-VN');
    const clean = (v: any, fb = '') => {
      const t = textValue(v, fb);
      if (!t || t === '—') return fb;
      return t;
    };
    const center = (t: string) => {
      const s = (t || '').toString().trim();
      if (s.length >= W) return s.slice(0, W);
      const pad = Math.floor((W - s.length) / 2);
      return ' '.repeat(pad) + s;
    };
    const row = (l: string, r: string) => {
      const left = (l || '').toString();
      const right = (r || '').toString();
      const gap = W - left.length - right.length;
      if (gap < 1) return `${left.slice(0, Math.max(0, W - right.length - 1))} ${right}`.slice(0, W);
      return left + ' '.repeat(gap) + right;
    };

    const lines: string[] = [];
    lines.push(
center('Cong Ty TNHH SX HTD Binh Tien'),
center('BITIS')
);
    if (clean(seller.storeName)) lines.push(center(clean(seller.storeName).toUpperCase()));
    if (clean(seller.address)) lines.push(center(clean(seller.address)));
    if (clean(seller.taxCode)) lines.push(center(`MST: ${clean(seller.taxCode)}`));
    lines.push(
sep,
center(activeTab === 'vat' ? 'HOA DON VAT (BAN THE HIEN)' : 'PHIEU THANH TOAN'),
sep,
row('So CT:', clean(receipt.number))
);
    if (clean(customer.name)) lines.push(row('Khach hang:', clean(customer.name)));
    if (clean(customer.phone)) lines.push(row('Dien thoai:', clean(customer.phone)));
    if (clean(customer.tier)) lines.push(row('Hang the:', clean(customer.tier)));
    if (clean(employee.name)) lines.push(row('Thu ngan:', clean(employee.name)));
    if (clean(employee.shift)) lines.push(row('Ca:', clean(employee.shift)));
    lines.push(
row('Ngay in:', clean(receipt.time)),
sep,
row('HANG HOA', 'TIEN')
);
    items.forEach((item: any, index: number) => {
      lines.push(`${index + 1}. ${clean(item.productName, 'San pham')}`.slice(0, W));
      const sku = clean(item.sku);
      const barcode = clean(item.barcode);
      if (sku || barcode) lines.push(`SKU: ${sku}${barcode ? " - ".concat(barcode, "") : ''}`.slice(0, W));
      lines.push(row(`${fmt(item.price)} x ${numberValue(item.quantity)}`, `${fmt(item.total)} d`));
    });
    lines.push(
sep,
row('Tong luong hang', "".concat(String(numberValue(totalQuantity)), "")),
row('Cong tien hang', "".concat(fmt(subtotal), " d"))
);
    if (discountTotal > 0) lines.push(row('Chiet khau', `${fmt(discountTotal)} d`));
    lines.push(
row('Thue GTGT (VAT)', "".concat(fmt(vatTotal), " d")),
row('TONG CONG', "".concat(fmt(totalAmount), " d"))
);
    if (clean(paymentName)) lines.push(row('Thanh toan', clean(paymentName)));
    lines.push(
row('Khach dua', "".concat(fmt(paidAmount), " d")),
row('Phieu qua tang', "".concat(fmt(voucherAmount), " d")),
row('Tra lai', "".concat(fmt(changeAmount), " d")),
sep
);
    if (clean(receipt.uuid)) lines.push(center(`UUID: ${clean(receipt.uuid)}`));
    lines.push(
center('Khach hang vui long giu hoa don'),
center('doi trong 7 ngay, con tem nhan'),
center('HANG GIAM GIA KHONG DOI TRA'),
center('Cam on Quy khach!')
);
    return lines.join('\n');
  };

  // Gom dữ liệu bill hiện tại thành tài liệu PDF (react-pdf, font Việt, đúng khổ giấy).
  const buildPdfData = (withLogo: boolean): InvoicePdfData => ({
    kind: activeTab === 'vat' ? 'vat' : 'thermal',
    paperWidth,
    logoUrl: withLogo ? metadata?.logoUrlVAT?.replace(/\.ico$/i, '.png') : undefined,
    seller: {
      legalName: seller.legalName,
      storeName: seller.storeName,
      address: seller.address,
      taxCode: seller.taxCode,
      invoiceSeries: seller.invoiceSeries,
    },
    receipt: {
      number: receipt.number,
      uuid: receipt.uuid,
      invoiceNumber: receipt.invoiceNumber,
      salesChannel: receipt.salesChannel,
      time: receipt.time,
      timeRaw: textValue(raw.receiptInfo?.receiptTime || detail.order?.createdAt, ''),
    },
    customer: { code: customer.code, name: customer.name, phone: customer.phone, email: customer.email, tier: customer.tier },
    buyer: { name: buyer.name, legalName: buyer.legalName, taxCode: buyer.taxCode, address: buyer.address, email: buyer.email, phone: buyer.phone },
    employee: { name: employee.name, shift: employee.shift },
    items: items.map((item: any) => ({
      sku: textValue(item.sku, ''),
      barcode: textValue(item.barcode, ''),
      productName: textValue(item.productName, ''),
      unit: textValue(item.unit, ''),
      quantity: numberValue(item.quantity),
      price: numberValue(item.price),
      total: numberValue(item.total),
    })),
    totalQuantity,
    subtotal,
    discountTotal,
    vatTotal,
    vatPercentage: textValue(vatPercentage, ''),
    totalAmount,
    paidAmount,
    voucherAmount,
    changeAmount,
    paymentName,
    amountInWords,
  });

  // Dựng blob PDF. Logo URL lỗi (offline/CORS) thì dựng lại không logo.
  const renderPdfBlob = async (): Promise<Blob> => {
    try {
      return await pdf(<InvoicePdfDocument data={buildPdfData(true)} />).toBlob();
    } catch (err) {
      console.warn('[PrintInvoice] PDF with logo failed, retry without logo:', err);
      return await pdf(<InvoicePdfDocument data={buildPdfData(false)} />).toBlob();
    }
  };

  // Nút Test PDF trong Cấu hình: mở xem trước PDF trong app, không tốn giấy.
  const handleTestPdf = async () => {
    try {
      const blob = await renderPdfBlob();
      setPdfBlob(blob);
      setPdfFileName(buildPdfFileName());
      setPrinterModalOpen(false);
      setPdfPreviewOpen(true);
    } catch (err: any) {
      message.error(err?.message || t('pi_pdf_fail'));
    }
  };

  const currentSide = (): PrintSide => (activeTab === 'vat' ? 'a4' : 'thermal');

  // Gửi lệnh lần lượt qua danh sách máy (ưu tiên máy đã Online), rớt hết mới thôi.
  const attemptPrint = async (ordered: PrinterDevice[], content: string): Promise<boolean> => {
    for (const device of ordered) {
      try {
        await sendPrintJob(device, content, receipt.number, printerConfig.autoCut, printerConfig.copyCount);
        setPrinterStatuses(prev => ({ ...prev, [device.id]: 'online' }));
        message.success(t('pi_printed'));
        return true;
      } catch {
        setPrinterStatuses(prev => ({ ...prev, [device.id]: 'offline' }));
      }
    }
    return false;
  };

  // Nút "In nhanh": IN là ra luôn, không qua hộp thoại hay bước nào nữa.
  // - Cùng phía có >1 máy -> cho chọn in máy nào.
  // - Không có máy cùng phía -> gửi máy đầu tiên phía bên kia.
  // - Không có máy nào (hoặc rớt hết) -> ra PDF.
  const handleDirectPrint = async () => {
    const side = currentSide();
    const content = buildPrinterText();
    const same = sameSideCandidates(printerConfig.devices, side).filter(d => statusOf(d.id) !== 'offline');
    if (same.length > 1) {
      setChooserDevices(same);
      setChooserOpen(true);
      return;
    }
    const ordered = resolvePrintCandidates(printerConfig.devices, side, statusOf);
    if (ordered.length === 0) {
      await exportPreviewPdf(t('pi_pdf_done'));
      return;
    }
    setIsPrinting(true);
    try {
      const ok = await attemptPrint(ordered, content);
      if (!ok) await exportPreviewPdf(t('pi_pdf_done'));
    } finally {
      setIsPrinting(false);
    }
  };

  const handleChoosePrinter = async (device: PrinterDevice) => {
    setChooserOpen(false);
    const others = resolvePrintCandidates(printerConfig.devices, currentSide(), statusOf)
      .filter(d => d.id !== device.id);
    setIsPrinting(true);
    try {
      const ok = await attemptPrint([device, ...others], buildPrinterText());
      if (!ok) await exportPreviewPdf(t('pi_pdf_done'));
    } finally {
      setIsPrinting(false);
    }
  };

  // Nút "Trình duyệt / PDF": in qua engine trình duyệt, có hộp thoại.
  // @page đã set đúng khổ: A4 cho tab VAT, 72/48mm cho tab nhiệt K80/K57.
  // Chọn "Save as PDF" để lưu PDF.
  const handleBrowserPrint = async () => {
    setIsPrinting(true);
    try {
      await document.fonts.ready;
      await nextRenderFrame();
      window.print();
    } finally {
      setIsPrinting(false);
    }
  };

  const sanitizeFilePart = (value: string) => trimEdgeCharacter((value || '').replace(/[^\w-]+/g, '_'), '_').slice(0, 50) || 'bill';

  const buildPdfFileName = () => {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const ts = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
    return `p_bill_${sanitizeFilePart(effectiveReceipt)}_${sanitizeFilePart(effectiveSite)}_${ts}.pdf`;
  };

  // Xuất đúng nội dung bill ra file PDF (react-pdf, font Việt), 1 click, không tốn giấy.
  const exportPreviewPdf = async (successText = t('pi_pdf_done')) => {
    setIsPrinting(true);
    try {
      const blob = await renderPdfBlob();
      downloadBlob(blob, buildPdfFileName(), { revokeDelayMs: DOWNLOAD_REVOKE_DELAY_MS.DOCUMENT });
      message.success(successText);
    } catch (err: any) {
      message.error(err?.message || t('pi_export_fail'));
    } finally {
      setIsPrinting(false);
    }
  };

  const handleLocalRefresh = () => {
    fetchData(true);
    message.success(t('pi_refreshed'));
  };

  // @page size = ĐÚNG khổ giấy đã cấu hình (A4 cho VAT, 80/58mm auto cho nhiệt cuộn).
  // section render cũng đúng số mm đó cả trên màn hình lẫn khi in -> xem sao in vậy,
  // mọi loại máy in (driver OS nào cũng nhận @page mm).
  const isVatPrint = activeTab === 'vat';
  const paperMm = PAPER_MM[paperWidth];

  const renderPrintStyles = () => (
    <style>{`
          @media screen { .print-root { display: none !important; } }
          @media print {
            /* Chỉ in đúng bản preview trong .print-root, ẩn toàn bộ web + modal + bản xem trên màn hình */
            body > *:not(.print-root) { display: none !important; }
            #root, .ant-modal-root, .ant-modal-mask, .ant-modal-wrap { display: none !important; }
            .print-document-wrapper { display: none !important; }
            .ant-modal-close { display: none !important; }

            .print-root {
              display: block !important;
              position: static !important;
              left: auto !important;
              top: auto !important;
              z-index: auto !important;
              width: auto !important;
              height: auto !important;
              margin: 0 !important;
              padding: 0 !important;
              overflow: visible !important;
              background: #fff !important;
            }

            .print-root-content {
              padding: 0 !important;
              background: #fff !important;
            }

            @page { size: ${isVatPrint ? 'A4' : ''.concat(String(paperMm), 'mm auto')}; margin: 0; }
            html, body {
               height: auto !important;
               overflow: visible !important;
               margin: 0 !important;
               padding: 0 !important;
               background: #fff !important;
            }

            /* Hide main app */
            #root { display: none !important; }

            /* Reset modal layout */
            .ant-modal-mask { display: none !important; }
            .ant-modal-wrap {
                position: static !important;
                display: block !important;
                overflow: visible !important;
            }
            .ant-modal {
                position: static !important;
                transform: none !important;
                top: 0 !important;
                margin: 0 !important;
                padding: 0 !important;
                width: auto !important;
                max-width: none !important;
            }
            .ant-modal-content {
                box-shadow: none !important;
                padding: 0 !important;
                background: transparent !important;
                border: none !important;
                height: auto !important;
                max-height: none !important;
                overflow: visible !important;
            }
            .ant-modal-body {
                padding: 0 !important;
                height: auto !important;
                max-height: none !important;
                overflow: visible !important;
            }

            .no-print { display: none !important; }

            .print-content {
                display: block !important;
                position: static !important;
                margin: 0 !important;
                padding: 0 !important;
            }

            ${
              isVatPrint
                ? `
            .print-a4 {
              width: 210mm !important;
              max-width: none !important;
              margin: 0 auto !important;
              padding: 10mm !important;
              box-shadow: none !important;
              border: 0 !important;
            }
            `
                : '\n        .print-receipt {\n          width: '
                    .concat(String(PRINT_MM[paperWidth]), 'mm !important;\n          max-width: ')
                    .concat(
                      String(PRINT_MM[paperWidth]),
                      'mm !important;\n          margin: 0 auto !important;\n          padding: 2mm !important;\n          box-shadow: none !important;\n          border: 0 !important;\n          font-size: 11px !important;\n        }\n        .print-receipt > section, .print-receipt > header, .print-receipt > footer {\n          break-inside: avoid;\n          page-break-inside: avoid;\n        }\n        .receipt-copy + .receipt-copy {\n          break-before: page;\n          page-break-before: always;\n        }\n        '
                    )
            }
          }

          /* preview = mm thật cả trên màn hình -> WYSIWYG trước khi mở hộp thoại in */
          ${
            isVatPrint
              ? `
          .print-a4 { width: 210mm; max-width: 100%; }
          `
              : '\n      .print-receipt { width: '.concat(
                  String(PRINT_MM[paperWidth]),
                  'mm; max-width: 100%; }\n      @media screen { .receipt-copy + .receipt-copy { display: none; } } /* bản 2..N chỉ hiện khi in */\n      '
                )
          }
        `}</style>
  );
      const printStyles = renderPrintStyles();

  const { printDay, printMonth, printYear } = readPrintDateParts(raw.receiptInfo?.receiptTime || detail.order?.createdAt);

  const a4Invoice = (
    <section className="print-a4 mx-auto max-w-[794px] bg-white text-black shadow-sm border border-black rounded-sm p-4 text-[12px] leading-relaxed relative">

      {/* Header */}
      <div className="relative pb-2 flex justify-between items-start">
        {/* Logo Left */}
        <div className="w-1/4 text-left">
           {metadata?.logoUrlVAT && <img src={metadata.logoUrlVAT} alt="Logo" crossOrigin="anonymous" className="max-w-[120px] max-h-[80px] object-contain" />}
        </div>

        {/* Center Title */}
        <div className="flex-1 text-center">
          <h1 className="m-0 text-[18px] font-bold uppercase">Hóa đơn giá trị gia tăng</h1>
          <div className="italic">(VAT INVOICE)</div>
          <div className="mt-1 font-bold">Bản thể hiện của hóa đơn điện tử</div>
          <div className="italic">(Electronic invoice display)</div>
          <div className="mt-2">
            Ngày <span className="italic">(date)</span> {printDay} tháng <span className="italic">(month)</span> {printMonth} năm <span className="italic">(year)</span> {printYear}
          </div>
        </div>

        {/* Right Info */}
        <div className="w-1/4 text-right">
          <div className="flex justify-end gap-2">
            <span>Ký hiệu <span className="italic">(Serial)</span>:</span>
            <span className="font-bold">{seller.invoiceSeries}</span>
          </div>
          <div className="flex justify-end gap-2 mt-1">
            <span>Số <span className="italic">(Invoice No)</span>:</span>
            <span className="font-bold">{receipt.invoiceNumber}</span>
          </div>
        </div>
      </div>

      {/* Seller Info */}
      <div className="border-t border-black pt-1 pb-1">
        <div><span className="font-bold">Đơn vị bán hàng <span className="italic">(Seller)</span>:</span> {seller.legalName}</div>
        <div><span className="font-bold">Mã số thuế <span className="italic">(Tax code)</span>:</span> <span className="font-bold">{seller.taxCode}</span></div>
        <div><span className="font-bold">Địa chỉ <span className="italic">(Address)</span>:</span> {seller.address}</div>
        <div><span className="font-bold">Tên cửa hàng <span className="italic">(Store's name)</span>:</span> {seller.storeName}</div>
        <div><span className="font-bold">Địa chỉ cửa hàng <span className="italic">(Store's adress)</span>:</span> {textValue(raw.sellerInfo?.storeAddress, seller.address)}</div>
      </div>

      {/* Buyer Info */}
      <div className="border-t border-black pt-1 pb-1">
        <div><span className="font-bold">Họ tên người mua hàng <span className="italic">(Buyer)</span>:</span> {buyer.name}</div>
        <div><span className="font-bold">Tên đơn vị <span className="italic">(Company's name)</span>:</span> {buyer.legalName}</div>
        <div><span className="font-bold">Địa chỉ <span className="italic">(Address)</span>:</span> {buyer.address}</div>
        <div><span className="font-bold">Mã số thuế <span className="italic">(Tax code)</span>:</span> {buyer.taxCode}</div>
        <div className="flex justify-between w-[80%]">
          <div><span className="font-bold">Phương thức thanh toán <span className="italic">(Payment method)</span>:</span> {paymentName}</div>
          <div><span className="font-bold">Số tài khoản <span className="italic">(Bank account)</span>:</span> </div>
        </div>
        <div><span className="font-bold">Ghi chú <span className="italic">(Note)</span>:</span> </div>

        {/* Extra data section (kept as requested) */}
        <div className="grid grid-cols-2 mt-1 text-[11px]">
            <div><span className="font-bold">SĐT:</span> {buyer.phone !== '—' ? buyer.phone : customer.phone}</div>
            <div><span className="font-bold">Email:</span> {buyer.email !== '—' ? buyer.email : customer.email}</div>
            <div><span className="font-bold">Mã KH:</span> {customer.code}</div>
            <div><span className="font-bold">Kênh bán:</span> {receipt.salesChannel}</div>
            <div><span className="font-bold">Mã đơn hàng:</span> {receipt.uuid}</div>
        </div>
      </div>

      {/* Table */}
      <table className="w-full border-collapse text-left border border-black mt-1">
        <thead>
          <tr>
            <th className="border border-black p-1 text-center font-bold">STT<br/><span className="italic font-normal">(No.)</span></th>
            <th className="border border-black p-1 text-center font-bold">Mã hàng<br/><span className="italic font-normal">(Item code)</span></th>
            <th className="border border-black p-1 text-center font-bold w-1/3">Tên hàng hóa, dịch vụ<br/><span className="italic font-normal">(Description)</span></th>
            <th className="border border-black p-1 text-center font-bold">Đơn<br/>vị tính<br/><span className="italic font-normal">(Unit)</span></th>
            <th className="border border-black p-1 text-center font-bold">Số lượng<br/><span className="italic font-normal">(Quantity)</span></th>
            <th className="border border-black p-1 text-center font-bold">Đơn giá<br/><span className="italic font-normal">(Unit price)</span></th>
            <th className="border border-black p-1 text-center font-bold">Thành tiền<br/><span className="italic font-normal">(Amount)</span></th>
          </tr>
        </thead>
        <tbody>
          {items.map((item: any, index: number) => (
            <tr key={`${item.sku}-${index}`}>
              <td className="border border-black p-1 text-center">{index + 1}</td>
              <td className="border border-black p-1 text-center font-mono">{textValue(item.sku)}</td>
              <td className="border border-black p-1">{textValue(item.productName)}</td>
              <td className="border border-black p-1 text-center">{textValue(item.unit)}</td>
              <td className="border border-black p-1 text-right">{numberValue(item.quantity)}</td>
              <td className="border border-black p-1 text-right">{money(item.price)}</td>
              <td className="border border-black p-1 text-right">{money(item.total)}</td>
            </tr>
          ))}

        </tbody>
        <tfoot>
            <tr>
              <td colSpan={6} className="border border-black p-1 text-right font-bold">Cộng tiền hàng <span className="italic font-normal">(Total Item Amount):</span></td>
              <td className="border border-black p-1 text-right">{money(subtotal)}</td>
            </tr>
            {discountTotal > 0 && (
              <tr>
                <td colSpan={6} className="border border-black p-1 text-right font-bold">Tổng tiền chiết khấu <span className="italic font-normal">(Total Discount Amount):</span></td>
                <td className="border border-black p-1 text-right">{money(discountTotal)}</td>
              </tr>
            )}
            <tr>
              <td colSpan={2} className="border border-black p-1 text-center font-bold">Thuế suất GTGT<br/><span className="italic font-normal">(VAT rate): {vatPercentage} %</span></td>
              <td colSpan={4} className="border border-black p-1 text-right font-bold">Tổng thuế GTGT <span className="italic font-normal">(Total VAT Amount):</span></td>
              <td className="border border-black p-1 text-right">{money(vatTotal)}</td>
            </tr>
            <tr>
              <td colSpan={6} className="border border-black p-1 text-right font-bold">Tổng cộng tiền thanh toán <span className="italic font-normal">(Total amount):</span></td>
              <td className="border border-black p-1 text-right font-bold">{money(totalAmount)}</td>
            </tr>
        </tfoot>
      </table>

      {/* Amount in words */}
      <div className="pt-2 pb-2 border-b border-black">
        <div><span className="font-bold">Số tiền viết bằng chữ <span className="italic font-normal">(Amount in words):</span></span> {amountInWords}</div>
      </div>

      {/* Signatures */}
      <div className="grid grid-cols-3 text-center mt-2 pb-24">
        <div>
          <div className="font-bold">Khách</div>
          <div className="italic text-[11px]">(Ký, ghi rõ họ tên)</div>
          <div className="mt-12 font-bold">{buyer.name}</div>
        </div>
        <div>
          <div className="font-bold">Thu ngân</div>
          <div className="italic text-[11px]">(Ký, ghi rõ họ tên)</div>
          <div className="mt-12 font-bold">{employee.name}</div>
        </div>
        <div>
          <div className="font-bold">Quản lý ca</div>
          <div className="italic text-[11px]">(Ký, ghi rõ họ tên)</div>
          <div className="mt-12"></div>
        </div>
      </div>
    </section>
  );

  const k80Receipt = (
    <section className="print-receipt mx-auto bg-white text-slate-950 shadow-lg border border-slate-300 p-4 font-mono text-[11px] leading-tight">
      <header className="text-center border-b border-dashed border-slate-900 pb-2">
        <div className="font-black text-[12px] font-sans">Công Ty TNHH SX HTD Bình Tiên</div>
        <div className="font-black text-[16px] font-sans">BITI'S</div>
        <div className="mt-1 font-bold uppercase">{seller.storeName}</div>
        <div className="mt-1 text-[10px]">{seller.address}</div>
        <div className="mt-1 text-[10px]">MST: {seller.taxCode}</div>
      </header>

      <section className="border-b border-dashed border-slate-900 py-2 text-center">
        <div className="font-black uppercase font-sans text-[14px]">Phiếu thanh toán</div>
      </section>

      <section className="border-b border-dashed border-slate-900 py-2 text-[10px]">
        <div className="flex justify-between gap-2"><span>Số chứng từ</span><strong className="text-right">{receipt.number}</strong></div>
        <div className="flex justify-between gap-2"><span>Khách hàng</span><strong className="text-right">{customer.name}</strong></div>
        <div className="flex justify-between gap-2"><span>Điện thoại</span><strong>{customer.phone}</strong></div>
        <div className="flex justify-between gap-2"><span>Hạng thẻ</span><strong>{customer.tier}</strong></div>
        <div className="flex justify-between gap-2"><span>Thu ngân</span><strong className="text-right">{employee.name}</strong></div>
        <div className="flex justify-between gap-2"><span>Ca</span><strong>{employee.shift}</strong></div>
        <div className="flex justify-between gap-2"><span>Ngày in</span><strong className="text-right">{receipt.time}</strong></div>
      </section>

      <section className="border-b border-slate-900 py-2">
        <div className="grid grid-cols-12 border-b border-slate-400 pb-1 text-[10px] font-bold uppercase">
          <div className="col-span-7">Hàng hóa</div>
          <div className="col-span-2 text-center">SL</div>
          <div className="col-span-3 text-right">Tiền</div>
        </div>
        <div className="space-y-2 pt-2">
          {items.map((item: any, index: number) => (
            <div key={`${item.sku}-k80-${index}`}>
              <div className="font-bold">{index + 1}. {textValue(item.productName)}</div>
              <div className="text-[9px] text-slate-600">SKU: {textValue(item.sku)} · {textValue(item.barcode)}</div>
              <div className="grid grid-cols-12">
                <div className="col-span-7">{money(item.price)}</div>
                <div className="col-span-2 text-center">{numberValue(item.quantity)}</div>
                <div className="col-span-3 text-right font-bold">{money(item.total)}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="border-b border-double border-slate-900 py-2 space-y-1">
        <div className="flex justify-between"><span>Tổng lượng hàng</span><strong>{totalQuantity}</strong></div>
        <div className="flex justify-between"><span>Cộng tiền hàng</span><strong>{money(subtotal)}</strong></div>
        {discountTotal > 0 && <div className="flex justify-between"><span>Tổng tiền chiết khấu</span><strong>{money(discountTotal)}</strong></div>}
        <div className="flex justify-between"><span>Tổng thuế GTGT (VAT)</span><strong>{money(vatTotal)}</strong></div>
        <div className="flex justify-between text-[13px] font-black border-t border-slate-900 pt-1"><span>Tổng cộng</span><span>{money(totalAmount)}</span></div>
        <div className="flex justify-between"><span>Thanh toán</span><strong>{paymentName}</strong></div>
        <div className="flex justify-between"><span>Khách đưa</span><strong>{money(paidAmount)}</strong></div>
        <div className="flex justify-between"><span>Phiếu quà tặng</span><strong>{money(voucherAmount)}</strong></div>
        <div className="flex justify-between"><span>Trả lại</span><strong>{money(changeAmount)}</strong></div>
      </section>

      <footer className="pt-3 text-center text-[10px]">
        <div className="font-mono tracking-widest border border-slate-300 py-1">*UUID: {receipt.uuid}*</div>
        <div className="mt-1">Khách hàng vui lòng giữ hóa đơn tính tiền để bảo hành sản phẩm.</div>
        <div className="mt-1">Sản phẩm được đổi trong vòng 7 ngày khi còn nguyên tem nhãn chưa qua sử dụng.</div>
        <div className="mt-1">* HÀNG GIẢM GIÁ VUI LÒNG KHÔNG ĐỔI TRẢ.</div>
        <div className="mt-1">* SẢN PHẨM CỦA QUÝ KHÁCH SẼ ĐƯỢC MIỄN PHÍ KHI KHÔNG CÓ TRÊN HÓA ĐƠN.</div>
        <div className="mt-1">* Bill có giá trị xuất hóa đơn tại thời điểm thanh toán.</div>
        <div className="mt-1">Cảm ơn Quý khách và hẹn gặp lại.</div>
      </footer>
    </section>
  );

  const renderInvoiceContent = (): React.JSX.Element | React.JSX.Element[] | null => {
    if (isLoading) {
      if (showInvoiceLoadingSkeleton) {
        return <DataSectionSkeleton rows={5} titleKey="invoice_loading_title" className="no-print min-h-[360px]" />;
      } else {
        return null;
      }
    } else if (error) {
      return (
        <div className="no-print flex min-h-[260px] flex-col items-center justify-center gap-2 text-center text-rose-600">
          <ExclamationCircleOutlined className="text-2xl" />
          <div className="font-bold">{t('pi_load_error')}</div>
          <div className="text-xs text-slate-500">{error}</div>
        </div>
      );
    } else if (activeTab === 'vat') {
      return a4Invoice;
    } else {
      return Array.from(
        {
          length: safeCopyCount
        },
        (_, i) => (
          <div key={i} className="receipt-copy">
            {k80Receipt}
          </div>
        )
      );
    }
  };
  const invoiceContent = renderInvoiceContent();

  const printContent = (
    <div className="print-root">
      {printStyles}
      <div className="print-content bg-white">{invoiceContent}</div>
    </div>
  );

  // Chỉ mount portal khi Modal mở -> tránh in nhầm trang trắng / lẫn nội dung ẩn.
  const printPortal = typeof document === 'undefined' || !open
    ? null
    : createPortal(printContent, document.body);

  const documentContent = <PrintDocumentPreview a4={activeTab === 'vat' && !isLoading && !error}>{invoiceContent}</PrintDocumentPreview>;

  // Nhiều máy cùng phía -> cho chọn in máy nào.
  const chooserModal = (
    <Modal
      open={chooserOpen}
      onCancel={() => setChooserOpen(false)}
      width={440}
      centered
      title={<span className="font-bold">{t('pi_choose_printer')}</span>}
      footer={[<Button key="cancel" onClick={() => setChooserOpen(false)}>{t('cancel')}</Button>]}
    >
      <div className="flex flex-col gap-2">
        {chooserDevices.map(device => (
          <Button
            key={device.id}
            block
            loading={isPrinting}
            onClick={() => handleChoosePrinter(device)}
          >
            {device.name}
          </Button>
        ))}
      </div>
    </Modal>
  );

  const configModal = (
    <PrinterConfigModal
      open={printerModalOpen}
      config={printerConfig}
      statuses={printerStatuses}
      onClose={() => setPrinterModalOpen(false)}
      onSave={(config, statuses) => {
        setPrinterConfig(config);
        setPrinterStatuses(statuses);
        setPrinterModalOpen(false);
      }}
      onTestPdf={handleTestPdf}
    />
  );

  const pdfPreview = (
    <PdfPreviewModal
      open={pdfPreviewOpen}
      blob={pdfBlob}
      fileName={pdfFileName}
      onClose={() => setPdfPreviewOpen(false)}
      onDownload={() => pdfBlob && downloadBlob(pdfBlob, pdfFileName, { revokeDelayMs: DOWNLOAD_REVOKE_DELAY_MS.DOCUMENT })}
    />
  );

  if (!isModal) return (<>{printPortal}{documentContent}{pdfPreview}{configModal}{chooserModal}</>);
  if (!open) return (<>{printPortal}{pdfPreview}{configModal}{chooserModal}</>);

  return (
    <>
    {printPortal}
    {pdfPreview}
    {configModal}
    {chooserModal}
    <Modal
      open={open}
      onCancel={onClose}
      width={activeTab === 'vat' ? 920 : 620}
      style={{ maxWidth: 'calc(100vw - 16px)', top: 12 }}
      centered
      styles={{ body: { padding: 12 } }}
      title={
        <div className="no-print flex flex-col gap-2 border-b border-slate-100 pb-3 pr-8 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2 font-bold text-slate-800">
            <PrinterOutlined className="text-blue-600" />
            <span>{t('pi_print_doc', { n: receipt.number })}</span>
          </div>
          <Tabs
            activeKey={activeTab}
            onChange={key => setActiveTab(key as 'pos' | 'vat')}
            size="small"
            className="-mb-3"
            items={[
              { key: 'pos', label: `Nhiệt ${paperWidth.toUpperCase()}` },
              { key: 'vat', label: 'VAT A4' },
            ]}
          />
        </div>
      }
      footer={
        <div className="no-print flex w-full flex-col gap-3 border-t border-slate-100 pt-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span>{t('pi_doc_code')}</span>
            <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono">{effectiveReceipt}</code>
            <Tooltip title={lastRefreshAt ? t('pi_refreshed_at', { t: lastRefreshAt }) : t('pi_refresh_ui')}>
              <Button size="small" type="text" icon={<ReloadOutlined />} onClick={handleLocalRefresh}>{t('pi_refresh')}</Button>
            </Tooltip>
          </div>

          <Space wrap className="justify-center sm:justify-end">
            <Button icon={<SettingOutlined />} onClick={() => {
              setPrinterConfig(loadPrinterConfig());
              setPrinterStatuses(loadPrinterStatuses());
              setPrinterModalOpen(true);
            }}>
              {t('pi_settings')}
            </Button>
            <Button onClick={onClose}>{t('pi_close')}</Button>
            <Button icon={<DownloadOutlined />} onClick={handleBrowserPrint}>
              PDF
            </Button>
            <Button
              type="primary"
              icon={<ThunderboltOutlined />}
              loading={isPrinting}
              onClick={handleDirectPrint}
            >
              {t('pi_quick')}
            </Button>
          </Space>
        </div>
      }
    >
      {documentContent}
    </Modal>
    </>
  );
};

export default PrintInvoice;
