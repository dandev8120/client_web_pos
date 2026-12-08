import { isEmailAddress } from '@/utils/text';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Form, Input, InputNumber, Select, Button, Space, Tooltip, Modal, App } from 'antd';
import { EditOutlined, DeleteOutlined, SendOutlined, PlusOutlined, MailOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { emailService } from '@/services/emailService';
import { EmailServerDto, EmailServerRequestDto } from '@/types/emailContracts';
import { SmartTable, SmartTableColumn } from '@/components/tables/SmartTable';
import DataSectionSkeleton from '@/components/feedback/DataSectionSkeleton';
import { useDelayedLoading } from '@/hooks/useDelayedLoading';
import { message } from '@/components/feedback/toastMessage';
import { getFunctionTitleByCode } from '@/utils/accessControlSelectors';
import {
  SYSTEM_EMAIL_CREATE,
  SYSTEM_EMAIL_EDIT,
  SYSTEM_EMAIL_DELETE,
  SYSTEM_EMAIL_SEND_TEST,
} from '@/constants/functionCodes';

interface Props {
  /** Danh sách mã quyền user hiện tại — trang cha truyền xuống để ẩn nút. */
  access: Record<string, boolean>;
}

/**
 * Chỉ 5 trường như yêu cầu: Server, Port, Email, Password, Name.
 * Các tuỳ chọn kỹ thuật (SSL/TLS, timeout, retry, thứ tự, bật/tắt) do BE tự
 * đặt giá trị mặc định hợp lý — không bắt người dùng chọn.
 * Địa chỉ Email kiêm luôn tài khoản đăng nhập SMTP nếu không có tài khoản riêng.
 */
const EMPTY: EmailServerRequestDto = {
  name: '',
  host: '',
  port: 587,
  enableSsl: true,
  enableStartTls: false,
  isDefault: false,
  enabled: true,
  timeoutMs: 30000,
  maxRetries: 3,
  sortOrder: 0,
};

export default function EmailServerPanel({ access }: Readonly<Props>) {
  const { t, i18n } = useTranslation();
  const { modal } = App.useApp();

  const [rows, setRows] = useState<EmailServerDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form] = Form.useForm<EmailServerRequestDto>();

  const showSkeleton = useDelayedLoading(loading, 400);
  const can = useCallback((code: string) => access[code] === true, [access]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRows(await emailService.getServers());
    } catch (e: any) {
      message.error(e?.message || t('eml_load_server_failed'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    setEditingId(null);
    form.setFieldsValue({ ...EMPTY });
    setOpen(true);
  };

  const openEdit = useCallback(
    (record: EmailServerDto) => {
      setEditingId(record.id);
      // Giữ nguyên các tuỳ chọn kỹ thuật của bản ghi đang sửa; chỉ cho admin
      // chỉnh 5 trường nghiệp vụ.
      form.setFieldsValue({
        ...EMPTY,
        name: record.defaultSenderName ?? '',
        host: record.host,
        port: record.port,
        username: record.username ?? undefined,
        password: undefined,
        defaultSender: record.defaultSender ?? '',
        enableSsl: record.enableSsl,
        enableStartTls: record.enableStartTls,
        isDefault: record.isDefault,
        enabled: record.enabled,
        timeoutMs: record.timeoutMs,
        maxRetries: record.maxRetries,
        sortOrder: record.sortOrder,
      });
      setOpen(true);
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

    let values: EmailServerRequestDto;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }

    // Ô "Name" là TÊN HIỂN THỊ NGƯỜI NHẬN THẤY trong header mail
    // (From: Biti's POS Center <no-reply@...>). Gửi kèm vào defaultSenderName,
    // nếu thiếu thì client chỉ hiện mỗi địa chỉ mail.
    values.defaultSenderName = values.name?.trim() || null;

    setSaving(true);
    try {
      await emailService.saveServer(editingId, values);
      message.success(editingId ? t('eml_server_updated') : t('eml_server_created'));
      setOpen(false);
      await load();
    } catch (e: any) {
      message.error(e?.message || t('eml_save_failed'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = useCallback(
    (record: EmailServerDto) => {
      modal.confirm({
        title: t('eml_server_delete_confirm'),
        content: t('eml_server_delete_desc', { name: record.name }),
        okText: getFunctionTitleByCode(SYSTEM_EMAIL_DELETE, t('eml_delete'), i18n.language),
        okButtonProps: { danger: true },
        cancelText: t('eml_cancel'),
        onOk: async () => {
          try {
            await emailService.deleteServer(record.id);
            message.success(t('eml_server_deleted'));
            await load();
          } catch (e: any) {
            message.error(e?.message || t('eml_delete_failed'));
          }
        },
      });
    },
    [i18n.language, load, modal, t],
  );

  // Gửi thử chạy ĐỒNG BỘ để admin thấy ngay kết quả (khác luồng thật là ghi
  // outbox rồi Worker gửi sau). Nhập nhiều địa chỉ: Enter hoặc dấu phẩy cách.
  const [testOpen, setTestOpen] = useState(false);
  const [testServer, setTestServer] = useState<EmailServerDto | null>(null);
  const [testTo, setTestTo] = useState<string[]>([]);
  const [testing, setTesting] = useState(false);

  const openTest = (record: EmailServerDto) => {
    setTestServer(record);
    setTestTo([]);
    setTestOpen(true);
  };

  const runTest = async () => {
    const recipients = Array.from(new Set(testTo.map((x) => x.trim().toLowerCase()).filter((x) => isEmailAddress(x))));

    if (recipients.length === 0) {
      message.warning(t('eml_test_email_required'));
      return;
    }

    setTesting(true);
    try {
      await emailService.sendTest({
        serverId: testServer?.id,
        to: recipients,
        cc: [],
        bcc: [],
        data: {
          recipient_name: 'Nguyễn Văn A',
          report_name: 'Báo cáo hoá đơn',
          from_date: '01/10/2026',
          to_date: '31/10/2026',
          total_amount: '125.000.000 ₫',
        },
        subject: t('eml_test_default_subject'),
        htmlBody: `<p>${t('eml_test_default_body')}</p><p><b>recipient_name</b>: ${t('eml_test_recipient_name')}</p>`,
      });
      message.success(t('eml_test_sent_count', { count: recipients.length }));
      setTestOpen(false);
    } catch (e: any) {
      message.error(e?.message || t('eml_test_failed'));
    } finally {
      setTesting(false);
    }
  };

  const columns: SmartTableColumn<EmailServerDto>[] = useMemo(
    () => [
      {
        title: t('eml_col_sender'),
        dataIndex: 'defaultSender',
        key: 'defaultSender',
        searchable: true,
        render: (value: string, record) => (
          <div>
            <div className="flex items-center gap-2">
              <MailOutlined className="text-blue-500" />
              <span className="font-medium">{value || '-'}</span>
              {record.isDefault && (
                <span className="inline-block rounded bg-blue-50 px-2 py-0.5 text-xs text-blue-700 border border-blue-200">
                  {t('eml_default')}
                </span>
              )}
              {!record.enabled && (
                <span className="inline-block rounded bg-gray-100 px-2 py-0.5 text-xs text-gray-500 border border-gray-200">
                  {t('eml_disabled')}
                </span>
              )}
            </div>
            {record.defaultSenderName && <div className="text-xs text-gray-500">{record.defaultSenderName}</div>}
          </div>
        ),
      },
      {
        title: t('eml_col_host'),
        dataIndex: 'host',
        key: 'host',
        searchable: true,
        render: (v: string, r) => `${v}:${r.port}`,
      },
      {
        title: t('eml_col_auth'),
        key: 'auth',
        render: (_, record) => (
          <Space orientation="vertical" size={0}>
            <span>{record.username || '-'}</span>
            <span className="text-xs text-gray-500">
              {record.hasPassword ? t('eml_password_saved') : t('eml_no_password')}
            </span>
          </Space>
        ),
      },
      {
        title: t('eml_col_actions'),
        key: 'actions',
        align: 'center',
        width: 160,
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
            <Tooltip title={getFunctionTitleByCode(SYSTEM_EMAIL_SEND_TEST, t('eml_test_send'), i18n.language)}>
              <Button
                size="small"
                type="text"
                icon={<SendOutlined />}
                disabled={!can(SYSTEM_EMAIL_SEND_TEST)}
                onClick={() => openTest(record)}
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
    [t, can, i18n.language, openEdit, handleDelete],
  );

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <Space>
          <Button
            icon={<SendOutlined />}
            disabled={!can(SYSTEM_EMAIL_SEND_TEST) || rows.length === 0}
            onClick={() => openTest(rows[0])}
          >
            {getFunctionTitleByCode(SYSTEM_EMAIL_SEND_TEST, t('eml_test_send'), i18n.language)}
          </Button>
          <Button type="primary" icon={<PlusOutlined />} disabled={!can(SYSTEM_EMAIL_CREATE)} onClick={openCreate}>
            {getFunctionTitleByCode(SYSTEM_EMAIL_CREATE, t('eml_add_server'), i18n.language)}
          </Button>
        </Space>
      </div>
      {showSkeleton ? (
        <DataSectionSkeleton rows={3} />
      ) : (
        <SmartTable
          dataSource={rows}
          columns={columns}
          rowKey="id"
          size="small"
          pagination={false}
          scroll={{ x: 900 }}
          locale={{ emptyText: t('eml_no_server') }}
        />
      )}

      <Modal
        open={open}
        onCancel={() => setOpen(false)}
        onOk={handleSave}
        confirmLoading={saving}
        title={
          editingId
            ? getFunctionTitleByCode(SYSTEM_EMAIL_EDIT, t('eml_edit_server'), i18n.language)
            : getFunctionTitleByCode(SYSTEM_EMAIL_CREATE, t('eml_add_server'), i18n.language)
        }
        okText={t('eml_save')}
        cancelText={t('eml_cancel')}
      >
        <Form form={form} layout="vertical" className="pt-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Form.Item name="host" label={t('eml_col_host')} rules={[{ required: true, message: t('eml_required') }]}>
              <Input placeholder="smtp.example.com" />
            </Form.Item>
            <Form.Item name="port" label={t('eml_col_port')} rules={[{ required: true, message: t('eml_required') }]}>
              <InputNumber min={1} max={65535} className="w-full" />
            </Form.Item>
            <Form.Item name="name" label={t('eml_col_sender_name')}>
              <Input placeholder={t('eml_sender_name_placeholder')} />
            </Form.Item>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Form.Item
              name="defaultSender"
              label={t('eml_col_sender')}
              rules={[
                { required: true, message: t('eml_required') },
                { type: 'email', message: t('eml_invalid_email') },
              ]}
              extra={t('eml_sender_hint')}
            >
              <Input placeholder="no-reply@bitisgroup.vn" />
            </Form.Item>
            <Form.Item
              name="password"
              label={t('eml_col_password')}
              extra={editingId ? t('eml_password_hint_edit') : t('eml_password_hint')}
            >
              <Input.Password autoComplete="new-password" />
            </Form.Item>
          </div>
        </Form>
      </Modal>

      {/* Gửi thử — nhập nhiều người nhận bằng tag (Enter hoặc dấu phẩy cách). */}
      <Modal
        open={testOpen}
        onCancel={() => setTestOpen(false)}
        onOk={runTest}
        confirmLoading={testing}
        title={getFunctionTitleByCode(SYSTEM_EMAIL_SEND_TEST, t('eml_test_send'), i18n.language)}
        okText={t('eml_send')}
        cancelText={t('eml_cancel')}
        destroyOnHidden
      >
        <div className="pt-2">
          <div className="text-sm text-gray-500 mb-1">
            {testServer ? `${testServer.defaultSender || testServer.name}` : ''}
          </div>
          <Select
            mode="tags"
            value={testTo}
            onChange={setTestTo}
            tokenSeparators={[',', ' ', ';']}
            open={false}
            placeholder={t('eml_test_email_placeholder')}
            className="w-full"
            maxTagCount={8}
          />
          <div className="text-xs text-gray-500 mt-2">{t('eml_test_multi_hint')}</div>
        </div>
      </Modal>
    </>
  );
}
