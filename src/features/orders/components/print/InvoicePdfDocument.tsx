import React from 'react';
import { Document, Font, Image, Page, StyleSheet, Text, View } from '@react-pdf/renderer';

// Font Times cho bản in (bundle local public/fonts).
// Times New Roman là font bản quyền nên dùng Tinos: bản open cùng số đo,
// hỗ trợ đầy đủ tiếng Việt.
Font.register({
  family: 'TimesNewRoman',
  fonts: [
    { src: `${import.meta.env.BASE_URL}fonts/Tinos-Regular.ttf`, fontWeight: 400 },
    { src: `${import.meta.env.BASE_URL}fonts/Tinos-Italic.ttf`, fontWeight: 400, fontStyle: 'italic' },
    { src: `${import.meta.env.BASE_URL}fonts/Tinos-Bold.ttf`, fontWeight: 700 },
    { src: `${import.meta.env.BASE_URL}fonts/Tinos-BoldItalic.ttf`, fontWeight: 700, fontStyle: 'italic' },
  ],
});

export interface PdfItem {
  sku: string;
  barcode: string;
  productName: string;
  unit: string;
  quantity: number;
  price: number;
  total: number;
}

export interface InvoicePdfData {
  kind: 'thermal' | 'vat';
  paperWidth: 'k80' | 'k57';
  logoUrl?: string;
  seller: { legalName: string; storeName: string; address: string; taxCode: string; invoiceSeries: string };
  receipt: { number: string; uuid: string; invoiceNumber: string; salesChannel: string; time: string; timeRaw: string };
  customer: { code: string; name: string; phone: string; email: string; tier: string };
  buyer: { name: string; legalName: string; taxCode: string; address: string; email: string; phone: string };
  employee: { name: string; shift: string };
  items: PdfItem[];
  totalQuantity: number;
  subtotal: number;
  discountTotal: number;
  vatTotal: number;
  vatPercentage: string;
  totalAmount: number;
  paidAmount: number;
  voucherAmount: number;
  changeAmount: number;
  paymentName: string;
  amountInWords: string;
}

// Giữ nguyên '—' như bản preview (thiếu dữ liệu vẫn hiện gạch ngang).
const v = (s: any) => String(s ?? '').trim();

const money = (n: any) => `${(Number(n) || 0).toLocaleString('vi-VN')} đ`;
const num = (n: any) => `${Number(n) || 0}`;

// Mã/SKU dài không dấu cách: chèn zero-width space để react-pdf tự xuống dòng
// khi chật (không hiện gạch nối, nhìn y như web wrap).
const ZWSP = String.fromCodePoint(8203); // U+200B: điểm ngắt dòng vô hình
const wrapCode = (s: string) => {
  const t = String(s ?? '');
  if (t.length <= 12) return t;
  return t.replace(/(.{10})/g, `$1${ZWSP}`);
};

// Mã càng dài chữ càng nhỏ để luôn nằm gọn trong ô (không tràn, không méo cột).
const skuFontSize = (len: number) => {
  if (len <= 12) return 8;
  if (len <= 15) return 7;
  if (len <= 20) return 6;
  return 5.5;
};

// 1mm ≈ 2.8346pt. Vùng in nhiệt 203dpi: K80=72mm, K57=48mm.
const THERMAL_W: Record<string, number> = { k80: 72 * 2.8346, k57: 48 * 2.8346 };

// lineHeight trong react-pdf là HỆ SỐ nhân với fontSize (không phải pt).
// Để 1.4–1.5: thoáng như preview mà dòng không bao giờ đè nhau.
const thermalStyles = StyleSheet.create({
  page: {
    fontFamily: 'TimesNewRoman',
    fontSize: 8,
    lineHeight: 1.5,
    color: '#000',
    backgroundColor: '#fff',
    paddingVertical: 10,
    paddingHorizontal: 9,
  },
  center: { textAlign: 'center' },
  bold: { fontWeight: 700 },
  company: { textAlign: 'center', marginBottom: 2 },
  title: { fontSize: 10.5, fontWeight: 700, textAlign: 'center', marginVertical: 3 },
  brand: { fontSize: 14, fontWeight: 700, textAlign: 'center', marginVertical: 3 },
  sep: { borderBottomWidth: 1, borderBottomStyle: 'dashed', borderBottomColor: '#000', marginVertical: 8 },
  section: { marginVertical: 4 },
  row: { flexDirection: 'row', justifyContent: 'space-between', marginVertical: 2 },
  tableHead: { flexDirection: 'row', marginTop: 3, marginBottom: 2 },
  itemWrap: { marginTop: 6 },
  itemName: { fontWeight: 700 },
  itemMeta: { fontSize: 7, color: '#333', marginTop: 2, lineHeight: 1.4 },
  itemPriceRow: { flexDirection: 'row', marginTop: 2 },
  total: { fontSize: 10.5, fontWeight: 700 },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', marginVertical: 2 },
  footer: { textAlign: 'center', fontSize: 7, lineHeight: 1.4, marginTop: 4 },
  uuid: {
    textAlign: 'center',
    fontSize: 7,
    lineHeight: 1.4,
    borderWidth: 1,
    borderColor: '#999',
    padding: 4,
    marginTop: 7,
  },
});

const ThermalReceipt: React.FC<{ data: InvoicePdfData }> = ({ data }) => {
  const W = THERMAL_W[data.paperWidth] ?? THERMAL_W.k80;
  const height = Math.min(1600, 460 + data.items.length * 52);
  return (
    <Page size={[W, height]} style={thermalStyles.page}>
      <View wrap={false}>
        <Text style={thermalStyles.company}>Công Ty TNHH SX HTD Bình Tiên</Text>
        <Text style={thermalStyles.brand}>BITI'S</Text>
        <Text style={[thermalStyles.center, thermalStyles.bold]}>{v(data.seller.storeName).toUpperCase()}</Text>
        <Text style={thermalStyles.center}>{v(data.seller.address)}</Text>
        <Text style={thermalStyles.center}>MST: {v(data.seller.taxCode)}</Text>
      </View>
      <View style={thermalStyles.sep} />
      <Text style={thermalStyles.title}>PHIẾU THANH TOÁN</Text>
      <View style={thermalStyles.sep} />
      <View style={thermalStyles.section} wrap={false}>
        <View style={thermalStyles.row}>
          <Text>Số chứng từ</Text>
          <Text style={thermalStyles.bold}>{v(data.receipt.number)}</Text>
        </View>
        <View style={thermalStyles.row}>
          <Text>Khách hàng</Text>
          <Text style={thermalStyles.bold}>{v(data.customer.name)}</Text>
        </View>
        <View style={thermalStyles.row}>
          <Text>Điện thoại</Text>
          <Text>{v(data.customer.phone)}</Text>
        </View>
        <View style={thermalStyles.row}>
          <Text>Hạng thẻ</Text>
          <Text>{v(data.customer.tier)}</Text>
        </View>
        <View style={thermalStyles.row}>
          <Text>Thu ngân</Text>
          <Text>{v(data.employee.name)}</Text>
        </View>
        <View style={thermalStyles.row}>
          <Text>Ca</Text>
          <Text>{v(data.employee.shift)}</Text>
        </View>
        <View style={thermalStyles.row}>
          <Text>Ngày in</Text>
          <Text>{v(data.receipt.time)}</Text>
        </View>
      </View>
      <View style={thermalStyles.sep} />
      <View style={thermalStyles.tableHead}>
        <Text style={[thermalStyles.bold, { flex: 7 }]}>HÀNG HÓA</Text>
        <Text style={[thermalStyles.bold, { flex: 2, textAlign: 'center' }]}>SL</Text>
        <Text style={[thermalStyles.bold, { flex: 3, textAlign: 'right' }]}>TIỀN</Text>
      </View>
      {data.items.map((item, i) => (
        <View key={`${item.sku}-${i}`} style={thermalStyles.itemWrap} wrap={false}>
          <Text style={thermalStyles.itemName}>
            {i + 1}. {v(item.productName) || 'Sản phẩm'}
          </Text>
          {(v(item.sku) || v(item.barcode)) && (
            <Text style={thermalStyles.itemMeta}>
              SKU: {wrapCode(v(item.sku))}
              {v(item.barcode) ? ` · ${wrapCode(v(item.barcode))}` : ''}
            </Text>
          )}
          <View style={thermalStyles.itemPriceRow}>
            <Text style={{ flex: 7 }}>{money(item.price)}</Text>
            <Text style={{ flex: 2, textAlign: 'center' }}>{num(item.quantity)}</Text>
            <Text style={[thermalStyles.bold, { flex: 3, textAlign: 'right' }]}>{money(item.total)}</Text>
          </View>
        </View>
      ))}
      <View style={thermalStyles.sep} />
      <View style={thermalStyles.section} wrap={false}>
        <View style={thermalStyles.totalRow}>
          <Text>Tổng lượng hàng</Text>
          <Text style={thermalStyles.bold}>{num(data.totalQuantity)}</Text>
        </View>
        <View style={thermalStyles.totalRow}>
          <Text>Cộng tiền hàng</Text>
          <Text style={thermalStyles.bold}>{money(data.subtotal)}</Text>
        </View>
        {data.discountTotal > 0 && (
          <View style={thermalStyles.totalRow}>
            <Text>Tổng tiền chiết khấu</Text>
            <Text style={thermalStyles.bold}>{money(data.discountTotal)}</Text>
          </View>
        )}
        <View style={thermalStyles.totalRow}>
          <Text>Tổng thuế GTGT (VAT)</Text>
          <Text style={thermalStyles.bold}>{money(data.vatTotal)}</Text>
        </View>
        <View style={thermalStyles.totalRow}>
          <Text style={thermalStyles.total}>Tổng cộng</Text>
          <Text style={thermalStyles.total}>{money(data.totalAmount)}</Text>
        </View>
        <View style={thermalStyles.totalRow}>
          <Text>Thanh toán</Text>
          <Text style={thermalStyles.bold}>{v(data.paymentName)}</Text>
        </View>
        <View style={thermalStyles.totalRow}>
          <Text>Khách đưa</Text>
          <Text style={thermalStyles.bold}>{money(data.paidAmount)}</Text>
        </View>
        <View style={thermalStyles.totalRow}>
          <Text>Phiếu quà tặng</Text>
          <Text style={thermalStyles.bold}>{money(data.voucherAmount)}</Text>
        </View>
        <View style={thermalStyles.totalRow}>
          <Text>Trả lại</Text>
          <Text style={thermalStyles.bold}>{money(data.changeAmount)}</Text>
        </View>
      </View>
      <View wrap={false}>
        <Text style={thermalStyles.uuid}>UUID: {v(data.receipt.uuid)}</Text>
        <Text style={thermalStyles.footer}>Khách hàng vui lòng giữ hóa đơn tính tiền để bảo hành sản phẩm.</Text>
        <Text style={thermalStyles.footer}>
          Sản phẩm được đổi trong vòng 7 ngày khi còn nguyên tem nhãn chưa qua sử dụng.
        </Text>
        <Text style={thermalStyles.footer}>* HÀNG GIẢM GIÁ VUI LÒNG KHÔNG ĐỔI TRẢ.</Text>
        <Text style={thermalStyles.footer}>* SẢN PHẨM CỦA QUÝ KHÁCH SẼ ĐƯỢC MIỄN PHÍ KHI KHÔNG CÓ TRÊN HÓA ĐƠN.</Text>
        <Text style={thermalStyles.footer}>* Bill có giá trị xuất hóa đơn tại thời điểm thanh toán.</Text>
        <Text style={thermalStyles.footer}>Cảm ơn Quý khách và hẹn gặp lại.</Text>
      </View>
    </Page>
  );
};

const vatStyles = StyleSheet.create({
  page: {
    fontFamily: 'TimesNewRoman',
    fontSize: 9,
    lineHeight: 1.5,
    color: '#000',
    backgroundColor: '#fff',
    padding: 30,
  },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  logo: { width: 90, height: 60, objectFit: 'contain' },
  headCenter: { flex: 1, textAlign: 'center' },
  headSide: { width: 135, textAlign: 'right', fontSize: 8, lineHeight: 1.4 },
  h1: { fontSize: 15, fontWeight: 700, marginBottom: 2 },
  italic: { fontStyle: 'italic' },
  block: { borderTopWidth: 1, borderTopColor: '#000', marginTop: 9, paddingTop: 6 },
  blockLine: { marginVertical: 1.5 },
  payRow: { flexDirection: 'row', justifyContent: 'space-between', marginVertical: 1.5 },
  extraGrid: { flexDirection: 'row', marginTop: 5 },
  extraCol: { flex: 1 },
  extraLine: { marginVertical: 1.5, fontSize: 8.5, lineHeight: 1.4 },
  table: { borderWidth: 1, borderColor: '#000', marginTop: 9 },
  tr: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: '#000' },
  trLast: { flexDirection: 'row' },
  th: {
    fontWeight: 700,
    textAlign: 'center',
    paddingVertical: 5,
    paddingHorizontal: 3,
    borderRightWidth: 1,
    borderRightColor: '#000',
    fontSize: 8,
    lineHeight: 1.4,
  },
  thCell: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
    paddingHorizontal: 3,
    borderRightWidth: 1,
    borderRightColor: '#000',
  },
  thMain: { fontWeight: 700, textAlign: 'center', fontSize: 8, lineHeight: 1.4 },
  thSub: { textAlign: 'center', fontSize: 7, lineHeight: 1.4, fontStyle: 'italic', fontWeight: 400 },
  skuCell: {
    paddingVertical: 5,
    paddingHorizontal: 3,
    borderRightWidth: 1,
    borderRightColor: '#000',
    textAlign: 'center',
    fontSize: 7.5,
    lineHeight: 1.4,
  },
  td: { paddingVertical: 5, paddingHorizontal: 3, borderRightWidth: 1, borderRightColor: '#000' },
  tdCenter: {
    paddingVertical: 5,
    paddingHorizontal: 3,
    borderRightWidth: 1,
    borderRightColor: '#000',
    textAlign: 'center',
  },
  tdRight: {
    paddingVertical: 5,
    paddingHorizontal: 3,
    borderRightWidth: 1,
    borderRightColor: '#000',
    textAlign: 'right',
  },
  tdEnd: { paddingVertical: 5, paddingHorizontal: 3, textAlign: 'right' },
  tdEndCenter: { paddingVertical: 5, paddingHorizontal: 3, textAlign: 'center' },
  tdDiv: {
    paddingVertical: 5,
    paddingHorizontal: 3,
    textAlign: 'right',
    borderRightWidth: 1,
    borderRightColor: '#000',
  },
  tdDivCenter: {
    paddingVertical: 5,
    paddingHorizontal: 3,
    textAlign: 'center',
    borderRightWidth: 1,
    borderRightColor: '#000',
  },
  amountWords: {
    borderTopWidth: 1,
    borderTopColor: '#000',
    borderBottomWidth: 1,
    borderBottomColor: '#000',
    marginTop: 9,
    paddingVertical: 7,
  },
  signRow: { flexDirection: 'row', marginTop: 14, paddingBottom: 70 },
  signCol: { flex: 1, textAlign: 'center' },
  signName: { fontWeight: 700, marginTop: 36 },
});

const VatInvoice: React.FC<{ data: InvoicePdfData }> = ({ data }) => {
  // Cột Mã hàng co giãn theo SKU dài nhất (như table web tự giãn), Tên hàng co theo phần còn lại.
  const maxSkuLen = Math.max(8, ...data.items.map((item) => v(item.sku).length));
  const skuW = Math.min(104, Math.max(56, Math.round(maxSkuLen * 4.8 + 10)));
  // Ô thuế suất merge đúng bằng 2 cột STT + Mã hàng -> kẻ dọc thẳng hàng từ trên xuống.
  const rateW = 28 + skuW;
  const d = new Date(data.receipt.timeRaw);
  const day = !Number.isNaN(d.getTime()) ? String(d.getDate()).padStart(2, '0') : '...';
  const month = !Number.isNaN(d.getTime()) ? String(d.getMonth() + 1).padStart(2, '0') : '...';
  const year = !Number.isNaN(d.getTime()) ? String(d.getFullYear()) : '...';
  return (
    <Page size="A4" style={vatStyles.page}>
      <View style={vatStyles.headerRow} wrap={false}>
        {data.logoUrl ? <Image style={vatStyles.logo} src={data.logoUrl} /> : <View style={{ width: 90 }} />}
        <View style={vatStyles.headCenter}>
          <Text style={vatStyles.h1}>HÓA ĐƠN GIÁ TRỊ GIA TĂNG</Text>
          <Text style={vatStyles.italic}>(VAT INVOICE)</Text>
          <Text style={{ fontWeight: 700, marginTop: 3 }}>Bản thể hiện của hóa đơn điện tử</Text>
          <Text style={vatStyles.italic}>(Electronic invoice display)</Text>
          <Text style={{ marginTop: 5 }}>
            Ngày (date) {day} tháng (month) {month} năm (year) {year}
          </Text>
        </View>
        <View style={vatStyles.headSide}>
          <Text>
            Ký hiệu (Serial): <Text style={{ fontWeight: 700 }}>{v(data.seller.invoiceSeries)}</Text>
          </Text>
          <Text>
            Số (Invoice No): <Text style={{ fontWeight: 700 }}>{v(data.receipt.invoiceNumber)}</Text>
          </Text>
        </View>
      </View>

      <View style={vatStyles.block} wrap={false}>
        <Text style={vatStyles.blockLine}>Đơn vị bán hàng (Seller): {v(data.seller.legalName)}</Text>
        <Text style={vatStyles.blockLine}>Mã số thuế (Tax code): {v(data.seller.taxCode)}</Text>
        <Text style={vatStyles.blockLine}>Địa chỉ (Address): {v(data.seller.address)}</Text>
        <Text style={vatStyles.blockLine}>Tên cửa hàng (Store's name): {v(data.seller.storeName)}</Text>
        <Text style={vatStyles.blockLine}>Địa chỉ cửa hàng (Store's address): {v(data.seller.address)}</Text>
      </View>

      <View style={vatStyles.block} wrap={false}>
        <Text style={vatStyles.blockLine}>Họ tên người mua hàng (Buyer): {v(data.buyer.name)}</Text>
        <Text style={vatStyles.blockLine}>Tên đơn vị (Company's name): {v(data.buyer.legalName)}</Text>
        <Text style={vatStyles.blockLine}>Địa chỉ (Address): {v(data.buyer.address)}</Text>
        <Text style={vatStyles.blockLine}>Mã số thuế (Tax code): {v(data.buyer.taxCode)}</Text>
        <View style={vatStyles.payRow}>
          <Text>Phương thức thanh toán (Payment method): {v(data.paymentName)}</Text>
          <Text>Số tài khoản (Bank account): </Text>
        </View>
        <Text style={vatStyles.blockLine}>Ghi chú (Note): </Text>
        <View style={vatStyles.extraGrid}>
          <View style={vatStyles.extraCol}>
            <Text style={vatStyles.extraLine}>SĐT: {v(data.buyer.phone) || v(data.customer.phone)}</Text>
            <Text style={vatStyles.extraLine}>Mã KH: {v(data.customer.code)}</Text>
            <Text style={vatStyles.extraLine}>Mã đơn hàng: {v(data.receipt.uuid)}</Text>
          </View>
          <View style={vatStyles.extraCol}>
            <Text style={vatStyles.extraLine}>Email: {v(data.buyer.email) || v(data.customer.email)}</Text>
            <Text style={vatStyles.extraLine}>Kênh bán: {v(data.receipt.salesChannel)}</Text>
          </View>
        </View>
      </View>

      <View style={vatStyles.table}>
        <View style={vatStyles.tr} fixed>
          <View style={[vatStyles.thCell, { width: 28 }]}>
            <Text style={vatStyles.thMain}>STT</Text>
            <Text style={vatStyles.thSub}>(No.)</Text>
          </View>
          <View style={[vatStyles.thCell, { width: skuW }]}>
            <Text style={vatStyles.thMain}>Mã hàng</Text>
            <Text style={vatStyles.thSub}>(Item code)</Text>
          </View>
          <View style={[vatStyles.thCell, { flex: 1 }]}>
            <Text style={vatStyles.thMain}>Tên hàng hóa, dịch vụ</Text>
            <Text style={vatStyles.thSub}>(Description)</Text>
          </View>
          <View style={[vatStyles.thCell, { width: 34 }]}>
            <Text style={vatStyles.thMain}>ĐVT</Text>
            <Text style={vatStyles.thSub}>(Unit)</Text>
          </View>
          <View style={[vatStyles.thCell, { width: 36 }]}>
            <Text style={vatStyles.thMain}>SL</Text>
            <Text style={vatStyles.thSub}>(Quantity)</Text>
          </View>
          <View style={[vatStyles.thCell, { width: 66 }]}>
            <Text style={vatStyles.thMain}>Đơn giá</Text>
            <Text style={vatStyles.thSub}>(Unit price)</Text>
          </View>
          <View style={[vatStyles.thCell, { width: 76, borderRightWidth: 0 }]}>
            <Text style={vatStyles.thMain}>Thành tiền</Text>
            <Text style={vatStyles.thSub}>(Amount)</Text>
          </View>
        </View>
        {data.items.map((item, i) => (
          <View key={`${item.sku}-${i}`} style={vatStyles.tr} wrap={false}>
            <Text style={[vatStyles.tdCenter, { width: 28 }]}>{i + 1}</Text>
            <Text style={[vatStyles.skuCell, { width: skuW, fontSize: skuFontSize(v(item.sku).length) }]}>
              {wrapCode(v(item.sku))}
            </Text>
            <Text style={[vatStyles.td, { flex: 1 }]}>{v(item.productName)}</Text>
            <Text style={[vatStyles.tdCenter, { width: 34 }]}>{v(item.unit)}</Text>
            <Text style={[vatStyles.tdRight, { width: 36 }]}>{num(item.quantity)}</Text>
            <Text style={[vatStyles.tdRight, { width: 66 }]}>{money(item.price)}</Text>
            <Text style={[vatStyles.tdEnd, { width: 76 }]}>{money(item.total)}</Text>
          </View>
        ))}
        <View wrap={false}>
          <View style={vatStyles.tr}>
            <Text style={[vatStyles.tdDiv, { flex: 1, fontWeight: 700 }]}>Cộng tiền hàng (Total Item Amount):</Text>
            <Text style={[vatStyles.tdEnd, { width: 76 }]}>{money(data.subtotal)}</Text>
          </View>
          {data.discountTotal > 0 && (
            <View style={vatStyles.tr}>
              <Text style={[vatStyles.tdDiv, { flex: 1, fontWeight: 700 }]}>
                Tổng tiền chiết khấu (Total Discount Amount):
              </Text>
              <Text style={[vatStyles.tdEnd, { width: 76 }]}>{money(data.discountTotal)}</Text>
            </View>
          )}
          <View style={vatStyles.tr}>
            <Text style={[vatStyles.tdDivCenter, { width: rateW, fontWeight: 700 }]}>
              Thuế suất GTGT (VAT rate): {v(data.vatPercentage)} %
            </Text>
            <Text style={[vatStyles.tdDiv, { flex: 1, fontWeight: 700 }]}>Tổng thuế GTGT (Total VAT Amount):</Text>
            <Text style={[vatStyles.tdEnd, { width: 76 }]}>{money(data.vatTotal)}</Text>
          </View>
          <View style={vatStyles.trLast}>
            <Text style={[vatStyles.tdDiv, { flex: 1, fontWeight: 700 }]}>
              Tổng cộng tiền thanh toán (Total amount):
            </Text>
            <Text style={[vatStyles.tdEnd, { width: 76, fontWeight: 700 }]}>{money(data.totalAmount)}</Text>
          </View>
        </View>
      </View>

      <View style={vatStyles.amountWords} wrap={false}>
        <Text>Số tiền viết bằng chữ (Amount in words): {v(data.amountInWords)}</Text>
      </View>

      <View style={vatStyles.signRow} wrap={false}>
        <View style={vatStyles.signCol}>
          <Text style={{ fontWeight: 700 }}>Khách hàng</Text>
          <Text style={vatStyles.italic}>(Ký, ghi rõ họ tên)</Text>
          <Text style={vatStyles.signName}>{v(data.buyer.name)}</Text>
        </View>
        <View style={vatStyles.signCol}>
          <Text style={{ fontWeight: 700 }}>Thu ngân</Text>
          <Text style={vatStyles.italic}>(Ký, ghi rõ họ tên)</Text>
          <Text style={vatStyles.signName}>{v(data.employee.name)}</Text>
        </View>
        <View style={vatStyles.signCol}>
          <Text style={{ fontWeight: 700 }}>Quản lý ca</Text>
          <Text style={vatStyles.italic}>(Ký, ghi rõ họ tên)</Text>
        </View>
      </View>
    </Page>
  );
};

export const InvoicePdfDocument: React.FC<{ data: InvoicePdfData }> = ({ data }) => (
  <Document>{data.kind === 'vat' ? <VatInvoice data={data} /> : <ThermalReceipt data={data} />}</Document>
);

export default InvoicePdfDocument;
