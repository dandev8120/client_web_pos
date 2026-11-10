import React, { useEffect, useState } from 'react';
import { Button, InputNumber } from 'antd';
import { useTranslation } from 'react-i18next';

export const TablePageSizeControl = ({ pageSize, onApply }: {
  pageSize: number;
  onApply: (pageSize: number) => void;
}) => {
  const { t } = useTranslation();
  const [value, setValue] = useState<number | null>(pageSize);
  useEffect(() => setValue(pageSize), [pageSize]);
  const apply = () => { if (value && value > 0) onApply(value); };

  return (
    <div className="flex flex-wrap items-center justify-center gap-1.5 sm:ml-2 bg-slate-100/90 px-2 py-1 rounded-md border border-slate-200/80 max-w-full">
      <span className="text-slate-600 font-medium whitespace-nowrap">{t('ord_rows')}</span>
      <InputNumber min={1} max={10000} size="small" placeholder="1000..."
        value={value} onChange={setValue} onPressEnter={apply}
        className="w-16 sm:w-20 font-mono text-xs" />
      <Button type="primary" size="small" onClick={apply}
        className="text-xs px-2 sm:px-2.5 h-6 bg-blue-600 hover:bg-blue-700">
        {t('ord_apply')}
      </Button>
    </div>
  );
};
