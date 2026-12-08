import { scalarText } from './text';
import { parsePaymentDetails } from './orderMapping';
import type { OrderSummaryRow, OrderStats } from '@/types/orderModels';

type Totals = Required<
  Pick<
    OrderStats,
    | 'totalOrders'
    | 'totalWithInvoice'
    | 'totalCashOrders'
    | 'totalAtmCkOrders'
    | 'totalQrOrders'
    | 'totalVoucherOrders'
    | 'totalAmount'
    | 'totalQuantity'
    | 'totalDiscounts'
    | 'discountedOrdersCount'
    | 'syncedCount'
    | 'pendingSapCount'
  >
>;
type PaymentCounter = 'totalCashOrders' | 'totalAtmCkOrders' | 'totalQrOrders' | 'totalVoucherOrders';

/** One pass over the displayed page; totals never combine different API pages. */
export function calculateOrderStats(rows: readonly OrderSummaryRow[]): OrderStats {
  const totals: Totals = {
    totalOrders: 0,
    totalWithInvoice: 0,
    totalCashOrders: 0,
    totalAtmCkOrders: 0,
    totalQrOrders: 0,
    totalVoucherOrders: 0,
    totalAmount: 0,
    totalQuantity: 0,
    totalDiscounts: 0,
    discountedOrdersCount: 0,
    syncedCount: 0,
    pendingSapCount: 0,
  };
  for (const row of rows) {
    if (!row) continue;
    addFinancialTotals(totals, row);
    addPaymentTotals(totals, row);
  }
  const percentage = (value: number) => (totals.totalOrders > 0 ? Math.round((value / totals.totalOrders) * 100) : 0);
  return {
    ...totals,
    invoiceRate: percentage(totals.totalWithInvoice),
    qrRate: percentage(totals.totalQrOrders),
    cashRate: percentage(totals.totalCashOrders),
    atmCkRate: percentage(totals.totalAtmCkOrders),
    voucherRate: percentage(totals.totalVoucherOrders),
    syncRate: percentage(totals.syncedCount),
    pendingSapRate: percentage(totals.pendingSapCount),
    avgOrderValue: totals.totalOrders > 0 ? Math.round(totals.totalAmount / totals.totalOrders) : 0,
  };
}

function addFinancialTotals(totals: Totals, row: OrderSummaryRow): void {
  totals.totalOrders++;
  if (row.invoiceNo && row.invoiceNo !== 'Chưa xuất' && row.invoiceNo.trim() !== '') totals.totalWithInvoice++;
  totals.totalAmount += row.total || 0;
  totals.totalQuantity += row.quantity || 0;
  const discount = row.totalDiscount ?? row.lineDiscount ?? row.discount ?? 0;
  if (typeof discount === 'number' && !Number.isNaN(discount)) totals.totalDiscounts += discount;
  if (discount > 0 || row.discountsList?.length || (row.promotion && row.promotion !== 'Không'))
    totals.discountedOrdersCount++;
  const synced = row.sapStatus === 'sync' || row.sapStatus === 1 || row.sapStatus === true;
  if (synced) totals.syncedCount++;
  else totals.pendingSapCount++;
}

function addPaymentTotals(totals: Totals, row: OrderSummaryRow): void {
  const payment = parsePaymentDetails(row);
  const method = normalizeStatsText(
    payment.paymentMethod ||
      (row as any).paymentMethod ||
      row.rawJsonb?.paymentMethod ||
      row.rawJsonb?.payment?.paymentMethod,
  );
  const status = normalizeStatsText(
    payment.transactionStatus ||
      (row as any).transactionStatus ||
      (row as any).paymentStatus ||
      row.rawJsonb?.transactionStatus ||
      row.rawJsonb?.payment?.transactionStatus,
  );
  const success = status === 'SUCCESS' || status.includes('SUCCESS') || (!status && row.status !== 'cancelled');
  if (!success) return;
  for (const part of method.split('/')) totals[paymentCounter(part.trim(), row)]++;
}

function paymentCounter(method: string, row: OrderSummaryRow): PaymentCounter {
  if (method === 'TM') return 'totalCashOrders';
  if (method === 'VOUCHER') return 'totalVoucherOrders';
  if (method === 'CK' || method === 'ATM') return 'totalAtmCkOrders';
  if (
    method.includes('QR') ||
    method.includes('ZALOPAY') ||
    method.includes('VNPAY') ||
    (row.qrTransactionId && row.qrTransactionId !== 'N/A')
  )
    return 'totalQrOrders';
  return 'totalCashOrders';
}

function normalizeStatsText(value: unknown): string {
  if (value === undefined || value === null) return '';
  if (Array.isArray(value)) return value.map(normalizeStatsText).filter(Boolean).join('/');
  if (typeof value === 'object') return '';
  return scalarText(value).toUpperCase().trim();
}
