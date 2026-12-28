import { useCallback, useEffect, useRef, useState } from 'react';
import { App, Button, Card, Form, Input, InputNumber, Space, Switch, Typography } from 'antd';
import { ReloadOutlined, SaveOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import type { RuntimeSettingsAdminResponse, RuntimeSettings } from '@/types/appConfigContracts';
import { appConfigService } from '@/services/appConfigService';
import { message } from '@/components/feedback/toastMessage';

const megabyte = 1024 * 1024;
const grid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: '0 24px' };

export default function RuntimeSettingsPanel({
  canCreate,
  canEdit,
}: Readonly<{ canCreate: boolean; canEdit: boolean }>) {
  const { t } = useTranslation();
  const { modal } = App.useApp();
  const [form] = Form.useForm<RuntimeSettings>();
  const [record, setRecord] = useState<RuntimeSettingsAdminResponse>();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const [dirty, setDirty] = useState(false);
  const generation = useRef(0);
  const allowed = record?.version === 0 ? canCreate : canEdit;

  const apply = useCallback(
    (value: RuntimeSettingsAdminResponse) => {
      setRecord(value);
      form.setFieldsValue(value.settings);
      setDirty(false);
    },
    [form],
  );
  const load = useCallback(async () => {
    const current = ++generation.current;
    setLoading(true);
    setError(false);
    try {
      const value = await appConfigService.getRuntime();
      if (generation.current === current) apply(value);
    } catch {
      if (generation.current === current) {
        setError(true);
        message.error(t('runtime_load_failed'));
      }
    } finally {
      if (generation.current === current) setLoading(false);
    }
  }, [apply, t]);
  useEffect(() => {
    void load();
    return () => {
      // eslint-disable-next-line react-hooks/exhaustive-deps -- cleanup co chu dich: vo hieu hoa request dang bay
      generation.current++;
    };
  }, [load]);

  async function save(settings: RuntimeSettings) {
    if (!record || !allowed || saving) return;
    const current = generation.current;
    setSaving(true);
    try {
      const value = await appConfigService.saveRuntime({ version: record.version, settings });
      if (current === generation.current) {
        apply(value);
        message.success(t('runtime_saved'));
      }
    } catch {
      if (current === generation.current) message.error(t('runtime_save_failed'));
    } finally {
      if (current === generation.current) setSaving(false);
    }
  }
  function reload() {
    if (dirty)
      modal.confirm({ title: t('scope_unsaved'), okText: t('scope_leave'), cancelText: t('scope_stay'), onOk: load });
    else void load();
  }
  const number = (path: string[], label: string, min: number, max: number) => (
    <Form.Item name={path} label={t(label)} rules={[{ required: true }, { type: 'number', min, max }]}>
      <InputNumber min={min} max={max} precision={0} style={{ width: '100%' }} />
    </Form.Item>
  );

  return (
    <Form
      form={form}
      layout="vertical"
      onFinish={save}
      onValuesChange={() => setDirty(true)}
      disabled={!allowed || loading || saving || error}
    >
      <Space wrap style={{ marginBottom: 24 }}>
        <Button
          type="primary"
          htmlType="submit"
          icon={<SaveOutlined />}
          loading={saving}
          disabled={!allowed || loading || error || !record}
        >
          {t('runtime_save')}
        </Button>
        <Button icon={<ReloadOutlined />} onClick={reload} loading={loading} disabled={saving}>
          {t('runtime_reload')}
        </Button>
        {record && (
          <Typography.Text type="secondary">
            {t('runtime_revision', { version: record.version })}
            {record.modifiedBy ? ` · ${record.modifiedBy}` : ''}
          </Typography.Text>
        )}
      </Space>
      <Card title={t('runtime_vat')} loading={loading} style={{ marginBottom: 24 }}>
        <Typography.Paragraph type="secondary">{t('runtime_vat_key_help')}</Typography.Paragraph>
        <div style={grid}>
          <Form.Item
            name={['vatRegistration', 'keyId']}
            label={t('runtime_vat_key_id')}
            rules={[{ required: true }, { max: 128 }]}
          >
            <Input />
          </Form.Item>
          {number(['vatRegistration', 'linkExpireHours'], 'runtime_vat_expiry', 1, 8760)}
          <Form.Item
            name={['vatRegistration', 'signingSecret']}
            label={t('runtime_vat_secret')}
            extra={record?.hasSigningSecret ? t('runtime_secret_kept') : t('runtime_secret_missing')}
          >
            <Input.Password
              autoComplete="new-password"
              maxLength={4096}
              placeholder={t('runtime_secret_placeholder')}
            />
          </Form.Item>
        </div>
      </Card>
      <Card title={t('runtime_mail')} loading={loading} style={{ marginBottom: 24 }}>
        <div style={grid}>
          {number(['emailMail', 'pollIntervalSeconds'], 'runtime_mail_interval', 5, 3600)}
          {number(['emailMail', 'batchSize'], 'runtime_mail_batch', 1, 100)}
          <Form.Item
            name={['emailMail', 'maxAttachmentBytes']}
            label={t('runtime_attachment')}
            rules={[{ required: true }, { type: 'number', min: 1, max: 100 * megabyte }]}
            getValueProps={(value) => ({ value: value == null ? null : value / megabyte })}
            normalize={(value) => (value == null ? 0 : Math.round(value * megabyte))}
          >
            <InputNumber min={1 / megabyte} max={100} style={{ width: '100%' }} />
          </Form.Item>
          {number(['emailMail', 'maxAttempts'], 'runtime_mail_attempts', 1, 100)}
          {number(['emailMail', 'retryMaxDelayMinutes'], 'runtime_mail_retry', 1, 1440)}
        </div>
      </Card>
      <Card title={t('runtime_receipts')} loading={loading}>
        <div style={grid}>
          <Form.Item
            name={['receiptSync', 'externalPollingEnabled']}
            label={t('runtime_external_polling')}
            valuePropName="checked"
          >
            <Switch />
          </Form.Item>
          {number(['receiptSync', 'pollIntervalSeconds'], 'runtime_receipt_interval', 1, 3600)}
          {number(['receiptSync', 'initialLookbackHours'], 'runtime_receipt_lookback', 1, 8760)}
          {number(['receiptSync', 'overlapSeconds'], 'runtime_receipt_overlap', 0, 86400)}
          {number(['receiptSync', 'settlingDelaySeconds'], 'runtime_receipt_settling', 0, 3600)}
          {number(['receiptSync', 'refreshBatchSize'], 'runtime_receipt_batch', 1, 500)}
        </div>
      </Card>
    </Form>
  );
}
