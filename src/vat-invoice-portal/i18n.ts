/**
 * vat-invoice-portal/i18n.ts — i18next ĐỘC LẬP cho trang VAT public.
 * Chỉ dùng package npm (i18next + detector),
 * không import bất kỳ file TS nào của admin.
 */
import { createInstance } from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';

const resources = {
  en: {
    vat: {
      vat_reg_title: 'VAT Invoice Registration',
      vat_reg_title_prefix: 'VAT invoice information',
      vat_reg_subtitle: 'Fill in the form below to receive your e-invoice',
      vat_reg_submit: 'Submit registration',
      vat_reg_success: 'Registration submitted successfully!',
      vat_reg_error: 'Submission failed, please try again.',
      vat_reg_required: 'Please enter',
      vat_reg_invalid: 'Invalid format',
      vat_reg_disabled: 'This invoice type is not open for registration.',
      vat_reg_footer_note: 'Please double-check your details before submitting.',
      vat_reg_success_title: 'Registration submitted successfully!',
      vat_reg_success_desc: 'Submitted at {{time}} — the store will process and email your invoice.',
      vat_reg_issued_title: 'Invoice already issued',
      vat_reg_issued_desc: 'This receipt already has a VAT invoice. Details below are for lookup only.',
      vat_reg_invalid_title: 'Invalid link',
      vat_reg_load_error: 'Could not load data. Please check your connection and try again.',
      vat_reg_missing_params:
        'The link is missing parameters. Please open this page from the link provided by the store.',
      vat_reg_bad_signature: 'Invalid access code (bad signature). The link may have been tampered with or expired.',
      vat_reg_expired: 'The link has expired. Please ask the store for a new VAT registration link.',
      vat_reg_invalid_bill: 'Missing bill information.',
      vat_reg_invalid_form: 'Invalid VAT data.',
      vat_reg_invalid_mac: 'Integrity check failed.',
      vat_company_name: "Binh Tien Consumer Goods Manufacturing Co., Ltd (Biti's)",
      vat_company_address: "8th Floor, Biti's Building, 22 Ly Chieu Hoang, Ward 10, District 6, Ho Chi Minh City",
      vat_company_phone: '(028) 3875 1111',
      vat_company_email: 'cskh@bitis.com.vn',
    },
  },
  vi: {
    vat: {
      vat_reg_title: 'Đăng ký xuất hóa đơn VAT',
      vat_reg_title_prefix: 'Thông tin xuất hóa đơn VAT',
      vat_reg_subtitle: 'Điền thông tin bên dưới để nhận hóa đơn điện tử',
      vat_reg_submit: 'Gửi đăng ký',
      vat_reg_success: 'Đã gửi đăng ký thành công!',
      vat_reg_error: 'Gửi đăng ký thất bại, vui lòng thử lại.',
      vat_reg_required: 'Vui lòng nhập',
      vat_reg_invalid: 'Định dạng chưa đúng',
      vat_reg_disabled: 'Loại hóa đơn này hiện chưa mở đăng ký.',
      vat_reg_footer_note: 'Vui lòng kiểm tra kỹ thông tin trước khi gửi.',
      vat_reg_success_title: 'Đã gửi đăng ký thành công!',
      vat_reg_success_desc: 'Lúc {{time}} — cửa hàng sẽ xử lý và gửi hóa đơn qua email cho quý khách.',
      vat_reg_issued_title: 'Hóa đơn đã được xuất',
      vat_reg_issued_desc: 'Chứng từ này đã có hóa đơn VAT. Thông tin bên dưới chỉ để tra cứu.',
      vat_reg_invalid_title: 'Liên kết không hợp lệ',
      vat_reg_load_error: 'Không tải được dữ liệu. Vui lòng kiểm tra mạng và thử lại.',
      vat_reg_missing_params: 'Liên kết thiếu tham số. Vui lòng mở trang này từ liên kết do cửa hàng cung cấp.',
      vat_reg_bad_signature: 'Mã truy cập không hợp lệ (chữ ký sai). Liên kết có thể đã bị chỉnh sửa hoặc hết hạn.',
      vat_reg_expired: 'Liên kết đã hết hạn. Vui lòng liên hệ cửa hàng để lấy liên kết đăng ký VAT mới.',
      vat_reg_invalid_bill: 'Thiếu thông tin bill.',
      vat_reg_invalid_form: 'Dữ liệu VAT không hợp lệ.',
      vat_reg_invalid_mac: 'Kiểm tra toàn vẹn thất bại.',
      vat_company_name: "Công ty TNHH Sản Xuất Hàng Tiêu Dùng Bình Tiên (Biti's)",
      vat_company_address: "Tầng 8, Tòa nhà Biti's, 22 Lý Chiêu Hoàng, P.10, Q.6, TP. Hồ Chí Minh",
      vat_company_phone: '(028) 3875 1111',
      vat_company_email: 'cskh@bitis.com.vn',
    },
  },
};

const vatInvoicePortalI18n = createInstance();

try {
  await vatInvoicePortalI18n
    .use(LanguageDetector)
    .use(initReactI18next)
    .init({
      resources,
      fallbackLng: 'vi',
      supportedLngs: ['vi', 'en'],
      ns: ['vat'],
      defaultNS: 'vat',
      detection: {
        order: ['querystring', 'localStorage', 'navigator'],
        lookupQuerystring: 'lang',
        lookupLocalStorage: 'i18nextLngVatInvoicePortal',
        caches: ['localStorage'],
      },
      interpolation: {
        escapeValue: false,
      },
    });
} catch (error) {
  console.error('vatInvoicePortalI18n: Không nạp được ngôn ngữ.', error);
}

export const setVatInvoicePortalLanguage = (lang: 'vi' | 'en') => {
  if (vatInvoicePortalI18n.language !== lang)
    void vatInvoicePortalI18n
      .changeLanguage(lang)
      .catch((error) => console.error('setVatInvoicePortalLanguage: Không đổi được ngôn ngữ.', error));
};

export default vatInvoicePortalI18n;
