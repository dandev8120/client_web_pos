import { useAuth } from 'react-oidc-context';
import { reportRecipientService } from '@/services/reportRecipientService';
import { formatScheduleDate, VIETNAM_TIME_ZONE } from '@/utils/reportScheduleTime';
import { workflowStrokeWidth } from '@/utils/workflow';
import { isEmailAddress } from '@/utils/text';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ReactFlow,
  MiniMap,
  Controls,
  Background,
  useNodesState,
  useEdgesState,
  Handle,
  Position,
} from '@xyflow/react';
import type { NodeProps, Node, Edge, OnSelectionChangeParams } from '@xyflow/react';
import { Button, Form, Input, Tag, Select, Switch, InputNumber, DatePicker } from 'antd';
import {
  ClockCircleOutlined,
  FilterOutlined,
  FileExcelOutlined,
  MailOutlined,
  SaveOutlined,
  PlayCircleOutlined,
  CheckCircleOutlined,
  SyncOutlined,
  CheckOutlined,
} from '@ant-design/icons';
import { useTranslation } from 'react-i18next';

import '@xyflow/react/dist/style.css';
import dayjs from 'dayjs';
import { getNextRunUtc, resolveReportPeriodUtc } from '@/services/reportScheduleService';

import { ReportFilterBar } from './ReportFilterBar';
import type {
  ReportSchedule,
  ReportScheduleFrequency,
  ReportWorkflowNode,
  ReportWorkflowEdge,
} from '@/services/reportScheduleService';
import type { ReportTabKey } from '@/types/reportContracts';



export type WorkflowNodeKind = 'trigger' | 'filter' | 'export' | 'email';

const KIND_META: Record<WorkflowNodeKind, { icon: React.ReactNode; color: string; bg: string; border: string }> = {
  trigger: { icon: <ClockCircleOutlined />, color: '#0284c7', bg: '#f0f9ff', border: '#bae6fd' },
  filter: { icon: <FilterOutlined />, color: '#7c3aed', bg: '#f5f3ff', border: '#ddd6fe' },
  export: { icon: <FileExcelOutlined />, color: '#059669', bg: '#ecfdf5', border: '#a7f3d0' },
  email: { icon: <MailOutlined />, color: '#ea580c', bg: '#fff7ed', border: '#fed7aa' },
};

const RUN_STEP_MS = 500;

function FlowNode({ data }: NodeProps) {
  const kind = (data?.kind as WorkflowNodeKind) || 'export';
  const meta = KIND_META[kind];
  const isExecuting = Boolean((data as any)?.isExecuting);
  const isDone = Boolean((data as any)?.isDone);
  return (
    <div
      style={{
        minWidth: 190,
        maxWidth: 230,
        background: meta.bg,
        border: `1.5px solid ${isExecuting ? '#fbbf24' : meta.border}`,
        borderRadius: 10,
        padding: '8px 10px',
        boxShadow: isExecuting
          ? '0 0 0 4px rgba(251,191,36,.35), 0 1px 4px rgba(15,23,42,.12)'
          : '0 1px 4px rgba(15,23,42,.12)',
      }}
    >
      {kind !== 'trigger' && <Handle type="target" position={Position.Left} />}
      <div className="flex items-center gap-2">
        <span style={{ color: meta.color, fontSize: 16 }} className="flex items-center">
          {isExecuting ? <SyncOutlined spin /> : meta.icon}
        </span>
        <span className="font-semibold text-slate-800 text-xs truncate">{String(data?.label || kind)}</span>
        {isDone && !isExecuting && <CheckOutlined className="text-emerald-500 text-[11px]" />}
      </div>
      {data?.detail ? <div className="mt-1 text-[11px] text-slate-500 truncate">{String(data.detail)}</div> : null}
      {kind !== 'email' && <Handle type="source" position={Position.Right} />}
    </div>
  );
}

const nodeTypes = {
  trigger: FlowNode,
  filter: FlowNode,
  export: FlowNode,
  email: FlowNode,
};

function toFlowNodes(nodes: ReportWorkflowNode[]): Node[] {
  return nodes.map((n) => ({
    id: n.id,
    type: n.type,
    position: { x: Number(n.position?.x) || 0, y: Number(n.position?.y) || 0 },
    data: { ...n.data },
  }));
}

function toFlowEdges(edges: ReportWorkflowEdge[]): Edge[] {
  return edges.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    animated: true,
  }));
}

function fromFlowNodes(nodes: Node[]): ReportWorkflowNode[] {
  return nodes.map((n) => ({
    id: n.id,
    type: String(n.type || 'export'),
    position: { x: Math.round(n.position.x), y: Math.round(n.position.y) },
    data: {
      kind: ((n.data as any)?.kind as WorkflowNodeKind) || 'export',
      label: String((n.data as any)?.label || n.id),
      detail: (n.data as any)?.detail ? String((n.data as any).detail) : undefined,
    },
  }));
}

function fromFlowEdges(edges: Edge[]): ReportWorkflowEdge[] {
  return edges.map((e) => ({ id: e.id, source: e.source, target: e.target }));
}

const RUN_ORDER = ['trigger', 'filter', 'export', 'email'];
const ALL_REPORT_TABS: Record<ReportTabKey, boolean> = { receipt: true, invoice: true, payment: true, voucher: true };

/** Dựng graph mặc định từ lịch: Lịch → [Lọc] → Xuất Excel → Gửi email. */
export function buildDefaultWorkflow(
  schedule: Pick<ReportSchedule, 'frequency' | 'time' | 'cron' | 'filters' | 'recipients' | 'reportKind'>,
): { nodes: ReportWorkflowNode[]; edges: ReportWorkflowEdge[] } {
  const nodes: ReportWorkflowNode[] = [
    {
      id: 'trigger',
      type: 'trigger',
      position: { x: 40, y: 120 },
      data: { kind: 'trigger', label: `Lịch ${schedule.time}`, detail: `Cron: ${schedule.cron}` },
    },
    {
      id: 'filter',
      type: 'filter',
      position: { x: 300, y: 120 },
      data: { kind: 'filter', label: 'Kỳ và dữ liệu', detail: `Loại ${schedule.reportKind}` },
    },
    {
      id: 'export',
      type: 'export',
      position: { x: 560, y: 120 },
      data: { kind: 'export', label: 'Tạo báo cáo Excel', detail: `${schedule.reportKind}-report-*.xlsx` },
    },
    {
      id: 'email',
      type: 'email',
      position: { x: 820, y: 120 },
      data: { kind: 'email', label: 'Gửi email', detail: `${schedule.recipients?.length || 0} người nhận` },
    },
  ];
  const edges: ReportWorkflowEdge[] = [
    { id: 'e-trigger-filter', source: 'trigger', target: 'filter' },
    { id: 'e-filter-export', source: 'filter', target: 'export' },
    { id: 'e-export-email', source: 'export', target: 'email' },
  ];
  return { nodes, edges };
}

interface ReportWorkflowCanvasProps {
  schedule: ReportSchedule;
  onSave: (nodes: ReportWorkflowNode[], edges: ReportWorkflowEdge[]) => void;
  onPatch: (patch: Partial<ReportSchedule>) => void;
  onTestRunDone?: () => void;
  height?: number;
}

export const ReportWorkflowCanvas: React.FC<ReportWorkflowCanvasProps> = ({
  schedule,
  onSave,
  onPatch,
  onTestRunDone,
  height = 420,
}) => {
  const { t } = useTranslation();
  const auth = useAuth();
  const userId = auth.user?.profile.sub;
  const [emailOptions, setEmailOptions] = useState<string[]>([]);
  useEffect(() => { setEmailOptions(reportRecipientService.get(userId)); }, [userId]);
  const [reportFilterForm] = Form.useForm();
  const initialWorkflow =
    schedule.workflow.nodes.length === 4 && schedule.workflow.edges.length === 3
      ? schedule.workflow
      : buildDefaultWorkflow(schedule);
  const [nodes, setNodes, onNodesChange] = useNodesState(toFlowNodes(initialWorkflow.nodes).map((node) => ({ ...node, selected: node.id === 'trigger' })));
  const [edges, , onEdgesChange] = useEdgesState(toFlowEdges(initialWorkflow.edges));
  const [selectedId, setSelectedId] = useState<string | null>('trigger');

  // Trạng thái chạy thử (giả lập trực quan ngay trên canvas)
  const [running, setRunning] = useState(false);
  const [runCurrent, setRunCurrent] = useState<string | null>(null);
  const [runDone, setRunDone] = useState<string[]>([]);
  const [runLitEdges, setRunLitEdges] = useState<string[]>([]);
  const [runMsg, setRunMsg] = useState<string | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [recipientError, setRecipientError] = useState('');
  const runRef = useRef(0);

  useEffect(
    () => () => {
      runRef.current = -1;
    },
    [],
  );

  const onSelectionChange = useCallback((params: OnSelectionChangeParams) => {
    setSelectedId(params.nodes?.[0]?.id ?? null);
  }, []);

  const selectedNode = useMemo(() => nodes.find((n) => n.id === selectedId) || null, [nodes, selectedId]);
  const selectedKind = ((selectedNode?.data as any)?.kind as WorkflowNodeKind) || 'export';

  useEffect(() => {
    if (selectedKind !== 'filter') return;
    const filters = schedule.filters;
    reportFilterForm.setFieldsValue({
      maSites: filters.maSites || [],
      receiptReportType: filters.receiptReportType ?? 1,
      invoiceReportType: filters.invoiceReportType ?? 0,
      maLH: filters.maLH ? [filters.maLH] : [],
      maVV: filters.maVV ? [filters.maVV] : [],
      maHH: filters.maHH ? [filters.maHH] : [],
      maBC: filters.maBC ? [filters.maBC] : [],
      codes: filters.codes || [],
      thucThuMin: filters.thucThuMin ?? undefined,
      thucThuMax: filters.thucThuMax ?? undefined,
    });
  }, [schedule.key, schedule.reportKind, reportFilterForm, selectedKind, schedule.filters]);

  // Nodes hiển thị: bơm trạng thái chạy thử vào data (không đụng layout gốc)
  const displayNodes = useMemo(
    () =>
      nodes.map((n) => {
        const kind = (n.data as any)?.kind as WorkflowNodeKind;
        let configured: { label: string; detail: string };
        if (kind === 'trigger') {
          configured = (() => {
            let nextRun: Date;
            try {
              nextRun = getNextRunUtc(schedule);
            } catch {
              return { label: `${t('rps_node_trigger')} ${schedule.time} ${schedule.timeZone === 'UTC' ? 'UTC' : 'UTC+7'}`, detail: t('rps_once_elapsed') };
            }
            const [from, to] = resolveReportPeriodUtc(
              schedule.reportPeriod,
              nextRun,
              schedule.reportFrom && schedule.reportTo ? [schedule.reportFrom, schedule.reportTo] : undefined,
              schedule.timeZone,
            );
            const nextRunLabel = formatScheduleDate(nextRun, schedule.timeZone);
            const period = from > to ? t('rps_no_data_month_start') : `${from} → ${to}`;
            return {
              label: `${t('rps_node_trigger')} ${schedule.time} ${schedule.timeZone === 'UTC' ? 'UTC' : 'UTC+7'}`,
              detail: t('rps_next_run_detail', { time: nextRunLabel, period }),
            };
          })();
        } else if (kind === 'filter') {
          configured = {
            label: t('rps_node_filter'),
            detail: `${t('rpt_tab_'.concat(schedule.reportKind, ''))} · ${t('rpt_period_'.concat(schedule.reportPeriod || 'yesterday', ''))} · ${t('rps_store_count', { n: (schedule.filters.maSites || []).length })}`,
          };
        } else if (kind === 'export') {
          configured = { label: t('rps_node_export'), detail: `${schedule.reportKind}-report.xlsx` };
        } else {
          configured = {
            label: t('rps_node_email'),
            detail: t('rps_recipients_count', { n: schedule.recipients.length }),
          };
        }
        return {
          ...n,
          data: {
            ...(n.data as object),
            ...configured,
            isExecuting: runCurrent === n.id,
            isDone: runDone.includes(n.id),
          },
        };
      }),
    [nodes, runCurrent, runDone, schedule, t],
  );

  const displayEdges = useMemo(
    () =>
      edges.map((e) => {
        const lit = runLitEdges.includes(e.id);
        const traveling = runCurrent !== null && e.target === runCurrent && lit;
        return {
          ...e,
          animated: running ? lit : true,
          style: {
            stroke: lit ? '#2563eb' : '#cbd5e1',
            strokeWidth: workflowStrokeWidth(traveling, lit),
          },
        };
      }),
    [edges, runLitEdges, runCurrent, running],
  );

  const testRun = useCallback(async () => {
    if (running) return;
    if (!schedule.name.trim() || schedule.recipients.length === 0) {
      setSelectedId(schedule.recipients.length ? 'trigger' : 'email');
      setRunError(schedule.name.trim() ? t('rps_test_error_recipient') : t('rps_test_error_name'));
      setRunMsg(null);
      return;
    }
    const runId = ++runRef.current;
    const alive = () => runRef.current === runId;
    const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));
    const order = RUN_ORDER;

    setRunning(true);
    setRunDone([]);
    setRunLitEdges([]);
    setRunMsg(null);
    setRunError(null);
    setRunCurrent(null);

    const incomingEdgeOf = (id: string) => edges.find((e) => e.target === id)?.id;
    const animateNode = async (id: string): Promise<boolean> => {
      if (!alive()) return false;
      setRunCurrent(id);
      await wait(RUN_STEP_MS);
      if (!alive()) return false;
      setRunDone((prev) => (prev.includes(id) ? prev : [...prev, id]));
      const edgeId = incomingEdgeOf(id);
      if (edgeId) setRunLitEdges((prev) => (prev.includes(edgeId) ? prev : [...prev, edgeId]));
      setRunCurrent(null);
      await wait(180);
      if (!alive()) return false;
      return true;
    };
    try {
      for (const id of order) {
        if (!(await animateNode(id))) return;
      }
    } finally {
      if (alive()) {
        setRunning(false);
        setRunCurrent(null);
      }
    }
    if (!alive()) return;
    const now = new Date();
    const pad = (v: number) => String(v).padStart(2, '0');
    setRunMsg(
      t('rps_test_done', {
        time: `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`,
        count: order.length,
      }),
    );
    onTestRunDone?.();
  }, [running, edges, onTestRunDone, schedule.name, schedule.recipients.length, t]);

  const handleSave = useCallback(() => {
    if (!schedule.name.trim()) {
      setRunError(t('rps_save_error_name'));
      return;
    }
    if (schedule.recipients.length === 0) {
      setSelectedId('email');
      setRunError(t('rps_save_error_recipient'));
      return;
    }
    setRunError(null);
    setEmailOptions(reportRecipientService.remember(userId, schedule.recipients));
    onSave(fromFlowNodes(nodes), fromFlowEdges(edges));
  }, [schedule.name, schedule.recipients, userId, onSave, nodes, edges, t]);

  const handleRecipientsChange = useCallback(
    (values: string[]) => {
      const cleaned = [...new Set(values.map((s) => String(s).trim().toLowerCase()).filter(Boolean))];
      const valid = cleaned.filter((value) => isEmailAddress(value));
      setRecipientError(valid.length === cleaned.length ? '' : t('rps_recipient_invalid'));
      onPatch({ recipients: valid });
      setEmailOptions(reportRecipientService.remember(userId, valid));
      setNodes((nds) =>
        nds.map((n) =>
          n.id === selectedId ? { ...n, data: { ...(n.data as object), detail: `${valid.length} người nhận` } } : n,
        ),
      );
    },
    [t, onPatch, setNodes, selectedId, userId],
  );

  const patchTrigger = useCallback((patch: Partial<ReportSchedule>) => onPatch(patch), [onPatch]);

  const handleReportFiltersChange = useCallback(
    (_: unknown, values: Record<string, any>) => {
      const first = (value: unknown) => (Array.isArray(value) ? String(value[0] ?? '').trim() || undefined : undefined);
      const filters = {
        ...schedule.filters,
        maSites: values.maSites || [],
        receiptReportType: values.receiptReportType,
        invoiceReportType: values.invoiceReportType,
        maLH: first(values.maLH),
        maVV: first(values.maVV),
        maHH: first(values.maHH),
        maBC: first(values.maBC),
        codes: values.codes || [],
        thucThuMin: values.thucThuMin ?? null,
        thucThuMax: values.thucThuMax ?? null,
      };
      onPatch({ filters });
    },
    [onPatch, schedule.filters],
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="small"
          type="primary"
          icon={<PlayCircleOutlined />}
          onClick={() => void testRun()}
          loading={running}
          className="bg-emerald-600"
        >
          {running ? t('rps_test_running') : t('rps_test_run')}
        </Button>
        <span className="flex-1" />

        <Button
          size="small"
          type="primary"
          icon={<SaveOutlined />}
          onClick={handleSave}
          className="bg-blue-600"
          disabled={running}
        >
          {t('rps_workflow_save')}
        </Button>
      </div>

      <div style={{ height }} className="rounded-xl border border-slate-200 bg-slate-50/60 overflow-hidden">
        <ReactFlow
          nodes={displayNodes}
          edges={displayEdges}
          nodeTypes={nodeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onSelectionChange={onSelectionChange}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable
          edgesFocusable={false}
          fitView
          deleteKeyCode={null}
        >
          <MiniMap pannable zoomable />
          <Controls />
          <Background />
        </ReactFlow>
      </div>

      {runError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{runError}</div>
      )}
      {runMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
          <CheckCircleOutlined />
          <span>{runMsg}</span>
        </div>
      )}

      {selectedNode ? (
        <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
          <div className="flex items-center gap-2">
            <Tag color="blue">{t(`rps_node_${selectedKind}`)}</Tag>
            <span className="font-mono text-xs text-slate-500">{selectedNode.id}</span>
          </div>
          {selectedKind === 'trigger' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="text-xs text-slate-600">
                {t('rps_name_label')}
                <Input value={schedule.name} onChange={(e) => patchTrigger({ name: e.target.value })} />
              </label>
              <label className="text-xs text-slate-600">
                {t('rps_description_label')}
                <Input.TextArea
                  rows={1}
                  value={schedule.description || ''}
                  onChange={(e) => patchTrigger({ description: e.target.value })}
                />
              </label>
              <label className="text-xs text-slate-600">
                {t('rps_start_date_label')} · {schedule.timeZone === 'UTC' ? 'UTC' : 'UTC+7'}
                <DatePicker className="w-full" showTime={{ format: 'HH:mm:ss' }} allowClear={false}
                  format="DD/MM/YYYY HH:mm:ss"
                  value={dayjs(schedule.startDate + 'T' + schedule.time)}
                  onChange={(value) => value && patchTrigger({
                    startDate: value.format('YYYY-MM-DD'), time: value.format('HH:mm:ss'), timeZone: VIETNAM_TIME_ZONE,
                  })} />
              </label>
              <div className="text-xs text-slate-600">
                  <div className="mb-2">{t('rps_repeat_label')}</div>
                  <div className="flex items-center gap-3">
                    <Switch aria-label={t('rps_repeat_label')} checked={schedule.frequency !== 'once'}
                      onChange={(checked) => patchTrigger({ frequency: checked ? 'daily' : 'once', interval: 1 })} />
                    <span>{t(schedule.frequency === 'once' ? 'rps_repeat_no' : 'rps_repeat_yes')}</span>
                  </div>
                </div>
                {schedule.frequency !== 'once' && <label className="text-xs text-slate-600">
                {t('rps_frequency_label')}
                <Select
                  className="w-full"
                  value={schedule.frequency}
                  onChange={(frequency: ReportScheduleFrequency) =>
                    patchTrigger({
                      frequency,
                      interval: 1,
                    })
                  }
                  options={[
                    { value: 'secondly', label: t('rps_frequency_seconds') },
                    { value: 'minutely', label: t('rps_frequency_minutes') },
                    { value: 'hourly', label: t('rps_frequency_hours') },
                    { value: 'daily', label: t('rps_frequency_days') },
                    { value: 'weekdays', label: t('rps_frequency_weekdays') },
                    { value: 'weekly', label: t('rps_frequency_weeks') },
                    { value: 'monthly', label: t('rps_frequency_months') },
                    { value: 'quarterly', label: t('rps_frequency_quarters') },
                    { value: 'yearly', label: t('rps_frequency_years') },
                  ]}
                />
              </label>}
              {schedule.frequency === 'weekdays' && <label className="text-xs text-slate-600">
                {t('rps_workdays_label')}
                <Select mode="multiple" className="w-full" value={schedule.weekdays ?? [1, 2, 3, 4, 5]}
                  onChange={(weekdays: number[]) => { if (weekdays.length) patchTrigger({ weekdays }); }}
                  options={[1, 2, 3, 4, 5, 6, 0].map((day) => ({ value: day, label: t('rps_wd_' + day) }))} />
              </label>}
              {schedule.frequency === 'weekly' && (
                <label className="text-xs text-slate-600">
                  {t('rps_weekday_label')}
                  <Select
                    className="w-full"
                    value={schedule.weekday ?? 1}
                    onChange={(weekday) =>
                      patchTrigger({
                        weekday,
                      })
                    }
                    options={[1, 2, 3, 4, 5, 6, 0].map((day) => ({ value: day, label: t(`rps_wd_${day}`) }))}
                  />
                </label>
              )}
              {(schedule.frequency === 'monthly' || schedule.frequency === 'quarterly' || schedule.frequency === 'yearly') && (
                <label className="text-xs text-slate-600">
                  {t('rps_month_day_label')}
                  <InputNumber
                    className="w-full"
                    min={1}
                    max={31}
                    value={schedule.monthDay ?? 1}
                    onChange={(monthDay) => {
                      const day = Math.max(1, Number(monthDay) || 1);
                      patchTrigger({
                        monthDay: day,
                      });
                    }}
                  />
                </label>
              )}
              {schedule.frequency === 'yearly' && (
                <label className="text-xs text-slate-600">
                  {t('rps_month_label')}
                  <Select
                    className="w-full"
                    value={schedule.month ?? 1}
                    onChange={(month) =>
                      patchTrigger({
                        month,
                      })
                    }
                    options={Array.from({ length: 12 }, (_, i) => ({
                      value: i + 1,
                      label: t('rps_month_option', { n: i + 1 }),
                    }))}
                  />
                </label>
              )}
              {(() => {
                const nextRun = getNextRunUtc(schedule);
                const [from, to] = resolveReportPeriodUtc(
                  schedule.reportPeriod,
                  nextRun,
                  schedule.reportFrom && schedule.reportTo ? [schedule.reportFrom, schedule.reportTo] : undefined,
              schedule.timeZone,
                );
                return (
                  <div className="sm:col-span-2 rounded-lg border border-indigo-100 bg-indigo-50 px-3 py-2 text-xs text-indigo-900">
                    <div className="font-semibold">
                      {t('rps_next_run')} {formatScheduleDate(nextRun, schedule.timeZone)}
                    </div>
                    <div className="mt-1">
                      {t('rps_report_period')} {from > to ? t('rps_no_data_month_start') : `${from} – ${to}`}
                    </div>
                  </div>
                );
              })()}
              <div className="sm:col-span-2 rounded-lg border border-blue-100 bg-blue-50 px-3 py-2 text-xs text-blue-800">
                {t('rps_schedule_hint', { date: schedule.startDate, time: schedule.time })}
              </div>
            </div>
          )}
          {selectedKind === 'filter' && (
            <div className="space-y-3">
              <label className="block text-xs text-slate-600">
                {t('rpt_report_kind')}
                <Select
                  className="w-full"
                  value={schedule.reportKind}
                  onChange={(reportKind) => {
                    const filters = {
                      maSites: schedule.filters.maSites || [],
                      ...(reportKind === 'receipt' ? { receiptReportType: 1 } : {}),
                      ...(reportKind === 'invoice' ? { invoiceReportType: 0 } : {}),
                      ...(reportKind === 'voucher' ? { codes: [] } : {}),
                    };
                    reportFilterForm.setFieldsValue({
                      maSites: filters.maSites,
                      receiptReportType: filters.receiptReportType,
                      invoiceReportType: filters.invoiceReportType,
                      maLH: [],
                      maVV: [],
                      maHH: [],
                      maBC: [],
                      codes: [],
                      thucThuMin: undefined,
                      thucThuMax: undefined,
                    });
                    onPatch({ reportKind, filters });
                  }}
                  options={[
                    { value: 'receipt', label: t('rpt_tab_receipt') },
                    { value: 'invoice', label: t('rpt_tab_invoice') },
                    { value: 'payment', label: t('rpt_tab_payment') },
                    { value: 'voucher', label: t('rpt_tab_voucher') },
                  ]}
                />
              </label>
              <ReportFilterBar
                form={reportFilterForm}
                activeTab={schedule.reportKind}
                tabAccess={ALL_REPORT_TABS}
                canExport={false}
                onFinish={() => undefined}
                onReset={() => {
                  reportFilterForm.resetFields();
                  reportFilterForm.setFieldsValue({
                    maSites: [],
                    receiptReportType: 1,
                    invoiceReportType: 0,
                    maLH: [],
                    maVV: [],
                    maHH: [],
                    maBC: [],
                    codes: [],
                    thucThuMin: undefined,
                    thucThuMax: undefined,
                  });
                  onPatch({ filters: { maSites: [], receiptReportType: 1, invoiceReportType: 0, codes: [] } });
                }}
                scheduleMode
                schedulePeriod={schedule.reportPeriod}
                scheduleRange={
                  schedule.reportFrom && schedule.reportTo ? [schedule.reportFrom, schedule.reportTo] : undefined
                }
                scheduleRunAt={getNextRunUtc(schedule)}
                scheduleTimeZone={schedule.timeZone}
                onSchedulePeriodChange={(reportPeriod, range) =>
                  onPatch({ reportPeriod, reportFrom: range?.[0] ?? null, reportTo: range?.[1] ?? null })
                }
                onValuesChange={handleReportFiltersChange}
              />
              <div className="text-xs text-slate-500">{t('rps_period_hint')}</div>
            </div>
          )}
          {selectedKind === 'email' && (
            <div className="space-y-1">
              <Select
                size="small"
                mode="tags"
                style={{ width: '100%' }}
                value={schedule.recipients}
                options={emailOptions.map((email) => ({ value: email, label: email }))}
                onChange={handleRecipientsChange}
                tokenSeparators={[',', ';', ' ']}
                placeholder={t('rpt_email_ph')}
              />
              {recipientError && <div className="text-xs text-red-600">{recipientError}</div>}
              <div className="text-xs text-slate-500">{t('rps_email_hint')}</div>
            </div>
          )}
        </div>
      ) : (
        <div className="text-xs text-slate-400">{t('rps_workflow_hint')}</div>
      )}
    </div>
  );
};
