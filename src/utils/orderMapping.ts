import type { ReceiptSummary, ReceiptDetailPayment } from '@/types/receiptContracts';
import metadata from '../../metadata.json';
import { scalarText } from './text';
import {
  OrderSummaryRow,
  OrderDetailViewModel,
  OrderLineItemViewModel,
  OrderPaymentSplit,
} from '@/types/orderModels';

const ORDER_STATUS_LABELS = new Map<unknown, 'Đã hoàn thành' | 'Đã hủy'>([
  ['completed', 'Đã hoàn thành'],
  ['cancelled', 'Đã hủy'],
]);

export function cleanSiteCode(rawSite?: string | number | null): string {
  if (!rawSite || rawSite === 'null' || rawSite === 'undefined') return 'null';
  const str = String(rawSite).trim();
  if (/^\d{3,6}$/.test(str)) return str;
  const match = /\d{3,6}/.exec(str);
  if (match) return match[0];
  if (str.toUpperCase().startsWith('POS ')) return str.substring(4).trim() || 'null';
  return str || 'null';
}

function toDisplayText(value: unknown): string {
  if (value === undefined || value === null || value === 'null' || value === 'undefined') {
    return '';
  }

  if (Array.isArray(value)) {
    return value.map(toDisplayText).filter(Boolean).join('/');
  }

  if (typeof value === 'object') {
    return '';
  }

  return scalarText(value).trim();
}

function readReceiptText(values: Array<string | number | boolean | null | undefined>): string | undefined {
  const value = values.find((item) => Boolean(item) && item !== 'null');
  return value === undefined ? undefined : String(value);
}

function mapReceiptIdentity(raw: any) {
  const site = readReceiptText([raw.siteCode, raw.storeId]);
  const storeId = site !== undefined ? cleanSiteCode(site) : cleanSiteCode(raw.receiptInfo?.salesChannel || '1000');
  const id =
    readReceiptText([raw.receiptNumber, raw.receiptInfo?.receiptNumber, raw.id]) ??
    `HD-${Math.floor(100000 + Math.random() * 900000)}`;
  const invoiceNo = readReceiptText([raw.invoiceNumber, raw.receiptInfo?.invoiceNumber, raw.invoiceNo]) ?? 'Chưa xuất';
  const invoiceId =
    readReceiptText([raw.originalInvoiceId, raw.receiptInfo?.originalInvoiceId, raw.invoiceNo]) ?? 'null';
  const statusInvoice = toDisplayText(raw.statusInvoice ?? raw.StatusInvoice ?? raw.receiptInfo?.statusInvoice);
  const statusOriginalInvoiceId = toDisplayText(
    raw.statusOriginalInvoiceId ?? raw.StatusOriginalInvoiceId ?? raw.receiptInfo?.statusOriginalInvoiceId,
  );
  return { storeId, id, invoiceNo, invoiceId, statusInvoice, statusOriginalInvoiceId };
}

function mapReceiptPayment(raw: any) {
  let paymentInfo:
    { paymentMethod?: string; bankCode?: string; transactionCode?: string; transactionStatus?: string } | undefined;
  let qrDetails: string[] = [];

  const pmRaw =
    raw.payment?.paymentMethod ??
    raw.payment?.PaymentMethod ??
    raw.paymentMethod ??
    raw.PaymentMethod ??
    raw.paymentType;
  const bcRaw = raw.payment?.bankCode ?? raw.payment?.BankCode ?? raw.bankCode ?? raw.BankCode;
  const tcRaw =
    raw.payment?.transactionCode ??
    raw.payment?.TransactionCode ??
    raw.transactionCode ??
    raw.TransactionCode ??
    raw.qrTransactionId;
  const stRaw =
    raw.payment?.transactionStatus ??
    raw.payment?.TransactionStatus ??
    raw.transactionStatus ??
    raw.TransactionStatus ??
    raw.paymentStatus ??
    raw.PaymentStatus;

  const pm = toDisplayText(pmRaw);
  const bc = toDisplayText(bcRaw);
  const tc = toDisplayText(tcRaw);
  const st = toDisplayText(stRaw);

  if (pm || bc || tc || st) {
    paymentInfo = {
      paymentMethod: pm,
      bankCode: bc,
      transactionCode: tc,
      transactionStatus: st,
    };

    if (pm) qrDetails.push(`PaymentMethod: ${pm}`);
    if (bc) qrDetails.push(`BankCode: ${bc}`);
    if (tc) qrDetails.push(`TransactionCode: ${tc}`);
    if (st) qrDetails.push(`TransactionStatus: ${st}`);
  } else if (Array.isArray(raw.qrDetails)) {
    qrDetails = raw.qrDetails.map(toDisplayText).filter(Boolean);
  } else if (raw.qrTransactionId && raw.qrTransactionId !== 'N/A') {
    qrDetails = [String(raw.qrTransactionId)];
  }

  return { paymentInfo, qrDetails };
}

function receiptTextOrDefault(value: string | number | boolean | null | undefined, fallback: string): string {
  return value && value !== 'null' ? String(value) : fallback;
}

function mapReceiptPeople(raw: any, storeId: string) {
  // Customer can have customerName: null, phoneNumber: null
  const custObj = raw.customer && typeof raw.customer === 'object' ? raw.customer : {};
  const rawCustName = custObj.customerName ?? (typeof raw.customer === 'string' ? raw.customer : null);
  const customer = receiptTextOrDefault(rawCustName, 'Khách mua hàng');

  const rawCustCode = custObj.customerCode ?? raw.customerCode;
  const customerCode = receiptTextOrDefault(rawCustCode, `SYS00000000000000${storeId}`);

  const rawPhone = custObj.phoneNumber ?? custObj.phone ?? raw.phone;
  const phone = receiptTextOrDefault(rawPhone, 'Chưa cập nhật');

  // Employee can have employeeName: null, employeeCode: null
  const empObj = raw.employee && typeof raw.employee === 'object' ? raw.employee : {};
  const rawEmpName = empObj.employeeName ?? (typeof raw.employee === 'string' ? raw.employee : null);
  const employee = receiptTextOrDefault(rawEmpName, `Thu ngân ${storeId}`);

  const rawEmpCode = empObj.employeeCode ?? raw.employeeCode;
  const employeeCode = receiptTextOrDefault(rawEmpCode, 'null');

  return { customer, customerCode, phone, employee, employeeCode };
}

function calculateReceiptDiscount(raw: any, totalAmount: number) {
  let discountVal = 0;
  // Calculate discount amount in VND correctly
  let pctVal = Number(raw.discountPercentage ?? raw.DiscountPercentage ?? 0) || 0;
  const sourceDiscount = raw.totalDiscount ?? raw.TotalDiscount;
  if (sourceDiscount !== undefined && sourceDiscount !== null) {
    const total = Number(sourceDiscount) || 0;
    if (total > 0 && total <= 100 && pctVal === 0 && raw.lineDiscount === undefined && raw.discount === undefined) {
      pctVal = total;
      discountVal = Math.round((totalAmount * total) / 100);
    } else {
      discountVal = total;
    }
  } else if (raw.lineDiscount !== undefined && raw.lineDiscount !== null) {
    discountVal = Number(raw.lineDiscount) || 0;
  } else if (raw.discount !== undefined && raw.discount !== null) {
    discountVal = Number(raw.discount) || 0;
  } else if (pctVal > 0) {
    discountVal = Math.round((totalAmount * pctVal) / 100);
  }

  return { pctVal, discountVal };
}

function mapReceiptDiscounts(raw: any) {
  let discountsList: string[] = [];
  const promoRawStr = raw.promotions?.promotionNote || raw.promotionNote;
  if (promoRawStr) {
    discountsList = String(promoRawStr)
      .split(',')
      .map((s: string) => s.trim())
      .filter(Boolean);
  } else if (Array.isArray(raw.discountsList)) {
    discountsList = raw.discountsList.filter(Boolean);
  }

  const totalAmount = Number(raw.receiptTotals?.totalAmount ?? raw.totalAmount ?? raw.total ?? 0);
  const { pctVal, discountVal } = calculateReceiptDiscount(raw, totalAmount);

  let promotionNote: any;
  if (raw.promotions?.promotionNote !== undefined && raw.promotions?.promotionNote !== null) {
    promotionNote = String(raw.promotions.promotionNote);
  } else if (raw.promotionNote !== undefined && raw.promotionNote !== null) {
    promotionNote = String(raw.promotionNote);
  } else if (raw.PromotionNote !== undefined && raw.PromotionNote !== null) {
    promotionNote = String(raw.PromotionNote);
  } else {
    promotionNote = raw.promotion || (discountsList.length > 0 ? discountsList.join(', ') : '');
  }

  return { discountsList, totalAmount, pctVal, discountVal, promotionNote };
}

function readReceiptSapStatus(raw: any): number {
  const sapSyncObj = raw.activityLog?.sapSync || raw.activity_log?.sapSync;
  let sapStatus: number;
  if (sapSyncObj?.status !== undefined) {
    if (sapSyncObj.status) {
      sapStatus = 1;
    } else {
      sapStatus = 0;
    }
  } else if (raw.statusSap !== undefined && raw.statusSap !== null) {
    if (raw.statusSap) {
      sapStatus = 1;
    } else {
      sapStatus = 0;
    }
  } else if (raw.sapStatus !== undefined) {
    if (raw.sapStatus === true) {
      sapStatus = 1;
    } else if (raw.sapStatus === false) {
      sapStatus = 0;
    } else {
      sapStatus = Number(raw.sapStatus);
    }
  } else {
    sapStatus = 0;
  }

  return sapStatus;
}

function formatReceiptDiscountType(percentage: number, codes: string[]): string {
  if (percentage > 0) return `${percentage}%`;
  return codes.length > 0 ? 'Khuyến mãi' : 'Không';
}

function readReceiptTime(raw: any): string {
  if (raw.receiptInfo?.receiptTime) return String(raw.receiptInfo.receiptTime).replace('T', ' ');
  if (raw.transactionDateTime) return String(raw.transactionDateTime).replace('T', ' ');
  return raw.time || new Date().toISOString().replace('T', ' ').substring(0, 19);
}

export class OrderMapper {
  /**
   * Trích xuất danh sách đơn hàng từ bất kỳ định dạng JSON trả về nào từ Backend:
   * 1. Response chuẩn: { success: true, data: [...] }
   * 2. Response đơn: { success: true, data: {...} }
   * 3. Trực tiếp mảng: [ {...}, {...} ]
   * 4. Trực tiếp object: { siteCode: ... }
   */
  static extractOrderItems(parsed: any): ReceiptSummary[] {
    if (!parsed) return [];

    if (typeof parsed === 'object' && parsed !== null && 'data' in parsed && parsed.data !== undefined) {
      if (Array.isArray(parsed.data)) {
        return parsed.data;
      } else if (parsed.data && typeof parsed.data === 'object') {
        return [parsed.data];
      }
    }

    if (Array.isArray(parsed)) {
      return parsed;
    }

    if (typeof parsed === 'object') {
      return [parsed];
    }

    return [];
  }

  /**
   * Ánh xạ (Map) một đối tượng Backend Order JSONB sang OrderSummaryRow cho giao diện Bảng
   */
  static fromBackendJsonb(raw: any, keyIndex?: string): OrderSummaryRow {
    if (!raw) {
      raw = {};
    }

    if (
      raw.id &&
      raw.storeId &&
      !raw.siteCode &&
      !raw.receiptNumber &&
      raw.customer &&
      typeof raw.customer === 'string'
    ) {
      return {
        ...raw,
        storeId: cleanSiteCode(raw.storeId),
        key: raw.key || keyIndex || String(Math.random()),
      };
    }

    const { storeId, id, invoiceNo, invoiceId, statusInvoice, statusOriginalInvoiceId } = mapReceiptIdentity(raw);

    const { paymentInfo, qrDetails } = mapReceiptPayment(raw);

    const { customer, customerCode, phone, employee, employeeCode } = mapReceiptPeople(raw, storeId);

    const { discountsList, totalAmount, pctVal, discountVal, promotionNote } = mapReceiptDiscounts(raw);
    const lineDiscount = discountVal;
    const discount = discountVal;
    const totalDiscount = discountVal;

    const sapStatus = readReceiptSapStatus(raw);

    const status = raw.status !== undefined ? raw.status : null; // null -> Auto Hoàn thành

    let statusVAT: boolean | undefined;
    if (raw.StatusVAT !== undefined) {
      statusVAT = Boolean(raw.StatusVAT);
    } else if (raw.statusVAT !== undefined) {
      statusVAT = Boolean(raw.statusVAT);
    } else {
      statusVAT = undefined;
    }

    const calculatedQty =
      Array.isArray(raw.lineItems) && raw.lineItems.length > 0
        ? raw.lineItems.reduce((acc: number, item: any) => acc + Number(item.quantity || 1), 0)
        : 1;

    const result: OrderSummaryRow = {
      key: keyIndex || String(Math.random()),
      id,
      storeId,
      invoiceNo,
      invoiceId,
      statusInvoice,
      statusOriginalInvoiceId,
      caseCode: raw.receiptInfo?.businessType || raw.transactionType || raw.caseCode || 'PXHH',
      customer,
      customerCode,
      phone,
      employee,
      employeeCode,
      shiftName: raw.employee?.shiftName !== undefined ? raw.employee.shiftName : raw.shiftName,
      total: totalAmount,
      quantity: raw.quantity !== undefined && raw.quantity !== null ? Number(raw.quantity) : calculatedQty,
      lineDiscount,
      totalDiscount,
      discount,
      discountsList,
      discountType: formatReceiptDiscountType(pctVal, discountsList),
      promotion: promotionNote || 'Không',
      promotionNote,
      time: readReceiptTime(raw),
      qrTransactionId: qrDetails[0] || raw.qrTransactionId || 'N/A',
      qrDetails,
      paymentInfo,
      sapStatus,
      status,
      statusVAT,
      rid: `REQ-${id.slice(-5)}`,
      vatType: 'Doanh nghiệp',
      rawJsonb: raw,
    };

    result.parsedPayment = parsePaymentDetails(result);
    return result;
  }

  /**
   * Parse chuỗi JSON backend (Response API hoặc JSONB Array) thành danh sách OrderSummaryRow
   */
  static parseAndMap(jsonString: string): OrderSummaryRow[] {
    const parsed = JSON.parse(jsonString);
    const rawItems = OrderMapper.extractOrderItems(parsed);
    return rawItems.map((item, index) => OrderMapper.fromBackendJsonb(item, `JSONB-${Date.now()}-${index}`));
  }
}

/**
 * Parses discount codes string into separate display lines according to type (separated by comma)
 * and multiple codes of the same type (separated by hyphen).
 * Example: GotIt:0147146659-8661368202-2184040777-6828558469-2000031909,Loyalty:BIHX0BW0T995IQW7OC
 * Returns:
 *   GotIt:0147146659
 *   -8661368202
 *   -2184040777
 *   -6828558469
 *   -2000031909,
 *   Loyalty:BIHX0BW0T995IQW7OC
 */
export function parseDiscountCodesToLines(rawStr: string): string[] {
  if (!rawStr?.trim()) return [];

  const types = rawStr
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const resultLines: string[] = [];

  types.forEach((typeStr, typeIndex) => {
    const isLastType = typeIndex === types.length - 1;
    const parts = typeStr.split('-');

    parts.forEach((part, partIndex) => {
      const isFirstPart = partIndex === 0;
      const isLastPartInType = partIndex === parts.length - 1;

      let lineText = isFirstPart ? part : `-${part}`;
      if (isLastPartInType && !isLastType) {
        lineText += ',';
      }
      resultLines.push(lineText);
    });
  });

  return resultLines;
}

/**
 * Trích xuất các trường thông tin thanh toán từ paymentInfo hoặc qrDetails
 */
const PAYMENT_DETAIL_LABELS = [
  ['PaymentMethod: ', 'paymentMethod'],
  ['BankCode: ', 'bankCode'],
  ['TransactionCode: ', 'transactionCode'],
  ['TransactionStatus: ', 'transactionStatus'],
] as const;

function parsePaymentLabel(item: string) {
  const entry = PAYMENT_DETAIL_LABELS.find(([prefix]) => item.startsWith(prefix));
  if (!entry) return null;
  return { field: entry[1], value: item.slice(entry[0].length).trim() };
}

export function parsePaymentDetails(record: OrderSummaryRow): {
  paymentMethod: string;
  bankCode: string;
  transactionCode: string;
  transactionStatus: string;
  hasInfo: boolean;
  rawList: string[];
} {
  if (record.parsedPayment) {
    return record.parsedPayment;
  }

  let pm = toDisplayText(
    record.paymentInfo?.paymentMethod ||
      record.paymentMethod ||
      record.rawJsonb?.paymentMethod ||
      record.rawJsonb?.payment?.paymentMethod,
  );
  let bc = toDisplayText(
    record.paymentInfo?.bankCode || record.bankCode || record.rawJsonb?.bankCode || record.rawJsonb?.payment?.bankCode,
  );
  let tc = toDisplayText(
    record.paymentInfo?.transactionCode ||
      record.transactionCode ||
      record.rawJsonb?.transactionCode ||
      record.rawJsonb?.payment?.transactionCode,
  );
  let st = toDisplayText(
    record.paymentInfo?.transactionStatus ||
      record.transactionStatus ||
      record.paymentStatus ||
      record.rawJsonb?.transactionStatus ||
      record.rawJsonb?.payment?.transactionStatus,
  );
  const rawList: string[] = [];

  const fields = { paymentMethod: pm, bankCode: bc, transactionCode: tc, transactionStatus: st };
  for (const rawItem of record.qrDetails ?? []) {
    const item = toDisplayText(rawItem);
    if (!item) continue;
    const parsed = parsePaymentLabel(item);
    if (parsed) fields[parsed.field] ||= parsed.value;
    else rawList.push(item);
  }
  ({ paymentMethod: pm, bankCode: bc, transactionCode: tc, transactionStatus: st } = fields);

  const hasInfo = Boolean(pm || bc || tc || st || rawList.length > 0);
  return { paymentMethod: pm, bankCode: bc, transactionCode: tc, transactionStatus: st, hasInfo, rawList };
}

const ROW_TEXT_STR: Record<'vi' | 'en', Record<string, string>> = {
  vi: {
    store: 'Mã cửa hàng',
    receipt: 'Số chứng từ',
    invoice: 'Số hóa đơn',
    qr: 'Mã giao dịch Qr',
    customer: 'Khách hàng',
    custCode: 'Mã',
    phone: 'SĐT',
    employee: 'Nhân viên',
    qty: 'Lượng hàng',
    discount: 'Chiết khấu',
    promo: 'Mã giảm giá',
    total: 'Thực thu',
    shift: 'Tên ca',
    shiftDefault: 'Ca Sáng',
    kase: 'Tên vụ việc',
    time: 'Giờ chứng từ',
    sap: 'Trạng thái SAP',
    sapSynced: 'Đã đồng bộ',
    sapPending: 'Chờ',
    orderStatus: 'Trạng thái đơn',
    cancelled: 'Đã hủy',
    completed: 'Hoàn thành',
  },
  en: {
    store: 'Store',
    receipt: 'Voucher no.',
    invoice: 'Invoice no.',
    qr: 'QR transaction',
    customer: 'Customer',
    custCode: 'Code',
    phone: 'Phone',
    employee: 'Staff',
    qty: 'Quantity',
    discount: 'Discount',
    promo: 'Promo code',
    total: 'Net amount',
    shift: 'Shift',
    shiftDefault: 'Morning shift',
    kase: 'Case',
    time: 'Voucher time',
    sap: 'SAP status',
    sapSynced: 'Synced',
    sapPending: 'Pending',
    orderStatus: 'Order status',
    cancelled: 'Cancelled',
    completed: 'Completed',
  },
};

function formatCustomerContact(record: OrderSummaryRow, labels: Record<string, string>): string {
  const code = record.customerCode ? ` (${labels.custCode}: ${record.customerCode})` : '';
  const phone = record.phone ? ` - ${labels.phone}: ${record.phone}` : '';
  return `${record.customer || ''}${code}${phone}`;
}

export function formatOrderRowToText(record: OrderSummaryRow, lang?: string): string {
  const locale =
    String(lang || 'vi')
      .split('-')[0]
      .toLowerCase() === 'en'
      ? 'en'
      : 'vi';
  const L = ROW_TEXT_STR[locale];
  let qrText: string;
  if (record.qrDetails?.length) {
    qrText = record.qrDetails.join('; ');
  } else if (record.qrTransactionId && record.qrTransactionId !== 'N/A') {
    qrText = record.qrTransactionId;
  } else {
    qrText = 'N/A';
  }

  let discountsText: string;
  if (record.discountsList?.length) {
    discountsText = record.discountsList.join(', ');
  } else if (record.discount > 0) {
    discountsText = `-${record.discount.toLocaleString('vi-VN')} ₫`;
  } else {
    discountsText = '0 ₫';
  }

  const sapStatusText =
    record.sapStatus === 1 || record.sapStatus === '1' || record.sapStatus === true ? L.sapSynced : L.sapPending;

  let orderStatusText: string;
  if (record.status === 'cancelled') {
    orderStatusText = L.cancelled;
  } else if (record.status === 'completed' || record.status === null || record.status === undefined) {
    orderStatusText = L.completed;
  } else {
    orderStatusText = record.status;
  }

  return [
    `${L.store}: ${record.storeId || ''}`,
    `${L.receipt}: ${record.id || ''}`,
    `${L.invoice}: ${record.invoiceNo || ''}`,
    `${L.qr}: ${qrText}`,
    `${L.customer}: ${formatCustomerContact(record, L)}`,
    `${L.employee}: ${record.employee || ''}${record.employeeCode ? ' ('.concat(L.custCode, ': ').concat(record.employeeCode, ')') : ''}`,
    `${L.qty}: ${record.quantity || 1}`,
    `${L.discount}: ${(record.lineDiscount || 0).toLocaleString('vi-VN')} ₫`,
    `${L.promo}: ${discountsText}`,
    `${L.total}: ${(record.total || 0).toLocaleString('vi-VN')} ₫`,
    `${L.shift}: ${record.shiftName || L.shiftDefault}`,
    `${L.kase}: ${record.caseCode || 'PXHH'}`,
    `${L.time}: ${record.time || ''}`,
    `${L.sap}: ${sapStatusText}`,
    `${L.orderStatus}: ${orderStatusText}`,
  ].join('\n');
}

export function renderValue(val: unknown, fallback = 'Không có dữ liệu'): string {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (trimmed === '' || trimmed === 'null' || trimmed === 'undefined') return fallback;
    return trimmed;
  }
  return scalarText(val, fallback);
}

function mapReceiptItem(item: any, orderId: string): OrderLineItemViewModel {
  return {
    productName: renderValue(item.productName || item.name || item.title || item.product || `Sản phẩm (${orderId})`),
    sku: renderValue(item.productCode || item.sku || item.code),
    barcode: renderValue(item.barcode || item.barcodeNo),
    category: renderValue(
      item.categoryName
        ? `${renderValue(item.categoryCode, '')} - ${item.categoryName}`.trim()
        : item.categoryCode || item.category,
    ),
    unit: renderValue(item.unit || item.unitName, 'Đôi'),
    quantity: Number(item.quantity || item.qty || 1),
    price: Number(item.unitPrice || item.price || 0),
    discountPercentage: Number(item.discountPercentage || 0),
    discount: Number(item.discountAmount || item.discount || 0),
    vat: Number(item.vatAmount),
    total: Number(item.totalAmount || item.total || item.amount || 0),
  };
}

function readReceiptItems(raw: any, order: OrderSummaryRow): OrderLineItemViewModel[] {
  let itemsList: OrderLineItemViewModel[];
  const rawItems =
    [raw.lineItems, raw.items, raw.products, raw.details].find((value) => Array.isArray(value) && value.length > 0) ??
    [];

  if (rawItems.length > 0) {
    itemsList = rawItems.map((item: any) => mapReceiptItem(item, order.id));
  } else {
    itemsList = [
      {
        productName: `Sản phẩm đơn hàng (${order.id})`,
        sku: order.sku || 'N/A',
        barcode: order.barcode || 'N/A',
        category: 'Hàng hóa tiêu thụ',
        unit: 'Đôi',
        quantity: order.quantity || 1,
        price: order.total || 0,
        discountPercentage: order.discountPercentage || 0,
        discount: order.discount || 0,
        vat: order.total || 0,
        total: order.total || 0,
      },
    ];
  }

  return itemsList;
}

function readReceiptPaymentSplits(raw: any, order: OrderSummaryRow) {
  // Payments
  let paymentSplits: OrderPaymentSplit[] = [];
  let paymentMethodStr = 'Khác';
  let transactionIdStr = 'Không có dữ liệu';

  if (Array.isArray(raw.payments) && raw.payments.length > 0) {
    paymentSplits = raw.payments.map((p: ReceiptDetailPayment) => {
      const pm = renderValue(p.paymentMethodName || p.paymentMethodCode);
      const bc = renderValue(p.bankCode, '');
      const tc = renderValue(p.transactionCode, '');
      const ref = [bc, tc].filter(Boolean).join(' - ') || 'Không có dữ liệu';
      return {
        method: pm,
        amount: Number(p.amount || 0),
        reference: ref,
      };
    });
    const firstP = raw.payments[0];
    paymentMethodStr = renderValue(firstP.paymentMethodName || firstP.paymentMethodCode);
    transactionIdStr = renderValue(firstP.transactionCode);
  } else if (order.paymentInfo) {
    paymentMethodStr = renderValue(order.paymentInfo.paymentMethod);
    transactionIdStr = renderValue(order.paymentInfo.transactionCode);
  }

  return { paymentSplits, paymentMethodStr, transactionIdStr };
}

/** Preserve the receipt's explicit missing-data marker, including other falsy values. */
function receiptValueOr<T>(value: T, fallback: T): T {
  return value === 'Không có dữ liệu' ? fallback : value;
}

export function getOrderDetailFull(order: OrderSummaryRow): OrderDetailViewModel {
  if (!order) {
    order = {} as OrderSummaryRow;
  }

  const raw: any = order.rawJsonb || {};
  const v = (val: unknown, fallback = 'Không có dữ liệu') => renderValue(val, fallback);

  // Sub-objects in Backend JSON
  const sellerInfo = raw.sellerInfo || {};
  const receiptInfo = raw.receiptInfo || {};
  const customerInfo = raw.customer && typeof raw.customer === 'object' ? raw.customer : {};
  const invoiceInfo = raw.invoiceInfo || {};
  const receiptTotals = raw.receiptTotals || {};
  const promotionsInfo = raw.promotions || {};
  const employeeInfo = raw.employee && typeof raw.employee === 'object' ? raw.employee : {};
  const activityLog = raw.activityLog || {};

  // Store & Seller
  const site = v(sellerInfo.site);
  const storeName = v(sellerInfo.storeName ?? sellerInfo.sellerLegalName ?? order.storeId);
  const sellerLegalName = v(sellerInfo.sellerLegalName);
  const sellerTaxCode = v(sellerInfo.sellerTaxCode);
  const storeAddress = v(sellerInfo.storeAddress);
  const sellerAddressLine = v(sellerInfo.sellerAddressLine);
  const sellerWebsite = v(sellerInfo.sellerWebsite);
  const invoiceSeries = v(sellerInfo.invoiceSeries);
  const vatPercentage = v(sellerInfo.vatPercentage);

  // Receipt
  const receiptNumber = v(receiptInfo.receiptNumber ?? order.id);
  const invoiceNumber = v(receiptInfo.invoiceNumber ?? order.invoiceNo);
  const originalInvoiceId = v(receiptInfo.originalInvoiceId ?? order.invoiceId);
  const salesChannel = v(receiptInfo.salesChannel ?? order.storeId);
  const receiptTime = v(receiptInfo.receiptTime ?? order.time);
  const uuid = v(receiptInfo.uuid);
  const originalUuid = v(receiptInfo.originalUuid);
  const transactionName = v(receiptInfo.transactionName ?? order.caseCode ?? 'N/A');
  const businessType = v(receiptInfo.businessType ?? 'Bán Lẻ');

  // Customer
  const custCode = v(customerInfo.customerCode ?? order.customerCode);
  const custName = v(customerInfo.customerName ?? order.customer);
  const custPhone = v(customerInfo.phoneNumber ?? order.phone);
  const custEmail = v(customerInfo.email);
  const custDistrict = v(customerInfo.district);

  const membershipTier = v(customerInfo.membershipTier ?? 'Membership');

  // Invoice / Buyer
  const buyerName = v(invoiceInfo.buyerName);
  const buyerLegalName = v(invoiceInfo.buyerLegalName);
  const buyerTaxCode = v(invoiceInfo.buyerTaxCode);
  const buyerAddress = v(invoiceInfo.buyerAddressLine);
  const buyerPhone = v(invoiceInfo.buyerPhoneNumber);
  const buyerEmail = v(invoiceInfo.buyerEmail);
  const buyerCode = v(invoiceInfo.buyerCode);

  const itemsList = readReceiptItems(raw, order);

  // Totals
  const totalAmountVal = Number(receiptTotals.totalAmount ?? order.total ?? 0);
  const customerPaidAmountVal = Number(receiptTotals.customerPaidAmount) || totalAmountVal;
  const changeAmountVal = Number(receiptTotals.changeAmount ?? 0);

  const voucherAmountVal = Number(receiptTotals.voucherAmount ?? 0);

  const { paymentSplits, paymentMethodStr, transactionIdStr } = readReceiptPaymentSplits(raw, order);

  // Employees
  const empName = v(employeeInfo.employeeName ?? (typeof order.employee === 'string' ? order.employee : undefined));
  const empCode = v(employeeInfo.employeeCode ?? order.employeeCode);
  const shiftName = v(employeeInfo.shiftName ?? order.shiftName);

  // Activity Logs
  const receiptCreated = v(activityLog.receipt?.createdAt ?? order.time);
  const paymentCreated = v(activityLog.payment?.createdAt);
  const paymentLastUpdated = v(activityLog.payment?.lastUpdatedAt);

  const invoiceCreated = v(activityLog.invoice?.createdAt);
  const billPrinted = v(activityLog.billPrinting?.printedDate);
  const sapSyncTime = v(activityLog.sapSync?.createdTime);
  const sapSyncStatus = activityLog.sapSync?.status;
  const lastError = raw.lastError;

  const readOperationLogs = () => [
    {
      time: receiptCreated,
      action: 'Khởi tạo chứng từ bán lẻ POS',
      user: `${empName} (${empCode})`,
    },
    ...(paymentCreated !== 'Không có dữ liệu'
      ? [
          {
            time: paymentCreated,
            action: 'Xác nhận thanh toán thành công',
            user: 'Hệ thống Cổng Thanh Toán',
          },
        ]
      : []),
    ...(invoiceCreated !== 'Không có dữ liệu'
      ? [
          {
            time: invoiceCreated,
            action: 'Tạo hóa đơn điện tử VAT',
            user: 'Hệ thống VAT',
          },
        ]
      : []),
    ...(billPrinted !== 'Không có dữ liệu'
      ? [
          {
            time: billPrinted,
            action: 'In phiếu xuất bán lẻ',
            user: `${empName} (${empCode})`,
          },
        ]
      : []),
    ...(sapSyncTime !== 'Không có dữ liệu'
      ? [
          {
            time: sapSyncTime,
            action: `Đồng bộ Middleware SAP ERP (${sapSyncStatus ? 'Thành công' : 'Chờ xử lý'})`,
            user: 'System Bot',
          },
        ]
      : []),
  ];

  return {
    rawJsonb: raw,
    store: {
      name: receiptValueOr(sellerLegalName, storeName),
      code: salesChannel,
      site: site,
      branch: storeName,
      address: storeAddress,
      addressLine: sellerAddressLine,
      hotline: '(028) 38 753 443 hoặc 0966158666',
      email: 'chamsockhachhang@bitis.com.vn',
      website: sellerWebsite,
      taxCode: sellerTaxCode,
      invoiceCode: invoiceSeries,
      vatPercentage: vatPercentage,
      legalName: sellerLegalName,
      logo: metadata?.logoUrlStore,
      cashier: `${empName} (${empCode})`,
      seller: `${empName} (${empCode})`,
    },
    order: {
      orderId: receiptNumber,
      invoiceId: originalInvoiceId,
      invoiceNo: invoiceNumber,
      statusInvoice: toDisplayText(receiptInfo.statusInvoice ?? order.statusInvoice),
      statusOriginalInvoiceId: toDisplayText(receiptInfo.statusOriginalInvoiceId ?? order.statusOriginalInvoiceId),
      createdAt: receiptTime,
      paidAt: receiptValueOr(paymentCreated, receiptTime),
      status: ORDER_STATUS_LABELS.get(order.status) ?? 'Hoàn tất',
      orderType: transactionName,
      salesChannel: salesChannel,
      creator: `${empName} (${empCode})`,
      notes: v(promotionsInfo.promotionNote, 'Không có ghi chú'),
    },
    customer: {
      customerId: custCode,
      fullName: custName,
      phone: custPhone,
      email: custEmail,
      address: custDistrict,
      memberRank: membershipTier,
      taxCode: buyerTaxCode,
    },
    vat: {
      hasVat: invoiceNumber !== 'Không có dữ liệu' && invoiceNumber !== 'Chưa xuất' ? 'Có' : 'Chưa có',
      companyName: buyerLegalName,
      taxCode: buyerTaxCode,
      companyAddress: buyerAddress,
      invoiceEmail: buyerEmail,
      vatRate: '10%',
      vatAmount: `${itemsList.reduce((sum, item) => sum + item.vat, 0).toLocaleString('vi-VN')} ₫`,
      formNo: '1/001',
      serialNo: invoiceSeries,
      vatPercentage: vatPercentage,
      eInvoiceNo: invoiceNumber,
      fullName: buyerName,
      phone: buyerPhone,
      vatType: buyerTaxCode !== 'Không có dữ liệu' ? 'Doanh nghiệp' : 'Cá nhân',
      enterpriseRelCode: receiptValueOr(buyerCode, undefined),
    },
    discount: {
      discountCode: v(promotionsInfo.promotionNote),
      voucher: voucherAmountVal > 0 ? `${voucherAmountVal.toLocaleString('vi-VN')} ₫` : 'Không có dữ liệu',
      coupon: 'Không có dữ liệu',
      promoProgram: v(promotionsInfo.promotionNote),
      percentageDiscount: '0%',
      amountDiscount: `${itemsList.reduce((sum, item) => sum + item.discount, 0).toLocaleString('vi-VN')} ₫`,
      memberDiscount: '0%',
      staffDiscount: '0%',
      gift: 'Không có dữ liệu',
    },
    payment: {
      method: paymentMethodStr,
      transactionId: transactionIdStr,
      amountPaid: `${customerPaidAmountVal.toLocaleString('vi-VN')} ₫`,
      customerCash: `${customerPaidAmountVal.toLocaleString('vi-VN')} ₫`,
      changeAmount: `${changeAmountVal.toLocaleString('vi-VN')} ₫`,
      paymentStatus: 'Thành công (SUCCESS)',
      paymentTime: receiptValueOr(paymentCreated, receiptTime),
      splits:
        paymentSplits.length > 0
          ? paymentSplits
          : [{ method: paymentMethodStr, amount: totalAmountVal, reference: transactionIdStr }],
    },
    items: itemsList,
    totals: {
      subtotal: `${Number(receiptTotals.totalItemAmount || receiptTotals.TotalItemAmount || receiptTotals.subTotal || receiptTotals.subtotal || receiptTotals.totalAmount || totalAmountVal).toLocaleString('vi-VN')} ₫`,
      productDiscountTotal: `${Number(receiptTotals.totalDiscountAmount || receiptTotals.TotalDiscountAmount || receiptTotals.productDiscountTotal || receiptTotals.discountAmount || 0).toLocaleString('vi-VN')} ₫`,
      orderDiscountTotal: '0 ₫',
      voucherTotal: `${voucherAmountVal.toLocaleString('vi-VN')} ₫`,
      discountTotal: `${Number(receiptTotals.totalDiscountAmount || receiptTotals.TotalDiscountAmount || receiptTotals.totalDiscount || receiptTotals.discountTotal || receiptTotals.discountAmount || 0).toLocaleString('vi-VN')} ₫`,
      shippingFee: '0 ₫ (Bán Lẻ tại quầy)',
      surcharge: '0 ₫',
      vatTotal: `${Number(receiptTotals.totalVatAmount || receiptTotals.TotalVatAmount || receiptTotals.vatAmount || receiptTotals.vatTotal || 0).toLocaleString('vi-VN')} ₫`,
      totalAmount: `${totalAmountVal.toLocaleString('vi-VN')} ₫`,
      amountPaid: `${customerPaidAmountVal.toLocaleString('vi-VN')} ₫`,
      amountDue: '0 ₫',
      totalQuantity: receiptTotals.totalQuantity || receiptTotals.TotalQuantity,
    },
    delivery: {
      recipientName: receiptValueOr(buyerName, custName),
      recipientPhone: receiptValueOr(buyerPhone, custPhone),
      deliveryAddress: buyerAddress,
      carrier: 'Giao tại quầy',
      trackingNo: 'Không có dữ liệu',
      shippingFee: '0 ₫',
      deliveryStatus: 'Đã hoàn thành',
    },
    employees: {
      cashier: `${empName} (${empCode})`,
      salesStaff: `${empName} (${empCode})`,
      consultant: 'Không có dữ liệu',
      approver: 'Quản lý cửa hàng',
      shipper: 'Không có dữ liệu',
      workShift: shiftName,
    },
    history: {
      createdAt: receiptCreated,
      updatedAt: paymentLastUpdated !== 'Không có dữ liệu' ? paymentLastUpdated : receiptCreated,
      creator: `${empName} (${empCode})`,
      updater: `${empName} (${empCode})`,
      canceller: 'Không có dữ liệu',
      cancelReason: 'Không có dữ liệu',
      refundInfo: 'Không có dữ liệu',
      operationLogs: readOperationLogs(),
      systemLogs: {
        createdTime: receiptCreated,
        paymentTime: paymentCreated,
        qrCreatedTime: paymentCreated,
        qrPaymentTime: paymentCreated,
        eInvoiceSentTime: invoiceCreated,
        eInvoiceSuccessTime: invoiceCreated,
        sapSyncTime: sapSyncTime,
      },
    },
    receiptVoucher: {
      voucherType: businessType,
      caseCode: transactionName,
      documentNo: receiptNumber,
      uuid: uuid,
      originalUuid: originalUuid,
      salesChannel: salesChannel,
      createdAt: receiptTime,
    },
    lastError: lastError,
  };
}

/** Resolve legacy detail URLs and query aliases without changing decoding/defaults. */
export function resolveOrderDetailRoute(
  routeParams: Record<string, string | undefined>,
  searchParams: URLSearchParams,
) {
  const safeDecode = (str: string): string => {
    if (!str) return '';
    try {
      return decodeURIComponent(str).trim();
    } catch {
      return str.trim();
    }
  };
  let rawSite = safeDecode(routeParams.site || searchParams.get('site') || searchParams.get('siteCode') || '');
  let rawReceipt = safeDecode(
    routeParams.receipt ||
      searchParams.get('receipt') ||
      searchParams.get('receiptNumber') ||
      searchParams.get('detailOrderId') ||
      '',
  );
  const wildcardParam = routeParams['*'] || '';
  if (wildcardParam && !rawReceipt) {
    const segments = wildcardParam.split('/').filter(Boolean);
    if (segments.length >= 1) {
      if (!rawSite) rawSite = safeDecode(segments[0]);
      else rawReceipt = safeDecode(segments[0]);
    }
    if (segments.length >= 2) {
      rawReceipt = safeDecode(segments[1]);
    }
  }

  // Handle single param in detail URL e.g. /sales/orders/detail/POS%201101/ or /sales/orders/detail/0001K7PX1120826
  if (
    rawSite &&
    !rawReceipt &&
    (rawSite.length > 8 || rawSite.includes('PX') || rawSite.startsWith('HD') || rawSite.startsWith('C26'))
  ) {
    rawReceipt = rawSite;
    rawSite = '1134';
  }
  return {
    siteParam: cleanSiteCode(rawSite),
    receiptParam: rawReceipt ? safeDecode(rawReceipt) : '',
  };
}
