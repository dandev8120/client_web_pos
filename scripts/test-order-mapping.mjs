import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { build } from 'esbuild';

const bundle = await build({ stdin: {
  contents: "export * from './src/components/orders/orderHelpers'; export * from './src/components/orders/orderStats';",
  resolveDir: fileURLToPath(new URL('../', import.meta.url)), loader: 'ts',
}, bundle: true, write: false, platform: 'node', format: 'cjs' });
const sandbox = { module: { exports: {} } };
vm.runInNewContext(bundle.outputFiles[0].text, sandbox);
const { OrderMapper, getOrderDetailFull, parsePaymentDetails, calculateOrderStats } = sandbox.module.exports;
const plain = value => JSON.parse(JSON.stringify(value));

test('receipt identity keeps source priority and its existing defaults', () => {
  const order = OrderMapper.fromBackendJsonb({ siteCode: 'null', storeId: 'POS 1101', receiptNumber: 'R1', id: 'fallback', invoiceNumber: 'I1', invoiceNo: 'fallback-invoice' }, 'row');
  assert.equal(order.storeId, '1101');
  assert.equal(order.id, 'R1');
  assert.equal(order.invoiceNo, 'I1');
  assert.equal(order.customerCode, 'SYS000000000000001101');
  assert.equal(order.key, 'row');
});

test('percentage discounts retain the distinction between legacy percentages and explicit amounts', () => {
  const legacy = OrderMapper.fromBackendJsonb({ receiptNumber: 'R1', totalAmount: 1000, totalDiscount: 25 }, 'row');
  assert.equal(legacy.discount, 250);
  assert.equal(legacy.discountType, '25%');
  const amount = OrderMapper.fromBackendJsonb({ receiptNumber: 'R1', totalAmount: 1000, totalDiscount: 25, lineDiscount: 0 }, 'row');
  assert.equal(amount.discount, 25);
  assert.equal(amount.discountType, 'Không');
});

test('explicit zeroes and null SAP/VAT statuses keep their existing meaning', () => {
  const order = OrderMapper.fromBackendJsonb({ receiptNumber: 'R1', quantity: 0, totalAmount: 0, totalDiscount: 0, statusSap: null, sapStatus: false, StatusVAT: false }, 'row');
  assert.equal(order.quantity, 0);
  assert.equal(order.total, 0);
  assert.equal(order.discount, 0);
  assert.equal(order.sapStatus, 0);
  assert.equal(order.statusVAT, false);
});

test('payment labels retain first-value priority and preserve unrecognized lines', () => {
  const parsed = parsePaymentDetails({ paymentInfo: { paymentMethod: 'cash' }, qrDetails: ['PaymentMethod: card', 'BankCode: B1', 'BankCode: B2', 'TransactionCode: T1', 'Other payment note'] });
  assert.deepEqual(plain(parsed), { paymentMethod: 'cash', bankCode: 'B1', transactionCode: 'T1', transactionStatus: '', hasInfo: true, rawList: ['Other payment note'] });
});

test('detail mapping preserves item totals and payment references', () => {
  const order = OrderMapper.fromBackendJsonb({ receiptNumber: 'R1', totalAmount: 22, lineItems: [{ productName: 'Shoes', productCode: 'P1', quantity: 2, unitPrice: 10, vatAmount: 2, totalAmount: 22 }], payments: [{ paymentMethodName: 'Cash', amount: 22, bankCode: 'B1', transactionCode: 'T1' }] }, 'row');
  const detail = getOrderDetailFull(order);
  assert.equal(detail.items[0].sku, 'P1');
  assert.equal(detail.items[0].quantity, 2);
  assert.equal(detail.items[0].vat, 2);
  assert.deepEqual(plain(detail.payment.splits), [{ method: 'Cash', amount: 22, reference: 'B1 - T1' }]);
});

test('page statistics retain split-payment counting and successful-payment rules', () => {
  const base = { ...OrderMapper.fromBackendJsonb({ receiptNumber: 'R1' }, 'row'), parsedPayment: undefined };
  const stats = calculateOrderStats([
    { ...base, total: 100, quantity: 2, totalDiscount: 25, invoiceNo: 'I1', sapStatus: 1, paymentInfo: { paymentMethod: 'TM', transactionStatus: 'SUCCESS' } },
    { ...base, total: 200, quantity: 1, discountsList: ['D1'], paymentInfo: { paymentMethod: 'ATM/VOUCHER', transactionStatus: 'SUCCESS' } },
    { ...base, total: 300, quantity: 1, invoiceNo: 'I3', status: 'cancelled', paymentInfo: { paymentMethod: 'QR', transactionStatus: 'FAILED' } },
  ]);
  assert.deepEqual(plain(stats), {
    totalOrders: 3, totalWithInvoice: 2, totalCashOrders: 1, totalAtmCkOrders: 1,
    totalQrOrders: 0, totalVoucherOrders: 1, totalAmount: 600, totalQuantity: 4,
    totalDiscounts: 25, discountedOrdersCount: 2, syncedCount: 1, pendingSapCount: 2,
    invoiceRate: 67, qrRate: 0, cashRate: 33, atmCkRate: 33, voucherRate: 33,
    syncRate: 33, pendingSapRate: 67, avgOrderValue: 200,
  });
});

test('a thousand displayed rows retain totals without mutating the source records', () => {
  const row = Object.freeze(OrderMapper.fromBackendJsonb({ receiptNumber: 'R1', totalAmount: 10, quantity: 2 }, 'row'));
  const stats = calculateOrderStats(Array.from({ length: 1000 }, () => row));
  assert.equal(stats.totalOrders, 1000);
  assert.equal(stats.totalAmount, 10000);
  assert.equal(stats.totalQuantity, 2000);
  assert.equal(stats.totalCashOrders, 1000);
  assert.equal(stats.avgOrderValue, 10);
});
