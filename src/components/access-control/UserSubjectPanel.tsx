import React, { useState, useEffect, useRef } from 'react';
import { Button, Input, Space, Tag, Tooltip, Modal, Dropdown, Table } from 'antd';
import type { ColumnsType, TableProps } from 'antd/es/table';
import {
  PlusOutlined,
  DeleteOutlined,
  SearchOutlined,
  UserOutlined,
  ReloadOutlined,
  ExportOutlined,
  ImportOutlined,
  MoreOutlined,
} from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { message } from '../../services/toastMessage';
import { getFunctionTitleByCode } from '../../utils/accessControlPresets';
import {
  SYSTEM_ACCESS_CONTROL_IMPORT,
  SYSTEM_ACCESS_CONTROL_EXPORT,
  SYSTEM_ACCESS_CONTROL_REFRESH,
} from '../../constants/accessControl';

interface UserSubjectPanelProps {
  subjects: string[];
  total: number;
  keyword?: string;
  onSearchKeyword?: (keyword: string) => void;
  selectedSubject: string;
  mySubject: string;
  canManage: boolean;
  loading?: boolean;
  /** Count grants riêng đã lưu trên BE theo username (dòng search gọn). */
  grantsCountMap?: Record<string, number>;
  currentPage?: number;
  pageSize?: number;
  onPaginationChange?: (page: number, pageSize: number) => void;
  onSelect: (subject: string | null) => void;
  onAdd: (subject: string) => void;
  onDelete: (subject: string) => void;
  onBulkDelete: (subjects: string[]) => void;
  onRefresh: () => void;
  onExportUser?: () => void;
  onImport?: () => void;
}

interface UserRow {
  key: string;
  subject: string;
}

/**
 * Cột chọn Đối tượng loại user — cùng bố cục/hành động với RoleTablePanel
 * (Thêm, Làm mới dữ liệu, Xuất Excel, tìm kiếm, checked bulk, phân trang).
 * Khác bên trong: subject là username (không có modal sửa/nhân bản/import),
 * click 1 dòng là load grants riêng của họ lên cây quyền chung (qua fetcher).
 */
export const UserSubjectPanel: React.FC<UserSubjectPanelProps> = ({
  subjects,
  total,
  keyword = '',
  onSearchKeyword,
  selectedSubject,
  mySubject,
  canManage,
  loading = false,
  grantsCountMap = {},
  currentPage = 1,
  pageSize = 6,
  onPaginationChange,
  onSelect,
  onAdd,
  onDelete,
  onBulkDelete,
  onRefresh,
  onExportUser,
  onImport,
}) => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language || 'vi';
  const [bulkSelectedKeys, setBulkSelectedKeys] = useState<React.Key[]>([]);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [quickSearch, setQuickSearch] = useState<string>(keyword);
  // Đồng bộ ô tìm kiếm khi URL q đổi từ nơi khác (Reset, tab kia).
  useEffect(() => {
    setQuickSearch(keyword);
  }, [keyword]);

  // Debounce gõ tìm kiếm -> search BE (tránh bắn request từng ký tự).
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    return () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
    };
  }, []);
  const handleKeywordChange = (value: string) => {
    setQuickSearch(value);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      onSearchKeyword?.(value);
    }, 400);
  };

  const submitAdd = () => {
    const key = draft.trim();
    if (!key) return;
    onAdd(key);
    setDraft('');
    setIsAddOpen(false);
  };

  const handleExportCsv = () => {
    if (subjects.length === 0) {
      message.warning(t('access_control_user_no_data_to_export'));
      return;
    }
    // Xuất theo count đã lưu trên BE (codes chi tiết chỉ load khi click dòng).
    const rows = subjects.map(s => [`"${s}"`, `"${grantsCountMap[s] ?? 0}"`]);
    const csvContent = '\ufeff' + [['"username"', '"grants_count"'], ...rows].map(r => r.join(',')).join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `UserGrants_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    message.success(t('access_control_user_export_success', { count: rows.length }));
  };

  const handleConfirmBulkDelete = () => {
    const keys = bulkSelectedKeys.map(String);
    if (keys.length === 0) return;
    Modal.confirm({
      title: t('access_control_user_bulk_delete_confirm_title', { count: keys.length }),
      content: t('access_control_user_bulk_delete_confirm_content'),
      okText: t('access_control_common_delete'),
      cancelText: t('access_control_common_cancel_short'),
      okButtonProps: { danger: true },
      onOk: () => {
        onBulkDelete(keys);
        setBulkSelectedKeys([]);
      },
    });
  };

  const columns: ColumnsType<UserRow> = [
    {
      title: t('access_control_user_col_username'),
      dataIndex: 'subject',
      key: 'subject',
      render: (text: string) => (
        <span className="font-mono text-xs text-slate-800 truncate block" title={text}>{text}</span>
      ),
    },
    {
      title: t('access_control_user_col_custom_grants'),
      dataIndex: 'subject',
      key: 'count',
      width: 90,
      align: 'center' as const,
      render: (_: any, record: UserRow) => (
        <UserGrantCount count={grantsCountMap[record.subject] ?? 0} />
      ),
    },
    {
      title: '',
      key: 'action',
      width: 44,
      align: 'center' as const,
      render: (_: any, record: UserRow) => (
        <Button
          size="small"
          type="text"
          danger
          icon={<DeleteOutlined />}
          disabled={!canManage}
          onClick={e => {
            e.stopPropagation();
            setConfirmDelete(record.subject);
          }}
        />
      ),
    },
  ];

  const rowSelection: TableProps<UserRow>['rowSelection'] = {
    selectedRowKeys: bulkSelectedKeys,
    onChange: setBulkSelectedKeys,
  };

  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-3 pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <UserOutlined className="text-blue-600 text-base" />
          <span className="font-bold text-slate-800 text-sm sm:text-base">{t('access_control_user_list_title')}</span>
          <Tag className="m-0 text-xs">{subjects.length}</Tag>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="primary"
            size="small"
            icon={<PlusOutlined />}
            onClick={() => {
              setDraft('');
              setIsAddOpen(true);
            }}
            disabled={!canManage}
            className="bg-blue-600 hover:bg-blue-700 text-xs shadow-xs"
          >
            {t('access_control_user_add_button')}
          </Button>

          <Dropdown
            menu={{
              items: [
                {
                  key: 'import',
                  label: getFunctionTitleByCode(SYSTEM_ACCESS_CONTROL_IMPORT, t('access_control_common_import_excel'), lang),
                  icon: <ImportOutlined />,
                  onClick: onImport,
                },
                {
                  key: 'export',
                  label: getFunctionTitleByCode(SYSTEM_ACCESS_CONTROL_EXPORT, t('access_control_common_export_excel'), lang),
                  icon: <ExportOutlined />,
                  onClick: onExportUser || handleExportCsv,
                },
                {
                  type: 'divider',
                },
                {
                  key: 'refresh',
                  label: getFunctionTitleByCode(SYSTEM_ACCESS_CONTROL_REFRESH, t('access_control_common_refresh_data'), lang),
                  icon: <ReloadOutlined />,
                  onClick: onRefresh,
                },
              ],
            }}
            trigger={['click']}
          >
            <Button size="small" icon={<MoreOutlined className="text-slate-500 hover:text-slate-800" />} onClick={e => e.stopPropagation()} className="text-slate-600 border-slate-200 !min-h-[32px] !min-w-[32px] !h-8 !w-8" />
          </Dropdown>
        </div>
      </div>

      {/* Quick Search */}
      <div className="mb-3">
        <Input
          size="small"
          placeholder={t('access_control_user_search_placeholder')}
          prefix={<SearchOutlined className="text-slate-400 text-xs" />}
          value={quickSearch}
          onChange={e => handleKeywordChange(e.target.value)}
          allowClear
          className="rounded-lg"
        />
      </div>

      <div className="mb-3 text-[11px] text-slate-400">
        {subjects.length === 0
          ? t('access_control_user_no_match')
          : t('access_control_user_showing_count', { count: subjects.length })}
      </div>

      {/* Bulk Action Bar */}
      {bulkSelectedKeys.length > 0 && (
        <div className="mb-3 p-2 bg-blue-50 border border-blue-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs text-blue-900">
          <span>
            {t('access_control_user_bulk_selected_count', { count: bulkSelectedKeys.length })}
          </span>
          <Space size={4}>
            <Button size="small" type="text" onClick={() => setBulkSelectedKeys([])}>
              {t('access_control_common_deselect_all')}
            </Button>
            <Button
              size="small"
              danger
              icon={<DeleteOutlined />}
              disabled={!canManage}
              onClick={handleConfirmBulkDelete}

            >
              {t('access_control_common_delete')}
            </Button>
          </Space>
        </div>
      )}

      {/* Users Table */}
      <div className="flex-1 overflow-x-auto">
        <Table<UserRow>
          rowKey="subject"
          columns={columns}
          dataSource={subjects.map(s => ({ key: s, subject: s }))}
          rowSelection={rowSelection}
          size="small"
          loading={loading}
          scroll={{ x: 'max-content' }}
          pagination={{
            current: currentPage,
            pageSize: pageSize,
            total: total,
            size: 'small',
            showSizeChanger: true,
            pageSizeOptions: ['5', '6', '10', '20'],
            onChange: (page, pSize) => onPaginationChange?.(page, pSize),
            showTotal: total => t('access_control_user_pagination_total', { total }),
          }}
          rowClassName={record =>
            `cursor-pointer transition-colors ${
              record.subject === selectedSubject
                ? 'bg-blue-50/80 border-l-4 border-blue-600 font-medium'
                : 'hover:bg-slate-50'
            }`
          }
          onRow={record => ({
            onClick: () => {
              if (record.subject === selectedSubject) return;
              onSelect(record.subject);
            },
          })}
          locale={{ emptyText: t('access_control_user_empty_text') }}
        />
      </div>

      {/* Add Modal */}
      <Modal
        open={isAddOpen}
        onCancel={() => setIsAddOpen(false)}
        onOk={submitAdd}
        okText={t('access_control_user_add_button')}
        cancelText={t('access_control_common_cancel_short')}
        title={t('access_control_user_add_modal_title')}
      >
        <div className="space-y-3 pt-1">
          <Input
            placeholder={t('access_control_user_add_input_placeholder')}
            prefix={<SearchOutlined className="text-slate-400 text-xs" />}
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onPressEnter={submitAdd}
            className="rounded-lg h-9 font-mono"
          />
          {mySubject && (
            <Button size="small" onClick={() => setDraft(mySubject)}>
              {t('access_control_user_use_my_username', { username: mySubject })}
            </Button>
          )}
          <p className="text-xs text-slate-400">
            {t('access_control_user_add_helper_text')}
          </p>
        </div>
      </Modal>

      {/* Delete Modal */}
      <Modal
        open={!!confirmDelete}
        onCancel={() => setConfirmDelete(null)}
        onOk={() => {
          if (confirmDelete) onDelete(confirmDelete);
          setConfirmDelete(null);
        }}
        okText={t('access_control_user_delete_confirm_ok')}
        cancelText={t('access_control_common_cancel_short')}
        okButtonProps={{ danger: true }}
        title={t('access_control_user_delete_confirm_title')}
      >
        <p className="text-xs text-slate-600">
          {t('access_control_user_delete_confirm_content', { username: confirmDelete })}
        </p>
      </Modal>
    </div>
  );
};

/** Số grants riêng đã lưu trên BE của 1 dòng. */
const UserGrantCount: React.FC<{ count: number }> = ({ count }) => {
  return (
    <Tag color={count > 0 ? 'blue' : 'default'} className="m-0 text-[11px] font-mono">
      {count}
    </Tag>
  );
};

export default UserSubjectPanel;
