import { CopyButton } from '../CopyButton';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Col, DatePicker, Form, Input, Row, Space, Tag, Typography } from 'antd';
import { DownloadOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import dayjs, { type Dayjs } from 'dayjs';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { auditEndpoints } from '../../api/endpoints';
import type { ApplicationLogEntryDto } from '../../dtos/AuditLogDto';
import { SmartTable, type SmartTableColumn } from '../SmartTable';
import { message } from '../../services/toastMessage';

interface LogFilters { eventName?: string; keyword?: string; range: [Dayjs, Dayjs] }

function renderDetails(row: ApplicationLogEntryDto) {
  return <Typography.Paragraph style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{row.message}<CopyButton value={row.message} /></Typography.Paragraph>;
}

export function ApplicationLogPanel({ active, canExport }: Readonly<{ active: boolean; canExport: boolean }>) {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [form] = Form.useForm<LogFilters>();
  const [rows, setRows] = useState<ApplicationLogEntryDto[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [revision, setRevision] = useState(0);
  const generation = useRef(0);
  const defaultRange = useMemo<[Dayjs, Dayjs]>(() => [dayjs().subtract(1, 'day'), dayjs()], []);
  const search = searchParams.toString();
  const query = useMemo(() => {
    const params = new URLSearchParams(search);
    return {
      eventName: params.get('eventName') || undefined,
      keyword: params.get('keyword') || undefined,
      fromUtc: params.get('fromUtc') || defaultRange[0].toISOString(),
      toUtc: params.get('toUtc') || defaultRange[1].toISOString(),
      pageIndex: Math.max(1, Number(params.get('page')) || 1),
      pageSize: Math.min(200, Math.max(1, Number(params.get('pageSize')) || 50)),
    };
  }, [search, defaultRange]);

  useEffect(() => {
    form.setFieldsValue({ eventName: query.eventName, keyword: query.keyword, range: [dayjs(query.fromUtc), dayjs(query.toUtc)] });
  }, [query, form]);

  useEffect(() => {
    if (!active) return;
    const current = ++generation.current;
    setLoading(true);
    void auditEndpoints.getApplicationLogs(query).then(result => {
      if (current !== generation.current) return;
      if (!result.success) throw new Error(result.message || t('application_logs_load_failed'));
      setRows(result.data);
      setTotal(result.pagination?.totalItems ?? result.data.length);
    }).catch(error => {
      if (current === generation.current) { setRows([]); setTotal(0); }
      if (current === generation.current) message.error(error instanceof Error ? error.message : t('application_logs_load_failed'));
    }).finally(() => { if (current === generation.current) setLoading(false); });
    return () => { generation.current++; };
  }, [active, query, revision, t]);

  const searchLogs = (values: LogFilters) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries({ eventName: values.eventName?.trim(), keyword: values.keyword?.trim(),
      fromUtc: values.range[0].toISOString(), toUtc: values.range[1].toISOString() })) {
      if (value) next.set(key, value); else next.delete(key);
    }
    next.set('page', '1');
    setSearchParams(next, { replace: true });
    setRevision(value => value + 1);
  };

  const exportText = async () => {
    if (!canExport || exporting) return;
    setExporting(true);
    try {
      const result = await auditEndpoints.exportTextLogs(query);
      if (!result.success || !(result.data instanceof Blob)) throw new Error(result.message || t('application_logs_load_failed'));
      if (result.data.type.includes('json')) throw new Error(t('application_logs_load_failed'));
      const url = URL.createObjectURL(result.data);
      try {
        const anchor = document.createElement('a');
        anchor.href = url; anchor.download = 'posv2-logs.txt'; anchor.click();
      } finally { window.setTimeout(() => URL.revokeObjectURL(url), 1000); }
    } catch (error) { message.error(error instanceof Error ? error.message : t('application_logs_load_failed')); }
    finally { setExporting(false); }
  };

  const columns = useMemo<SmartTableColumn<ApplicationLogEntryDto>[]>(() => [
    { key: 'timestamp', dataIndex: 'timestamp', title: t('application_logs_time'), width: 200, render: value => dayjs(value).format('DD/MM/YYYY HH:mm:ss') },
    { key: 'eventName', dataIndex: 'eventName', title: t('audit_event_name'), width: 330, searchable: true },
    { key: 'level', dataIndex: 'level', title: t('application_logs_level'), width: 90, render: value => <Tag>{value}</Tag> },
    { key: 'message', dataIndex: 'message', title: t('application_logs_message'), width: 660, render: value => <Typography.Paragraph ellipsis={{ rows: 2 }} style={{ margin: 0 }}>{value}</Typography.Paragraph> },
  ], [t]);
  const paginationChange = useCallback((page: number, size: number) => {
    const next = new URLSearchParams(search);
    next.set('page', String(page)); next.set('pageSize', String(size));
    setSearchParams(next, { replace: true });
  }, [search, setSearchParams]);

  return <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
    <Form form={form} layout="vertical" onFinish={searchLogs}>
      <Row gutter={16}>
        <Col xs={24} lg={8}><Form.Item name="eventName" label={t('audit_event_name')}><Input allowClear /></Form.Item></Col>
        <Col xs={24} lg={8}><Form.Item name="keyword" label={t('application_logs_message')}><Input allowClear /></Form.Item></Col>
        <Col xs={24} lg={8}><Form.Item name="range" label={t('application_logs_time')} rules={[{ required: true }]}><DatePicker.RangePicker showTime style={{ width: '100%' }} /></Form.Item></Col>
      </Row>
      <Space wrap>
        <Button type="primary" htmlType="submit" icon={<SearchOutlined />}>{t('search')}</Button>
        <Button icon={<ReloadOutlined />} onClick={() => setRevision(value => value + 1)} loading={loading}>{t('refresh')}</Button>
        {canExport && <Button icon={<DownloadOutlined />} onClick={() => void exportText()} loading={exporting}>{t('application_logs_export_text')}</Button>}
      </Space>
    </Form>
    <SmartTable<ApplicationLogEntryDto> rowKey="id" columns={columns} dataSource={rows} loading={loading}
      allowBatchExport={false} scroll={{ x: 1280 }} expandable={{ expandedRowRender: renderDetails }}
      pagination={{ current: query.pageIndex, pageSize: query.pageSize, total, showSizeChanger: true, onChange: paginationChange }} />
  </Space>;
}
