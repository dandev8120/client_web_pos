import { downloadBlob, base64ToBlob, EXCEL_MIME_TYPE } from '@/utils/fileDownload';
import { CopyButton } from '@/components/common/CopyButton';
import { useTranslation } from 'react-i18next';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  App,
  Button,
  Collapse,
  DatePicker,
  Empty,
  Input,
  Select,
  Space,
  Spin,
  Tabs,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import type { SmartTableColumn } from '@/components/tables/SmartTable';
import { SmartTable } from '@/components/tables/SmartTable';
import {
  ApiOutlined,
  CloudSyncOutlined,
  DeleteOutlined,
  DownloadOutlined,
  EyeOutlined,
  FilterOutlined,
  GlobalOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import dayjs, { Dayjs } from 'dayjs';
import PageContainer from '@/components/common/PageContainer';
import { AuditLog } from '@/types/auditLogContracts';
import { auditService } from '@/services/auditService';
import { auditLogService } from '@/services/auditLogService';
import { auditWorker } from '@/workers/auditWorkerClient';
import { getFunctionTitleByCode } from '@/utils/accessControlSelectors';
import { useFunctionAccessSet } from '@/features/access-control/components/FunctionGate';
import { message } from '@/components/feedback/toastMessage';
import { useSearchParams } from 'react-router-dom';
import {
  SYSTEM_AUDIT_LOGS_DELETE,
  SYSTEM_AUDIT_LOGS_DELETE_ALL,
  SYSTEM_AUDIT_LOGS_EXPORT,
  SYSTEM_AUDIT_LOGS_SYNC,
} from '@/constants/functionCodes';

import { AuditDetailDrawer } from '../components/AuditDetailDrawer';

const AuditMonitoring = React.lazy(() => import('../components/AuditMonitoring'));

const { Paragraph, Text } = Typography;
const { RangePicker } = DatePicker;

const getModuleLabel = (path: string) => {
  if (path.startsWith('/sales/orders')) return 'Đơn hàng';
  if (path.startsWith('/sales/products')) return 'Sản phẩm';
  if (path.startsWith('/sales/customers')) return 'Khách hàng';
  if (path.startsWith('/sales/promotions')) return 'Khuyến mãi';
  if (path.startsWith('/reports')) return 'Báo cáo';
  if (path.startsWith('/library/icons')) return 'Icons';
  if (path.startsWith('/system/icons')) return 'Icons';
  if (path.startsWith('/library/forms')) return 'Biểu mẫu';
  if (path.startsWith('/system/access-control')) return 'Phân quyền';
  if (path.startsWith('/system/forms')) return 'Biểu mẫu';
  if (path === '/') return 'Overview';
  return path.split('/').find(Boolean) || 'Hệ thống';
};

const isApiLog = (log: AuditLog) => log.action.startsWith('API_') || Boolean(log.request);
const logStatus = (log: AuditLog) => log.response?.status;
const isErrorLog = (log: AuditLog) => {
  const s = logStatus(log);
  return log.action.endsWith('_ERROR') || s === 0 || (typeof s === 'number' && s >= 400);
};

function auditStatusColor(log: AuditLog): string {
  if (isErrorLog(log)) return 'red';
  if (!isApiLog(log)) return 'blue';
  const status = logStatus(log);
  return status && status < 400 ? 'green' : 'red';
}

const AuditLogsPage: React.FC = () => {
  const { modal } = App.useApp();
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const searchString = searchParams.toString();
  const lastSyncedSearch = useRef(searchString);
  const skipUrlWrite = useRef(false);
  const activeTab = searchParams.get('tab') === '3' ? '3' : '1';
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [outbox, setOutbox] = useState<{ total: number; pending: number }>({ total: 0, pending: 0 });
  const detailSequence = useRef(0);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [selectedLog, setSelectedLog] = useState<AuditLog | null>(null);
  const [searchText, setSearchText] = useState(() => searchParams.get('keyword') || '');
  const [eventNameFilter, setEventNameFilter] = useState(() => searchParams.get('eventName') || '');
  const [pathFilter, setPathFilter] = useState(() => searchParams.get('path') || '');
  const [userIdFilter, setUserIdFilter] = useState(() => searchParams.get('userId') || '');
  const [traceFilter, setTraceFilter] = useState(() => searchParams.get('traceId') || '');
  const [statusFilter, setStatusFilter] = useState(() => searchParams.get('statusCode') || '');
  const [actionFilter, setActionFilter] = useState(() => searchParams.get('action') || 'all');
  const [typeFilter, setTypeFilter] = useState<'all' | 'ui' | 'api' | 'error'>(() => {
    const type = searchParams.get('type');
    return type === 'ui' || type === 'api' || type === 'error' ? type : 'all';
  });
  const [range, setRange] = useState<[Dayjs, Dayjs] | null>(() => {
    const from = dayjs(searchParams.get('fromUtc'));
    const to = dayjs(searchParams.get('toUtc'));
    return from.isValid() && to.isValid() ? [from, to.subtract(1, 'millisecond')] : null;
  });
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [pageIndex, setPageIndex] = useState(() => Math.max(1, Number(searchParams.get('page')) || 1));
  const [pageSize, setPageSize] = useState(() => Math.max(1, Number(searchParams.get('pageSize')) || 50));
  const [totalItems, setTotalItems] = useState(0);
  const [selectedIds, setSelectedIds] = useState<React.Key[]>([]);

  const auditAccess = useFunctionAccessSet([
    SYSTEM_AUDIT_LOGS_EXPORT,
    SYSTEM_AUDIT_LOGS_DELETE,
    SYSTEM_AUDIT_LOGS_SYNC,
    SYSTEM_AUDIT_LOGS_DELETE_ALL,
  ]);
  const canExport = auditAccess[SYSTEM_AUDIT_LOGS_EXPORT];
  const canDelete = auditAccess[SYSTEM_AUDIT_LOGS_DELETE];
  const canDeleteAll = auditAccess[SYSTEM_AUDIT_LOGS_DELETE_ALL];
  const canSyncAll = auditAccess[SYSTEM_AUDIT_LOGS_SYNC];

  // Browser Back/Forward is a real filter navigation: hydrate controls from URL.
  useEffect(() => {
    if (lastSyncedSearch.current === searchString) return;
    lastSyncedSearch.current = searchString;
    skipUrlWrite.current = true;
    const params = new URLSearchParams(searchString);
    setSearchText(params.get('keyword') || '');
    setEventNameFilter(params.get('eventName') || '');
    setPathFilter(params.get('path') || '');
    setUserIdFilter(params.get('userId') || '');
    setTraceFilter(params.get('traceId') || '');
    setStatusFilter(params.get('statusCode') || '');
    setActionFilter(params.get('action') || 'all');
    const type = params.get('type');
    setTypeFilter(type === 'ui' || type === 'api' || type === 'error' ? type : 'all');
    const from = dayjs(params.get('fromUtc'));
    const to = dayjs(params.get('toUtc'));
    setRange(from.isValid() && to.isValid() ? [from, to.subtract(1, 'millisecond')] : null);
    setPageIndex(Math.max(1, Number(params.get('page')) || 1));
    setPageSize(Math.max(1, Number(params.get('pageSize')) || 50));
  }, [searchString]);

  useEffect(() => {
    // A URL navigation is being hydrated above; don't overwrite it with stale state.
    if (skipUrlWrite.current) {
      skipUrlWrite.current = false;
      return;
    }
    const next = new URLSearchParams(searchParams);
    if (next.get('tab') !== '1' && next.get('tab') !== '2') next.set('tab', '1');
    const values: Record<string, string | undefined> = {
      keyword: searchText.trim() || undefined,
      eventName: eventNameFilter.trim() || undefined,
      path: pathFilter.trim() || undefined,
      userId: userIdFilter.trim() || undefined,
      traceId: traceFilter.trim() || undefined,
      statusCode: statusFilter || undefined,
      action: actionFilter !== 'all' ? actionFilter : undefined,
      type: typeFilter !== 'all' ? typeFilter : undefined,
      fromUtc: range?.[0].toISOString(),
      toUtc: range?.[1].add(1, 'millisecond').toISOString(),
      page: pageIndex > 1 ? String(pageIndex) : undefined,
      pageSize: pageSize !== 50 ? String(pageSize) : undefined,
    };
    for (const [key, value] of Object.entries(values)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    if (next.toString() !== searchParams.toString()) {
      lastSyncedSearch.current = next.toString();
      setSearchParams(next, { replace: true });
    }
  }, [
    eventNameFilter,
    actionFilter,
    pageIndex,
    pageSize,
    pathFilter,
    range,
    searchParams,
    searchString,
    searchText,
    setSearchParams,
    statusFilter,
    traceFilter,
    typeFilter,
    userIdFilter,
  ]);

  const buildSearchParams = useCallback(
    () => ({
      pageIndex,
      pageSize,
      keyword: searchText.trim() || undefined,
      eventName: eventNameFilter.trim() || undefined,
      path: pathFilter.trim() || undefined,
      userId: userIdFilter.trim() || undefined,
      traceId: traceFilter.trim() || undefined,
      statusCode: statusFilter.trim() ? Number(statusFilter) : undefined,
      action: actionFilter !== 'all' ? actionFilter : undefined,
      type: typeFilter !== 'all' ? typeFilter : undefined,
      fromUtc: range ? range[0].toISOString() : undefined,
      toUtc: range ? range[1].add(1, 'millisecond').toISOString() : undefined,
    }),
    [
      actionFilter,
      eventNameFilter,
      pageIndex,
      pageSize,
      pathFilter,
      range,
      searchText,
      statusFilter,
      traceFilter,
      typeFilter,
      userIdFilter,
    ],
  );

  const refreshLogs = useCallback(async () => {
    setLoading(true);
    try {
      const [result, stats] = await Promise.all([
        auditLogService.getAuditLogs({ ...buildSearchParams(), _: Date.now() }),
        auditService.stats(),
      ]);
      setOutbox(stats);
      if (result.success && Array.isArray(result.data)) {
        setLogs(result.data.map((d) => AuditLog.fromJSON(d)));
        setTotalItems(result.pagination?.totalItems ?? result.data.length);
      } else {
        setLogs([]);
        setTotalItems(0);
      }
    } catch {
      setLogs([]);
      setTotalItems(0);
    } finally {
      setLoading(false);
    }
  }, [buildSearchParams]);

  useEffect(() => {
    if (activeTab !== '1') return;
    const timeout = window.setTimeout(() => void refreshLogs(), searchText ? 350 : 0);
    return () => window.clearTimeout(timeout);
  }, [activeTab, refreshLogs, searchText]);

  useEffect(() => {
    const interval = window.setInterval(() => void refreshLogs(), 15000);
    return () => window.clearInterval(interval);
  }, [refreshLogs]);

  /** Broadcast sync request to every authenticated, currently connected browser. */
  const handleSync = useCallback(async () => {
    setSyncing(true);
    try {
      const request = await auditLogService.requestAuditSyncAll();
      if (!request.success) {
        message.warning(request.message || 'Không thể phát yêu cầu đồng bộ.');
        return;
      }
      auditWorker.flush();
      const { sent, failed, error } = await auditService.pushAll();
      if (error && !failed) message.warning(`Không thể đồng bộ hàng đợi trên thiết bị này. ${error}`);
      else if (failed)
        message.warning(
          `Đã phát lệnh toàn hệ thống. Thiết bị này gửi ${sent}, còn ${failed} log chưa được xác nhận.${error ? ' '.concat(error, '') : ''}`,
        );
      else message.success(`Đã phát lệnh đồng bộ tới các phiên đang hoạt động. Thiết bị này gửi ${sent} log.`);
      await refreshLogs();
    } finally {
      setSyncing(false);
    }
  }, [refreshLogs]);

  const handleDeleteBackend = (keys: React.Key[] = selectedIds) => {
    if (!canDelete) return message.warning('Bạn chưa có quyền xóa audit log.');
    const params = buildSearchParams();
    if (
      !keys.length &&
      !params.fromUtc &&
      !params.toUtc &&
      !params.keyword &&
      !params.eventName &&
      !params.action &&
      !params.type &&
      !params.path &&
      !params.userId &&
      !params.traceId &&
      !params.statusCode
    ) {
      return message.warning('Hãy chọn khoảng thời gian hoặc điều kiện tìm kiếm trước khi xóa.');
    }
    modal.confirm({
      title: 'Xóa log trên backend?',
      content: keys.length
        ? `Các log đã chọn (${keys.length}) sẽ được xóa mềm.`
        : 'Các log khớp bộ lọc hiện tại sẽ được xóa mềm. Tối đa 10.000 dòng mỗi lần.',
      okText: 'Xóa',
      okButtonProps: { danger: true },
      cancelText: 'Hủy',
      onOk: async () => {
        const result = await auditLogService.deleteAuditLogs(params, keys.length ? keys.map(String) : undefined);
        if (!result.success) return message.warning(result.message || 'Xóa audit log thất bại.');
        message.success(`Đã xóa ${result.data.toLocaleString('vi-VN')} log.`);
        setSelectedIds([]);
        setPageIndex(1);
        await refreshLogs();
      },
    });
  };

  const handleDeleteAll = () => {
    if (!canDeleteAll) return message.warning('Bạn chưa có quyền xóa tất cả audit log.');
    modal.confirm({
      title: 'Xóa tất cả audit log?',
      content:
        'Toàn bộ nhật ký và dữ liệu đính kèm sẽ bị xóa vĩnh viễn trên toàn hệ thống, không phụ thuộc bộ lọc.',
      okText: 'Xóa tất cả',
      okButtonProps: { danger: true },
      cancelText: 'Hủy',
      onOk: async () => {
        const result = await auditLogService.deleteAuditLogs({ deleteAll: true });
        if (!result.success) return message.warning(result.message || 'Xóa tất cả audit log thất bại.');
        message.success('Đã xóa toàn bộ nhật ký.');
        setSelectedIds([]);
        setPageIndex(1);
        await refreshLogs();
      },
    });
  };

  const actionOptions = useMemo(
    () =>
      Array.from(new Set(logs.map((log) => log.action)))
        .sort((a, b) => a.localeCompare(b))
        .map((action) => ({ label: action, value: action })),
    [logs],
  );

  const filteredLogs = logs;

  const stats = useMemo(() => {
    const api = logs.filter(isApiLog).length;
    const ui = logs.length - api;
    const errors = logs.filter(isErrorLog).length;
    const traces = new Set(logs.map((log) => log.meta.traceId).filter(Boolean)).size;
    return { api, ui, errors, traces };
  }, [logs]);

  const handleExport = (keys: React.Key[] = selectedIds) => {
    if (!canExport) {
      message.warning('Bạn chưa có quyền xuất audit log.');
      return;
    }

    return auditLogService
      .exportAuditLogs(buildSearchParams(), keys.length ? keys.map(String) : undefined)
      .then((result) => {
        const file = result.data?.data;
        if (!result.success || !file?.content) throw new Error(result.message || 'Xuất Excel thất bại.');
        const blob = base64ToBlob(file.content, EXCEL_MIME_TYPE);
        downloadBlob(blob, file.fileName || `audit-logs-${dayjs().format('YYYYMMDD-HHmmss')}.xlsx`);
        message.success('Đã xuất Excel theo bộ lọc hiện tại.');
      })
      .catch((error) => message.warning(error.message || 'Xuất Excel thất bại.'));
  };

  const columns: SmartTableColumn<AuditLog>[] = [
    {
      title: 'Thời gian',
      dataIndex: 'timestamp',
      width: 170,
      fixed: 'left',
      render: (value) => (
        <div className="leading-tight">
          <div className="font-semibold text-slate-800">{dayjs(value).format('DD/MM/YYYY HH:mm:ss')}</div>
          <div className="text-xs text-slate-400">{dayjs(value).format('YYYY-MM-DD')}</div>
        </div>
      ),
    },
    {
      title: 'Người dùng',
      dataIndex: ['user', 'preferred_username'],
      searchable: true,
      searchFields: [['user', 'sub']],
      width: 190,
      render: (_, log) => (
        <div className="min-w-0">
          <div className="truncate font-semibold text-slate-800">
            {log.user.preferred_username || log.user.machineName || 'Ẩn danh'}
          </div>
          <div className="truncate text-xs text-slate-500">{log.user.sub || 'Chưa có định danh'}</div>
        </div>
      ),
    },
    {
      title: t('audit_event_name'),
      dataIndex: 'eventName',
      searchable: true,
      width: 170,
      render: (_, log) => (
        <Space orientation="vertical" size={2}>
          <Text>{log.eventName || log.text || log.element || log.action}</Text>
          <Tag color={isApiLog(log) ? 'purple' : 'blue'}>{log.action}</Tag>
          <Text type="secondary" className="text-xs">
            {log.element}
          </Text>
        </Space>
      ),
    },
    {
      title: 'Module / vị trí',
      dataIndex: 'path',
      searchable: true,
      width: 260,
      render: (_, log) => (
        <div>
          <div className="font-semibold text-slate-800">{getModuleLabel(log.path)}</div>
          <div className="flex min-w-0 items-center">
            <Paragraph className="!mb-0 min-w-0 text-xs" ellipsis={{ rows: 1 }}>
              {log.path}
            </Paragraph>
            <CopyButton value={log.meta.locationHref || log.path} />
          </div>
        </div>
      ),
    },
    {
      title: 'Nội dung',
      dataIndex: 'text',
      searchable: true,
      width: 280,
      render: (_, log) => (
        <div>
          {log.text || log.value ? (
            <div className="line-clamp-1 text-sm text-slate-800">{log.text || log.value}</div>
          ) : null}
          {log.request && (
            <div className="line-clamp-1 text-xs text-slate-500">
              {log.request.method} {log.request.url}
            </div>
          )}
          {!log.text && !log.value && !log.request && '-'}
        </div>
      ),
    },
    {
      title: 'IP / trình duyệt',
      width: 230,
      render: (_, log) => (
        <div>
          <Space size={6}>
            <GlobalOutlined className="text-slate-400" />
            <Text className="font-mono text-xs">{log.meta.ipAddress || 'Chưa ghi nhận'}</Text>
          </Space>
          <div className="mt-1 truncate text-xs text-slate-500">
            {log.meta.browserName || 'Browser'} {log.meta.browserVersion || ''}
          </div>
        </div>
      ),
    },
    {
      title: 'Trace / trạng thái',
      dataIndex: ['meta', 'traceId'],
      searchable: true,
      searchFields: [
        ['response', 'status'],
        ['request', 'method'],
      ],
      width: 210,
      render: (_, log) => {
        const status = logStatus(log);

        return (
          <Space orientation="vertical" size={4}>
            <Tag color={auditStatusColor(log)}>{!isApiLog(log) ? 'UI' : status || 'ERROR'}</Tag>
            <div className="flex max-w-44 items-center">
              <Paragraph className="!mb-0 min-w-0 font-mono text-xs" ellipsis>
                {log.meta.traceId || 'no-trace'}
              </Paragraph>
              <CopyButton value={log.meta.traceId || ''} />
            </div>
          </Space>
        );
      },
    },
  ];

  return (
    <PageContainer noCard>
      <Tabs
        activeKey={activeTab}
        onChange={(key) => {
          const next = new URLSearchParams(searchParams);
          next.set('tab', key);
          setSearchParams(next, { replace: true });
        }}
        items={[
          {
            key: '1',
            label: 'Audit logs',
            children: (
              <div className="space-y-4 sm:space-y-5">
                <Collapse
                  size="small"
                  defaultActiveKey={[]}
                  items={[
                    {
                      key: 'stats',
                      label: (
                        <Space>
                          <span>Thống kê trang</span>
                          <Tag color="blue">{totalItems.toLocaleString('vi-VN')} kết quả</Tag>
                          <span className="text-xs text-slate-500">Mở để xem chi tiết</span>
                        </Space>
                      ),
                      children: (
                        <div className="grid gap-3 pt-2 sm:grid-cols-2 lg:grid-cols-4">
                          {[
                            ['Tổng kết quả', totalItems, ReloadOutlined, 'blue'],
                            ['API', stats.api, ApiOutlined, 'purple'],
                            ['UI', stats.ui, FilterOutlined, 'cyan'],
                            ['Lỗi', stats.errors, EyeOutlined, 'red'],
                          ].map(([label, value, Icon, color]) => (
                            <div
                              key={label as string}
                              className="rounded-xl border border-slate-100 bg-white p-4 shadow-sm"
                            >
                              <Space size={10}>
                                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                                  {React.createElement(Icon as React.ComponentType)}
                                </div>
                                <div>
                                  <div className="text-xs font-semibold uppercase text-slate-400">
                                    {label as string}
                                  </div>
                                  <div className="text-2xl font-bold text-slate-900">{value as number}</div>
                                </div>
                              </Space>
                              {color === 'red' && stats.errors > 0 && <Tag color="red">{stats.errors}</Tag>}
                            </div>
                          ))}
                        </div>
                      ),
                    },
                  ]}
                />

                <div className="rounded-xl border border-slate-100 bg-white p-4 shadow-sm">
                  <div className="grid w-full grid-cols-1 items-center gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    <Input
                      allowClear
                      prefix={<SearchOutlined className="text-slate-400" />}
                      placeholder="Tìm action, user, IP, traceId, path..."
                      value={searchText}
                      onChange={(event) => {
                        setPageIndex(1);
                        setSearchText(event.target.value);
                      }}
                      className="w-full"
                    />
                    <Input
                      allowClear
                      placeholder={t('audit_event_name')}
                      value={eventNameFilter}
                      onChange={(event) => {
                        setPageIndex(1);
                        setEventNameFilter(event.target.value);
                      }}
                    />
                    <Input
                      allowClear
                      placeholder="Path"
                      value={pathFilter}
                      onChange={(e) => {
                        setPageIndex(1);
                        setPathFilter(e.target.value);
                      }}
                      className="w-full"
                    />
                    <Input
                      allowClear
                      placeholder="User ID"
                      value={userIdFilter}
                      onChange={(e) => {
                        setPageIndex(1);
                        setUserIdFilter(e.target.value);
                      }}
                      className="w-full"
                    />
                    <Input
                      allowClear
                      placeholder="TraceId"
                      value={traceFilter}
                      onChange={(e) => {
                        setPageIndex(1);
                        setTraceFilter(e.target.value);
                      }}
                      className="w-full"
                    />
                    <Input
                      allowClear
                      placeholder="HTTP status"
                      value={statusFilter}
                      onChange={(e) => {
                        setPageIndex(1);
                        setStatusFilter(e.target.value.replace(/\D/g, ''));
                      }}
                      className="w-full"
                    />
                    <Select
                      value={typeFilter}
                      onChange={(value) => {
                        setPageIndex(1);
                        setTypeFilter(value);
                      }}
                      options={[
                        { label: 'Tất cả', value: 'all' },
                        { label: 'UI', value: 'ui' },
                        { label: 'API', value: 'api' },
                        { label: 'Worker', value: 'worker' },
                        { label: 'Lỗi', value: 'error' },
                      ]}
                      className="w-full"
                    />
                    <Select
                      showSearch
                      value={actionFilter}
                      onChange={(value) => {
                        setPageIndex(1);
                        setActionFilter(value);
                      }}
                      options={[{ label: 'Tất cả action', value: 'all' }, ...actionOptions]}
                      className="w-full"
                    />
                    <RangePicker
                      className="w-full"
                      showTime={{ format: 'HH:mm:ss' }}
                      format="DD/MM/YYYY HH:mm:ss"
                      value={range}
                      onChange={(value) => {
                        setPageIndex(1);
                        setRange(value as [Dayjs, Dayjs] | null);
                      }}
                    />
                  </div>
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                    <Tooltip title="Outbox là log chưa được API xác nhận trong IndexedDB của trình duyệt hiện tại; không phải tổng của mọi thiết bị.">
                      <Tag icon={<CloudSyncOutlined />} color={outbox.pending ? 'orange' : 'green'}>
                        Thiết bị này · {outbox.pending.toLocaleString('vi-VN')} chờ gửi
                      </Tag>
                    </Tooltip>
                    <Space wrap>
                      <Button icon={<ReloadOutlined />} loading={loading} onClick={() => void refreshLogs()}>
                        Làm mới
                      </Button>
                      {canSyncAll && (
                        <Tooltip title="Yêu cầu mọi trình duyệt đã đăng nhập và đang mở đẩy outbox lên server. Thiết bị offline sẽ đồng bộ khi mở lại.">
                          <Button icon={<CloudSyncOutlined />} loading={syncing} onClick={() => void handleSync()}>
                            {getFunctionTitleByCode(SYSTEM_AUDIT_LOGS_SYNC, 'Yêu cầu đồng bộ mọi thiết bị')}
                          </Button>
                        </Tooltip>
                      )}
                      <Button
                        icon={<DownloadOutlined />}
                        type="primary"
                        onClick={() => handleExport()}
                        disabled={!canExport || !totalItems}
                      >
                        {getFunctionTitleByCode(SYSTEM_AUDIT_LOGS_EXPORT, 'Xuất Excel')}
                      </Button>

                      <Button
                        icon={<DeleteOutlined />}
                        danger
                        onClick={() => handleDeleteBackend()}
                        disabled={!canDelete}
                      >
                        {getFunctionTitleByCode(SYSTEM_AUDIT_LOGS_DELETE, 'Xóa log đã lọc')}
                      </Button>
                      <Button icon={<DeleteOutlined />} danger onClick={handleDeleteAll} disabled={!canDeleteAll}>
                        {getFunctionTitleByCode(SYSTEM_AUDIT_LOGS_DELETE_ALL, 'Xóa tất cả')}
                      </Button>
                    </Space>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-100 bg-white p-3 shadow-sm">
                  <SmartTable<AuditLog>
                    rowKey={(record) => record.id}
                    columns={columns}
                    dataSource={filteredLogs}
                    size="middle"
                    scroll={{ x: 1360 }}
                    onRow={(record) => ({
                      className: 'cursor-pointer',
                      onClick: (event) => {
                        if ((event.target as HTMLElement).closest('button,a,[role="button"]')) return;
                        const sequence = ++detailSequence.current;
                        setDetailOpen(true);
                        setDetailLoading(true);
                        setDetailError(null);
                        setSelectedLog(null);
                        void auditLogService.getAuditDetail(record.id)
                          .then((result) => {
                            if (sequence !== detailSequence.current) return;
                            const detail = result.data;
                            if (result.success && detail?.id === record.id) setSelectedLog(AuditLog.fromJSON(detail));
                            else setDetailError(result.message || 'Không tìm thấy nhật ký.');
                          })
                          .catch(() => {
                            if (sequence === detailSequence.current) setDetailError('Không tải được chi tiết nhật ký.');
                          })
                          .finally(() => {
                            if (sequence === detailSequence.current) setDetailLoading(false);
                          });
                      },
                    })}
                    pagination={{
                      current: pageIndex,
                      pageSize,
                      total: totalItems,
                      showSizeChanger: true,
                      onChange: (page, size) => {
                        setPageIndex(page);
                        setPageSize(size);
                      },
                    }}
                    loading={loading}
                    selectedRowKeys={selectedIds}
                    rowSelection={{ selectedRowKeys: selectedIds, onChange: (keys) => setSelectedIds(keys) }}
                    onBatchDelete={canDelete ? (keys) => handleDeleteBackend(keys) : undefined}
                    allowBatchExport={canExport}
                    batchExportFormats={['excel']}
                    onBatchExport={(keys) => handleExport(keys)}
                    locale={{
                      emptyText: (
                        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có audit log khớp bộ lọc." />
                      ),
                    }}
                  />
                </div>
              </div>
            ),
          },
          {
            key: '3',
            label: 'System monitoring',
            children: (
              <React.Suspense
                fallback={
                  <div className="flex min-h-64 items-center justify-center">
                    <Spin />
                  </div>
                }
              >
                <AuditMonitoring active={activeTab === '3'} />
              </React.Suspense>
            ),
          },
        ]}
        animated={{ inkBar: true, tabPane: false }}
      />

      <AuditDetailDrawer open={detailOpen} log={selectedLog} loading={detailLoading} error={detailError}
        onClose={() => {
          detailSequence.current++;
          setDetailOpen(false);
          setSelectedLog(null);
        }} />
    </PageContainer>
  );
};

export default AuditLogsPage;
