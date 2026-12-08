import React from 'react';
import { Tag, Tooltip } from 'antd';
import type { TagProps } from 'antd';
import { useTranslation } from 'react-i18next';
import { CheckCircleOutlined, SyncOutlined, CloseCircleOutlined, ClockCircleOutlined } from '@ant-design/icons';

interface StatusIndicatorProps {
  status: unknown;
  type: 'sap' | 'order';
  tableStyle?: boolean;
  showLabel?: boolean;
}

export function StatusIcon({
  label,
  icon,
  color,
  showLabel = false,
}: Readonly<{
  label: string;
  icon: React.ReactNode;
  color?: TagProps['color'];
  showLabel?: boolean;
}>) {
  return (
    <Tooltip title={label} trigger={['hover', 'focus']}>
      <Tag
        role={showLabel ? undefined : 'img'}
        aria-label={label}
        title={label}
        tabIndex={0}
        color={color}
        variant="outlined"
        icon={showLabel ? icon : <span>{icon}</span>}
        styles={{ icon: { display: 'inline-flex', alignItems: 'center', verticalAlign: 'middle' } }}
      >
        {showLabel ? label : undefined}
      </Tag>
    </Tooltip>
  );
}

const badges = {
  synced: {
    Icon: CheckCircleOutlined,
    label: 'Đã đồng bộ',
    tone: 'success',
    colors: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    iconColor: 'text-emerald-600',
  },
  failed: {
    Icon: CloseCircleOutlined,
    label: 'Thất bại',
    tone: 'error',
    colors: 'bg-rose-50 text-rose-700 border-rose-200',
    iconColor: 'text-rose-600',
  },
  waiting: {
    Icon: SyncOutlined,
    label: 'Chờ',
    tone: 'warning',
    colors: 'bg-amber-50 text-amber-700 border-amber-200',
    iconColor: 'text-amber-600',
  },
  completed: {
    Icon: CheckCircleOutlined,
    label: 'Hoàn thành',
    tone: 'success',
    colors: 'bg-blue-50 text-blue-700 border-blue-200',
    iconColor: 'text-blue-600',
  },
  pending: {
    Icon: ClockCircleOutlined,
    label: 'Đang xử lý',
    tone: 'warning',
    colors: 'bg-amber-50 text-amber-700 border-amber-200',
    iconColor: 'text-amber-600',
  },
  cancelled: {
    Icon: CloseCircleOutlined,
    label: 'Đã hủy',
    tone: 'neutral',
    colors: 'text-slate-500 bg-slate-100 border-slate-200',
    iconColor: 'text-slate-400',
  },
};

export function statusKey(status: unknown, type: StatusIndicatorProps['type']): keyof typeof badges {
  if (type === 'sap') {
    if (status === 1 || status === '1' || status === true || status === 'sync') return 'synced';
    return status === 'failed' ? 'failed' : 'waiting';
  }
  if (status === 'pending') return 'pending';
  if (status === 'cancelled') return 'cancelled';
  return 'completed';
}

export const StatusIndicator: React.FC<StatusIndicatorProps> = React.memo(({ status, type, tableStyle, showLabel }) => {
  const { t } = useTranslation();
  const key = statusKey(status, type);
  const badge = badges[key];
  const { Icon } = badge;
  if (tableStyle)
    return (
      <StatusIcon
        label={showLabel ? t(`otc_status_${key}`) : badge.label}
        showLabel={showLabel}
        color={badge.tone === 'neutral' ? 'default' : badge.tone}
        icon={<Icon />}
      />
    );
  const density = type === 'sap' ? 'font-medium px-2' : 'font-semibold px-2.5';
  const className = `inline-flex items-center gap-1 text-[11px] rounded-full py-0.5 border ${density} ${badge.colors}`;
  return (
    <span className={className}>
      <Icon spin={key === 'waiting'} className={badge.iconColor} />
      <span>{badge.label}</span>
    </span>
  );
});
