import { useId, type ReactNode } from 'react';
import { Button, Space, Tooltip } from 'antd';
import { DownOutlined, UpOutlined } from '@ant-design/icons';

interface CollapsibleSectionProps {
  title: string;
  icon: ReactNode;
  isOpen: boolean;
  onToggle: () => void;
  children: ReactNode;
  extra?: ReactNode;
  keepMounted?: boolean;
  tourTarget?: string;
}

export function CollapsibleSection({
  title,
  icon,
  isOpen,
  onToggle,
  children,
  extra,
  tourTarget,
  keepMounted = false,
}: Readonly<CollapsibleSectionProps>) {
  const contentId = useId();
  return (
    <div className="bg-white rounded-xl border border-slate-100 shadow-sm mb-4 transition-all duration-200 hover:border-slate-200">
      <div data-tour={tourTarget} className="flex justify-between items-center px-4 py-3 bg-slate-50/50 rounded-t-xl">
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls={contentId}
          onClick={onToggle}
          className="flex flex-1 min-w-0 items-center gap-2.5 bg-transparent border-0 p-0 text-left cursor-pointer select-none"
        >
          <Tooltip title={title} placement="right">
            <span className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center text-base hover:bg-blue-100 transition-colors">
              {icon}
            </span>
          </Tooltip>
          <span className="font-bold text-slate-800 text-xs sm:text-sm">{title}</span>
        </button>
        <Space size={12}>
          {extra}
          <Button
            type="text"
            size="small"
            aria-label={title}
            aria-expanded={isOpen}
            aria-controls={contentId}
            icon={isOpen ? <UpOutlined /> : <DownOutlined />}
            onClick={onToggle}
            className="text-slate-400 hover:text-slate-600"
          />
        </Space>
      </div>
      <div
        id={contentId}
        hidden={!isOpen}
        className="px-4 sm:px-5 py-4 border-t border-slate-100 bg-white rounded-b-xl"
      >
        {(isOpen || keepMounted) && children}
      </div>
    </div>
  );
}
