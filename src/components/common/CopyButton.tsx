import { Button, Tooltip } from 'antd';
import { CopyOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { copyToClipboard } from '@/utils/clipboard';

export function CopyButton({ value }: Readonly<{ value: string }>) {
  const { t } = useTranslation();
  return (
    <Tooltip title={t('copy', 'Sao chép')} trigger={['hover', 'focus']}>
      <Button
        type="text"
        size="small"
        icon={<CopyOutlined />}
        aria-label={t('copy', 'Sao chép')}
        onClick={(event) => {
          event.stopPropagation();
          void copyToClipboard(value);
        }}
      />
    </Tooltip>
  );
}
