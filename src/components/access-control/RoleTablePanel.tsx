import React, { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Table, Button, Input, Dropdown, Badge, Space, Tag, Modal } from 'antd';
import type { ColumnsType, TableProps } from 'antd/es/table';
import {
  TeamOutlined,
  SearchOutlined,
  ReloadOutlined,
  PlusOutlined,
  EditOutlined,
  DeleteOutlined,
  MoreOutlined,
  KeyOutlined,
  StarFilled,
  CopyOutlined,
  ImportOutlined,
  ExportOutlined,
} from '@ant-design/icons';
import { RoleResponseDto } from '../../dtos/AccessControlDto';
import { getFunctionTitleByCode } from '../../utils/accessControlPresets';
import {
  SYSTEM_ACCESS_CONTROL_CREATE_ROLE,
  SYSTEM_ACCESS_CONTROL_EDIT_ROLE,
  SYSTEM_ACCESS_CONTROL_DELETE_ROLE,
  SYSTEM_ACCESS_CONTROL_SAVE,
  SYSTEM_ACCESS_CONTROL_REFRESH,
  SYSTEM_ACCESS_CONTROL_IMPORT,
  SYSTEM_ACCESS_CONTROL_EXPORT,
} from '../../constants/accessControl';

const OWNER_ROLES = [
  'IdentityBitisAdminAdministrator',
  'SkorubaIdentityAdminAdministrator',
];

function isOwnerRole(roleCode?: string): boolean {
  if (!roleCode) return false;
  return OWNER_ROLES.some(r => r.toLowerCase() === roleCode.toLowerCase());
}

interface RoleTablePanelProps {
  roles: RoleResponseDto[];
  total: number;
  keyword?: string;
  onSearchKeyword?: (keyword: string) => void;
  selectedRoleCode: string;
  onSelectRole: (roleCode: string) => void;
  /** Quyền FUNCTION-level của user hiện tại (system/access-control). */
  acAccess?: Record<string, boolean>;
  onAddRole: () => void;
  onEditRole: (role: RoleResponseDto) => void;
  onCloneRole: (role: RoleResponseDto) => void;
  onDeleteRole: (roleCode: string) => void;
  onBulkDeleteRoles: (roleCodes: string[]) => void;
  onRefresh: () => void;
  onExportRoles?: () => void;
  onImportRoles?: () => void;
  isLoading?: boolean;
  currentPage?: number;
  pageSize?: number;
  onPaginationChange?: (page: number, pageSize: number) => void;
}

export const RoleTablePanel: React.FC<RoleTablePanelProps> = ({
  roles,
  total,
  keyword = '',
  onSearchKeyword,
  selectedRoleCode,
  onSelectRole,
  acAccess,
  onAddRole,
  onEditRole,
  onCloneRole,
  onDeleteRole,
  onBulkDeleteRoles,
  onRefresh,
  onExportRoles,
  onImportRoles,
  isLoading = false,
  currentPage = 1,
  pageSize = 6,
  onPaginationChange,
}) => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language || 'vi';
  const [roleSearchKeyword, setRoleSearchKeyword] = useState<string>(keyword);
  const [bulkSelectedRoleKeys, setBulkSelectedRoleKeys] = useState<React.Key[]>([]);
  // Đồng bộ ô tìm kiếm khi URL q đổi từ nơi khác (Reset, tab kia).
  useEffect(() => {
    setRoleSearchKeyword(keyword);
  }, [keyword]);

  // Quyền FUNCTION-level cho các thao tác vai trò. acAccess luôn được page
  // truyền vào; fail-closed khi có acAccess nhưng thiếu mã (session hết hạn).
  const can = (fnCode: string) => {
    if (!acAccess) return true;
    if (acAccess['*'] === true) return true;
    return acAccess[fnCode] === true;
  };

  // Debounce gõ tìm kiếm -> search BE (tránh bắn request từng ký tự).
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    return () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
    };
  }, []);
  const handleKeywordChange = (value: string) => {
    setRoleSearchKeyword(value);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      onSearchKeyword?.(value);
    }, 400);
  };

  const handleConfirmDelete = (role: RoleResponseDto) => {
    Modal.confirm({
      title: t('access_control_role_delete_confirm_title', { code: role.code }),
      content: t('access_control_role_delete_confirm_content'),
      okText: t('access_control_role_delete_confirm_ok'),
      okButtonProps: { danger: true },
      cancelText: t('access_control_common_cancel'),
      onOk: () => onDeleteRole(role.code),
    });
  };

  const handleConfirmBulkDelete = () => {
    const nonSystemKeys = bulkSelectedRoleKeys.filter(
      k => !isOwnerRole(String(k))
    ) as string[];

    if (nonSystemKeys.length === 0) {
      return;
    }

    Modal.confirm({
      title: t('access_control_role_bulk_delete_confirm_title', { count: nonSystemKeys.length }),
      content: t('access_control_role_bulk_delete_confirm_content'),
      okText: t('access_control_role_bulk_delete_confirm_ok'),
      okButtonProps: { danger: true },
      cancelText: t('access_control_common_cancel'),
      onOk: () => {
        onBulkDeleteRoles(nonSystemKeys);
        setBulkSelectedRoleKeys([]);
      },
    });
  };

  const roleTableColumns: ColumnsType<RoleResponseDto> = [
    {
      title: t('access_control_role_col_name_code'),
      dataIndex: 'name',
      key: 'name',
      render: (_: any, record) => {
        const isSelected = record.code === selectedRoleCode;
        return (
          <div className="py-0.5 cursor-pointer select-none">
            <div className="flex items-center gap-1.5 flex-wrap">
              {record.isSystemRole && <StarFilled className="text-amber-500 text-xs" />}
              <span
                className={`font-semibold text-xs transition-colors ${
                  isSelected ? 'text-blue-700 font-bold' : 'text-slate-800 hover:text-blue-600'
                }`}
              >
                {record.name || record.code}
              </span>
              <Tag
                color={record.isSystemRole ? 'gold' : 'blue'}
                className="m-0 text-[10px] font-mono px-1 py-0"
              >
                {record.isSystemRole ? t('access_control_role_tag_owner') : t('access_control_role_tag_role')}
              </Tag>
              {record.status === 'inactive' && (
                <Tag color="default" className="m-0 text-[10px] px-1 py-0">
                  {t('access_control_role_tag_locked')}
                </Tag>
              )}
            </div>
            <div className="text-[11px] font-mono text-slate-400 mt-0.5">{record.code}</div>
          </div>
        );
      },
    },
    {
      title: t('access_control_role_col_permissions'),
      dataIndex: 'functionCodes',
      key: 'functionCodes',
      width: 90,
      align: 'center',
      render: (_: any, record) => {
        if (record.isSystemRole || record.grantsAll || (record.functionCodes || []).includes('*')) {
          return (
            <Tag color="gold" className="m-0 text-[10px] font-mono font-semibold">
              {t('access_control_role_tag_full_access')}
            </Tag>
          );
        }
        // Search gọn: ưu tiên grantsCount từ BE, fallback codes (detail).
        const count = record.grantsCount ?? record.functionCodes?.length ?? 0;
        return (
          <Tag color={count > 0 ? 'blue' : 'default'} className="m-0 text-[11px] font-mono">
            {count}
          </Tag>
        );
      },
    },
    {
      title: '',
      key: 'action',
      width: 44,
      align: 'center',
      render: (_: any, record) => (
        <Dropdown
          menu={{
            items: [
              {
                key: 'select',
                label: getFunctionTitleByCode(SYSTEM_ACCESS_CONTROL_SAVE, t('access_control_role_action_assign'), lang),
                icon: <KeyOutlined />,
                onClick: info => {
                  info.domEvent.stopPropagation();
                  onSelectRole(record.code);
                },
              },
              {
                key: 'edit',
                label: getFunctionTitleByCode(SYSTEM_ACCESS_CONTROL_EDIT_ROLE, t('access_control_role_action_edit'), lang),
                icon: <EditOutlined />,
                disabled: !can(SYSTEM_ACCESS_CONTROL_EDIT_ROLE),
                onClick: () => onEditRole(record),
              },
              {
                key: 'clone',
                label: getFunctionTitleByCode(SYSTEM_ACCESS_CONTROL_CREATE_ROLE, t('access_control_role_action_clone'), lang),
                icon: <CopyOutlined />,
                disabled: !can(SYSTEM_ACCESS_CONTROL_CREATE_ROLE),
                onClick: () => onCloneRole(record),
              },
              {
                type: 'divider',
              },
              {
                key: 'delete',
                label: getFunctionTitleByCode(SYSTEM_ACCESS_CONTROL_DELETE_ROLE, t('access_control_role_action_delete'), lang),
                icon: <DeleteOutlined />,
                danger: true,
                disabled: record.isSystemRole || !can(SYSTEM_ACCESS_CONTROL_DELETE_ROLE),
                onClick: () => handleConfirmDelete(record),
              },
            ],
          }}
          trigger={['click']}
        >
          <Button
            size="small"
            type="text"
            icon={<MoreOutlined className="text-slate-500 hover:text-slate-800" />}
            onClick={e => e.stopPropagation()}
          />
        </Dropdown>
      ),
    },
  ];

  const roleRowSelection: TableProps<RoleResponseDto>['rowSelection'] = {
    selectedRowKeys: bulkSelectedRoleKeys,
    onChange: setBulkSelectedRoleKeys,
  };

  return (
    <div className="h-full flex flex-col">
      {/* Left Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-3 pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <TeamOutlined className="text-blue-600 text-base" />
          <span className="font-bold text-slate-800 text-sm sm:text-base">{t('access_control_role_list_title')}</span>
          <Badge
            count={total}
            showZero
            overflowCount={99}
            className="site-badge-count-sm"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {can(SYSTEM_ACCESS_CONTROL_CREATE_ROLE) && (
            <Button
              type="primary"
              size="small"
              icon={<PlusOutlined />}
              onClick={onAddRole}
              className="bg-blue-600 hover:bg-blue-700 text-xs shadow-xs"
            >
              {getFunctionTitleByCode(SYSTEM_ACCESS_CONTROL_CREATE_ROLE, t('access_control_role_add_button'), lang)}
            </Button>
          )}

          <Dropdown
            menu={{
              items: [
                {
                  key: 'import',
                  label: getFunctionTitleByCode(SYSTEM_ACCESS_CONTROL_IMPORT, t('access_control_common_import_excel'), lang),
                  icon: <ImportOutlined />,
                  onClick: onImportRoles,
                  disabled: !can(SYSTEM_ACCESS_CONTROL_IMPORT),
                },
                {
                  key: 'export',
                  label: getFunctionTitleByCode(SYSTEM_ACCESS_CONTROL_EXPORT, t('access_control_common_export_excel'), lang),
                  icon: <ExportOutlined />,
                  onClick: onExportRoles,
                  disabled: !can(SYSTEM_ACCESS_CONTROL_EXPORT),
                },
                {
                  type: 'divider',
                },
                {
                  key: 'refresh',
                  label: getFunctionTitleByCode(SYSTEM_ACCESS_CONTROL_REFRESH, t('access_control_common_refresh_data'), lang),
                  icon: <ReloadOutlined />,
                  onClick: onRefresh,
                  disabled: !can(SYSTEM_ACCESS_CONTROL_REFRESH),
                },
              ],
            }}
            trigger={['click']}
          >
            <Button
              size="small"
              icon={<MoreOutlined className="text-slate-500 hover:text-slate-800" />}
              onClick={e => e.stopPropagation()}
              className="text-slate-600 border-slate-200 !min-h-[32px] !min-w-[32px] !h-8 !w-8"
            />
          </Dropdown>
        </div>
      </div>

      {/* Quick Search (debounce -> search BE qua URL q) */}
      <div className="mb-3">
        <Input
          size="small"
          placeholder={t('access_control_role_search_placeholder')}
          prefix={<SearchOutlined className="text-slate-400 text-xs" />}
          value={roleSearchKeyword}
          onChange={e => handleKeywordChange(e.target.value)}
          allowClear
          className="rounded-lg"
        />
      </div>

      {/* Bulk Action Bar */}
      {can(SYSTEM_ACCESS_CONTROL_DELETE_ROLE) && bulkSelectedRoleKeys.length > 0 && (
        <div className="mb-3 p-2 bg-blue-50 border border-blue-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs text-blue-900">
          <span>
            {t('access_control_role_bulk_selected_count', { count: bulkSelectedRoleKeys.length })}
          </span>
          <Space size={4}>
            <Button size="small" type="text" onClick={() => setBulkSelectedRoleKeys([])}>
              {t('access_control_common_deselect_all')}
            </Button>
            <Button
              size="small"
              danger
              icon={<DeleteOutlined />}
              onClick={handleConfirmBulkDelete}

            >
              {t('access_control_common_delete')}
            </Button>
          </Space>
        </div>
      )}

      {/* Roles Table */}
      <div className="flex-1 overflow-x-auto">
        <Table<RoleResponseDto>
          rowKey="code"
          columns={roleTableColumns}
          dataSource={roles}
          rowSelection={roleRowSelection}
          size="small"
          loading={isLoading}
          scroll={{ x: 'max-content' }}
          pagination={{
            current: currentPage,
            pageSize: pageSize,
            total: total,
            size: 'small',
            showSizeChanger: true,
            pageSizeOptions: ['5', '6', '10', '20'],
            onChange: (page, pSize) => {
              if (onPaginationChange) {
                onPaginationChange(page, pSize);
              }
            },
            showTotal: total => t('access_control_role_pagination_total', { total }),
          }}
          rowClassName={record =>
            `cursor-pointer transition-colors ${
              record.code === selectedRoleCode
                ? 'bg-blue-50/80 border-l-4 border-blue-600 font-medium'
                : 'hover:bg-slate-50'
            }`
          }
          onRow={record => ({
            onClick: () => onSelectRole(record.code),
          })}
        />
      </div>
    </div>
  );
};

export default RoleTablePanel;
