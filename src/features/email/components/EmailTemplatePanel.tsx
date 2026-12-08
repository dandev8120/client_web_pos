import { SmartTable } from '@/components/tables/SmartTable';
import type { ModalProps } from 'antd';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Form, Input, Switch, Button, Space, Tooltip, Tag, Modal, Drawer, App } from 'antd';
import { EditOutlined, DeleteOutlined, EyeOutlined, PlusOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { emailService } from '@/services/emailService';
import {
  EmailTemplateDto,
  EmailTemplateRequestDto,
  EmailTemplateVariableDto,
  EmailPreviewResultDto,
} from '@/types/emailContracts';
import type { SmartTableColumn } from '@/components/tables/SmartTable';
import DataSectionSkeleton from '@/components/feedback/DataSectionSkeleton';
import { useDelayedLoading } from '@/hooks/useDelayedLoading';
import { message } from '@/components/feedback/toastMessage';
import { getFunctionTitleByCode } from '@/utils/accessControlSelectors';
import { SYSTEM_EMAIL_CREATE, SYSTEM_EMAIL_EDIT, SYSTEM_EMAIL_DELETE } from '@/constants/functionCodes';

interface Props {
  access: Record<string, boolean>;
}

const renderTemplateActions: ModalProps['footer'] = (_, { OkBtn, CancelBtn }) => (
  <Space>
    <CancelBtn />
    <OkBtn />
  </Space>
);

const EMPTY: EmailTemplateRequestDto = {
  usageCode: '',
  name: '',
  description: '',
  subject: '',
  htmlBody: '',
  textBody: '',
  enabled: true,
  variables: [],
};

export default function EmailTemplatePanel({ access }: Readonly<Props>) {
  const { t, i18n } = useTranslation();
  const { modal } = App.useApp();

  const [rows, setRows] = useState<EmailTemplateDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form] = Form.useForm<EmailTemplateRequestDto>();
  const [variables, setVariables] = useState<EmailTemplateVariableDto[]>([]);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

  const [previewOpen, setPreviewOpen] = useState(false);
  const [preview, setPreview] = useState<EmailPreviewResultDto | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewData, setPreviewData] = useState('{\n  "customer_name": "Nguyễn Văn A"\n}');

  const showSkeleton = useDelayedLoading(loading, 400);
  const can = useCallback((code: string) => access[code] === true, [access]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRows(await emailService.getTemplates());
    } catch (e: any) {
      message.error(e?.message || t('eml_load_template_failed'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const closeForm = () => {
    setFormOpen(false);
    setEditingId(null);
    form.resetFields();
    setVariables([]);
  };

  const openCreate = () => {
    setEditingId(null);
    form.setFieldsValue({ ...EMPTY });
    setVariables([]);
    setFormOpen(true);
  };

  const openEdit = useCallback(
    (record: EmailTemplateDto) => {
      setEditingId(record.id);
      form.setFieldsValue({
        usageCode: record.usageCode,
        name: record.name,
        description: record.description ?? '',
        subject: record.subject,
        htmlBody: record.htmlBody,
        textBody: record.textBody ?? '',
        enabled: record.enabled,
      });
      setVariables(record.variables.map((variable) => ({ ...variable, dataKey: variable.dataKey ?? variable.key })));
      setFormOpen(true);
    },
    [form],
  );

  const handleSave = async () => {
    // Thêm mới cần CREATE, sửa cần EDIT.
    const needCode = editingId ? SYSTEM_EMAIL_EDIT : SYSTEM_EMAIL_CREATE;
    if (!can(needCode)) {
      message.error(t('eml_no_permission'));
      return;
    }

    let values: EmailTemplateRequestDto;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }

    setSaving(true);
    try {
      await emailService.saveTemplate(editingId, { ...values, variables });
      message.success(editingId ? t('eml_template_updated') : t('eml_template_created'));
      closeForm();
      await load();
    } catch (e: any) {
      message.error(e?.message || t('eml_save_failed'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = useCallback(
    (record: EmailTemplateDto) => {
      modal.confirm({
        title: t('eml_template_delete_confirm'),
        content: t('eml_template_delete_desc', { name: record.name }),
        okText: getFunctionTitleByCode(SYSTEM_EMAIL_DELETE, t('eml_delete'), i18n.language),
        okButtonProps: { danger: true },
        cancelText: t('eml_cancel'),
        onOk: async () => {
          try {
            await emailService.deleteTemplate(record.id);
            message.success(t('eml_template_deleted'));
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
        const results = await Promise.allSettled(selected.map((row) => emailService.deleteTemplate(row.id)));
        const deleted = results.filter((result) => result.status === 'fulfilled').length;
        const failed = results.length - deleted;
        setSelectedRowKeys([]);
        if (deleted) message.success(t('eml_bulk_delete_success', { count: deleted }));
        if (failed) message.error(t('eml_bulk_delete_failed', { count: failed }));
        await load();
      },
    });
  };

  const handlePreview = useCallback(
    async (record: EmailTemplateDto) => {
      setPreviewOpen(true);
      setPreviewLoading(true);
      try {
        let data: Record<string, any> = {};
        try {
          data = JSON.parse(previewData);
        } catch {
          message.warning(t('eml_preview_data_invalid'));
        }
        setPreview(await emailService.preview({ templateId: record.id, data }));
      } catch (e: any) {
        message.error(e?.message || t('eml_preview_failed'));
      } finally {
        setPreviewLoading(false);
      }
    },
    [previewData, t],
  );

  const columns: SmartTableColumn<EmailTemplateDto>[] = useMemo(
    () => [
      {
        title: t('eml_col_template_name'),
        dataIndex: 'name',
        key: 'name',
        searchable: true,
        render: (value: string, record) => (
          <div>
            <div className="font-medium">{value}</div>
            <div className="text-xs text-gray-500 font-mono">{record.usageCode}</div>
          </div>
        ),
      },
      {
        title: t('eml_col_subject'),
        dataIndex: 'subject',
        key: 'subject',
        searchable: true,
        ellipsis: true,
      },
      {
        title: t('eml_col_status'),
        key: 'status',
        align: 'center',
        width: 90,
        render: (_, record) => (
          <Tag color={record.enabled ? 'green' : 'default'}>
            {record.enabled ? t('eml_enabled') : t('eml_disabled')}
          </Tag>
        ),
      },
      {
        title: t('eml_col_actions'),
        key: 'actions',
        align: 'center',
        width: 210,
        resizable: false,
        render: (_, record) => (
          <Space size={4}>
            <Tooltip title={t('eml_edit')}>
              <Button
                size="small"
                type="text"
                icon={<EditOutlined />}
                disabled={!can(SYSTEM_EMAIL_EDIT)}
                onClick={() => openEdit(record)}
              />
            </Tooltip>
            <Tooltip title={getFunctionTitleByCode(SYSTEM_EMAIL_EDIT, t('eml_preview'), i18n.language)}>
              <Button
                size="small"
                type="text"
                icon={<EyeOutlined />}
                disabled={!can(SYSTEM_EMAIL_EDIT)}
                onClick={() => handlePreview(record)}
              />
            </Tooltip>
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
    [t, can, i18n.language, openEdit, handlePreview, handleDelete],
  );

  const updateVariable = (index: number, field: keyof EmailTemplateVariableDto, val: any) => {
    setVariables((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], [field]: val };
      return next;
    });
  };

  const varColumns = [
    {
      title: t('eml_col_var_key'),
      dataIndex: 'key',
      width: 170,
      render: (v: string, _: any, index: number) => (
        <Input
          size="small"
          placeholder="customer_name"
          value={v}
          onChange={(e) => updateVariable(index, 'key', e.target.value)}
        />
      ),
    },
    {
      title: <Tooltip title={t('eml_var_data_key_hint')}>{t('eml_col_var_data_key')}</Tooltip>,
      dataIndex: 'dataKey',
      width: 170,
      render: (v: string | null | undefined, _: any, index: number) => (
        <Input
          size="small"
          placeholder="report_name"
          value={v ?? ''}
          onChange={(e) => updateVariable(index, 'dataKey', e.target.value)}
        />
      ),
    },
    {
      title: t('eml_col_var_label'),
      dataIndex: 'label',
      render: (v: string, _: any, index: number) => (
        <Input
          size="small"
          placeholder={t('eml_var_label_placeholder') || 'Tên biến'}
          value={v}
          onChange={(e) => updateVariable(index, 'label', e.target.value)}
        />
      ),
    },
    {
      title: t('eml_col_var_sample'),
      dataIndex: 'sample',
      width: 170,
      render: (v: string, _: any, index: number) => (
        <Input
          size="small"
          placeholder={t('eml_sample_person_name')}
          value={v || ''}
          onChange={(e) => updateVariable(index, 'sample', e.target.value)}
        />
      ),
    },
    {
      title: t('eml_col_required'),
      dataIndex: 'required',
      width: 90,
      align: 'center' as const,
      render: (v: boolean, _: any, index: number) => (
        <Switch size="small" checked={Boolean(v)} onChange={(val) => updateVariable(index, 'required', val)} />
      ),
    },
    {
      title: '',
      key: 'ops',
      width: 50,
      render: (_: any, __: any, index: number) => (
        <Button
          size="small"
          type="text"
          danger
          icon={<DeleteOutlined />}
          onClick={() => setVariables((prev) => prev.filter((_, i) => i !== index))}
        />
      ),
    },
  ];

  return (
    <>
      <Space>
        <Button type="primary" icon={<PlusOutlined />} disabled={!can(SYSTEM_EMAIL_CREATE)} onClick={openCreate}>
          {getFunctionTitleByCode(SYSTEM_EMAIL_CREATE, t('eml_add_template'), i18n.language)}
        </Button>
      </Space>
      {showSkeleton ? (
        <DataSectionSkeleton rows={4} />
      ) : (
        <SmartTable
          responsiveExpanded={false}
          allowBatchExport={false}
          dataSource={rows}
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
          pagination={false}
          scroll={{ x: 1000 }}
          locale={{ emptyText: t('eml_no_template') }}
        />
      )}

      {/* ── Form soạn / sửa mẫu ── */}
      <Modal
        open={formOpen}
        width={980}
        onCancel={closeForm}
        onOk={handleSave}
        confirmLoading={saving}
        title={
          editingId
            ? getFunctionTitleByCode(SYSTEM_EMAIL_EDIT, t('eml_edit_template'), i18n.language)
            : getFunctionTitleByCode(SYSTEM_EMAIL_CREATE, t('eml_add_template'), i18n.language)
        }
        okText={getFunctionTitleByCode(SYSTEM_EMAIL_EDIT, t('eml_save'), i18n.language)}
        cancelText={t('eml_cancel')}
        footer={renderTemplateActions}
      >
        <Form form={form} layout="vertical" className="pt-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Form.Item
              name="usageCode"
              label={t('eml_col_usage_code')}
              rules={[
                { required: true, message: t('eml_required') },
                { pattern: /^[A-Z0-9_]+$/, message: t('eml_usage_code_rule') },
              ]}
            >
              <Input placeholder="ORDER_CONFIRM" />
            </Form.Item>
            <Form.Item
              name="name"
              label={t('eml_col_template_name')}
              rules={[{ required: true, message: t('eml_required') }]}
            >
              <Input />
            </Form.Item>
            <Form.Item name="enabled" label={t('eml_enabled')} valuePropName="checked">
              <Switch />
            </Form.Item>
          </div>

          <Form.Item
            name="subject"
            label={t('eml_col_subject')}
            rules={[{ required: true, message: t('eml_required') }]}
          >
            <Input placeholder={t('eml_subject_placeholder')} />
          </Form.Item>

          <Form.Item name="htmlBody" label={t('eml_col_body')} rules={[{ required: true, message: t('eml_required') }]}>
            <Input.TextArea rows={10} className="font-mono text-xs" placeholder={t('eml_body_placeholder')} />
          </Form.Item>

          <Form.Item name="textBody" label={t('eml_col_text_body')} extra={t('eml_text_body_hint')}>
            <Input.TextArea rows={3} className="font-mono text-xs" />
          </Form.Item>

          <div className="rounded-lg border border-slate-100 p-3 mb-3">
            <div className="flex items-center justify-between mb-2">
              <span className="font-medium text-sm">{t('eml_variables')}</span>
              <Button
                size="small"
                icon={<PlusOutlined />}
                onClick={() =>
                  setVariables((prev) => [
                    ...prev,
                    {
                      key: '',
                      dataKey: '',
                      label: '',
                      sample: '',
                      required: false,
                      group: '',
                      sortOrder: prev.length + 1,
                    },
                  ])
                }
              >
                {t('eml_add_variable')}
              </Button>
            </div>
            <SmartTable
              responsiveExpanded={false}
              allowBatchExport={false}
              size="small"
              rowKey={(_, index) => String(index)}
              dataSource={variables.map((item, index) => ({ ...item, key: String(index) }))}
              columns={varColumns as any}
              pagination={false}
              locale={{ emptyText: t('eml_no_variable') }}
            />
          </div>
        </Form>
      </Modal>

      {/* ── Xem trước ── */}
      <Drawer
        open={previewOpen}
        size="large"
        onClose={() => setPreviewOpen(false)}
        title={getFunctionTitleByCode(SYSTEM_EMAIL_EDIT, t('eml_preview'), i18n.language)}
      >
        <Space orientation="vertical" className="w-full" size={12}>
          <div>
            <div className="text-xs text-gray-500 mb-1">{t('eml_preview_data')}</div>
            <Input.TextArea
              rows={5}
              value={previewData}
              onChange={(e) => setPreviewData(e.target.value)}
              className="font-mono text-xs"
            />
          </div>

          {preview && preview.errors?.length > 0 && (
            <div className="rounded border border-red-200 bg-red-50 p-2 text-xs text-red-700">
              {preview.errors.join(' | ')}
            </div>
          )}

          <div>
            <div className="text-xs text-gray-500 mb-1">{t('eml_preview_subject')}</div>
            <div className="rounded border border-slate-200 px-3 py-2 text-sm font-medium">
              {preview?.renderedSubject || '-'}
            </div>
          </div>

          <div>
            <div className="text-xs text-gray-500 mb-1">{t('eml_preview_body')}</div>
            {previewLoading ? (
              <DataSectionSkeleton rows={4} />
            ) : (
              <iframe
                title={t('eml_preview')}
                className="w-full rounded border border-slate-200 bg-white"
                style={{ height: 420 }}
                sandbox=""
                srcDoc={preview?.renderedBody || ''}
              />
            )}
          </div>

          {preview && preview.placeholders?.length > 0 && (
            <div>
              <div className="text-xs text-gray-500 mb-1">{t('eml_placeholders_found')}</div>
              <Space size={4} wrap>
                {preview.placeholders.map((p) => (
                  <Tag key={p} className="font-mono">
                    {'{{'}
                    {p}
                    {'}}'}
                  </Tag>
                ))}
              </Space>
            </div>
          )}
        </Space>
      </Drawer>
    </>
  );
}
