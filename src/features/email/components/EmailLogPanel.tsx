import { downloadBlob, base64ToBlob } from '@/utils/fileDownload';
import { keyedEntries } from '@/utils/text';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Space, Tag, Select, Input, Drawer, Descriptions, App, Empty, Form, DatePicker, Row, Col } from 'antd';
import { useSearchParams } from 'react-router-dom';
import dayjs from 'dayjs';
import { CollapsibleSection } from '@/components/common/CollapsibleSection';
import { TablePaginationSummary } from '@/components/tables/TablePageSizeControl';
import { ReloadOutlined, DeleteOutlined, EyeOutlined, DownloadOutlined, SearchOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { emailService } from '@/services/emailService';
import { EmailMessageDto, EmailMessageDetailDto } from '@/types/emailContracts';
import { SmartTable, SmartTableColumn } from '@/components/tables/SmartTable';
import DataSectionSkeleton from '@/components/feedback/DataSectionSkeleton';
import { message } from '@/components/feedback/toastMessage';
import { getFunctionTitleByCode } from '@/utils/accessControlSelectors';
import { SYSTEM_EMAIL_EDIT, SYSTEM_EMAIL_DELETE } from '@/constants/functionCodes';

interface Props {
  access: Record<string, boolean>;
}

const STATUS_COLOR: Record<string, string> = {
  PENDING: 'gold',
  SENDING: 'blue',
  SENT: 'green',
  FAILED: 'red',
};

/** Tab "Lịch sử gửi" — mỗi bản ghi là 1 lần gửi đã render đầy đủ. */
export function EmailLogPanel({ access }: Readonly<Props>) {
  const { t, i18n } = useTranslation();
  const { modal } = App.useApp();

  const [rows, setRows] = useState<EmailMessageDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const [form] = Form.useForm();
  const [searchOpen, setSearchOpen] = useState(true);
  const [listOpen, setListOpen] = useState(true);
  const [refreshTick, setRefreshTick] = useState(0);
  const listRequestId = useRef(0);
  const status = searchParams.get('status') || undefined;
  const keyword = searchParams.get('keyword') || '';
  const fromDate = searchParams.get('fromDate') || undefined;
  const toDate = searchParams.get('toDate') || undefined;
  const page = Math.max(1, Number.parseInt(searchParams.get('page') || '1', 10) || 1);
  const pageSize = Math.min(200, Math.max(1, Number.parseInt(searchParams.get('pageSize') || '20', 10) || 20));
  const updateQuery = useCallback(
    (values: Record<string, string | undefined>) =>
      setSearchParams((previous) => {
        const next = new URLSearchParams(previous);
        next.set('tab', '3');
        for (const [key, value] of Object.entries(values)) {
          if (value) next.set(key, value);
          else next.delete(key);
        }
        return next;
      }),
    [setSearchParams],
  );
  const changePage = useCallback(
    (nextPage: number, size: number) => updateQuery({ page: String(nextPage), pageSize: String(Math.min(200, size)) }),
    [updateQuery],
  );
  useEffect(() => {
    form.setFieldsValue({ status, keyword, dates: fromDate && toDate ? [dayjs(fromDate), dayjs(toDate)] : undefined });
  }, [form, status, keyword, fromDate, toDate]);
  const [total, setTotal] = useState(0);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

  const [detail, setDetail] = useState<EmailMessageDetailDto | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const detailRequestId = useRef(0);

  const can = useCallback((code: string) => access[code] === true, [access]);
  const statusLabel = useCallback(
    (value: string) => {
      const key = `eml_status_${value.toLowerCase()}`;
      const translated = t(key);
      return translated === key ? value : translated;
    },
    [t],
  );

  const load = useCallback(async () => {
    const requestId = ++listRequestId.current;
    setLoading(true);
    setSelectedRowKeys([]);
    try {
      const params: Record<string, any> = { pageIndex: page, pageSize, fromDate, toDate };
      if (status) params.status = status;
      if (keyword.trim()) params.keyword = keyword.trim();

      const list = await emailService.searchMessages(params);
      if (requestId !== listRequestId.current) return;
      setRows(list.items);
      setTotal(list.total);
    } catch (e: any) {
      if (requestId === listRequestId.current) message.error(e?.message || t('eml_load_log_failed'));
    } finally {
      if (requestId === listRequestId.current) setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refreshTick: cache-buster để effect tải lại danh sách
  }, [t, page, pageSize, status, keyword, fromDate, toDate, refreshTick]);

  useEffect(() => {
    void load();
    return () => {
      // eslint-disable-next-line react-hooks/exhaustive-deps -- cleanup co chu dich: vo hieu hoa request dang bay
      listRequestId.current++;
    };
  }, [load]);

  const handleRetry = useCallback(
    (record: EmailMessageDto) => {
      modal.confirm({
        title: t('eml_retry_confirm'),
        content: t('eml_retry_desc', { subject: record.renderedSubject }),
        okText: getFunctionTitleByCode(SYSTEM_EMAIL_EDIT, t('eml_retry'), i18n.language),
        cancelText: t('eml_cancel'),
        onOk: async () => {
          try {
            await emailService.retryMessage(record.id);
            message.success(t('eml_retried'));
            await load();
          } catch (e: any) {
            message.error(e?.message || t('eml_retry_failed'));
          }
        },
      });
    },
    [i18n.language, load, modal, t],
  );

  const handleDelete = useCallback(
    (record: EmailMessageDto) => {
      modal.confirm({
        title: t('eml_delete_log_confirm'),
        okText: getFunctionTitleByCode(SYSTEM_EMAIL_DELETE, t('eml_delete'), i18n.language),
        okButtonProps: { danger: true },
        cancelText: t('eml_cancel'),
        onOk: async () => {
          try {
            await emailService.deleteMessage(record.id);
            message.success(t('eml_log_deleted'));
            await load();
          } catch (e: any) {
            message.error(e?.message || t('eml_delete_failed'));
          }
        },
      });
    },
    [i18n.language, load, modal, t],
  );

  const handleDeleteSelected = () => {
    const selected = rows.filter((row) => selectedRowKeys.includes(row.id));
    if (!selected.length) return;
    modal.confirm({
      title: t('eml_delete_selected_confirm'),
      content: t('eml_delete_selected_desc', { count: selected.length }),
      okText: getFunctionTitleByCode(SYSTEM_EMAIL_DELETE, t('eml_delete'), i18n.language),
      okButtonProps: { danger: true },
      cancelText: t('eml_cancel'),
      onOk: async () => {
        const results = await Promise.allSettled(selected.map((row) => emailService.deleteMessage(row.id)));
        const deleted = results.filter((result) => result.status === 'fulfilled').length;
        const failed = results.length - deleted;
        setSelectedRowKeys([]);
        if (deleted) message.success(t('eml_bulk_delete_success', { count: deleted }));
        if (failed) message.error(t('eml_bulk_delete_failed', { count: failed }));
        await load();
      },
    });
  };

  const handleView = useCallback(
    async (record: EmailMessageDto) => {
      const requestId = ++detailRequestId.current;
      setDetailOpen(true);
      setDetailLoading(true);
      setDetail(null);
      try {
        const result = await emailService.getMessage(record.id);
        if (detailRequestId.current === requestId) setDetail(result);
      } catch (e: any) {
        if (detailRequestId.current === requestId) message.error(e?.message || t('eml_load_detail_failed'));
      } finally {
        if (detailRequestId.current === requestId) setDetailLoading(false);
      }
    },
    [t],
  );

  const handleDownloadAttachment = async (index: number) => {
    if (!detail) return;
    try {
      const file = await emailService.getMessageAttachment(detail.message.id, index);
      downloadBlob(base64ToBlob(file.contentBase64, file.mimeType), file.fileName);
    } catch (e: any) {
      message.error(e?.message || t('eml_attachment_download_failed'));
    }
  };

  const columns: SmartTableColumn<EmailMessageDto>[] = useMemo(
    () => [
      {
        title: t('eml_col_created_at'),
        dataIndex: 'createdAt',
        key: 'createdAt',
        searchable: true,
        width: 170,
        render: (v: string) => (v ? new Date(v).toLocaleString() : '-'),
      },
      {
        title: t('eml_col_usage_code'),
        dataIndex: 'usageCode',
        key: 'usageCode',
        searchable: true,
        width: 160,
        render: (v: string) => <div className="font-mono text-xs">{v}</div>,
      },
      {
        title: t('eml_col_recipient'),
        key: 'to',
        searchable: true,
        render: (_, record) => <span className="text-xs">{record.toRecipients.join(', ') || '-'}</span>,
      },
      {
        title: t('eml_col_subject'),
        dataIndex: 'renderedSubject',
        key: 'subject',
        searchable: true,
        ellipsis: true,
      },
      {
        title: t('eml_col_status'),
        dataIndex: 'status',
        key: 'status',
        align: 'center',
        width: 110,
        render: (v: string, r) => (
          <Space orientation="vertical" size={0} className="items-center">
            <Tag color={STATUS_COLOR[v] ?? 'default'}>{statusLabel(v)}</Tag>
            {r.attempts > 1 && <span className="text-xs text-gray-500">×{r.attempts}</span>}
          </Space>
        ),
      },
      {
        title: t('eml_col_actions'),
        key: 'actions',
        align: 'center',
        width: 130,
        resizable: false,
        render: (_, record) => (
          <Space size={4}>
            <Button size="small" type="text" icon={<EyeOutlined />} onClick={() => handleView(record)} />
            {record.status === 'FAILED' && (
              <Button
                size="small"
                type="text"
                icon={<ReloadOutlined />}
                disabled={!can(SYSTEM_EMAIL_EDIT)}
                onClick={() => handleRetry(record)}
              />
            )}
            <Button
              size="small"
              type="text"
              danger
              icon={<DeleteOutlined />}
              disabled={!can(SYSTEM_EMAIL_DELETE)}
              onClick={() => handleDelete(record)}
            />
          </Space>
        ),
      },
    ],
    [t, statusLabel, can, handleView, handleRetry, handleDelete],
  );

  const renderEmailDetail = () => {
    if (detailLoading) {
      return <DataSectionSkeleton rows={6} />;
    }
    if (!detail) {
      return <Empty />;
    }
    return (
      <Space orientation="vertical" className="w-full" size={12}>
        <Descriptions size="small" column={2} bordered>
          <Descriptions.Item label={t('eml_col_usage_code')} span={2}>
            <span className="font-mono">{detail.message.usageCode}</span>
          </Descriptions.Item>
          <Descriptions.Item label={t('eml_col_status')}>
            <Tag color={STATUS_COLOR[detail.message.status] ?? 'default'}>{statusLabel(detail.message.status)}</Tag>
          </Descriptions.Item>
          <Descriptions.Item label={t('eml_col_created_at')}>
            {new Date(detail.message.createdAt).toLocaleString()}
          </Descriptions.Item>
          <Descriptions.Item label={t('eml_col_recipient')} span={2}>
            {detail.message.toRecipients.join(', ')}
          </Descriptions.Item>
          <Descriptions.Item label={t('eml_col_subject')} span={2}>
            {detail.message.renderedSubject}
          </Descriptions.Item>
          {detail.message.lastError && (
            <Descriptions.Item label={t('eml_col_last_error')} span={2}>
              <span className="text-red-600 text-xs">{detail.message.lastError}</span>
            </Descriptions.Item>
          )}
        </Descriptions>

        <iframe
          title={t('eml_col_body')}
          className="w-full rounded border border-slate-200 bg-white"
          style={{
            height: 420,
          }}
          sandbox=""
          srcDoc={detail.renderedBody}
        />

        {detail.attachments.length > 0 && (
          <div>
            <div className="text-xs text-gray-500 mb-1">{t('eml_col_attachments')}</div>
            <Space size={4} wrap>
              {keyedEntries(detail.attachments, (attachment) => `${attachment.fileName}|${attachment.sizeBytes}`).map(
                ({ item: a, key }, i) => (
                  <Button
                    key={key}
                    size="small"
                    type="link"
                    icon={<DownloadOutlined />}
                    onClick={() => handleDownloadAttachment(i)}
                  >
                    {a.fileName} ({(a.sizeBytes / 1024).toFixed(1)} KB)
                  </Button>
                ),
              )}
            </Space>
          </div>
        )}
      </Space>
    );
  };
  const applyPageSize = useCallback((size: number) => changePage(1, size), [changePage]);
  const renderPageTotal = useCallback(
    (count: number, range: [number, number]) => (
      <TablePaginationSummary
        total={count}
        range={range}
        pageSize={pageSize}
        unitLabel={t('eml_tab_log')}
        onApply={applyPageSize}
      />
    ),
    [pageSize, t, applyPageSize],
  );

  return (
    <>
      <CollapsibleSection
        title={t('eml_search_title')}
        icon={<SearchOutlined />}
        isOpen={searchOpen}
        onToggle={() => setSearchOpen((open) => !open)}
        keepMounted
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={(values) => {
            updateQuery({
              page: '1',
              pageSize: String(pageSize),
              status: values.status,
              keyword: values.keyword?.trim(),
              fromDate: values.dates?.[0]?.startOf('day').toISOString(),
              toDate: values.dates?.[1]?.endOf('day').toISOString(),
            });
            setRefreshTick((value) => value + 1);
          }}
        >
          <Row gutter={16}>
            <Col xs={24} md={6}>
              <Form.Item name="status" label={t('eml_filter_status')}>
                <Select
                  allowClear
                  options={[
                    { value: 'PENDING', label: statusLabel('PENDING') },
                    { value: 'SENDING', label: statusLabel('SENDING') },
                    { value: 'SENT', label: statusLabel('SENT') },
                    { value: 'FAILED', label: statusLabel('FAILED') },
                  ]}
                />
              </Form.Item>
            </Col>
            <Col xs={24} md={10}>
              <Form.Item name="keyword" label={t('search')}>
                <Input allowClear placeholder={t('eml_search_placeholder')} />
              </Form.Item>
            </Col>
            <Col xs={24} md={8}>
              <Form.Item name="dates" label={t('date_range')}>
                <DatePicker.RangePicker format="DD/MM/YYYY" style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>
          <Space>
            <Button
              onClick={() => {
                form.resetFields();
                updateQuery({
                  page: '1',
                  status: undefined,
                  keyword: undefined,
                  fromDate: undefined,
                  toDate: undefined,
                });
                setRefreshTick((value) => value + 1);
              }}
            >
              {t('reset')}
            </Button>
            <Button type="primary" htmlType="submit" icon={<SearchOutlined />} loading={loading}>
              {t('search')}
            </Button>
          </Space>
        </Form>
      </CollapsibleSection>
      <CollapsibleSection
        title={t('eml_tab_log')}
        icon={<EyeOutlined />}
        isOpen={listOpen}
        onToggle={() => setListOpen((open) => !open)}
        keepMounted
        extra={
          <Button icon={<ReloadOutlined />} loading={loading} onClick={() => void load()}>
            {t('refresh')}
          </Button>
        }
      >
        <SmartTable
          dataSource={rows}
          loading={loading}
          columns={columns}
          rowKey="id"
          rowSelection={
            can(SYSTEM_EMAIL_DELETE)
              ? { selectedRowKeys, onChange: setSelectedRowKeys, preserveSelectedRowKeys: false }
              : undefined
          }
          selectedRowKeys={selectedRowKeys}
          onBatchDelete={handleDeleteSelected}
          size="small"
          scroll={{ x: 1100 }}
          pagination={{
            current: page,
            pageSize,
            total,
            showSizeChanger: true,
            pageSizeOptions: ['10', '20', '50', '100', '200'],
            showQuickJumper: true,
            showTotal: renderPageTotal,
            onChange: changePage,
          }}
          locale={{ emptyText: t('eml_no_log') }}
        />
      </CollapsibleSection>

      <Drawer
        open={detailOpen}
        size="large"
        onClose={() => {
          detailRequestId.current += 1;
          setDetailOpen(false);
          setDetailLoading(false);
          setDetail(null);
        }}
        title={t('eml_email_detail')}
      >
        {renderEmailDetail()}
      </Drawer>
    </>
  );
}
