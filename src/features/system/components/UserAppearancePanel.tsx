import { SmartTable } from '@/components/tables/SmartTable';
import { useCallback, useEffect, useRef, useState } from 'react';
import { App, Button, Form, Input, Modal, Popconfirm, Select, Space, Typography } from 'antd';
import { DeleteOutlined, EditOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import type { AppPreferencesRequest, UserAppearanceResponse, UserAppearanceRequest } from '@/types/appConfigContracts';
import { appConfigService } from '@/services/appConfigService';

export default function UserAppearancePanel({
  canCreate,
  canEdit,
  canDelete,
  defaults,
}: Readonly<{ canCreate: boolean; canEdit: boolean; canDelete: boolean; defaults: AppPreferencesRequest }>) {
  const { t } = useTranslation();
  const { message } = App.useApp();
  const [form] = Form.useForm<UserAppearanceRequest>();
  const [rows, setRows] = useState<UserAppearanceResponse[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [keyword, setKeyword] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<UserAppearanceResponse | null>(null);
  const [open, setOpen] = useState(false);
  const request = useRef(0);
  const load = useCallback(async () => {
    const id = ++request.current;
    setLoading(true);
    try {
      const result = await appConfigService.searchUsers(keyword, page, pageSize);
      if (id === request.current) {
        setRows(result.items);
        setTotal(result.total);
      }
    } catch (error) {
      if (id === request.current) message.error(error instanceof Error ? error.message : t('appearance_load_failed'));
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, [keyword, page, pageSize, message, t]);
  useEffect(() => {
    void load();
    return () => {
      // eslint-disable-next-line react-hooks/exhaustive-deps -- cleanup co chu dich: vo hieu hoa request dang bay
      request.current++;
    };
  }, [load]);

  const show = (row: UserAppearanceResponse | null) => {
    if (row ? !canEdit : !canCreate) return;
    setEditing(row);
    form.resetFields();
    form.setFieldsValue(row ?? { appearance: defaults });
    setOpen(true);
  };
  const save = async (value: UserAppearanceRequest) => {
    if (editing ? !canEdit : !canCreate) return;
    setSaving(true);
    try {
      await appConfigService.saveUserAppearance(value);
      message.success(t('appearance_saved'));
      setOpen(false);
      await load();
    } catch (error) {
      message.error(error instanceof Error ? error.message : t('appearance_save_failed'));
    } finally {
      setSaving(false);
    }
  };
  const remove = async (row: UserAppearanceResponse) => {
    if (!canDelete) return;
    try {
      await appConfigService.deleteUserAppearance(row);
      message.success(t('appearance_deleted'));
      if (rows.length === 1 && page > 1) setPage(page - 1);
      else await load();
    } catch (error) {
      message.error(error instanceof Error ? error.message : t('appearance_delete_failed'));
    }
  };
  const required = [{ required: true, whitespace: true, message: t('appearance_required') }];
  return (
    <>
      <Typography.Paragraph type="secondary">{t('appearance_users_help')}</Typography.Paragraph>
      <div className="mb-4 flex flex-wrap justify-between gap-3">
        <Input.Search
          allowClear
          placeholder={t('appearance_search')}
          onSearch={(value) => {
            setKeyword(value);
            setPage(1);
          }}
          style={{ maxWidth: 420 }}
        />
        <Space>
          <Button icon={<ReloadOutlined />} loading={loading} onClick={() => void load()}>
            {t('refresh')}
          </Button>
          {canCreate && (
            <Button type="primary" icon={<PlusOutlined />} onClick={() => show(null)}>
              {t('appearance_add')}
            </Button>
          )}
        </Space>
      </div>
      <SmartTable<UserAppearanceResponse>
        rowKey="key"
        dataSource={rows}
        loading={loading}
        scroll={{ x: 1100 }}
        pagination={{
          current: page,
          pageSize,
          total,
          showSizeChanger: true,
          pageSizeOptions: ['10', '20', '50', '100'],
          onChange: (next, size) => {
            setPage(next);
            setPageSize(size);
          },
        }}
        columns={[
          {
            title: t('appearance_user'),
            key: 'user',
            render: (_, row) => (
              <>
                <Typography.Text strong>
                  {row.displayName || row.username || t('appearance_legacy_user')}
                </Typography.Text>
                <br />
                <Typography.Text type="secondary">{row.username}</Typography.Text>
                <br />
                {row.email}
              </>
            ),
          },
          { title: t('appearance_user_id'), dataIndex: 'userId', width: 260, ellipsis: true },
          {
            title: t('appearance_theme'),
            key: 'theme',
            render: (_, row) => t(`appearance_theme_${row.appearance.themeMode}`),
          },
          {
            title: t('appearance_layout'),
            key: 'layout',
            render: (_, row) => t(`appearance_layout_${row.appearance.layout}`),
          },
          {
            title: t('appearance_language'),
            key: 'language',
            render: (_, row) => (row.appearance.language === 'vi' ? 'Tiếng Việt' : 'English'),
          },
          {
            title: t('appearance_modified'),
            key: 'modified',
            render: (_, row) => (
              <>
                {new Date(row.modifiedAt).toLocaleString()}
                <br />
                <Typography.Text type="secondary">{row.modifiedBy}</Typography.Text>
              </>
            ),
          },
          {
            title: t('actions'),
            key: 'actions',
            fixed: 'right',
            width: 120,
            render: (_, row) =>
              (canEdit || canDelete) && (
                <Space>
                  {canEdit && (
                    <Button
                      type="text"
                      icon={<EditOutlined />}
                      aria-label={t('appearance_edit')}
                      disabled={!row.userId}
                      onClick={() => show(row)}
                    />
                  )}
                  {canDelete && (
                    <Popconfirm
                      title={t('appearance_delete_confirm')}
                      description={t('appearance_delete_help')}
                      onConfirm={() => remove(row)}
                    >
                      <Button type="text" danger icon={<DeleteOutlined />} aria-label={t('delete')} />
                    </Popconfirm>
                  )}
                </Space>
              ),
          },
        ]}
      />
      <Modal
        open={open}
        title={t(editing ? 'appearance_edit' : 'appearance_add')}
        onCancel={() => {
          if (!saving) setOpen(false);
        }}
        onOk={() => form.submit()}
        confirmLoading={saving}
        okButtonProps={{ disabled: editing ? !canEdit : !canCreate }}
        forceRender
        width={660}
      >
        <Form form={form} layout="vertical" onFinish={save} disabled={saving}>
          <Form.Item
            name="userId"
            label={t('appearance_user_id')}
            extra={t('appearance_user_id_help')}
            rules={required}
          >
            <Input maxLength={200} disabled={Boolean(editing)} />
          </Form.Item>
          <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
            <Form.Item name="username" label={t('appearance_username')} rules={required}>
              <Input maxLength={300} />
            </Form.Item>
            <Form.Item name="displayName" label={t('appearance_display_name')} rules={required}>
              <Input maxLength={500} />
            </Form.Item>
          </div>
          <Form.Item name="email" label="Email" rules={[{ type: 'email', message: t('appearance_invalid_email') }]}>
            <Input maxLength={320} />
          </Form.Item>
          <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-3">
            <Form.Item name={['appearance', 'themeMode']} label={t('appearance_theme')} rules={required}>
              <Select
                options={['system', 'light', 'dark'].map((value) => ({ value, label: t(`appearance_theme_${value}`) }))}
              />
            </Form.Item>
            <Form.Item name={['appearance', 'layout']} label={t('appearance_layout')} rules={required}>
              <Select
                options={['sidebar', 'top'].map((value) => ({ value, label: t(`appearance_layout_${value}`) }))}
              />
            </Form.Item>
            <Form.Item name={['appearance', 'language']} label={t('appearance_language')} rules={required}>
              <Select
                options={[
                  { value: 'vi', label: 'Tiếng Việt' },
                  { value: 'en', label: 'English' },
                ]}
              />
            </Form.Item>
          </div>
        </Form>
      </Modal>
    </>
  );
}
