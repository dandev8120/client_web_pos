import { copyToClipboard } from '../utils/clipboard';
import { useEffect, useState } from 'react';
import { Alert, App, Button, Card, Checkbox, Form, Input, Select, Space, Switch, Typography } from 'antd';
import { PlusOutlined, ReloadOutlined, SaveOutlined, DeleteOutlined, CopyOutlined } from '@ant-design/icons';
import { Navigate } from 'react-router-dom';
import PageContainer from '../components/PageContainer';
import { useFunctionAccessSet } from '../components/FunctionGate';
import { SYSTEM_APP_CONFIG_EDIT, SYSTEM_APP_CONFIG_VIEW } from '../constants/accessControl';
import type { AppConfigAdminDto, AppConfigRequestDto } from '../dtos/AppConfigDto';
import { appConfigService } from '../services/appConfigService';
import { APP_VERSION } from '../generated/version';
import { errorPath } from './error/ErrorPages';

const { Text } = Typography;
type FormValues = Omit<AppConfigRequestDto, 'featureFlags'> & {
  featureFlags: Array<{ code: string; enabled: boolean; platforms: string; minimumVersion: string; maximumVersion: string; deviceIds: string }>;
};

function fromDto(dto: AppConfigAdminDto): FormValues {
  return {
    ...dto.config,
    currentVersion: APP_VERSION.display,
    featureFlags: Object.entries(dto.config.featureFlags || {}).map(([code, flag]) => ({
      code, enabled: flag.enabled, platforms: flag.platforms?.join(', ') || '',
      minimumVersion: flag.minimumVersion || '', maximumVersion: flag.maximumVersion || '', deviceIds: flag.deviceIds?.join(', ') || '',
    })),
  };
}

function toDto(values: FormValues): AppConfigRequestDto {
  const featureFlags: AppConfigRequestDto['featureFlags'] = {};
  for (const row of values.featureFlags || []) {
    const code = row.code.trim();
    if (!code) continue;
    if (featureFlags[code]) throw new Error(`Feature flag '${code}' is duplicated.`);
    const list = (value: string) => value.split(',').map(item => item.trim()).filter(Boolean);
    featureFlags[code] = {
      enabled: Boolean(row.enabled),
      platforms: list(row.platforms),
      minimumVersion: row.minimumVersion.trim() || null,
      maximumVersion: row.maximumVersion.trim() || null,
      deviceIds: list(row.deviceIds),
    };
  }
  return { ...values, currentVersion: APP_VERSION.display, featureFlags };
}

export default function AppConfig() {
  const { modal, message } = App.useApp();
  const access = useFunctionAccessSet([SYSTEM_APP_CONFIG_VIEW, SYSTEM_APP_CONFIG_EDIT]);
  const [form] = Form.useForm<FormValues>();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [version, setVersion] = useState<number>();
  const [deviceId, setDeviceId] = useState('');
  const [error, setError] = useState('');
  const canView = access[SYSTEM_APP_CONFIG_VIEW];

  const load = async () => {
    setLoading(true); setError('');
    try {
      const data = await appConfigService.getAdmin();
      form.setFieldsValue(fromDto(data));
      setVersion(data.configVersion);
      setDeviceId(data.deviceId || '');
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to load app configuration.'); }
    finally { setLoading(false); }
  };

  useEffect(() => { if (canView) void load(); }, [canView]);

  const save = async (values: FormValues) => {
    setSaving(true);
    try {
      await appConfigService.saveAdmin(toDto(values));
      const saved = await appConfigService.getAdmin();
      form.setFieldsValue(fromDto(saved));
      setVersion(saved.configVersion);
      message.success('Configuration saved; FE appConfig cache refreshed.');
    } catch (e) { message.error(e instanceof Error ? e.message : 'Unable to save app configuration.'); }
    finally { setSaving(false); }
  };

  const reset = () => modal.confirm({
    title: 'Reset app configuration?', content: 'This replaces the saved configuration with system defaults.',
    okText: 'Reset', okButtonProps: { danger: true }, onOk: async () => {
      setSaving(true);
      try { await appConfigService.resetAdmin(); await load(); message.success('Configuration reset; FE appConfig cache refreshed.'); }
      catch (e) { message.error(e instanceof Error ? e.message : 'Unable to reset app configuration.'); }
      finally { setSaving(false); }
    },
  });

  if (!canView) return <Navigate to={errorPath(403)} replace />;
  return <PageContainer>
    {error && <Alert type="error" showIcon title={error} action={<Button onClick={() => void load()}>Retry</Button>} className="mb-4" />}
    <Form form={form} layout="vertical" onFinish={save} disabled={!access[SYSTEM_APP_CONFIG_EDIT] || loading || saving}>
      <Card title="Application" className="mb-4">
        <div className="mb-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          <Form.Item label="FE version"><Input value={APP_VERSION.fullDisplay} readOnly /></Form.Item>
          <Form.Item label="Device ID (phiên đăng nhập hiện tại)" extra="Dùng để giới hạn feature flag cho phiên này; quyền vào trang được kiểm tra riêng.">
            <Space.Compact style={{ width: '100%' }}>
              <Input value={deviceId || 'JWT thiếu sid'} readOnly />
              <Button icon={<CopyOutlined />} disabled={!deviceId} onClick={() => void copyToClipboard(deviceId)}>Copy</Button>
            </Space.Compact>
          </Form.Item>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Form.Item name="currentVersion" label="Current app version"><Input readOnly /></Form.Item>
          <Form.Item name="minimumSupportedVersion" label="Minimum supported version" rules={[{ required: true }, { pattern: /^v?\d+(\.\d+){0,3}$/, message: 'Enter a valid version, e.g. 1.0.0.' }]}><Input placeholder="1.0.0" /></Form.Item>
          <Form.Item name="forceUpdate" label="Force update" valuePropName="checked"><Switch checkedChildren="Required" unCheckedChildren="Optional" /></Form.Item>
        </div>
      </Card>
      <Card title="Default appearance" className="mb-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Form.Item name="themeMode" label="Theme"><Select options={[{ value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} /></Form.Item>
          <Form.Item name="layout" label="Layout"><Select options={[{ value: 'sidebar', label: 'Sidebar' }, { value: 'top', label: 'Top navigation' }]} /></Form.Item>
          <Form.Item name="defaultLanguage" label="Default language"><Select options={[{ value: 'vi', label: 'Tiếng Việt' }, { value: 'en', label: 'English' }]} /></Form.Item>
        </div>
      </Card>
      <Card title="Feature flags" extra={<Text type="secondary">Cờ bật/tắt tính năng theo mã. Có thể giới hạn theo nền tảng, phiên bản app hoặc deviceId.</Text>} className="mb-4">
        <Form.List name="featureFlags">
          {(fields, { add, remove }) => <>
            {fields.map(({ key, name, ...rest }) => <div key={key} className="mb-3 rounded-lg border border-slate-200 p-3">
              <div className="grid grid-cols-1 items-end gap-3 md:grid-cols-12">
                <Form.Item {...rest} name={[name, 'code']} label="Flag code" rules={[{ required: true }, { max: 100 }]} className="md:col-span-3"><Input placeholder="NEW_CHECKOUT" /></Form.Item>
                <Form.Item {...rest} name={[name, 'enabled']} label="Enabled" valuePropName="checked" className="md:col-span-1"><Checkbox /></Form.Item>
                <Form.Item {...rest} name={[name, 'platforms']} label="Platforms (comma separated)" className="md:col-span-3"><Input placeholder="web, ios" /></Form.Item>
                <Form.Item {...rest} name={[name, 'minimumVersion']} label="Min version" className="md:col-span-2"><Input placeholder="1.2.0" /></Form.Item>
                <Form.Item {...rest} name={[name, 'maximumVersion']} label="Max version" className="md:col-span-2"><Input placeholder="2.0.0" /></Form.Item>
                <div className="mb-6 md:col-span-1"><Button danger icon={<DeleteOutlined />} onClick={() => remove(name)} aria-label="Remove feature flag" /></div>
                <Form.Item {...rest} name={[name, 'deviceIds']} label="Device IDs (comma separated)" className="md:col-span-12"><Input placeholder="Leave empty to apply to all devices" /></Form.Item>
              </div>
            </div>)}
            <Button icon={<PlusOutlined />} onClick={() => add({ enabled: false, platforms: '', minimumVersion: '', maximumVersion: '', deviceIds: '' })}>Add feature flag</Button>
          </>}
        </Form.List>
      </Card>
      <Space>
        <Button type="primary" htmlType="submit" icon={<SaveOutlined />} loading={saving} disabled={!access[SYSTEM_APP_CONFIG_EDIT] || loading}>Save configuration</Button>
        <Button icon={<ReloadOutlined />} onClick={reset} loading={saving} disabled={!access[SYSTEM_APP_CONFIG_EDIT] || loading}>Reset defaults</Button>
        <Button icon={<ReloadOutlined />} onClick={() => void load()} loading={loading}>Reload</Button>
        {version !== undefined && <Text type="secondary">Config version: {version}</Text>}
      </Space>
    </Form>
  </PageContainer>;
}
