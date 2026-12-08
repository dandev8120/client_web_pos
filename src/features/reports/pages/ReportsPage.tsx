import React, { useEffect, useMemo, useState } from 'react';
import { Form, Tabs } from 'antd';
import { useTranslation } from 'react-i18next';
import { Navigate, useSearchParams } from 'react-router-dom';
import dayjs from 'dayjs';

import PageContainer from '@/components/common/PageContainer';
import { errorPath } from '@/utils/errorRoutes';
import { useFunctionAccessSet } from '@/features/access-control/components/FunctionGate';
import {
  REPORTS_SUMMARY_VIEW,
  REPORTS_SUMMARY_EXPORT,
  REPORTS_SUMMARY_RECEIPT,
  REPORTS_SUMMARY_INVOICE,
  REPORTS_SUMMARY_PAYMENT,
  REPORTS_SUMMARY_VOUCHER,
} from '@/constants/functionCodes';
import { getFunctionTitleByCode } from '@/utils/accessControlSelectors';
import { message } from '@/components/feedback/toastMessage';
import { reportService } from '@/services/reportService';
import { ReportFilterBar } from '../components/ReportFilterBar';
import { REPORT_TAB_ORDER, ReportTabKey, ReceiptReportType, InvoiceReportType } from '@/types/reportContracts';

export const ReportsPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [form] = Form.useForm();
  const [searchParams, setSearchParams] = useSearchParams();

  const reportsUiAccess = useFunctionAccessSet([
    REPORTS_SUMMARY_VIEW,
    REPORTS_SUMMARY_EXPORT,
    REPORTS_SUMMARY_RECEIPT,
    REPORTS_SUMMARY_INVOICE,
    REPORTS_SUMMARY_PAYMENT,
    REPORTS_SUMMARY_VOUCHER,
  ]);
  const canExport = reportsUiAccess[REPORTS_SUMMARY_EXPORT];

  const tabAccess: Record<ReportTabKey, boolean> = {
    receipt: reportsUiAccess[REPORTS_SUMMARY_RECEIPT] ?? false,
    invoice: reportsUiAccess[REPORTS_SUMMARY_INVOICE] ?? false,
    payment: reportsUiAccess[REPORTS_SUMMARY_PAYMENT] ?? false,
    voucher: reportsUiAccess[REPORTS_SUMMARY_VOUCHER] ?? false,
  };

  const visibleTabs = REPORT_TAB_ORDER.filter((t) => tabAccess[t]);

  // URL là Single Source of Truth: ?tab=1|2|3 + params bộ lọc — share link giữ nguyên
  const searchParamKeys = useMemo(
    () => [
    'tab',
    'maSites',
    'fromDate',
    'toDate',
    'recipientEmail',
    'receiptReportType',
    'invoiceReportType',
    'maLH',
    'maVV',
    'maHH',
    'maBC',
    'codes',
    'thucThuMin',
    'thucThuMax',
    ],
    [],
  );
  const dataSearchSignature = useMemo(() => {
    const p = new URLSearchParams();
    searchParamKeys.forEach((k) => {
      const v = searchParams.get(k);
      if (v !== null && v !== '') p.set(k, v);
    });
    return p.toString();
  }, [searchParamKeys, searchParams]);
  const tabNum = Number(searchParams.get('tab'));
  const requestedTab: ReportTabKey =
    Number.isFinite(tabNum) && tabNum >= 1 && tabNum <= REPORT_TAB_ORDER.length
      ? REPORT_TAB_ORDER[tabNum - 1]
      : REPORT_TAB_ORDER[0];
  let activeTab = requestedTab;

  // Nếu tab hiện tại không có quyền → chuyển sang tab đầu tiên có quyền.
  // Không có tab nào có quyền → 403.
  if (!visibleTabs.includes(activeTab)) {
    if (visibleTabs.length > 0) {
      activeTab = visibleTabs[0];
    }
  }

  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (visibleTabs.length === 0 || visibleTabs.includes(requestedTab)) return;
    const firstTab = visibleTabs[0];
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('tab', String(REPORT_TAB_ORDER.indexOf(firstTab) + 1));
      return next;
    });
  }, [requestedTab, visibleTabs, setSearchParams]);

  const singleValue = (v: any): string | undefined => {
    const first = Array.isArray(v) ? v[0] : v;
    const text = String(first ?? '').trim();
    return text !== '' ? text : undefined;
  };

  const readFilter = (rawForm?: any) => {
    const v = rawForm || form.getFieldsValue();
    const maSites = Array.isArray(v.maSites) && v.maSites.length > 0 ? v.maSites : undefined;
    const emails = Array.isArray(v.recipientEmail)
      ? v.recipientEmail.map((s: any) => String(s).trim()).filter(Boolean)
      : undefined;
    // BE đã lọc ToDate inclusive (<=) cho Receipt/Voucher, exclusize (<) cho Payment
    // và Invoice — cộng 1 ngày chỉ cho 2 case đó ở dưới. UI hiển thị đúng ngày chọn.
    const fromDate = v.dateRange?.[0] ? v.dateRange[0].format('YYYY-MM-DD') : undefined;
    const toDate = v.dateRange?.[1] ? v.dateRange[1].format('YYYY-MM-DD') : undefined;
    return {
      maSites,
      recipientEmail: emails && emails.length > 0 ? emails : undefined,
      fromDate,
      toDate,
      receiptReportType: v.receiptReportType,
      invoiceReportType: v.invoiceReportType,
      maLH: singleValue(v.maLH),
      maVV: singleValue(v.maVV),
      maHH: singleValue(v.maHH),
      maBC: singleValue(v.maBC),
      codes: Array.isArray(v.codes) ? v.codes.map((s: any) => String(s).trim()).filter(Boolean) : undefined,
      thucThuMin: v.thucThuMin,
      thucThuMax: v.thucThuMax,
    };
  };

  const buildParamsFromForm = (rawForm?: any): Record<string, string> => {
    const f = readFilter(rawForm);
    const params: Record<string, string> = { tab: String(REPORT_TAB_ORDER.indexOf(activeTab) + 1) };
    const isValValid = (val: any) => val !== undefined && val !== null && String(val).trim() !== '';
    if (f.maSites?.length) params.maSites = f.maSites.join(',');
    if (f.fromDate) params.fromDate = f.fromDate;
    if (f.toDate) params.toDate = f.toDate;
    if (f.recipientEmail?.length) params.recipientEmail = f.recipientEmail.join(',');
    if (f.receiptReportType !== undefined && f.receiptReportType !== null)
      params.receiptReportType = String(f.receiptReportType);
    if (f.invoiceReportType !== undefined && f.invoiceReportType !== null)
      params.invoiceReportType = String(f.invoiceReportType);
    if (f.maLH) params.maLH = f.maLH;
    if (f.maVV) params.maVV = f.maVV;
    if (f.maHH) params.maHH = f.maHH;
    if (f.maBC) params.maBC = f.maBC;
    if (f.codes?.length) params.codes = f.codes.join(',');
    if (isValValid(f.thucThuMin)) params.thucThuMin = f.thucThuMin.toString();
    if (isValValid(f.thucThuMax)) params.thucThuMax = f.thucThuMax.toString();
    return params;
  };

  const handleTabChange = (key: string) => {
    const idx = Number(key) - 1;
    if (!Number.isFinite(idx) || idx < 0 || idx >= visibleTabs.length) return;
    const nextTab = visibleTabs[idx];
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('tab', String(REPORT_TAB_ORDER.indexOf(nextTab) + 1));
      return next;
    });
  };

  // URL -> Form (đồng bộ để share link/f5 giữ nguyên bộ lọc; trang chỉ xuất Excel nên không fetch)
  useEffect(() => {
    if (!reportsUiAccess[REPORTS_SUMMARY_VIEW] || visibleTabs.length === 0) return;
    const hasFilter = searchParamKeys.some(
      (key) => key !== 'tab' && searchParams.has(key) && searchParams.get(key) !== '',
    );
    if (!hasFilter) {
      form.resetFields();
      return;
    }
    const numOrUndef = (k: string) => {
      const raw = searchParams.get(k);
      return raw !== null && raw !== '' ? Number(raw) : undefined;
    };
    const strArrOrUndef = (k: string) => {
      const raw = searchParams.get(k);
      return raw
        ? raw
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined;
    };
    form.setFieldsValue({
      maSites: searchParams.get('maSites')
        ? searchParams
            .get('maSites')!
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined,
      dateRange:
        searchParams.get('fromDate') && searchParams.get('toDate')
          ? [dayjs(searchParams.get('fromDate')), dayjs(searchParams.get('toDate'))]
          : undefined,
      recipientEmail: strArrOrUndef('recipientEmail'),
      receiptReportType: numOrUndef('receiptReportType'),
      invoiceReportType: numOrUndef('invoiceReportType'),
      maLH: strArrOrUndef('maLH'),
      maVV: strArrOrUndef('maVV'),
      maHH: strArrOrUndef('maHH'),
      maBC: strArrOrUndef('maBC'),
      codes: strArrOrUndef('codes'),
      thucThuMin: numOrUndef('thucThuMin'),
      thucThuMax: numOrUndef('thucThuMax'),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataSearchSignature, reportsUiAccess[REPORTS_SUMMARY_VIEW], visibleTabs.length]);

  const doExport = async (values?: any) => {
    if (!canExport) {
      message.warning(t('rpt_no_export_permission'));
      return;
    }
    const rawForm = values || form.getFieldsValue();
    // Đồng bộ URL để share/refresh giữ nguyên bộ lọc
    setSearchParams(buildParamsFromForm(rawForm));
    const f = readFilter(rawForm);

    setIsLoading(true);
    try {
      if (activeTab === 'receipt') {
        await reportService.downloadReceiptExcel({
          fromDate: f.fromDate,
          toDate: f.toDate,
          maSites: f.maSites,
          recipientEmail: f.recipientEmail,
          receiptReportType: (f.receiptReportType ?? ReceiptReportType.Receipt) as ReceiptReportType,
          maLH: f.maLH,
          maVV: f.maVV,
          thucThuMin: f.thucThuMin,
          thucThuMax: f.thucThuMax,
          maHH: f.maHH,
          maBC: f.maBC,
        });
      } else if (activeTab === 'invoice') {
        await reportService.downloadInvoiceExcel({
          fromDate: f.fromDate,
          toDate: f.toDate,
          maSites: f.maSites,
          recipientEmail: f.recipientEmail,
          invoiceReportType: (f.invoiceReportType ?? InvoiceReportType.Receipt) as InvoiceReportType,
        });
      } else if (activeTab === 'payment') {
        await reportService.downloadPaymentExcel({
          fromDate: f.fromDate,
          toDate: f.toDate,
          maSites: f.maSites,
          recipientEmail: f.recipientEmail,
        });
      } else {
        await reportService.downloadVoucherExcel({
          fromDate: f.fromDate,
          toDate: f.toDate,
          maSites: f.maSites,
          recipientEmail: f.recipientEmail,
          codes: f.codes,
        });
      }
      message.success(t('rpt_export_done'));
    } catch (err: any) {
      message.warning(err instanceof Error ? err.message : t('rpt_error_fallback'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleReset = () => {
    form.resetFields();
    setSearchParams({});
    message.info(t('rpt_reset_hint'));
  };

  if (!reportsUiAccess[REPORTS_SUMMARY_VIEW] || visibleTabs.length === 0) {
    return <Navigate to={errorPath(403)} replace />;
  }

  return (
    <PageContainer noCard={true}>
      <div className="space-y-4 sm:space-y-6">
        <div className="bg-white p-4 sm:p-5 rounded-xl border border-slate-100 shadow-sm space-y-4">
          <Tabs
            activeKey={String(visibleTabs.indexOf(activeTab) + 1)}
            onChange={handleTabChange}
            items={visibleTabs.map((tabKey, idx) => {
              const codeMap: Record<ReportTabKey, string> = {
                receipt: REPORTS_SUMMARY_RECEIPT,
                invoice: REPORTS_SUMMARY_INVOICE,
                payment: REPORTS_SUMMARY_PAYMENT,
                voucher: REPORTS_SUMMARY_VOUCHER,
              };
              const fallbackMap: Record<ReportTabKey, string> = {
                receipt: t('rpt_tab_receipt'),
                invoice: t('rpt_tab_invoice'),
                payment: t('rpt_tab_payment'),
                voucher: t('rpt_tab_voucher'),
              };
              return {
                key: String(idx + 1),
                label: getFunctionTitleByCode(codeMap[tabKey], fallbackMap[tabKey], i18n.language),
              };
            })}
          />
          <ReportFilterBar
            form={form}
            activeTab={activeTab}
            tabAccess={tabAccess}
            canExport={canExport}
            isLoading={isLoading}
            onFinish={doExport}
            onReset={handleReset}
          />
        </div>
      </div>
    </PageContainer>
  );
};

export default ReportsPage;
