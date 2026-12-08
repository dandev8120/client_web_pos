import type { SelectProps } from 'antd';
import { useTranslation } from 'react-i18next';
import type { TenantBranch } from '@/services/siteService';
import type { StockMaHHBC } from '@/services/stockMetaService';
import type { ValuesNhanVien } from '@/services/valuesService';

type Option = Parameters<NonNullable<SelectProps['optionRender']>>[0];

function BranchOption({
  option,
  groupLabel,
  prefix = 'ofb',
}: Readonly<{ option: Option; groupLabel?: string; prefix?: string }>) {
  const { t } = useTranslation();
  const branch = option.data.branch as TenantBranch | undefined;
  if (!branch) return option.label;
  return (
    <div className="py-1 leading-snug">
      <div className="font-semibold text-slate-800 truncate">{option.label}</div>
      <div className="mt-1 space-y-0.5 text-xs text-slate-600">
        {groupLabel && (
          <div>
            <span className="font-semibold text-slate-700">{t(groupLabel)}</span> {branch.maNhomSite || 'N/A'}
          </div>
        )}
        <div>
          <span className="font-semibold text-slate-700">{t(`${prefix}_store_code`)}</span>{' '}
          <span className="font-mono">{branch.maSite}</span>
        </div>
        <div>
          <span className="font-semibold text-slate-700">{t(`${prefix}_store_name`)}</span>{' '}
          {branch.tenSite || t(`${prefix}_no_store_name`)}
        </div>
      </div>
    </div>
  );
}

function StockOption({
  option,
  primary,
  secondary,
  caption,
}: Readonly<{ option: Option; primary: 'maHH' | 'maBC'; secondary: 'maHH' | 'maBC'; caption: string }>) {
  const { t } = useTranslation();
  const item = option.data.item as StockMaHHBC | undefined;
  if (!item) return option.label;
  return (
    <div className="py-1 leading-snug">
      <div className="font-semibold font-mono text-slate-800 truncate">{item[primary]}</div>
      {item.tenHH && <div className="text-sm text-slate-700 whitespace-normal">{item.tenHH}</div>}
      <div className="mt-0.5 text-xs text-slate-600">
        <span className="font-semibold text-slate-700">{t(caption)}</span>{' '}
        <span className="font-mono">{secondary === 'maBC' ? item.maBC || '—' : item.maHH}</span>
      </div>
    </div>
  );
}

function EmployeeOption({ option }: Readonly<{ option: Option }>) {
  const { t } = useTranslation();
  const item = option.data.item as ValuesNhanVien | undefined;
  if (!item) return option.label;
  return (
    <div className="py-1 leading-snug">
      <div className="font-semibold text-slate-800 truncate">{item.tenNV || item.manv}</div>
      <div className="mt-0.5 text-xs text-slate-600">
        <span className="font-semibold text-slate-700">{t('ofb_code')}</span>{' '}
        <span className="font-mono">{item.manv}</span>
      </div>
    </div>
  );
}

export const renderBranchOption = (option: Option) => <BranchOption option={option} groupLabel="ofb_branch" />;
export const renderStoreOption = (option: Option) => <BranchOption option={option} />;
export const renderReportBranchOption = (option: Option) => (
  <BranchOption option={option} groupLabel="rpt_branch" prefix="rpt" />
);
export const renderEmployeeOption = (option: Option) => <EmployeeOption option={option} />;
export const renderProductOption = (option: Option) => (
  <StockOption option={option} primary="maHH" secondary="maBC" caption="sfb_barcode_label" />
);
export const renderBarcodeOption = (option: Option) => (
  <StockOption option={option} primary="maBC" secondary="maHH" caption="sfb_product_label" />
);
export const renderReportProductOption = (option: Option) => (
  <StockOption option={option} primary="maHH" secondary="maBC" caption="rpt_barcode_label" />
);
export const renderReportBarcodeOption = (option: Option) => (
  <StockOption option={option} primary="maBC" secondary="maHH" caption="rpt_product_label" />
);
