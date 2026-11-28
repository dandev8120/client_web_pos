import React, { useEffect, useMemo, useState } from 'react';
import { Switch, Button, Drawer, Tag, Space, App } from 'antd';
import {
  PlusOutlined,
  DeleteOutlined,
  ApartmentOutlined,
  ReloadOutlined,
  ClockCircleOutlined,
  MailOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router-dom';

import PageContainer from '@/shared/ui/PageContainer';
import { SmartTable } from '@/shared/ui/smart-table/SmartTable';
import { errorPath } from '@/shared/routing/errorRoutes';
import { useFunctionAccessSet } from '@/modules/access-control/presentation/FunctionGate';
import { REPORTS_SCHEDULES_VIEW } from '@/shared/authorization/functionCodes';
import { message } from '@/shared/notifications/toastMessage';
import { reportScheduleService, ReportSchedule, ReportScheduleKind } from '../infrastructure/reportScheduleService';
import { ReportWorkflowCanvas, buildDefaultWorkflow } from './ReportWorkflowCanvas';
import type { ReportWorkflowNode, ReportWorkflowEdge } from '../infrastructure/reportScheduleService';

export const ReportSchedulesPage: React.FC = () => {
  const { t } = useTranslation();
  const { modal } = App.useApp();

  const access = useFunctionAccessSet([REPORTS_SCHEDULES_VIEW]);

  const [schedules, setSchedules] = useState<ReportSchedule[]>(() => reportScheduleService.getSchedules());
  const [workflowKey, setWorkflowKey] = useState<string | null>(null);

  useEffect(() => {
    setSchedules(reportScheduleService.getSchedules());
  }, []);

  const refresh = () => setSchedules(reportScheduleService.getSchedules());

  const scheduleLabel = (s: ReportSchedule): string => {
    const time = s.time || '07:00:00';
    const values = { n: s.interval || 1, date: s.startDate, time, day: s.monthDay || 1, month: s.month || 1, weekday: weekdayLabel(s.weekday) };
    if (s.frequency === 'once') return t('rps_schedule_once_summary', values);
    if (s.frequency === 'secondly') return t('rps_schedule_seconds', values);
    if (s.frequency === 'minutely') return t('rps_schedule_minutes', values);
    if (s.frequency === 'hourly') return t('rps_schedule_hours', values);
    if (s.frequency === 'weekdays') return t('rps_schedule_weekdays', values);
    if (s.frequency === 'weekly') return t('rps_schedule_weeks', values);
    if (s.frequency === 'monthly') return t('rps_schedule_months', values);
    if (s.frequency === 'yearly') return t('rps_schedule_years', values);
    return t('rps_schedule_days', values);
  };

  const weekdayLabel = (wd?: number | null): string => {
    const map: Record<number, string> = {
      0: t('rps_wd_0'), 1: t('rps_wd_1'), 2: t('rps_wd_2'), 3: t('rps_wd_3'),
      4: t('rps_wd_4'), 5: t('rps_wd_5'), 6: t('rps_wd_6'),
    };
    return map[wd ?? 1] || '';
  };

  const kindLabel = (kind: ReportScheduleKind): string => {
    if (kind === 'invoice') return t('rpt_tab_invoice');
    if (kind === 'payment') return t('rpt_tab_payment');
    if (kind === 'voucher') return t('rpt_tab_voucher');
    return t('rpt_tab_receipt');
  };

  const openCreate = () => {
    const created = reportScheduleService.createSchedule({
      name: t('rps_new_report'), description: '', reportKind: 'receipt', filters: { maSites: [], receiptReportType: 1 },
      recipients: [], frequency: 'daily', interval: 1, startDate: new Date().toISOString().slice(0, 10), time: '07:00:00', active: false,
      timeZone: 'UTC', reportPeriod: 'yesterday',
    });
    reportScheduleService.updateSchedule(created.key, { workflow: buildDefaultWorkflow(created) });
    refresh();
    setWorkflowKey(created.key);
  };

  const handleDelete = (record: ReportSchedule) => {
    modal.confirm({
      title: t('rps_delete_title'),
      content: t('rps_delete_content', { name: record.name }),
      okText: t('delete'),
      okButtonProps: { danger: true },
      cancelText: t('cancel'),
      onOk: () => {
        reportScheduleService.deleteSchedule(record.key);
        message.success(t('rps_deleted'));
        refresh();
      },
    });
  };

  const handleToggle = (record: ReportSchedule) => {
    if (!record.active && (!record.name.trim() || record.recipients.length === 0)) {
      message.warning('Cần có tên lịch và ít nhất một email người nhận trước khi bật lịch.');
      return;
    }
    reportScheduleService.toggleSchedule(record.key);
    refresh();
  };

  const handleSaveWorkflow = (key: string, nodes: ReportWorkflowNode[], edges: ReportWorkflowEdge[]) => {
    reportScheduleService.updateSchedule(key, { workflow: { nodes, edges } });
    message.success(t('rps_workflow_saved'));
    refresh();
  };

  const handlePatchSchedule = (key: string, patch: Partial<ReportSchedule>) => {
    reportScheduleService.updateSchedule(key, patch);
    refresh();
  };

  const handleResetSeed = () => {
    reportScheduleService.resetToSeed();
    message.success(t('rps_reset_done'));
    refresh();
  };

  const workflowSchedule = useMemo(
    () => schedules.find((s) => s.key === workflowKey) || null,
    [schedules, workflowKey],
  );

  if (!access[REPORTS_SCHEDULES_VIEW]) {
    return <Navigate to={errorPath(403)} replace />;
  }

  const columns = [
    { title: t('rps_col_name'), dataIndex: 'name', key: 'name', width: 220 },
    {
      title: t('rps_col_kind'), dataIndex: 'reportKind', key: 'reportKind', width: 130,
      render: (kind: ReportScheduleKind) => <Tag color="blue">{kindLabel(kind)}</Tag>,
    },
    {
      title: t('rps_col_schedule'), key: 'schedule', width: 200,
      render: (_: any, record: ReportSchedule) => (
        <div className="leading-snug">
          <div className="text-xs font-semibold text-slate-800 flex items-center gap-1">
            <ClockCircleOutlined className="text-slate-400" />{scheduleLabel(record)}
          </div>
          {record.description && <div className="mt-1 text-[11px] text-slate-500">{record.description}</div>}
        </div>
      ),
    },
    {
      title: t('rps_col_recipients'), key: 'recipients', width: 170,
      render: (_: any, record: ReportSchedule) => (
        <span className="text-xs text-slate-600 flex items-center gap-1">
          <MailOutlined className="text-slate-400" />{t('rps_recipients_count', { n: record.recipients.length })}
        </span>
      ),
    },
    {
      title: t('rps_col_active'), dataIndex: 'active', key: 'active', width: 90,
      render: (active: boolean, record: ReportSchedule) => (
        <Switch size="small" checked={Boolean(active)} onChange={() => handleToggle(record)} />
      ),
    },
    {
      title: t('rps_col_lastrun'), key: 'lastrun', width: 170,
      render: (_: any, record: ReportSchedule) => (
        <div className="leading-snug text-xs">
          <div className="text-slate-600">
            {record.lastRunAt ? dayjs(record.lastRunAt).format('DD/MM/YYYY HH:mm') : t('rps_last_never')}
          </div>
          {record.lastStatus && (
            <Tag color={record.lastStatus === 'SUCCESS' ? 'success' : 'error'} className="mt-0.5">
              {record.lastStatus === 'SUCCESS' ? t('rps_status_success') : t('rps_status_failed')}
            </Tag>
          )}
        </div>
      ),
    },
    {
      title: t('actions'), key: 'actions', width: 210, fixed: 'right' as const,
      render: (_: any, record: ReportSchedule) => (
        <Space size={4} wrap>
          <Button size="small" icon={<ApartmentOutlined />} onClick={() => setWorkflowKey(record.key)}>
          {t('rps_configure_workflow')}
          </Button>
          <Button size="small" danger icon={<DeleteOutlined />} onClick={() => handleDelete(record)} />
        </Space>
      ),
    },
  ];

  return (
    <PageContainer noCard={true}>
      <div className="space-y-4 sm:space-y-6">
        <div className="bg-white rounded-xl border border-slate-100 shadow-sm p-3.5 sm:p-5">
          <div className="flex flex-wrap justify-between items-center gap-2 pb-2 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center text-sm">
                <ClockCircleOutlined />
              </div>
              <span className="font-bold text-slate-800 text-xs sm:text-sm">{t('rps_list_title')}</span>
              {schedules.length > 0 && (
                <span className="text-xs text-blue-600 font-semibold bg-blue-50 border border-blue-100 px-2.5 py-0.5 rounded-full">
                  {t('rpt_total_rows', { n: schedules.length })}
                </span>
              )}
            </div>
            <Space size={8} wrap>
              <Button icon={<ReloadOutlined />} onClick={handleResetSeed}>
                {t('rps_reset_seed')}
              </Button>
              <Button type="primary" icon={<PlusOutlined />} onClick={openCreate} className="bg-blue-600">
                {t('rps_add')}
              </Button>
            </Space>
          </div>
          <div className="pt-3">
            <SmartTable
              columns={columns as any}
              dataSource={schedules}
              rowKey="key"
              scroll={{ x: 'max-content' }}
              pagination={{ showSizeChanger: true }}
              size="small"
            />
          </div>
        </div>
      </div>

      <Drawer
        title={workflowSchedule ? `${t('rps_workflow_title')}: ${workflowSchedule.name}` : t('rps_workflow_title')}
        open={workflowSchedule !== null}
        onClose={() => setWorkflowKey(null)}
        size="80vw"
        destroyOnHidden
      >
        {workflowSchedule && (
          <ReportWorkflowCanvas
            key={workflowSchedule.key}
            schedule={workflowSchedule}
            onSave={(nodes, edges) => handleSaveWorkflow(workflowSchedule.key, nodes, edges)}
            onPatch={(patch) => handlePatchSchedule(workflowSchedule.key, patch)}
            onTestRunDone={() => undefined}
            height={480}
          />
        )}
      </Drawer>
    </PageContainer>
  );
};

export default ReportSchedulesPage;
