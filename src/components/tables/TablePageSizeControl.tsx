import { useEffect, useState } from 'react';
import { Button, Flex, InputNumber, Space, Typography } from 'antd';
import { useTranslation } from 'react-i18next';

export const TablePageSizeControl = ({
  pageSize,
  onApply,
}: {
  pageSize: number;
  onApply: (pageSize: number) => void;
}) => {
  const { t } = useTranslation();
  const [value, setValue] = useState<number | null>(pageSize);
  useEffect(() => setValue(pageSize), [pageSize]);
  const apply = () => {
    if (value && value > 0) onApply(value);
  };

  return (
    <Space size={4} align="center">
      <Typography.Text>{t('ord_rows')}</Typography.Text>
      <Space.Compact size="small">
        <InputNumber
          min={1}
          max={10000}
          size="small"
          placeholder="1000..."
          value={value}
          onChange={setValue}
          onPressEnter={apply}
          aria-label={t('ord_rows')}
          style={{ width: 80 }}
        />
        <Button type="primary" size="small" onClick={apply}>
          {t('ord_apply')}
        </Button>
      </Space.Compact>
    </Space>
  );
};

export const TablePaginationSummary = ({
  total,
  range,
  pageSize,
  unitLabel,
  onApply,
}: {
  total: number;
  range: [number, number];
  pageSize: number;
  unitLabel: string;
  onApply: (pageSize: number) => void;
}) => {
  const { t } = useTranslation();
  return (
    <Flex wrap align="center" justify="center" gap={8}>
      <Typography.Text>
        {t('ord_showing')}{' '}
        <strong>
          {range[0]}-{range[1]}
        </strong>{' '}
        / <strong>{total}</strong> {unitLabel}
      </Typography.Text>
      <TablePageSizeControl pageSize={pageSize} onApply={onApply} />
    </Flex>
  );
};
