import {
  SYSTEM_ACCESS_CONTROL_SCOPE_ROLE_VIEW,
  SYSTEM_ACCESS_CONTROL_SCOPE_ROLE_SAVE,
  SYSTEM_ACCESS_CONTROL_SCOPE_USER_VIEW,
  SYSTEM_ACCESS_CONTROL_SCOPE_USER_SAVE,
} from '@/constants/functionCodes';
import { getFunctionTitleByCode } from '@/utils/accessControlSelectors';
import './DataScopePanel.css';
import { DATA_SCOPE_UPDATED_EVENT } from '@/constants/storageKeys';
import { DeleteOutlined, PlusOutlined, SafetyCertificateOutlined } from '@ant-design/icons';
import {
  Alert,
  App,
  Button,
  DatePicker,
  Drawer,
  Form,
  Grid,
  Input,
  InputNumber,
  Radio,
  Select,
  Spin,
  Switch,
  Typography,
  theme,
  type FormInstance,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import type { DataScopeCatalog, DataScopesRequest } from '@/types/dataScopeContracts';
import { message } from '@/components/feedback/toastMessage';
import { dataScopeService, type ScopeSubjectKind } from '@/services/dataScopeService';

interface ScopeRow {
  requestType?: string;
  field: string;
  excludedPaths: string[];
  dataType: 'input' | 'datetime';
  input?: string;
  dates?: [Dayjs, Dayjs][];
}

interface ScopeForm {
  mode: 'full' | 'limited';
  inherit: boolean;
  rules: ScopeRow[];
}

function AddScopeRows({ label, onAdd }: Readonly<{ label: string; onAdd: (count: number) => void }>) {
  const { t } = useTranslation();
  const [count, setCount] = useState<number | null>(null);
  return (
    <div className="scope-add-rows">
      <span>{label}</span>
      <div className="scope-add-controls">
        <InputNumber
          aria-label={t('scope_row_count')}
          min={1}
          precision={0}
          value={count}
          onChange={setCount}
          placeholder="1"
        />
        <Button
          type="primary"
          icon={<PlusOutlined />}
          aria-label={label}
          onClick={() => onAdd(Math.max(1, Math.trunc(count ?? 1)))}
        />
      </div>
      <Typography.Text type="secondary">{t('scope_add_rows_hint')}</Typography.Text>
    </div>
  );
}

function buildScopes(values: ScopeForm): DataScopesRequest['scopes'] | null {
  const scopes: DataScopesRequest['scopes'] = {};
  const rows = values.mode === 'limited' && !values.inherit ? (values.rules ?? []) : [];
  for (const row of rows) {
    const field = `${row.requestType}::${row.field.trim()}`;
    const normalized = field.toLowerCase();
    if (
      Object.keys(scopes).some((key) => {
        const existing = key.toLowerCase();
        return existing === normalized || `${existing}s` === normalized || existing === `${normalized}s`;
      })
    )
      return null;
    scopes[field] = serializeScopeRow(row);
  }
  return scopes;
}

function serializeScopeRow(row: ScopeRow): DataScopesRequest['scopes'][string] {
  return {
    requestType: row.requestType,
    excludedPaths: row.excludedPaths ?? [],
    all: row.dataType === 'input' && row.input?.trim() === '*',
    dataType: row.dataType,
    input: row.dataType === 'input' ? row.input?.trim() : undefined,
    values: [],
    numberRanges: [],
    dateRanges:
      row.dataType === 'datetime'
        ? (row.dates ?? []).map(([from, to]) => ({
            from: from.startOf('day').format('YYYY-MM-DDTHH:mm:ss.SSS'),
            to: to.endOf('day').format('YYYY-MM-DDTHH:mm:ss.SSS'),
          }))
        : [],
  };
}

function ScopeDateRanges({ name }: Readonly<{ name: number }>) {
  const { t } = useTranslation();
  const validateDates = (_: unknown, dates: unknown[]) =>
    dates?.length ? Promise.resolve() : Promise.reject(new Error(t('scope_date_required')));
  return (
    <div className="scope-date-section">
      <Typography.Text>{t('scope_date_range')}</Typography.Text>
      <Form.List name={[name, 'dates']} rules={[{ validator: validateDates }]}>
        {(dates, operations, { errors }) => (
          <div className="scope-date-list">
            {dates.map((date) => (
              <div key={date.key} className="scope-date-row">
                <Form.Item name={date.name} rules={[{ required: true }]}>
                  <DatePicker.RangePicker aria-label={t('scope_date_range')} format="DD/MM/YYYY" />
                </Form.Item>
                <Button
                  danger
                  aria-label={t('scope_remove')}
                  icon={<DeleteOutlined />}
                  onClick={() => operations.remove(date.name)}
                />
              </div>
            ))}
            <AddScopeRows
              label={t('scope_add_date')}
              onAdd={(count) => {
                for (let i = 0; i < count; i++) operations.add();
              }}
            />
            <Form.ErrorList errors={errors} />
          </div>
        )}
      </Form.List>
    </div>
  );
}

function ScopeRuleFields({
  name,
  form,
  catalog,
}: Readonly<{ name: number; form: FormInstance<ScopeForm>; catalog: DataScopeCatalog }>) {
  const { t } = useTranslation();
  return (
    <Form.Item noStyle shouldUpdate>
      {() => {
        const requestType = form.getFieldValue(['rules', name, 'requestType']);
        const fieldName = form.getFieldValue(['rules', name, 'field']);
        const request = catalog.requests.find((item) => item.name === requestType);
        const field = request?.fields.find((item) => item.name === fieldName);
        const resetField = (value: string) => {
          const descriptor = request?.fields.find((item) => item.name === value);
          form.setFieldValue(['rules', name, 'dataType'], descriptor?.dataType);
          form.setFieldValue(['rules', name, 'input'], undefined);
          form.setFieldValue(['rules', name, 'dates'], []);
          form.setFieldValue(['rules', name, 'excludedPaths'], []);
        };
        const multiple = field?.valueType === 'boolean' || field?.valueType === 'enum';
        const options = field?.valueType === 'boolean' ? ['true', 'false'] : (field?.values ?? []);
        const inputLabel = t(multiple || field?.valueType === 'guid' ? 'scope_allowed_values' : 'scope_values');
        const valueMapping = multiple
          ? {
              getValueProps: (value: string | undefined) => ({ value: value?.split(',').filter(Boolean) ?? [] }),
              getValueFromEvent: (values: string[]) => values.join(','),
            }
          : {};
        const control = multiple ? (
          <Select
            mode="multiple"
            options={options.map((value) => ({ value, label: value }))}
            getPopupContainer={(trigger) => trigger.parentElement!}
          />
        ) : (
          <Input disabled={!field} />
        );
        return (
          <div className="scope-rule-content">
            <Form.Item name={[name, 'requestType']} label={t('scope_request_class')} rules={[{ required: true }]}>
              <Select
                showSearch
                optionFilterProp="label"
                options={catalog.requests.map((item) => ({ value: item.name, label: item.label, title: item.name }))}
                onChange={() => {
                  form.setFieldValue(['rules', name, 'field'], undefined);
                  resetField('');
                }}
              />
            </Form.Item>
            <div className="scope-field-row">
              <Form.Item name={[name, 'field']} label={t('scope_field')} rules={[{ required: true }]}>
                <Select
                  showSearch
                  optionFilterProp="label"
                  disabled={!request}
                  options={request?.fields.map((item) => ({ value: item.name, label: item.name }))}
                  onChange={resetField}
                />
              </Form.Item>
              <Form.Item label={t('scope_type')}>
                <Input readOnly value={field?.clrType ?? ''} />
              </Form.Item>
            </div>
            <Form.Item name={[name, 'dataType']} hidden>
              <Input />
            </Form.Item>
            {field?.dataType === 'datetime' ? (
              <ScopeDateRanges name={name} />
            ) : (
              <Form.Item name={[name, 'input']} label={inputLabel} rules={[{ required: true }]} {...valueMapping}>
                {control}
              </Form.Item>
            )}
            <Form.Item name={[name, 'excludedPaths']} label={t('scope_excluded_paths')}>
              <Select
                mode="multiple"
                disabled={!field}
                options={field?.paths.map((path) => ({ value: path, label: path }))}
              />
            </Form.Item>
          </div>
        );
      }}
    </Form.Item>
  );
}

export function DataScopePanel({
  kind,
  subject,
  canSave,
  isOwner = false,
}: Readonly<{ kind: ScopeSubjectKind; subject: string; canSave: boolean; isOwner?: boolean }>) {
  const { t, i18n } = useTranslation();
  const viewCode = kind === 'role' ? SYSTEM_ACCESS_CONTROL_SCOPE_ROLE_VIEW : SYSTEM_ACCESS_CONTROL_SCOPE_USER_VIEW;
  const saveCode = kind === 'role' ? SYSTEM_ACCESS_CONTROL_SCOPE_ROLE_SAVE : SYSTEM_ACCESS_CONTROL_SCOPE_USER_SAVE;
  const { modal } = App.useApp();
  const screens = Grid.useBreakpoint();
  const { token } = theme.useToken();
  const [form] = Form.useForm<ScopeForm>();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [catalog, setCatalog] = useState<DataScopeCatalog>({ requests: [] });
  const generation = useRef(0);

  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );

  const load = async () => {
    const current = ++generation.current;
    setLoading(true);
    setError(false);
    try {
      const [policyResult, catalogResult] = await Promise.allSettled([
        dataScopeService.get(kind, subject),
        dataScopeService.catalog(),
      ]);
      if (generation.current !== current) return;
      if (policyResult.status === 'rejected') throw policyResult.reason;
      const policy = policyResult.value;
      if (catalogResult.status === 'fulfilled') setCatalog(catalogResult.value);
      else {
        setCatalog({ requests: [] });
        message.warning(t('scope_catalog_failed'));
      }
      form.resetFields();
      form.setFieldsValue({
        mode: policy.mode,
        inherit: policy.inherit,
        rules: Object.entries(policy.scopes).map(([key, rule]) => ({
          requestType: rule.requestType,
          field: key.split('::').at(-1)!,
          dataType: rule.dataType,
          excludedPaths: rule.excludedPaths ?? [],
          input: rule.all
            ? '*'
            : rule.input ||
              [...rule.values, ...rule.numberRanges.map((range) => `${range.from}-${range.to}`)].join(', '),
          dates: rule.dateRanges.map((range) => [dayjs(range.from), dayjs(range.to)] as [Dayjs, Dayjs]),
        })),
      });
      setDirty(false);
    } catch {
      if (generation.current === current) {
        setError(true);
        form.resetFields();
        message.error(t('scope_load_failed'));
      }
    } finally {
      if (generation.current === current) setLoading(false);
    }
  };

  const close = () => {
    const finish = () => {
      generation.current++;
      setOpen(false);
      setSaving(false);
      setDirty(false);
    };
    if (dirty)
      modal.confirm({ title: t('scope_unsaved'), onOk: finish, okText: t('scope_leave'), cancelText: t('scope_stay') });
    else finish();
  };

  const save = async (values: ScopeForm) => {
    if (!canSave || isOwner || saving) return;
    const scopes = buildScopes(values);
    if (!scopes) {
      message.error(t('scope_duplicate_field'));
      return;
    }
    const current = generation.current;
    setSaving(true);
    try {
      await dataScopeService.save(kind, subject, {
        mode: values.mode,
        inherit: kind === 'user' && values.inherit,
        scopes,
      });
      if (generation.current !== current) return;
      message.success(t('scope_saved'));
      setDirty(false);
      // A permission change must also replace the browser's cached lookup lists.
      window.dispatchEvent(new CustomEvent(DATA_SCOPE_UPDATED_EVENT));
      setOpen(false);
    } catch {
      if (generation.current === current) message.error(t('scope_save_failed'));
    } finally {
      if (generation.current === current) setSaving(false);
    }
  };

  return (
    <>
      <div className="mt-4 flex items-center justify-between gap-3 rounded-lg border border-slate-200 p-3">
        <div>
          <Typography.Text strong>{t('scope_title')}</Typography.Text>
          <div>{subject}</div>
          {isOwner && (
            <Typography.Paragraph type="secondary" className="mb-0">
              {t('scope_owner_full')}
            </Typography.Paragraph>
          )}
        </div>
        <Button
          icon={<SafetyCertificateOutlined />}
          onClick={() => {
            setOpen(true);
            void load();
          }}
        >
          {getFunctionTitleByCode(viewCode, t('scope_configure'), i18n.language)}
        </Button>
      </div>
      <Drawer
        title={`${t('scope_title')} — ${subject}`}
        open={open}
        onClose={close}
        size={screens.md ? '70vw' : '100vw'}
        forceRender
        extra={
          <Button
            type="primary"
            loading={saving}
            disabled={!canSave || isOwner || loading || error}
            onClick={() => form.submit()}
          >
            {getFunctionTitleByCode(saveCode, t('scope_save'), i18n.language)}
          </Button>
        }
      >
        <Spin spinning={loading}>
          {error && (
            <div className="mb-4">
              <Typography.Paragraph>{t('scope_load_failed')}</Typography.Paragraph>
              <Button onClick={() => void load()}>{t('scope_retry')}</Button>
            </div>
          )}
          {isOwner && <Alert type="info" showIcon title={t('scope_owner_full')} className="mb-4" />}
          <Form
            form={form}
            layout="vertical"
            onValuesChange={() => setDirty(true)}
            onFinish={(values) => void save(values)}
            disabled={!canSave || isOwner || loading || saving || error}
            className="scope-editor"
            style={
              { '--scope-border': token.colorBorderSecondary, '--scope-surface': token.colorFillAlter } as CSSProperties
            }
            initialValues={{ mode: 'limited', inherit: false, rules: [] }}
          >
            {kind === 'user' && (
              <div className="scope-inherit-row">
                <div>
                  <Typography.Text strong>{t('scope_inherit')}</Typography.Text>
                  <Typography.Paragraph type="secondary">{t('scope_inherit_hint')}</Typography.Paragraph>
                </div>
                <Form.Item name="inherit" valuePropName="checked" noStyle>
                  <Switch aria-label={t('scope_inherit')} />
                </Form.Item>
              </div>
            )}
            <Form.Item noStyle shouldUpdate>
              {({ getFieldValue }) =>
                getFieldValue('inherit') && kind === 'user' ? (
                  <Alert showIcon type="info" title={t('scope_inherit_hint')} />
                ) : (
                  <>
                    <Form.Item name="mode" label={t('scope_mode')}>
                      <Radio.Group
                        options={[
                          { label: t('scope_full'), value: 'full' },
                          { label: t('scope_limited'), value: 'limited' },
                        ]}
                      />
                    </Form.Item>
                    {getFieldValue('mode') === 'limited' && (
                      <Form.List name="rules">
                        {(rows, { add, remove }) => (
                          <>
                            {rows.map((row, index) => (
                              <section key={row.key} className="scope-rule">
                                <header className="scope-rule-header">
                                  <Typography.Text strong>
                                    {t('scope_rule_number', { index: index + 1 })}
                                  </Typography.Text>
                                  <Button
                                    type="text"
                                    danger
                                    aria-label={t('scope_remove')}
                                    icon={<DeleteOutlined />}
                                    onClick={() => remove(row.name)}
                                  />
                                </header>
                                <ScopeRuleFields name={row.name} form={form} catalog={catalog} />
                              </section>
                            ))}
                            <AddScopeRows
                              label={t('scope_add')}
                              onAdd={(count) => {
                                for (let i = 0; i < count; i++)
                                  add({ field: '', dataType: 'input', input: '', dates: [], excludedPaths: [] });
                              }}
                            />
                            {rows.length === 0 && <Alert className="mt-3" type="warning" title={t('scope_empty')} />}
                          </>
                        )}
                      </Form.List>
                    )}
                  </>
                )
              }
            </Form.Item>
          </Form>
        </Spin>
      </Drawer>
    </>
  );
}
