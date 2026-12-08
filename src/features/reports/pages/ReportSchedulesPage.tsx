import { useMemo, useState, type Key } from 'react';
import { App, Button, Card, Col, Drawer, Dropdown, Flex, Form, Grid, Input, Row, Select, Space, Switch, Tag, Tooltip } from 'antd';
import { ApartmentOutlined, ClockCircleOutlined, DeleteOutlined, MoreOutlined, PlusOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router-dom';
import PageContainer from '@/components/common/PageContainer';
import { CollapsibleSection } from '@/components/common/CollapsibleSection';
import { SmartTable, type SmartTableColumn } from '@/components/tables/SmartTable';
import { useFunctionAccessSet } from '@/features/access-control/components/FunctionGate';
import { REPORTS_SCHEDULES_VIEW } from '@/constants/functionCodes';
import { errorPath } from '@/utils/errorRoutes';
import { message } from '@/components/feedback/toastMessage';
import { formatScheduleDate, VIETNAM_TIME_ZONE, vietnamDate } from '@/utils/reportScheduleTime';
import { reportScheduleService, type ReportSchedule, type ReportScheduleKind, type ReportScheduleFrequency, type ReportWorkflowNode, type ReportWorkflowEdge } from '@/services/reportScheduleService';
import { ReportWorkflowCanvas, buildDefaultWorkflow } from '../components/ReportWorkflowCanvas';

interface SearchValues { keyword?: string; kind?: ReportScheduleKind; active?: boolean; frequency?: ReportScheduleFrequency }

export const ReportSchedulesPage = () => {
  const { t } = useTranslation();
  const { modal } = App.useApp();
  const screens = Grid.useBreakpoint();
  const access = useFunctionAccessSet([REPORTS_SCHEDULES_VIEW]);
  const [form] = Form.useForm<SearchValues>();
  const [schedules, setSchedules] = useState(() => reportScheduleService.getSchedules());
  const [workflowKey, setWorkflowKey] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState<SearchValues>({});
  const [selectedRowKeys, setSelectedRowKeys] = useState<Key[]>([]);
  const applySearch = (values: SearchValues) => { setSearch(values); setSelectedRowKeys([]); };
  const refresh = () => setSchedules(reportScheduleService.getSchedules());
  const filtered = useMemo(() => schedules.filter((item) => {
    const keyword = search.keyword?.trim().toLocaleLowerCase() || '';
    return (!keyword || [item.name, item.description, ...item.recipients].join(' ').toLocaleLowerCase().includes(keyword)) &&
      (!search.kind || item.reportKind === search.kind) &&
      (!search.frequency || item.frequency === search.frequency) &&
      (search.active == null || item.active === search.active);
  }), [schedules, search]);
  const workflowSchedule = schedules.find((item) => item.key === workflowKey);
  const kinds = ['receipt', 'invoice', 'payment', 'voucher'] as const;
  const frequencyLabels: Record<ReportScheduleFrequency, string> = {
    once: 'once', secondly: 'seconds', minutely: 'minutes', hourly: 'hours', daily: 'days',
    weekdays: 'weekdays', weekly: 'weeks', monthly: 'months', quarterly: 'quarters', yearly: 'years',
  };
  const kindLabel = (kind: ReportScheduleKind) => t('rpt_tab_' + kind);
  const scheduleLabel = (item: ReportSchedule) => {
    const values = { n: item.interval || 1, date: item.startDate, time: item.time,
      day: item.monthDay || 1, month: item.month || 1, weekday: t('rps_wd_' + (item.weekday ?? 1)) };
    const keys = { once: 'once_summary', secondly: 'seconds', minutely: 'minutes', hourly: 'hours',
      daily: 'days', weekdays: 'weekdays', weekly: 'weeks', monthly: 'months', quarterly: 'quarters', yearly: 'years' };
    const label = t('rps_schedule_' + keys[item.frequency], values);
    return item.frequency === 'weekdays'
      ? label + ' · ' + (item.weekdays ?? [1, 2, 3, 4, 5]).map((day) => t('rps_wd_' + day)).join(', ')
      : label;
  };
  const openCreate = () => {
    const created = reportScheduleService.createSchedule({
      name: t('rps_new_report'), reportKind: 'receipt', filters: { maSites: [], receiptReportType: 1 },
      recipients: [], frequency: 'daily', interval: 1, startDate: vietnamDate(), time: '07:00:00',
      active: false, timeZone: VIETNAM_TIME_ZONE, reportPeriod: 'yesterday',
    });
    reportScheduleService.updateSchedule(created.key, { workflow: buildDefaultWorkflow(created) });
    refresh();
    setWorkflowKey(created.key);
  };
  const handleDelete = (records: ReportSchedule[]) => modal.confirm({
    title: t('rps_delete_title'), content: t('rps_delete_content', { name: records.map((record) => record.name).join(', ') }),
    okText: t('delete'), cancelText: t('cancel'), okButtonProps: { danger: true },
    onOk: () => {
      const deletedKeys = new Set(records.map((record) => record.key));
      reportScheduleService.saveSchedules(reportScheduleService.getSchedules().filter((item) => !deletedKeys.has(item.key)));
      setSelectedRowKeys((keys) => keys.filter((key) => !deletedKeys.has(String(key))));
      refresh();
      message.success(t('rps_deleted'));
    },
  });
  const handleToggle = (record: ReportSchedule) => {
    if (!record.active && (!record.name.trim() || !record.recipients.length)) {
      message.warning(t('rps_enable_requires_details'));
      return;
    }
    reportScheduleService.toggleSchedule(record.key);
    refresh();
  };
  const handleSave = (nodes: ReportWorkflowNode[], edges: ReportWorkflowEdge[]) => {
    if (!workflowKey) return;
    reportScheduleService.updateSchedule(workflowKey, { workflow: { nodes, edges } });
    refresh();
    message.success(t('rps_workflow_saved'));
  };
  const columns: SmartTableColumn<ReportSchedule>[] = [
    { title: t('rps_col_name'), dataIndex: 'name', key: 'name', width: screens.md ? 240 : 130, searchable: true },
    { title: t('rps_col_kind'), dataIndex: 'reportKind', key: 'reportKind', responsive: ['md'], width: 150,
      render: (kind: ReportScheduleKind) => <Tag color="blue">{kindLabel(kind)}</Tag> },
    { title: t('rps_col_schedule'), key: 'schedule', responsive: ['md'], width: 320,
      render: (_, item) => <Space orientation="vertical" size={2}>
        <span><ClockCircleOutlined /> {scheduleLabel(item)}</span>
        <Tag>{item.timeZone === 'UTC' ? 'UTC' : 'UTC+7'}</Tag>
      </Space> },
    { title: t('rps_col_recipients'), key: 'recipients', responsive: ['md'], width: 170,
      render: (_, item) => <Tooltip title={item.recipients.join(', ')}>{t('rps_recipients_count', { n: item.recipients.length })}</Tooltip> },
    { title: t('rps_col_lastrun'), key: 'lastRunAt', responsive: ['md'], width: 200,
      render: (_, item) => item.lastRunAt ? formatScheduleDate(new Date(item.lastRunAt)) : t('rps_last_never') },
    { title: t('actions'), key: 'actions', fixed: 'right', width: screens.md ? 210 : 80,
      render: (_, item) => <Space size="small">
        <Tooltip title={t(item.active ? 'rps_disable' : 'rps_enable')}>
          <Switch size="small" checked={item.active} onChange={() => handleToggle(item)} />
        </Tooltip>
        {screens.md ? <>
          <Button size="small" icon={<ApartmentOutlined />} onClick={() => setWorkflowKey(item.key)}>Workflow</Button>
          <Button size="small" danger icon={<DeleteOutlined />} aria-label={t('delete')} onClick={() => handleDelete([item])} />
        </> : <Dropdown trigger={['click']} menu={{
          items: [{ key: 'workflow', label: 'Workflow', icon: <ApartmentOutlined /> },
            { key: 'delete', label: t('delete'), icon: <DeleteOutlined />, danger: true }],
          onClick: ({ key }) => key === 'workflow' ? setWorkflowKey(item.key) : handleDelete([item]),
        }}><Button size="small" icon={<MoreOutlined />} aria-label={t('actions')} /></Dropdown>}
      </Space> },
  ];
  if (!access[REPORTS_SCHEDULES_VIEW]) return <Navigate to={errorPath(403)} replace />;
  return <PageContainer noCard>
    <CollapsibleSection title={t('rps_search_title')} icon={<SearchOutlined />} isOpen={searchOpen} onToggle={() => setSearchOpen(!searchOpen)}>
      <Form form={form} layout="vertical" onFinish={applySearch}>
        <Row gutter={16}>
          <Col xs={24} md={6}><Form.Item name="keyword" label={t('rps_search_keyword')}><Input allowClear /></Form.Item></Col>
          <Col xs={12} md={6}><Form.Item name="kind" label={t('rps_col_kind')}><Select allowClear options={kinds.map((kind) => ({ value: kind, label: kindLabel(kind) }))} /></Form.Item></Col>
          <Col xs={12} md={6}><Form.Item name="active" label={t('status')}><Select allowClear options={[{ value: true, label: t('rps_stats_active') }, { value: false, label: t('rps_stats_paused') }]} /></Form.Item></Col>
          <Col xs={12} md={6}><Form.Item name="frequency" label={t('rps_frequency_label')}><Select allowClear options={Object.entries(frequencyLabels).map(([value, label]) => ({ value, label: t('rps_frequency_' + label) }))} /></Form.Item></Col>
        </Row>
        <Flex justify="flex-end" gap="small" wrap style={{ width: '100%' }}><Button icon={<ReloadOutlined />} onClick={() => { form.resetFields(); applySearch({}); }}>{t('reset')}</Button>
          <Button type="primary" htmlType="submit" icon={<SearchOutlined />}>{t('search')}</Button></Flex>
      </Form>
    </CollapsibleSection>
    <Card title={t('rps_list_title')} extra={<Space wrap>
      <Button icon={<ReloadOutlined />} onClick={refresh}>{t('refresh')}</Button>
      <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>{t('rps_add')}</Button>
    </Space>}>
      <SmartTable<ReportSchedule> responsiveExpanded={!screens.md} columns={columns} dataSource={filtered} rowKey="key" size="small"
        onBatchDelete={(_, rows) => handleDelete(rows)}
        selectedRowKeys={selectedRowKeys}
        rowSelection={{ selectedRowKeys, columnWidth: screens.md ? 48 : 32, onChange: setSelectedRowKeys }}
        expandable={screens.md ? undefined : { columnWidth: 32 }}
        scroll={screens.md ? { x: 1250 } : undefined} pagination={{ showSizeChanger: true }}
        onRow={(record) => ({ className: 'cursor-pointer', onClick: (event) => {
          if (!(event.target as HTMLElement).closest('button,a,input,[role="switch"],.ant-table-selection-column,.ant-checkbox-wrapper')) setWorkflowKey(record.key);
        } })} />
    </Card>
    <Drawer title={workflowSchedule ? 'Workflow · ' + workflowSchedule.name : 'Workflow'}
      open={Boolean(workflowSchedule)} onClose={() => setWorkflowKey(null)} size={screens.md ? '85vw' : '100%'} destroyOnHidden>
      {workflowSchedule && <ReportWorkflowCanvas key={workflowSchedule.key} schedule={workflowSchedule}
        onSave={handleSave} onPatch={(patch) => { reportScheduleService.updateSchedule(workflowSchedule.key, patch); refresh(); }}
        onTestRunDone={() => undefined} height={480} />}
    </Drawer>
  </PageContainer>;
};
export default ReportSchedulesPage;
