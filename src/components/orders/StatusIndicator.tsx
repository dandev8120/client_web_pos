import React from 'react';
import { 
  CheckCircleOutlined, 
  SyncOutlined, 
  CloseCircleOutlined, 
  ClockCircleOutlined 
} from '@ant-design/icons';

interface StatusIndicatorProps {
  status: any;
  type: 'sap' | 'order';
}

export const StatusIndicator: React.FC<StatusIndicatorProps> = React.memo(({ status, type }) => {
  if (type === 'sap') {
    const isSynced = status === 1 || status === '1' || status === true || status === 'sync';
    const isFailed = status === 'failed';

    if (isSynced) {
      return (
        <span className="inline-flex items-center gap-1 font-medium text-[11px] rounded-full px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200">
          <CheckCircleOutlined className="text-emerald-600" />
          <span>Đã đồng bộ</span>
        </span>
      );
    }
    if (isFailed) {
      return (
        <span className="inline-flex items-center gap-1 font-medium text-[11px] rounded-full px-2 py-0.5 bg-rose-50 text-rose-700 border border-rose-200">
          <CloseCircleOutlined className="text-rose-600" />
          <span>Thất bại</span>
        </span>
      );
    }
    // 0 / false / pending -> "Chờ"
    return (
      <span className="inline-flex items-center gap-1 font-medium text-[11px] rounded-full px-2 py-0.5 bg-amber-50 text-amber-700 border border-amber-200">
        <SyncOutlined spin className="text-amber-600" />
        <span>Chờ</span>
      </span>
    );
  }

  // Order status logic: null / undefined / 'completed' / 'COMPLETED' -> Auto "Hoàn thành"
  if (status === null || status === undefined || status === 'completed' || status === 'COMPLETED' || status === 'HOAN_THANH') {
    return (
      <span className="inline-flex items-center gap-1 font-semibold text-[11px] rounded-full px-2.5 py-0.5 bg-blue-50 text-blue-700 border border-blue-200">
        <CheckCircleOutlined className="text-blue-600" />
        <span>Hoàn thành</span>
      </span>
    );
  }

  if (status === 'pending') {
    return (
      <span className="inline-flex items-center gap-1 font-semibold text-[11px] rounded-full px-2.5 py-0.5 bg-amber-50 text-amber-700 border border-amber-200">
        <ClockCircleOutlined className="text-amber-600" />
        <span>Đang xử lý</span>
      </span>
    );
  }

  if (status === 'cancelled') {
    return (
      <span className="inline-flex items-center gap-1 font-semibold text-[11px] rounded-full px-2.5 py-0.5 text-slate-500 bg-slate-100 border border-slate-200">
        <CloseCircleOutlined className="text-slate-400" />
        <span>Đã hủy</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 font-semibold text-[11px] rounded-full px-2.5 py-0.5 bg-blue-50 text-blue-700 border border-blue-200">
      <CheckCircleOutlined className="text-blue-600" />
      <span>Hoàn thành</span>
    </span>
  );
});
