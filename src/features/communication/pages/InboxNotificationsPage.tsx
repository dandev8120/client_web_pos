import { useCallback, useEffect, useState, type Key } from 'react';
import { App, Badge, Button, Card, Col, DatePicker, Drawer, Dropdown, Flex, Form, Grid, Input, Row, Select, Space, Switch, Tag, type MenuProps } from 'antd';
import { CheckOutlined, DeleteOutlined, EditOutlined, EyeInvisibleOutlined, EyeOutlined, LinkOutlined, MailOutlined, MoreOutlined, PlusOutlined, ReloadOutlined, StarFilled, StarOutlined, TableOutlined } from '@ant-design/icons';
import dayjs, { type Dayjs } from 'dayjs';
import { useTranslation } from 'react-i18next';
import { Navigate, useNavigate } from 'react-router-dom';
import PageContainer from '@/components/common/PageContainer';
import { SmartTable, type SmartTableColumn } from '@/components/tables/SmartTable';
import { message } from '@/components/feedback/toastMessage';
import { useFunctionAccessSet } from '@/features/access-control/components/FunctionGate';
import { inboxService, subscribeInbox } from '@/services/inboxService';
import { getFunctionTitleByCode } from '@/utils/accessControlSelectors';
import { compactActionTitle } from '@/utils/uiLabels';
import { goToNotification, notificationDestination } from '@/utils/notificationNavigation';
import { notificationSummary } from '@/utils/notificationRichText';
import { errorPath } from '@/utils/errorRoutes';
import {
  COMMUNICATION_NOTIFICATION, COMMUNICATION_NOTIFICATION_INBOX, COMMUNICATION_NOTIFICATION_VIEW,
  COMMUNICATION_NOTIFICATION_CREATE, COMMUNICATION_NOTIFICATION_EDIT, COMMUNICATION_NOTIFICATION_VISIBILITY, COMMUNICATION_NOTIFICATION_DELETE,
  COMMUNICATION_NOTIFICATION_RESEND, COMMUNICATION_NOTIFICATION_RESET_VIEWER,
  COMMUNICATION_NOTIFICATION_OPEN, COMMUNICATION_NOTIFICATION_STATE,
} from '@/constants/functionCodes';
import type { InboxMark, InboxNotificationDraft, InboxNotificationDto, InboxViewer, ManagedInboxNotification } from '@/types/inboxContracts';
import NotificationContentEditor from '../components/NotificationContentEditor';
import { NotificationSearch, NOTIFICATION_PAGE_SIZES, useNotificationQuery } from '../components/NotificationSearch';

type NotificationRow = InboxNotificationDto | ManagedInboxNotification;
type ViewerRow = InboxViewer & { key: string };
type DraftFields = Omit<InboxNotificationDraft, 'startsAt' | 'endsAt'> & { startsAt: Dayjs; endsAt?: Dayjs };
const VIEWER_PAGE_SIZE = 20;
const dateText = (date: string | null) => date ? dayjs(date).format('DD/MM/YYYY HH:mm:ss') : '—';
const isManaged = (item: NotificationRow): item is ManagedInboxNotification => 'content' in item;
const errorText = (error: unknown) => error instanceof Error ? error.message : String(error);
function toInboxMap(rows: InboxNotificationDto[]): Record<string, InboxNotificationDto> {
  const map: Record<string, InboxNotificationDto> = {};
  for (const row of rows) map[row.id] = row;
  return map;
}

function validityOf(item: NotificationRow) {
  const now = dayjs();
  if (item.endsAt && !now.isBefore(item.endsAt)) return 'Expired';
  return now.isBefore(item.startsAt) ? 'Upcoming' : 'Active';
}

export default function InboxNotificationsPage() {
  const { t, i18n } = useTranslation();
  const { modal } = App.useApp();
  const navigate = useNavigate();
  const screens = Grid.useBreakpoint();
  const drawerSize = screens.md ? '60vw' : '100%';
  const access = useFunctionAccessSet([COMMUNICATION_NOTIFICATION_INBOX, COMMUNICATION_NOTIFICATION_VIEW, COMMUNICATION_NOTIFICATION_CREATE,
    COMMUNICATION_NOTIFICATION_EDIT, COMMUNICATION_NOTIFICATION_VISIBILITY, COMMUNICATION_NOTIFICATION_DELETE, COMMUNICATION_NOTIFICATION_RESEND, COMMUNICATION_NOTIFICATION_RESET_VIEWER,
    COMMUNICATION_NOTIFICATION_OPEN, COMMUNICATION_NOTIFICATION_STATE]);
  const canManage = access[COMMUNICATION_NOTIFICATION_VIEW];
  const canRead = access[COMMUNICATION_NOTIFICATION_INBOX];
  const canView = canManage || canRead;
  const [form] = Form.useForm<DraftFields>();
  const query = useNotificationQuery(canManage, canRead);
  const { api, hasQueryParameters, forceRefresh, ensureDefaultParams, pageChange } = query;
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [inboxById, setInboxById] = useState<Record<string, InboxNotificationDto>>({});
  const [total, setTotal] = useState(0);
  const [selected, setSelected] = useState<Key[]>([]);
  const [loading, setLoading] = useState(false);
  const [revision, setRevision] = useState(0);
  const [editing, setEditing] = useState<ManagedInboxNotification | 'new' | null>(null);
  const [saving, setSaving] = useState(false);
  const [viewerOf, setViewerOf] = useState<ManagedInboxNotification | null>(null);
  const [viewers, setViewers] = useState<ViewerRow[]>([]);
  const [viewerPage, setViewerPage] = useState(1);
  const [viewerTotal, setViewerTotal] = useState(0);
  const [viewerRevision, setViewerRevision] = useState(0);
  const [viewerLoading, setViewerLoading] = useState(false);
  const reload = useCallback(() => setRevision((n) => n + 1), []);

  useEffect(() => subscribeInbox(reload), [reload]);
  useEffect(() => { setSelected([]); }, [api]);

  // Default URL to ?page=1&pageSize=10 when entered without params
  useEffect(() => {
    if (!canView || hasQueryParameters) return;
    ensureDefaultParams();
    setItems([]);
    setTotal(0);
  }, [canView, ensureDefaultParams, hasQueryParameters]);

  // Only load API when URL has query parameters (like OrdersPage)
  useEffect(() => {
    if (!canView || !hasQueryParameters) return;
    let active = true;
    setLoading(true);
    const useInboxQuery = canRead && (!canManage || (api.reading !== undefined && api.reading !== 'All'));
    const mainRequest = useInboxQuery ? inboxService.getNotifications(api) : inboxService.listAdmin(api);
    const inboxLookupRequest = !useInboxQuery && canRead
      ? inboxService.getNotifications({ validity: 'All', page: 1, pageSize: 100 }).catch(() => null)
      : Promise.resolve(null);

    void Promise.all([mainRequest, inboxLookupRequest]).then(([data, inboxLookup]) => {
      if (!active) return;
      setItems(data.data);
      setTotal(data.totalItems ?? data.data.length);
      if (useInboxQuery) {
        setInboxById(toInboxMap(data.data as InboxNotificationDto[]));
      } else if (inboxLookup) {
        setInboxById(toInboxMap(inboxLookup.data));
      } else {
        setInboxById({});
      }
      const lastPage = Math.max(1, Math.ceil((data.totalItems ?? data.data.length) / api.pageSize));
      if (api.page > lastPage) pageChange(lastPage, api.pageSize);
    }).catch((error) => { if (active) message.error(errorText(error)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [api, canManage, canRead, canView, forceRefresh, hasQueryParameters, pageChange, revision]);

  useEffect(() => {
    if (!viewerOf || !canView) return;
    let active = true;
    setViewerLoading(true);
    void inboxService.viewers(viewerOf.id, { page: viewerPage, pageSize: VIEWER_PAGE_SIZE }).then((data) => {
      if (!active) return;
      const count = data.totalItems ?? data.data.length;
      setViewers(data.data.map((viewer) => ({ ...viewer, key: viewer.userId })));
      setViewerTotal(count);
      const lastPage = Math.max(1, Math.ceil(count / VIEWER_PAGE_SIZE));
      if (viewerPage > lastPage) setViewerPage(lastPage);
    }).catch((error) => { if (active) message.error(errorText(error)); })
      .finally(() => { if (active) setViewerLoading(false); });
    return () => { active = false; };
  }, [canView, viewerOf, viewerPage, viewerRevision]);

  function beginEdit(item: ManagedInboxNotification | 'new') {
    const allowed = item === 'new' ? access[COMMUNICATION_NOTIFICATION_CREATE] : access[COMMUNICATION_NOTIFICATION_EDIT];
    if (!allowed) return;
    form.resetFields();
    form.setFieldsValue(item === 'new' ? { startsAt: dayjs(), isVisible: false, roles: [], usernames: [] } :
      { ...item, startsAt: dayjs(item.startsAt), endsAt: item.endsAt ? dayjs(item.endsAt) : undefined });
    setEditing(item);
  }

  async function save(fields: DraftFields) {
    setSaving(true);
    try {
      const summary = notificationSummary(fields.content);
      await inboxService.save({ ...fields, preview: summary.preview, targetUrl: fields.targetUrl?.trim() || summary.targetUrl, startsAt: fields.startsAt.toISOString(), endsAt: fields.endsAt?.toISOString() ?? null },
        editing && editing !== 'new' ? editing.id : undefined);
      setEditing(null);
      message.success(t('inbox_saved'));
      reload();
    } catch (error) {
      message.error(errorText(error));
    } finally {
      setSaving(false);
    }
  }

  function confirm(title: string, content: string, run: () => Promise<void>, danger = false) {
    return modal.confirm({
      title, content, okText: title, cancelText: t('cancel'), okButtonProps: { danger },
      onOk: async () => {
        try { await run(); } catch (error) { message.error(errorText(error)); }
      },
    });
  }

  function remove(ids: string[]) {
    const deleteLabel = compactActionTitle(getFunctionTitleByCode(COMMUNICATION_NOTIFICATION_DELETE, t('delete'), i18n.language));
    return confirm(deleteLabel, t('inbox_delete_confirm', { count: ids.length }), async () => {
      await inboxService.removeMany(ids);
      setSelected([]);
      reload();
    }, true);
  }

  function resend(item: ManagedInboxNotification) {
    const resendLabel = getFunctionTitleByCode(COMMUNICATION_NOTIFICATION_RESEND, t('inbox_resend'), i18n.language);
    confirm(resendLabel, t('inbox_resend_confirm'), async () => {
      await inboxService.resend(item.id);
      message.success(t('inbox_resent'));
      reload();
    });
  }

  function resetViewer(viewer: InboxViewer) {
    if (!viewerOf) return;
    const id = viewerOf.id;
    const resetLabel = getFunctionTitleByCode(COMMUNICATION_NOTIFICATION_RESET_VIEWER, t('inbox_reset_viewer'), i18n.language);
    confirm(resetLabel, t('inbox_reset_viewer_confirm', { username: viewer.username }), async () => {
      await inboxService.resetViewer(id, viewer.userId);
      setViewerRevision((n) => n + 1);
    }, true);
  }

  function contentPreview(item: NotificationRow) {
    return isManaged(item) && (!item.preview || !item.targetUrl) ? notificationSummary(item.content) : item;
  }

  function getInboxState(item: NotificationRow): InboxNotificationDto | undefined {
    return isManaged(item) ? inboxById[item.id] : item;
  }

  function open(item: NotificationRow) {
    const inboxItem = getInboxState(item);
    if (inboxItem && access[COMMUNICATION_NOTIFICATION_OPEN] && validityOf(item) !== 'Upcoming') {
      void inboxService.open(item.id).then((data) => goToNotification(data.targetUrl, navigate))
        .catch((error) => message.error(errorText(error)));
      return;
    }
    if (isManaged(item)) {
      goToNotification(item.targetUrl ?? contentPreview(item).targetUrl, navigate);
    }
  }

  function mark(item: InboxNotificationDto, patch: InboxMark) {
    void inboxService.mark(item.id, patch).catch((error) => message.error(errorText(error)));
  }

  const addLabel = compactActionTitle(getFunctionTitleByCode(COMMUNICATION_NOTIFICATION_CREATE, t('add'), i18n.language));
  const editLabel = compactActionTitle(getFunctionTitleByCode(COMMUNICATION_NOTIFICATION_EDIT, t('edit'), i18n.language));
  const resendLabel = getFunctionTitleByCode(COMMUNICATION_NOTIFICATION_RESEND, t('inbox_resend'), i18n.language);
  const deleteLabel = compactActionTitle(getFunctionTitleByCode(COMMUNICATION_NOTIFICATION_DELETE, t('delete'), i18n.language));
  const resetViewerLabel = getFunctionTitleByCode(COMMUNICATION_NOTIFICATION_RESET_VIEWER, t('inbox_reset_viewer'), i18n.language);
  const listTitle = getFunctionTitleByCode(COMMUNICATION_NOTIFICATION, t('inbox_list'), i18n.language);

  function renderActions(item: NotificationRow) {
    const inboxItem = getInboxState(item);
    const managed = isManaged(item);
    const itemsList: NonNullable<MenuProps['items']> = [];

    if (access[COMMUNICATION_NOTIFICATION_STATE] && inboxItem) {
      itemsList.push(
        {
          key: 'toggle-read',
          label: t(inboxItem.read ? 'inbox_mark_unread' : 'inbox_mark_read'),
          icon: inboxItem.read ? <MailOutlined /> : <CheckOutlined />,
          onClick: () => mark(inboxItem, { read: !inboxItem.read }),
        },
        {
          key: 'toggle-star',
          label: t(inboxItem.starred ? 'inbox_unstar' : 'inbox_read_Starred'),
          icon: inboxItem.starred ? <StarFilled className="text-amber-500" /> : <StarOutlined />,
          onClick: () => mark(inboxItem, { starred: !inboxItem.starred }),
        },
      );
    }

    if (managed && access[COMMUNICATION_NOTIFICATION_VIEW]) {
      itemsList.push({
        key: 'viewers',
        label: t('inbox_viewers'),
        icon: <EyeOutlined />,
        onClick: () => {
          setViewerPage(1); setViewers([]); setViewerTotal(0); setViewerOf(item);
        },
      });
    }

    if (managed && access[COMMUNICATION_NOTIFICATION_EDIT]) {
      itemsList.push(
        { key: 'edit', label: editLabel, icon: <EditOutlined />, onClick: () => beginEdit(item) },
      );
    }

    if (managed && access[COMMUNICATION_NOTIFICATION_VISIBILITY]) {
      itemsList.push({
        key: 'visibility',
        label: t(item.isVisible ? 'inbox_hide' : 'inbox_show'),
        icon: item.isVisible ? <EyeInvisibleOutlined /> : <EyeOutlined />,
        onClick: () => {
          void inboxService.show(item.id, !item.isVisible).then(reload).catch((error) => message.error(errorText(error)));
        },
      });
    }

    if (managed && access[COMMUNICATION_NOTIFICATION_RESEND]) {
      itemsList.push({
        key: 'resend',
        label: resendLabel,
        icon: <ReloadOutlined />,
        disabled: !item.isVisible || validityOf(item) !== 'Active',
        onClick: () => resend(item),
      });
    }

    if (managed && access[COMMUNICATION_NOTIFICATION_DELETE]) {
      if (itemsList.length > 0) itemsList.push({ type: 'divider' });
      itemsList.push({
        key: 'delete',
        label: deleteLabel,
        icon: <DeleteOutlined />,
        danger: true,
        onClick: () => remove([item.id]),
      });
    }

    if (itemsList.length === 0) return null;
    return <Dropdown trigger={['click']} menu={{ items: itemsList }}>
      <Button type="text" icon={<MoreOutlined />} aria-label={t('actions')} />
    </Dropdown>;
  }

  const columns: SmartTableColumn<NotificationRow>[] = [
    {
      title: t('inbox_title'), dataIndex: 'title', width: 320, render: (title: string, item) => {
        const summary = contentPreview(item);
        const target = notificationDestination(item.targetUrl ?? summary.targetUrl);
        const inboxItem = getInboxState(item);
        const allowed = inboxItem
          ? access[COMMUNICATION_NOTIFICATION_OPEN] && validityOf(item) !== 'Upcoming' && Boolean(target)
          : isManaged(item) && Boolean(target);
        return <div className="min-w-0">
          <Space size={4} align="center" className="max-w-full">
            {inboxItem && !inboxItem.read && <Badge status="processing" />}
            {inboxItem?.starred && <StarFilled className="text-amber-500" />}
            {allowed ? <Button type="link" icon={target ? <LinkOutlined /> : undefined}
              className="max-w-full p-0 h-auto" onClick={() => open(item)}><span className="truncate">{title}</span></Button>
              : <span className={inboxItem && !inboxItem.read ? 'font-semibold' : undefined}>{title}</span>}
          </Space>
          {(item.preview ?? summary.preview) && <div className="line-clamp-2 text-xs text-slate-500">{item.preview ?? summary.preview}</div>}
        </div>;
      },
    },
    {
      title: t('status'), key: 'status', width: 180, render: (_, item) => {
        const validity = validityOf(item);
        const hidden = isManaged(item) && !item.isVisible;
        const inboxItem = getInboxState(item);
        return <Space size={4} wrap>
          <Tag color={!hidden && validity === 'Active' ? 'success' : 'default'}>{t(hidden ? 'inbox_hidden' : 'inbox_valid_' + validity)}</Tag>
          {inboxItem && <Tag color={inboxItem.read ? 'default' : 'processing'}>{t(inboxItem.read ? 'inbox_read_Read' : 'inbox_read_Unread')}</Tag>}
        </Space>;
      },
    },
    { title: t('inbox_start'), dataIndex: 'startsAt', render: dateText, width: 160 },
    { title: t('inbox_end'), dataIndex: 'endsAt', render: dateText, width: 160 },
    { title: t('actions'), key: 'actions', width: 95, fixed: 'right', align: 'center', render: (_, item) => renderActions(item) },
  ];

  const viewerColumns: SmartTableColumn<ViewerRow>[] = [
    { title: t('inbox_usernames'), dataIndex: 'username' },
    { title: t('inbox_first_view'), dataIndex: 'firstViewedAt', render: dateText },
    { title: t('inbox_last_view'), dataIndex: 'lastViewedAt', render: dateText },
  ];
  if (access[COMMUNICATION_NOTIFICATION_RESET_VIEWER]) viewerColumns.push({
    title: t('actions'), key: 'reset', width: 100, align: 'center',
    render: (_, viewer) => <Button danger type="text" icon={<DeleteOutlined />} aria-label={resetViewerLabel} onClick={() => resetViewer(viewer)} />,
  });

  const canSaveEditing = editing === 'new' ? access[COMMUNICATION_NOTIFICATION_CREATE] : access[COMMUNICATION_NOTIFICATION_EDIT];
  const canBatchDelete = canManage && access[COMMUNICATION_NOTIFICATION_DELETE];

  if (!canView) return <Navigate to={errorPath(403)} replace />;
  return <PageContainer noCard>
    <NotificationSearch canManage={canManage} canRead={canRead} query={query} />
    <Card title={<Space><TableOutlined className="text-blue-600" />{listTitle}</Space>}
      extra={<Flex gap="small" wrap>
        <Button icon={<ReloadOutlined />} loading={loading} onClick={query.refresh}>{t('refresh')}</Button>
        {access[COMMUNICATION_NOTIFICATION_CREATE] &&
          <Button type="primary" icon={<PlusOutlined />} onClick={() => beginEdit('new')}>{addLabel}</Button>}
      </Flex>}>
      <SmartTable<NotificationRow> rowKey="id" size="small" sticky columns={columns} dataSource={items} loading={loading}
        scroll={{ x: 900 }} rowSelection={canBatchDelete ? { selectedRowKeys: selected, onChange: setSelected } : undefined}
        onBatchDelete={canBatchDelete ? (keys) => remove(keys.map(String)) : undefined}
        pagination={{
          current: api.page, pageSize: api.pageSize, total, showSizeChanger: true,
          pageSizeOptions: NOTIFICATION_PAGE_SIZES, showQuickJumper: true,
          showTotal: (count, range) => t('inbox_page_total', { from: range[0], to: range[1], count }),
          onChange: query.pageChange,
        }} />
    </Card>

    <Drawer placement="right" size={screens.md ? '80vw' : '100%'} forceRender open={editing !== null}
      onClose={() => setEditing(null)} title={t(editing === 'new' ? 'inbox_create' : 'inbox_edit')}
      extra={canSaveEditing && <Button type="primary" loading={saving} onClick={() => form.submit()}>{t('save')}</Button>}>
      <Form form={form} layout="vertical" onFinish={save}>
        <Form.Item name="title" label={t('inbox_title')} rules={[{ required: true, whitespace: true }]}><Input maxLength={200} /></Form.Item>
        <Form.Item name="content" label={t('inbox_content')} rules={[{ required: true, whitespace: true, max: 60000 }]}><NotificationContentEditor /></Form.Item>
        <Form.Item name="targetUrl" label={t('inbox_target_url')} extra={t('inbox_target_hint')}
          rules={[{ validator: (_, value?: string) => !value?.trim() || notificationDestination(value.trim())
            ? Promise.resolve() : Promise.reject(new Error(t('inbox_target_invalid'))) }]}>
          <Input prefix={<LinkOutlined />} placeholder="/sales/orders" maxLength={2048} />
        </Form.Item>
        <Row gutter={16}>
          <Col xs={24} md={12}><Form.Item name="roles" label={t('inbox_roles')}><Select mode="tags" tokenSeparators={[',']} /></Form.Item></Col>
          <Col xs={24} md={12}><Form.Item name="usernames" label={t('inbox_usernames')}><Select mode="tags" tokenSeparators={[',']} /></Form.Item></Col>
          <Col xs={24} md={12}><Form.Item name="startsAt" label={t('inbox_start')} rules={[{ required: true }]}><DatePicker className="w-full" showTime /></Form.Item></Col>
          <Col xs={24} md={12}><Form.Item name="endsAt" label={t('inbox_end')}><DatePicker className="w-full" showTime /></Form.Item></Col>
        </Row>
        <Form.Item name="isVisible" label={t('inbox_visible')} valuePropName="checked"><Switch /></Form.Item>
      </Form>
    </Drawer>
    <Drawer placement="right" size={drawerSize} open={viewerOf !== null} onClose={() => setViewerOf(null)}
      title={t('inbox_viewers') + (viewerOf ? ' · ' + viewerOf.title : '')}>
      <SmartTable<ViewerRow> rowKey="key" scroll={{ x: 600 }} dataSource={viewers} columns={viewerColumns} loading={viewerLoading}
        pagination={{ current: viewerPage, pageSize: VIEWER_PAGE_SIZE, total: viewerTotal, showSizeChanger: false, onChange: setViewerPage }} />
    </Drawer>
  </PageContainer>;
}
