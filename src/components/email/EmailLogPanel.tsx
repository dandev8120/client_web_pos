import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Space, Tag, Select, Input, Drawer, Descriptions, App, Empty } from 'antd';
import { ReloadOutlined, DeleteOutlined, EyeOutlined, DownloadOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { emailService } from '../../services/emailService';
import { EmailMessageDto, EmailMessageDetailDto } from '../../dtos/EmailDto';
import { SmartTable, SmartTableColumn } from '../SmartTable';
import DataSectionSkeleton from '../DataSectionSkeleton';
import { useDelayedLoading } from '../../hooks/useDelayedLoading';
import { message } from '../../services/toastMessage';
import { getFunctionTitleByCode } from '../../utils/accessControlPresets';
import {
  SYSTEM_EMAIL_EDIT,
  SYSTEM_EMAIL_DELETE,
} from '../../constants/accessControl';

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
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<string | undefined>();
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [total, setTotal] = useState(0);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

  const [detail, setDetail] = useState<EmailMessageDetailDto | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const detailRequestId = useRef(0);

  const showSkeleton = useDelayedLoading(loading, 400);
  const can = (code: string) => access[code] === true;
  const statusLabel = (value: string) => {
    const key = `eml_status_${value.toLowerCase()}`;
    const translated = t(key);
    return translated === key ? value : translated;
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, any> = { pageIndex: page, pageSize };
      if (status) params.status = status;
      if (keyword.trim()) params.keyword = keyword.trim();

      const list = await emailService.searchMessages(params);
      setRows(list);
      // Phân trang server-side: tổng lấy theo page đầu, ước lượng khi có bản ghi.
      setTotal(page === 1 && list.length < pageSize ? list.length : list.length + (page - 1) * pageSize);
    } catch (e: any) {
      message.error(e?.message || t('eml_load_log_failed'));
    } finally {
      setLoading(false);
    }
  }, [t, page, pageSize, status, keyword]);

  useEffect(() => {
    void load();
  }, [load]);




  const handleRetry = (record: EmailMessageDto) => {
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
  };

  const handleDelete = (record: EmailMessageDto) => {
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
  };

  const handleDeleteSelected = () => {
    const selected = rows.filter(row => selectedRowKeys.includes(row.id));
    if (!selected.length) return;
    modal.confirm({
      title: t('eml_delete_selected_confirm'),
      content: t('eml_delete_selected_desc', { count: selected.length }),
      okText: getFunctionTitleByCode(SYSTEM_EMAIL_DELETE, t('eml_delete'), i18n.language),
      okButtonProps: { danger: true },
      cancelText: t('eml_cancel'),
      onOk: async () => {
        const results = await Promise.allSettled(selected.map(row => emailService.deleteMessage(row.id)));
        const deleted = results.filter(result => result.status === 'fulfilled').length;
        const failed = results.length - deleted;
        setSelectedRowKeys([]);
        if (deleted) message.success(t('eml_bulk_delete_success', { count: deleted }));
        if (failed) message.error(t('eml_bulk_delete_failed', { count: failed }));
        await load();
      },
    });
  };

  const handleView = async (record: EmailMessageDto) => {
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
  };

  const handleDownloadAttachment = async (index: number) => {
    if (!detail) return;
    try {
      const file = await emailService.getMessageAttachment(detail.message.id, index);
      const binary = atob(file.contentBase64);
      const bytes = Uint8Array.from(binary, char => (char.codePointAt(0) ?? 0));
      const url = URL.createObjectURL(new Blob([bytes], { type: file.mimeType }));
      const link = document.createElement('a');
      link.href = url;
      link.download = file.fileName;
      link.click();
      URL.revokeObjectURL(url);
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
        render: (_, record) => (
          <span className="text-xs">{record.toRecipients.join(', ') || '-'}</span>
        ),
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
    [t, can],
  );

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <Select
          allowClear
          style={{ width: 160 }}
          placeholder={t('eml_filter_status')}
          value={status}
          onChange={(v) => { setStatus(v); setPage(1); }}
          options={[
            { value: 'PENDING', label: statusLabel('PENDING') },
            { value: 'SENDING', label: statusLabel('SENDING') },
            { value: 'SENT', label: statusLabel('SENT') },
            { value: 'FAILED', label: statusLabel('FAILED') },
          ]}
        />
        <Input.Search
          allowClear
          style={{ width: 240 }}
          placeholder={t('eml_search_placeholder')}
          onSearch={(v) => { setKeyword(v); setPage(1); }}
        />
      </div>

      {showSkeleton ? (
        <DataSectionSkeleton rows={5} />
      ) : (
        <SmartTable
          dataSource={rows}
          columns={columns}
          rowKey="id"
          rowSelection={can(SYSTEM_EMAIL_DELETE) ? { selectedRowKeys, onChange: setSelectedRowKeys, preserveSelectedRowKeys: false } : undefined}
          selectedRowKeys={selectedRowKeys}
          onBatchDelete={handleDeleteSelected}
          size="small"
          scroll={{ x: 1100 }}
          pagination={{
            current: page,
            pageSize,
            total: Math.max(total, rows.length),
            showSizeChanger: true,
            pageSizeOptions: ['20', '50', '100'],
            showTotal: (count) => t('eml_total_records', { count }),
            onChange: (p, ps) => { setPage(p); setPageSize(ps); },
          }}
          locale={{ emptyText: t('eml_no_log') }}
        />
      )}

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
        {detailLoading ? (
          <DataSectionSkeleton rows={6} />
        ) : !detail ? (
          <Empty />
        ) : (
          <Space orientation="vertical" className="w-full" size={12}>
            <Descriptions size="small" column={2} bordered>
              <Descriptions.Item label={t('eml_col_usage_code')} span={2}>
                <span className="font-mono">{detail.message.usageCode}</span>
              </Descriptions.Item>
              <Descriptions.Item label={t('eml_col_status')}>
                <Tag color={STATUS_COLOR[detail.message.status] ?? 'default'}>
                  {statusLabel(detail.message.status)}
                </Tag>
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
              style={{ height: 420 }}
              sandbox=""
              srcDoc={detail.renderedBody}
            />

            {detail.attachments.length > 0 && (
              <div>
                <div className="text-xs text-gray-500 mb-1">{t('eml_col_attachments')}</div>
                <Space size={4} wrap>
                  {detail.attachments.map((a, i) => (
                    <Button key={i} size="small" type="link" icon={<DownloadOutlined />} onClick={() => handleDownloadAttachment(i)}>
                      {a.fileName} ({(a.sizeBytes / 1024).toFixed(1)} KB)
                    </Button>
                  ))}
                </Space>
              </div>
            )}
          </Space>
        )}
      </Drawer>
    </>
  );
}
