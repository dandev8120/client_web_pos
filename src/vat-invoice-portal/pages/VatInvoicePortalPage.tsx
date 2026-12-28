/**
 * vat-invoice-portal/VatInvoicePortalPage.tsx — trang VAT public BIỆT LẬP.
 *
 * Chỉ import từ chính thư mục `./vat` + package npm + JSON tĩnh.
 * CẤM import `../dtos/*`, `../api/*`, `../services/*`, `../utils/*`,
 * `../workers/*`, `../constants/*`, `../layouts/*`, `../pages/*`, `../components/*`.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Card, Form, Input, Alert, Spin, Dropdown, ConfigProvider, Space } from 'antd';
import {
  PhoneOutlined,
  MailOutlined,
  EnvironmentOutlined,
  ShopOutlined,
  BarcodeOutlined,
  DollarOutlined,
  SendOutlined,
  FileTextOutlined,
  ExclamationCircleOutlined,
} from '@ant-design/icons';
import enUS from 'antd/locale/en_US';
import { useTranslation, I18nextProvider } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { VatFormFieldDto, RegistrationVerifyDataDto } from '@/types/vatContracts';
import { message } from '../components/toast';
import { vatInvoicePortalService } from '@/services/vatInvoicePortalService';
import vatInvoicePortalI18n, { setVatInvoicePortalLanguage } from '../i18n';
import metadata from '../../../metadata.json';

function renderVatInput(
  field: VatFormFieldDto,
  form: import('antd').FormInstance,
  lang: InnerLang,
  placeholder: string,
) {
  if (field.type === 'textarea') return <Input.TextArea rows={3} placeholder={placeholder} allowClear />;
  if (field.type === 'select')
    return (
      <select
        className="h-9 text-sm border border-slate-200 rounded-lg bg-white px-2 text-slate-700 outline-none w-full"
        defaultValue={field.defaultValue}
        onChange={(e) => form.setFieldsValue({ [field.key]: e.target.value })}
      >
        {(field.options || []).map((o) => (
          <option key={o.value} value={o.value}>
            {lang === 'en' ? o.textEn || o.text : o.text}
          </option>
        ))}
      </select>
    );
  return <Input type={field.type === 'email' ? 'email' : 'text'} placeholder={placeholder} allowClear />;
}

const companyLogo = (metadata as any)?.logoCompany || '/images/bitis_logo.png';
const vatLogoUrl = (metadata as any)?.logoUrlVAT || '/images/logo.ico';

type InnerLang = 'vi' | 'en';
const PORTAL_LOCALES: Partial<Record<InnerLang, typeof enUS>> = { en: enUS };

type LinkState =
  | { phase: 'checking' }
  | { phase: 'load-error'; code?: string | number; message: string }
  | { phase: 'invalid'; reason: string; code?: string | number; message?: string }
  | { phase: 'issued'; issued: NonNullable<RegistrationVerifyDataDto['issued']>; downloadUrl?: string }
  | {
      phase: 'form';
      linkKey: string;
      bill: NonNullable<RegistrationVerifyDataDto['bill']>;
      store: NonNullable<RegistrationVerifyDataDto['store']>;
      formConfig: NonNullable<RegistrationVerifyDataDto['formConfig']>;
      version?: string;
    };

/* Map code BE (int HTTP chuẩn hoặc key chữ) + reason cũ sang key i18next riêng.
   BE luôn trả message dạng KEY (VD: LINK_EXPIRED) nên ưu tiên message trước. */
const codeToMessageKey = (code?: string | number, message?: string, reason?: string): string => {
  const key = String(message || '');
  if (/^[A-Z_]+$/.test(key)) {
    switch (key) {
      case 'MISSING_PARAMS':
        return 'vat_reg_missing_params';
      case 'LINK_EXPIRED':
        return 'vat_reg_expired';
      case 'INVOICE_ALREADY_CREATED':
        return 'vat_reg_issued_title';
      case 'INVOICE_CREATED':
        return 'vat_reg_success_title';
      case 'BAD_SIGNATURE':
        return 'vat_reg_bad_signature';
      case 'INVALID_BILL':
        return 'vat_reg_invalid_bill';
      case 'INVALID_FORM_DATA':
        return 'vat_reg_invalid_form';
      case 'INVALID_MAC':
        return 'vat_reg_invalid_mac';
    }
  }
  if (typeof code === 'number' || /^\d+$/.test(String(code || ''))) {
    switch (Number(code)) {
      case 400:
        return 'vat_reg_missing_params';
      case 401:
        return 'vat_reg_bad_signature';
      case 403:
        return 'vat_reg_invalid_mac';
      case 409:
        return 'vat_reg_issued_title';
      case 410:
        return 'vat_reg_expired';
      case 422:
        return 'vat_reg_invalid_form';
      default:
        return 'vat_reg_bad_signature';
    }
  }
  switch ((code || reason || '').toUpperCase()) {
    case 'MISSING_PARAMS':
      return 'vat_reg_missing_params';
    case 'LINK_EXPIRED':
      return 'vat_reg_expired';
    case 'INVOICE_ALREADY_CREATED':
      return 'vat_reg_issued_title';
    case 'BAD_SIGNATURE':
      return 'vat_reg_bad_signature';
    case 'INVALID_BILL':
      return 'vat_reg_invalid_bill';
    case 'INVALID_FORM_DATA':
      return 'vat_reg_invalid_form';
    case 'INVALID_MAC':
      return 'vat_reg_invalid_mac';
    default:
      return 'vat_reg_bad_signature';
  }
};

/* Card thông báo full màn hình (mẫu: icon tròn + tiêu đề + mô tả + nút) */
const FullNotice: React.FC<{
  tone: 'success' | 'error' | 'info';
  title: string;
  desc?: React.ReactNode;
  action?: React.ReactNode;
}> = ({ tone, title, desc, action }) => {
  const styles = {
    success: {
      bg: 'bg-blue-50',
      icon: <FileTextOutlined style={{ fontSize: 26 }} className="text-blue-600" />,
      text: 'text-blue-800',
    },
    error: {
      bg: 'bg-red-50',
      icon: <ExclamationCircleOutlined style={{ fontSize: 26 }} className="text-red-500" />,
      text: 'text-red-700',
    },
    info: {
      bg: 'bg-blue-50',
      icon: <FileTextOutlined style={{ fontSize: 26 }} className="text-blue-600" />,
      text: 'text-blue-800',
    },
  }[tone];
  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center px-4">
      <div className="bg-white rounded-xl shadow-md px-8 py-10 sm:px-14 flex flex-col items-center gap-4 max-w-md w-full text-center">
        <div className={`inline-flex items-center justify-center w-16 h-16 rounded-full ${styles.bg}`}>
          {styles.icon}
        </div>
        <div className={`font-semibold text-base sm:text-lg ${styles.text}`}>{title}</div>
        {desc && <div className="text-xs sm:text-sm text-slate-500 leading-relaxed">{desc}</div>}
        {action && <div className="pt-1">{action}</div>}
      </div>
    </div>
  );
};

export const VatInvoicePortalPage: React.FC = () => {
  return (
    <I18nextProvider i18n={vatInvoicePortalI18n}>
      <VatInvoicePortalPageInner />
    </I18nextProvider>
  );
};

function resolvePortalLanguage(queryLanguage: string | null, touched: boolean): InnerLang {
  if (queryLanguage === 'en') {
    return 'en';
  } else if (queryLanguage === 'vi') {
    return 'vi';
  } else if (touched) {
    return 'vi';
  } else if (vatInvoicePortalI18n.language === 'en') {
    return 'en';
  } else {
    return 'vi';
  }
}

function resolvePortalTypes(state: LinkState, invoiceType: string) {
  const enabledTypes = state.phase === 'form' ? (state.formConfig.types || []).filter((t) => t.enabled) : [];
  const active =
    state.phase === 'form'
      ? (state.formConfig.types.find((t) => t.type === invoiceType && t.enabled) ??
        enabledTypes[0] ??
        state.formConfig.types[0])
      : undefined;
  return {
    enabledTypes,
    active,
  };
}

const VatInvoicePortalPageInner: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { t } = useTranslation();
  const langTouchedRef = useRef(false);
  const qpLang = searchParams.get('lang');
  const lang = resolvePortalLanguage(qpLang, langTouchedRef.current);
  useEffect(() => {
    setVatInvoicePortalLanguage(lang);
  }, [lang]);
  const [form] = Form.useForm();
  const [state, setState] = useState<LinkState>({ phase: 'checking' });
  // Slug loại đối tượng đang chọn (enterprise | individual | household | ... do BE cấu hình).
  const [invoiceType, setInvoiceType] = useState<string>('');
  const [sending, setSending] = useState(false);

  const setLang = (next: InnerLang) => {
    langTouchedRef.current = true;
    setSearchParams((prev) => {
      const p = new URLSearchParams(prev);
      p.set('lang', next);
      return p;
    });
  };

  const siteParameter = searchParams.get('site');
  const receiptParameter = searchParams.get('receipt');
  const amountParameter = searchParams.get('amount');
  const orderParameter = searchParams.get('o');
  const signatureParameter = searchParams.get('sig');
  const linkParams = useMemo(
    () => ({
      site: siteParameter || '',
      receipt: receiptParameter || '',
      amount: amountParameter || '',
      o: orderParameter || '',
      sig: signatureParameter || '',
    }),
    [siteParameter, receiptParameter, amountParameter, orderParameter, signatureParameter],
  );

  /* Flow link 2 chặng:
     - URL chỉ có 3 para (site/receipt/amount) → đổi lấy URL 5 para qua BE,
       rồi replace URL trình duyệt và chạy tiếp chặng 2.
     - URL đủ 5 para (o/sig) → verify + show UI. */
  useEffect(() => {
    let alive = true;
    setState({ phase: 'checking' });
    const hasBase = linkParams.site && linkParams.receipt && linkParams.amount;
    const hasSigned = linkParams.o && linkParams.sig;
    if (hasBase && !hasSigned) {
      vatInvoicePortalService
        .buildRegistrationUrl({
          site: linkParams.site,
          receipt: linkParams.receipt,
          amount: linkParams.amount,
        })
        .then((url) => {
          if (!alive) return;
          const q = url.split('?')[1] || '';
          const next = new URLSearchParams(q);
          if (lang === 'en') next.set('lang', 'en');
          setSearchParams(next, { replace: true });
        })
        .catch((err: any) => {
          if (!alive) return;
          setState({
            phase: 'load-error',
            code: err?.code,
            message: err instanceof Error ? err.message : t('vat_reg_load_error'),
          });
        });
      return () => {
        alive = false;
      };
    }
    vatInvoicePortalService
      .verifyRegistrationLink(linkParams)
      .then((res) => {
        if (!alive) return;
        if (res.status === 'invalid') {
          setState({ phase: 'invalid', reason: res.reason || 'bad-signature', code: res.code, message: res.message });
          return;
        }
        if (!res.formConfig) {
          setState({ phase: 'load-error', code: res.code, message: res.message || t('vat_reg_load_error') });
          return;
        }
        if (res.status === 'issued' && res.issued) {
          setState({ phase: 'issued', issued: res.issued, downloadUrl: res.downloadUrl });
          return;
        }
        // Mặc định chọn loại đang bật đầu tiên (theo sortOrder BE trả về).
        const firstEnabled = (res.formConfig!.types || []).find((t) => t.enabled) ?? res.formConfig!.types[0];
        setInvoiceType(firstEnabled?.type || '');
        setState({
          phase: 'form',
          linkKey: [linkParams.site, linkParams.receipt, linkParams.o].join('|'),
          bill: res.bill!,
          store: res.store!,
          formConfig: res.formConfig!,
          version: res.version,
        });
      })
      .catch((err: any) => {
        if (!alive) return;
        setState({
          phase: 'load-error',
          code: err?.code,
          message: err instanceof Error ? err.message : t('vat_reg_load_error'),
        });
      });
    return () => {
      alive = false;
    };
  }, [lang, linkParams, setSearchParams, t]);

  // Danh sách loại đang bật (theo sortOrder) + loại đang chọn (fallback loại đầu nếu cấu hình đổi giữa chừng).
  const { enabledTypes, active } = resolvePortalTypes(state, invoiceType);

  const showTypeSwitch = enabledTypes.length > 1;
  const typeTabLabel = (t: { title: string; titleEn?: string }) => (lang === 'en' ? t.titleEn || t.title : t.title);
  const fields: VatFormFieldDto[] = (active?.fields || []).filter((f) => f.enabled);
  const fieldLabel = (f: VatFormFieldDto) => (lang === 'en' ? f.labelEn || f.label : f.label);
  const fieldPlaceholder = (f: VatFormFieldDto) => (lang === 'en' ? f.placeholderEn || f.placeholder : f.placeholder);
  // Tiêu đề form = tiền tố cố định + tên loại ("Thông tin xuất hóa đơn VAT Doanh nghiệp").
  // Chống lặp nếu title trong DB đã chứa sẵn tiền tố.
  const formatFormTitle = (title: string): string => {
    const prefix = t('vat_reg_title_prefix');
    const name = (title || '').trim();
    if (!name) return prefix;
    const low = name.toLowerCase();
    if (low === prefix.toLowerCase() || low.startsWith(prefix.toLowerCase() + ' ')) return name;
    return `${prefix} ${name}`;
  };
  const activeTitle = lang === 'en' ? active?.titleEn || active?.title : active?.title;
  const typeTitle = active ? formatFormTitle(activeTitle || '') : t('vat_reg_title');

  const renderField = (field: VatFormFieldDto) => {
    const label = fieldLabel(field);
    const placeholder = fieldPlaceholder(field);
    const rules: any[] = [];
    if (field.required) rules.push({ required: true, message: `${t('vat_reg_required')} ${label}` });
    if (field.validation) {
      try {
        const re = new RegExp(field.validation);
        rules.push({ pattern: re, message: `${t('vat_reg_invalid')}: ${label}` });
      } catch {
        /* regex seed lỗi thì bỏ qua, không gãy form */
      }
    }
    if (field.type === 'checkbox') {
      return (
        <Form.Item
          key={field.key}
          name={field.key}
          valuePropName="checked"
          rules={
            field.required
              ? [
                  {
                    validator: (_, v) =>
                      v ? Promise.resolve() : Promise.reject(new Error(`${t('vat_reg_required')} ${label}`)),
                  },
                ]
              : []
          }
        >
          <div className="flex items-start gap-2 py-1">
            <input
              type="checkbox"
              defaultChecked={field.defaultValue === 'true'}
              onChange={(e) => form.setFieldsValue({ [field.key]: e.target.checked })}
              className="mt-1 rounded border-slate-300 text-blue-600"
            />
            <div className="flex flex-col">
              <span className="text-sm font-medium text-slate-700">{label}</span>
              {placeholder && <span className="text-xs text-slate-400">{placeholder}</span>}
            </div>
          </div>
        </Form.Item>
      );
    }
    return (
      <Form.Item key={field.key} name={field.key} label={label} rules={rules}>
        {renderVatInput(field, form, lang, placeholder)}
      </Form.Item>
    );
  };

  /* Bước 3 — submit kèm MAC: thành công chỉ toast + reset form ở yên,
     chỉ các case khác (đã xuất/lỗi) mới dùng card. */
  const handleFinish = async (values: Record<string, any>) => {
    if (state.phase !== 'form') return;
    setSending(true);
    try {
      await vatInvoicePortalService.submitVatRegistration({
        bill: {
          site: linkParams.site,
          receipt: linkParams.receipt,
          amount: linkParams.amount,
          orderId: state.bill.orderId,
        },
        sig: linkParams.sig,
        invoiceType,
        values,
        linkKey: state.linkKey,
      });
      message.success(t('vat_reg_success'));
      form.resetFields();
    } catch (err: any) {
      const errMsg = err instanceof Error ? err.message : '';
      const isKnown = err?.code || (/^[A-Z_]+$/.test(errMsg) && errMsg !== 'Error');
      message.error(isKnown ? t(codeToMessageKey(err?.code, errMsg)) : t('vat_reg_error'));
    } finally {
      setSending(false);
    }
  };

  const company = {
    name: t('vat_company_name'),
    address: t('vat_company_address'),
    phone: t('vat_company_phone'),
    email: t('vat_company_email'),
  };

  if (state.phase === 'checking') {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center px-4">
        <Spin size="large" />
      </div>
    );
  }
  if (state.phase === 'load-error') {
    return (
      <FullNotice
        tone="error"
        title={t('vat_reg_invalid_title')}
        desc={state.code || state.message ? t(codeToMessageKey(state.code, state.message)) : t('vat_reg_load_error')}
      />
    );
  }
  if (state.phase === 'invalid') {
    return (
      <FullNotice
        tone="error"
        title={t('vat_reg_invalid_title')}
        desc={state.message || t(codeToMessageKey(state.code, state.reason))}
      />
    );
  }
  if (state.phase === 'issued') {
    return (
      <FullNotice
        tone="info"
        title={t('vat_reg_issued_title')}
        desc={
          <>
            <div>{t('vat_reg_issued_desc')}</div>
            <div className="mt-1 font-mono text-xs">{state.issued.issuedAt}</div>
          </>
        }
        action={
          state.downloadUrl?.startsWith('/') ? (
            <Button type="primary" href={state.downloadUrl} target="_blank" rel="noopener">
              {lang === 'en' ? 'Download invoice' : 'Tải hóa đơn'}
            </Button>
          ) : undefined
        }
      />
    );
  }
  const renderBody = () => {
    if (!active?.enabled) {
      return <Alert type="warning" showIcon title={t('vat_reg_disabled')} className="rounded-xl" />;
    }
    return (
      <Form form={form} layout="vertical" onFinish={handleFinish}>
        <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 text-sm mb-4 overflow-hidden">
          <div className="flex justify-between items-center gap-3 px-3 py-2 bg-slate-50">
            <span className="text-slate-500 flex items-center gap-1.5 shrink-0">
              <ShopOutlined className="text-blue-500" />
              {lang === 'en' ? 'Store' : 'Cửa hàng'}:
            </span>
            <span className="font-bold text-slate-800 text-right">
              {state.store.maSite} – {state.store.tenSite}
            </span>
          </div>
          <div className="flex justify-between items-center gap-3 px-3 py-2 bg-slate-50">
            <span className="text-slate-500 flex items-center gap-1.5 shrink-0">
              <BarcodeOutlined className="text-amber-500" />
              {lang === 'en' ? 'Bill no.' : 'Số bill'}:
            </span>
            <span className="font-bold font-mono text-slate-800 text-right break-all">{state.bill.receipt}</span>
          </div>
          <div className="flex justify-between items-center gap-3 px-3 py-2 bg-slate-50">
            <span className="text-slate-500 flex items-center gap-1.5 shrink-0">
              <DollarOutlined className="text-emerald-500" />
              {lang === 'en' ? 'Amount' : 'Số tiền'}:
            </span>
            <span className="font-bold font-mono text-emerald-600 text-right">
              {Number(state.bill.amount || 0).toLocaleString('vi-VN')} ₫
            </span>
          </div>
        </div>
        {showTypeSwitch && (
          <div className="flex bg-slate-100 p-1 rounded-lg mb-5 text-sm">
            {enabledTypes.map((t) => (
              <button
                key={t.type}
                type="button"
                className={`flex-1 py-1.5 rounded-md text-center transition-all font-medium ${active?.type === t.type ? 'bg-white shadow-sm text-blue-600' : 'text-slate-500'}`}
                onClick={() => {
                  setInvoiceType(t.type);
                  form.resetFields();
                }}
              >
                {typeTabLabel(t)}
              </button>
            ))}
          </div>
        )}
        {fields.map(renderField)}
        <Button
          type="primary"
          htmlType="submit"
          block
          size="large"
          loading={sending}
          className="mt-2"
          icon={<SendOutlined />}
        >
          {t('vat_reg_submit')}
        </Button>
        <p className="text-[11px] text-slate-400 text-center mt-3">{t('vat_reg_footer_note')}</p>
      </Form>
    );
  };

  return (
    <ConfigProvider locale={PORTAL_LOCALES[lang]}>
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <header className="bg-white border-b border-slate-200 sticky top-0 z-10">
          <div className="max-w-2xl mx-auto px-3 sm:px-4 py-2.5 sm:py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
              <img src={companyLogo} alt="Company logo" className="h-10 sm:h-14 object-contain shrink-0" />
              <div className="min-w-0">
                <div className="font-bold text-slate-800 text-sm sm:text-base truncate">{t('vat_reg_title')}</div>
                <div className="text-[11px] text-slate-400 truncate hidden sm:block">{company.name}</div>
              </div>
            </div>
            <Dropdown
              menu={{
                items: [
                  {
                    key: 'vi',
                    label: (
                      <Space>
                        <img src="https://flagcdn.com/w20/vn.png" alt="VN" style={{ width: 18 }} /> Tiếng Việt
                      </Space>
                    ),
                    onClick: () => setLang('vi'),
                  },
                  {
                    key: 'en',
                    label: (
                      <Space>
                        <img src="https://flagcdn.com/w20/us.png" alt="US" style={{ width: 18 }} /> English
                      </Space>
                    ),
                    onClick: () => setLang('en'),
                  },
                ],
              }}
              placement="bottomRight"
              trigger={['click']}
            >
              <Button
                type="text"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 8px', height: 32 }}
              >
                <img
                  src={lang === 'vi' ? 'https://flagcdn.com/w20/vn.png' : 'https://flagcdn.com/w20/us.png'}
                  alt={lang}
                  style={{ width: 18, height: 'auto', borderRadius: 2 }}
                />
                <span className="hidden sm:inline" style={{ fontSize: 13, fontWeight: 500, lineHeight: 1 }}>
                  {lang === 'vi' ? 'Tiếng Việt' : 'English'}
                </span>
              </Button>
            </Dropdown>
          </div>
        </header>

        <main className="flex-1 w-full max-w-2xl mx-auto px-3 sm:px-4 py-4 sm:py-6">
          <Card
            variant="borderless"
            className="shadow-md rounded-2xl border border-slate-100 overflow-hidden"
            title={
              <div className="flex flex-wrap items-center justify-center gap-2 py-1 px-2">
                <img src={vatLogoUrl} alt="VAT" className="h-7 sm:h-8 object-contain shrink-0" />
                <span className="font-bold text-slate-800 text-center text-sm sm:text-base break-words">
                  {typeTitle || t('vat_reg_title')}
                </span>
              </div>
            }
          >
            {renderBody()}
          </Card>
        </main>

        <footer className="bg-white border-t border-slate-200">
          <div className="max-w-2xl mx-auto px-4 py-5 flex flex-col sm:flex-row items-center gap-4">
            <img src={companyLogo} alt="Company logo" className="h-12 object-contain shrink-0" />
            <div className="text-center sm:text-left text-xs text-slate-500 space-y-1">
              <div className="font-bold text-slate-700 text-sm">{company.name}</div>
              <div className="flex items-start justify-center sm:justify-start gap-1.5">
                <EnvironmentOutlined className="mt-0.5 shrink-0" />
                <span>{company.address}</span>
              </div>
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-3 gap-y-0.5">
                <span className="flex items-center gap-1">
                  <PhoneOutlined />
                  {company.phone}
                </span>
                <span className="flex items-center gap-1">
                  <MailOutlined />
                  {company.email}
                </span>
              </div>
            </div>
          </div>
        </footer>
      </div>
    </ConfigProvider>
  );
};

export default VatInvoicePortalPage;
