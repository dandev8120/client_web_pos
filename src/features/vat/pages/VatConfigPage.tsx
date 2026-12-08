import { SmartTable } from '@/components/tables/SmartTable';
import { keyedEntries } from '@/utils/text';
import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  BuildOutlined,
  CodeOutlined,
  CopyOutlined,
  DeleteOutlined,
  DownOutlined,
  EyeOutlined,
  FileTextOutlined,
  GlobalOutlined,
  HomeOutlined,
  InfoCircleOutlined,
  PlusOutlined,
  ReloadOutlined,
  SaveOutlined,
  SettingOutlined,
  ShopOutlined,
  UpOutlined,
  UserOutlined,
} from '@ant-design/icons';
import {
  Alert,
  App,
  Badge,
  Button,
  Card,
  Checkbox,
  Col,
  Divider,
  Dropdown,
  Form,
  Input,
  Modal,
  Row,
  Select,
  Space,
  Switch,
  Tabs,
  Tooltip,
  Typography,
} from 'antd';
import { useEffect, useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useSearchParams } from 'react-router-dom';
import { useFunctionAccessSet } from '@/features/access-control/components/FunctionGate';
import PageContainer from '@/components/common/PageContainer';
import {
  SYSTEM_VAT_CONFIG_CREATE,
  SYSTEM_VAT_CONFIG_DELETE,
  SYSTEM_VAT_CONFIG_EDIT,
  SYSTEM_VAT_CONFIG_PREVIEW,
  SYSTEM_VAT_CONFIG_SAVE,
  SYSTEM_VAT_CONFIG_VIEW,
} from '@/constants/functionCodes';
import { VatFormConfigDto, VatFormFieldDto, VatTypeConfigDto } from '@/types/vatContracts';
import { message } from '@/components/feedback/toastMessage';
import { vatRegistrationService } from '@/services/vatRegistrationService';
import { vatService } from '@/services/vatService';
import { copyToClipboard } from '@/utils/clipboard';
import { errorPath } from '@/utils/errorRoutes';

function VatPreviewInput({ field, previewLang }: Readonly<{ field: FieldConfig; previewLang: string }>) {
  const { t } = useTranslation();
  const pvLabel = (value: string, english?: string) => (previewLang === 'en' ? english || value : value);
  if (field.type === 'checkbox')
    return (
      <div className="flex items-start gap-2 py-1">
        <input
          type="checkbox"
          disabled
          checked={field.defaultValue === 'true'}
          className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
        />
        <div className="flex flex-col">
          <label className="text-[11px] font-semibold text-slate-600">
            {pvLabel(field.label, field.labelEn)}{' '}
            {field.required && (
              <span className="text-rose-500 text-[10px]">
                * {previewLang === 'en' ? t('vat_config_required_en') : t('vat_config_required')}
              </span>
            )}
          </label>
          {pvLabel(field.placeholder, field.placeholderEn) && (
            <span className="text-[10px] text-slate-400">{pvLabel(field.placeholder, field.placeholderEn)}</span>
          )}
        </div>
      </div>
    );
  if (field.type === 'select')
    return (
      <select
        className="h-8 text-xs border border-slate-200 rounded-lg bg-slate-50 px-2 text-slate-700 outline-none w-full"
        disabled
      >
        <option>{pvLabel(field.placeholder, field.placeholderEn) || t('vat_config_select_placeholder_vi')}</option>
        {field.options?.map((o) => (
          <option key={o.value}>{previewLang === 'en' ? o.textEn || o.text : o.text}</option>
        ))}
      </select>
    );
  if (field.type === 'textarea')
    return (
      <textarea
        className="text-xs border border-slate-200 rounded-lg bg-slate-50 px-2 py-1.5 text-slate-700 outline-none w-full resize-none"
        rows={2}
        placeholder={pvLabel(field.placeholder, field.placeholderEn)}
        disabled
      />
    );
  return (
    <input
      className="h-8 text-xs border border-slate-200 rounded-lg bg-slate-50 px-2 text-slate-700 outline-none w-full"
      placeholder={pvLabel(field.placeholder, field.placeholderEn)}
      disabled
    />
  );
}

const { Text } = Typography;

type FieldConfig = VatFormFieldDto;

// Slug loại đối tượng: chữ thường, số, gạch ngang, tối đa 50 ký tự (khớp BE).
const TYPE_KEY_RE = /^[a-z0-9-]{1,50}$/;
const normalizeTypeKey = (v: string) => (v || '').trim().toLowerCase();

const emptyState: VatFormConfigDto = { types: [] };

const typeIcon = (key: string) => {
  if (key === 'enterprise') return <BuildOutlined />;
  if (key === 'individual') return <UserOutlined />;
  if (key === 'household') return <HomeOutlined />;
  return <FileTextOutlined />;
};

export default function VatConfigPage() {
  const { t } = useTranslation();
  const { modal } = App.useApp();
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [config, setConfig] = useState<VatFormConfigDto>(emptyState);
  const [activeTab, setActiveTab] = useState<string>('enterprise');
  const [searchParams, setSearchParams] = useSearchParams();
  // Chọn tab + đồng bộ ?tab= lên URL (BE vatformtypes.type tự mapping qua key).
  const selectTab = (key: string) => {
    setActiveTab(key);
    setSearchParams({ tab: key }, { replace: true });
  };
  const [previewMode, setPreviewMode] = useState<'ui' | 'json'>('ui');
  const [isJsonbOpen, setIsJsonbOpen] = useState(true);
  // Ngôn ngữ xem trước mock UI — render đúng 1:1 như trang public (?lang=en)
  const [previewLang, setPreviewLang] = useState<'vi' | 'en'>('vi');
  const pvLabel = (v: string, en?: string) => (previewLang === 'en' ? en || v : v);
  const formatPreviewTitle = (title?: string, titleEn?: string): string => {
    const prefix = previewLang === 'en' ? t('vat_config_form_title_prefix_en') : t('vat_config_form_title_prefix_vi');
    const name = ((previewLang === 'en' ? titleEn || title : title) || '').trim();
    if (!name) return prefix;
    const low = name.toLowerCase();
    if (low === prefix.toLowerCase() || low.startsWith(prefix.toLowerCase() + ' ')) return name;
    return `${prefix} ${name}`;
  };

  // Số dòng thêm 1 lần ở footer bảng (trống = 1 dòng, tối đa 10) — theo mẫu Cấu hình máy in.
  const [addCount, setAddCount] = useState('');

  // Modal thêm loại đối tượng mới (Hộ kinh doanh, ...)
  const [isAddTypeOpen, setIsAddTypeOpen] = useState(false);
  const [addTypeForm] = Form.useForm();

  const vatAccess = useFunctionAccessSet([
    SYSTEM_VAT_CONFIG_VIEW,
    SYSTEM_VAT_CONFIG_SAVE,
    SYSTEM_VAT_CONFIG_CREATE,
    SYSTEM_VAT_CONFIG_EDIT,
    SYSTEM_VAT_CONFIG_DELETE,
    SYSTEM_VAT_CONFIG_PREVIEW,
  ]);
  const canSave = vatAccess[SYSTEM_VAT_CONFIG_SAVE];
  const canAddField = vatAccess[SYSTEM_VAT_CONFIG_CREATE];
  const canEditField = vatAccess[SYSTEM_VAT_CONFIG_EDIT];
  const canDeleteField = vatAccess[SYSTEM_VAT_CONFIG_DELETE];
  const canPreview = vatAccess[SYSTEM_VAT_CONFIG_PREVIEW];
  const canView = vatAccess[SYSTEM_VAT_CONFIG_VIEW];

  const getType = (typeKey: string): VatTypeConfigDto | undefined =>
    (config.types || []).find((t) => t.type === typeKey);
  const typeDisplayName = (t?: VatTypeConfigDto) => t?.title?.trim() || t?.type || '?';
  const viewableTypes = canView ? config.types || [] : [];
  const enabledTypes = (config.types || []).filter((t) => t.enabled);

  // Load configuration on mount
  const loadConfig = useCallback(async () => {
    setLoading(true);
    try {
      const next = await vatService.getConfig();
      setConfig(next);
      const keys = (next.types || []).map((t) => t.type);
      const qpTab = searchParams.get('tab');
      const pick = qpTab && keys.includes(qpTab) ? qpTab : keys[0] || '';
      setActiveTab(pick);
      if (pick) setSearchParams({ tab: pick }, { replace: true });
    } catch (err: any) {
      console.error(t('vat_config_error_loading'), err);
      message.error(err?.message || err?.response?.data?.message || t('vat_config_error_loading_fallback'));
    } finally {
      setLoading(false);
    }
  }, [searchParams, setSearchParams, t]);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  // Active tab đang trỏ tới type đã bị xóa/không có quyền → chuyển về tab đầu xem được.
  useEffect(() => {
    if (loading) return;
    if (!viewableTypes.some((t) => t.type === activeTab) && viewableTypes.length > 0) {
      setActiveTab(viewableTypes[0].type);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, config.types?.length, activeTab]);

  // Save config back to the backend.
  // Mọi thông tin cấu hình bắt buộc song ngữ Việt/Anh — thiếu thì chặn lưu.
  const validateBilingual = (): string[] => {
    const issues: string[] = [];
    (config.types || []).forEach((cfg) => {
      if (!cfg.enabled) return;
      const typeName = typeDisplayName(cfg);
      if (!cfg.title?.trim()) issues.push(t('vat_config_validation_missing_title_vi', { typeName }));
      if (!cfg.titleEn?.trim()) issues.push(t('vat_config_validation_missing_title_en', { typeName }));
      const seenKeys = new Set<string>();
      (cfg.fields || []).forEach((f, idx) => {
        const at = `#${idx + 1}`;
        if (!f.key?.trim()) {
          issues.push(t('vat_config_validation_missing_key', { typeName, at }));
        } else if (seenKeys.has(f.key.trim())) {
          issues.push(t('vat_config_validation_duplicate_key', { typeName, key: f.key }));
        } else {
          seenKeys.add(f.key.trim());
        }
        if (!f.enabled) return;
        if (!f.label?.trim()) issues.push(t('vat_config_validation_missing_label_vi', { typeName, key: f.key || '?' }));
        if (!f.labelEn?.trim())
          issues.push(t('vat_config_validation_missing_label_en', { typeName, key: f.key || '?' }));
      });
    });
    if (enabledTypes.length === 0) issues.push(t('vat_config_validation_no_enabled_type'));
    return issues;
  };

  const saveConfig = async () => {
    const issues = validateBilingual();
    if (issues.length > 0) {
      modal.error({
        title: t('vat_config_modal_incomplete_bilingual_title'),
        content: (
          <div className="max-h-[40vh] overflow-auto">
            <p className="text-xs text-slate-500">{t('vat_config_modal_incomplete_bilingual_desc')}</p>
            <ul className="text-xs text-slate-700 list-disc pl-5 space-y-1">
              {keyedEntries(issues, String).map(({ item: msg, key }) => (
                <li key={key}>{msg}</li>
              ))}
            </ul>
          </div>
        ),
        width: 520,
      });
      return;
    }
    setSaving(true);
    try {
      const payload: VatFormConfigDto = {
        types: (config.types || []).map((t, i) => ({ ...t, sortOrder: i + 1 })),
      };
      const savedConfig = await vatService.saveConfig(payload);
      setConfig(savedConfig);
      const keys = (savedConfig.types || []).map((t) => t.type);
      selectTab(keys.includes(activeTab) ? activeTab : keys[0] || '');
      if (savedConfig) {
        const jsonbSize = (JSON.stringify(savedConfig).length / 1024).toFixed(2);
        message.success({
          title: t('vat_config_save_success_title'),
          description: t('vat_config_save_success_desc', { jsonbSize }),
          duration: 4.5,
        });
      }
    } catch (err: any) {
      console.error(t('vat_config_error_saving'), err);
      message.error(err?.message || t('vat_config_error_saving_fallback'));
    } finally {
      setSaving(false);
    }
  };

  // Cập nhật 1 loại đối tượng (header: enabled/title/titleEn...)
  const patchType = (typeKey: string, patch: Partial<VatTypeConfigDto>) => {
    setConfig((prev) => ({
      ...prev,
      types: (prev.types || []).map((t) => (t.type === typeKey ? { ...t, ...patch } : t)),
    }));
  };

  // Đổi vị trí tab (thứ tự hiển thị ngoài public = thứ tự mảng, sortOrder gán lúc lưu)
  const handleMoveType = (typeKey: string, dir: -1 | 1) => {
    const arr = [...(config.types || [])];
    const i = arr.findIndex((t) => t.type === typeKey);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]];
    setConfig({ ...config, types: arr });
  };

  // Xóa loại đối tượng (soft-delete ở BE khi lưu; cần bấm Lưu cấu hình)
  const confirmDeleteType = (typeKey: string) => {
    if (!canDeleteField) {
      message.warning(t('vat_config_no_permission_delete_type'));
      return;
    }
    if ((config.types || []).length <= 1) {
      message.warning(t('vat_config_must_keep_one_type'));
      return;
    }
    const target = getType(typeKey);
    modal.confirm({
      title: t('vat_config_confirm_delete_type_title'),
      content: t('vat_config_confirm_delete_type_content', { name: typeDisplayName(target), typeKey }),
      okText: t('vat_config_delete'),
      cancelText: t('vat_config_cancel'),
      okButtonProps: { danger: true },
      onOk: () => {
        const rest = (config.types || []).filter((t) => t.type !== typeKey);
        setConfig({ ...config, types: rest });
        if (activeTab === typeKey) selectTab(rest[0]?.type || '');
        message.success(t('vat_config_type_removed', { name: typeDisplayName(target) }));
      },
    });
  };

  // Thêm loại đối tượng mới (VD: household — Hộ kinh doanh)
  const handleAddTypeSubmit = (values: any) => {
    if (!canAddField) return;
    const key = normalizeTypeKey(values.key);
    if (!TYPE_KEY_RE.test(key)) {
      message.error(t('vat_config_type_key_invalid'));
      return;
    }
    if ((config.types || []).some((t) => t.type === key)) {
      message.error(t('vat_config_type_key_exists', { key }));
      return;
    }
    const cloneFrom: string | undefined = values.cloneFrom || undefined;
    const source = cloneFrom ? getType(cloneFrom) : undefined;
    const newType: VatTypeConfigDto = {
      type: key,
      sortOrder: (config.types || []).length + 1,
      enabled: values.enabled !== false,
      title: values.title,
      titleEn: values.titleEn,
      fields: (source?.fields || []).map((f) => ({ ...f, options: f.options?.map((o) => ({ ...o })) })),
    };
    setConfig({ ...config, types: [...(config.types || []), newType] });
    setIsAddTypeOpen(false);
    selectTab(key);
    message.success(t('vat_config_type_added', { name: values.title }));
  };

  // Sửa field theo INDEX dòng (Mã trường sửa trực tiếp inline nên không match theo key được).
  const handleFieldChange = (typeKey: string, index: number, param: keyof FieldConfig, value: any) => {
    setConfig((prev) => ({
      ...prev,
      types: (prev.types || []).map((t) =>
        t.type === typeKey
          ? { ...t, fields: (t.fields || []).map((f, i) => (i === index ? { ...f, [param]: value } : f)) }
          : t,
      ),
    }));
  };

  // Thêm N dòng trống cuối bảng (ô trống = 1 dòng, tối đa 10) — không toast, chỉ báo khi Lưu.
  const handleAddFields = (typeKey: string) => {
    if (!canAddField) return;
    const n = Math.min(10, Math.max(1, Number.parseInt(addCount, 10) || 1));
    const blanks: FieldConfig[] = Array.from({ length: n }, () => ({
      key: '',
      label: '',
      labelEn: '',
      type: 'text',
      required: false,
      enabled: true,
      placeholder: '',
      placeholderEn: '',
      defaultValue: '',
      validation: undefined,
    }));
    setConfig((prev) => ({
      ...prev,
      types: (prev.types || []).map((t) =>
        t.type === typeKey ? { ...t, fields: [...(t.fields || []), ...blanks] } : t,
      ),
    }));
    setAddCount('');
  };

  // Move field handler (sắp xếp vị trí sort)
  const handleMoveField = (typeKey: string, index: number, dir: -1 | 1) => {
    const type = getType(typeKey);
    if (!type) return;
    const fields = [...(type.fields || [])];
    const j = index + dir;
    if (index < 0 || j < 0 || j >= fields.length) return;
    [fields[index], fields[j]] = [fields[j], fields[index]];
    patchType(typeKey, { fields });
  };

  // Delete field handler
  const handleDeleteField = (typeKey: string, index: number) => {
    const key = getType(typeKey)?.fields?.[index]?.key || `#${index + 1}`;
    modal.confirm({
      title: t('vat_config_confirm_delete_field_title'),
      content: t('vat_config_confirm_delete_field_content', { key }),
      okText: t('vat_config_delete'),
      cancelText: t('vat_config_cancel'),
      okButtonProps: { danger: true },
      onOk: () => {
        const type = getType(typeKey);
        patchType(typeKey, { fields: (type?.fields || []).filter((_, i) => i !== index) });
        message.success(t('vat_config_field_removed', { key }));
      },
    });
  };

  const tableColumns = (typeKey: string) => [
    {
      title: t('vat_config_col_key'),
      dataIndex: 'key',
      key: 'key',
      width: 190,
      render: (text: string, _r: FieldConfig, index: number) => (
        <Input
          value={text || ''}
          onChange={(e) => handleFieldChange(typeKey, index, 'key', e.target.value)}
          size="small"
          className="rounded font-mono text-xs"
          placeholder={t('vat_config_placeholder_key')}
          disabled={!canEditField}
          status={!text?.trim() ? 'error' : undefined}
        />
      ),
    },
    {
      title: t('vat_config_col_label'),
      dataIndex: 'label',
      key: 'label',
      width: 230,
      render: (text: string, _record: FieldConfig, index: number) => (
        <Input
          value={text}
          onChange={(e) => handleFieldChange(typeKey, index, 'label', e.target.value)}
          size="small"
          className="rounded"
          disabled={!canEditField}
        />
      ),
    },
    {
      title: t('vat_config_col_label_en'),
      dataIndex: 'labelEn',
      key: 'labelEn',
      width: 230,
      render: (text: string, _record: FieldConfig, index: number) => (
        <Input
          value={text || ''}
          onChange={(e) => handleFieldChange(typeKey, index, 'labelEn', e.target.value)}
          size="small"
          className="rounded"
          placeholder={t('vat_config_placeholder_label_en')}
          disabled={!canEditField}
        />
      ),
    },
    {
      title: t('vat_config_col_type'),
      dataIndex: 'type',
      key: 'type',
      width: 190,
      render: (text: string, _record: FieldConfig, index: number) => (
        <Select
          value={text}
          onChange={(val) => handleFieldChange(typeKey, index, 'type', val)}
          size="small"
          className="w-full rounded"
          disabled={!canEditField}
          options={[
            { value: 'text', label: t('vat_config_field_type_text') },
            { value: 'email', label: t('vat_config_field_type_email') },
            { value: 'textarea', label: t('vat_config_field_type_textarea') },
            { value: 'checkbox', label: t('vat_config_field_type_checkbox') },
            { value: 'select', label: t('vat_config_field_type_select') },
          ]}
        />
      ),
    },
    {
      title: t('vat_config_col_enabled'),
      dataIndex: 'enabled',
      key: 'enabled',
      width: 120,
      align: 'center' as const,
      render: (checked: boolean, _r: FieldConfig, index: number) => (
        <Checkbox
          checked={checked}
          onChange={(e) => handleFieldChange(typeKey, index, 'enabled', e.target.checked)}
          disabled={!canEditField}
        />
      ),
    },
    {
      title: t('vat_config_col_required'),
      dataIndex: 'required',
      key: 'required',
      width: 120,
      align: 'center' as const,
      render: (checked: boolean, record: FieldConfig, index: number) => (
        <Checkbox
          checked={checked}
          disabled={!record.enabled || !canEditField}
          onChange={(e) => handleFieldChange(typeKey, index, 'required', e.target.checked)}
        />
      ),
    },
    {
      title: t('vat_config_col_placeholder'),
      dataIndex: 'placeholder',
      key: 'placeholder',
      width: 230,
      render: (text: string, record: FieldConfig, index: number) => (
        <Input
          value={text}
          disabled={!record.enabled || !canEditField}
          onChange={(e) => handleFieldChange(typeKey, index, 'placeholder', e.target.value)}
          size="small"
          placeholder={t('vat_config_placeholder_placeholder')}
          className="rounded text-xs"
        />
      ),
    },
    {
      title: t('vat_config_col_placeholder_en'),
      dataIndex: 'placeholderEn',
      key: 'placeholderEn',
      width: 230,
      render: (text: string, record: FieldConfig, index: number) => (
        <Input
          value={text || ''}
          disabled={!record.enabled || !canEditField}
          onChange={(e) => handleFieldChange(typeKey, index, 'placeholderEn', e.target.value)}
          size="small"
          placeholder={t('vat_config_placeholder_placeholder_en')}
          className="rounded text-xs"
        />
      ),
    },
    {
      title: t('vat_config_col_regex'),
      dataIndex: 'validation',
      key: 'validation',
      width: 190,
      render: (text: string, record: FieldConfig, index: number) => (
        <Input
          value={text || ''}
          disabled={!record.enabled || !canEditField}
          onChange={(e) => handleFieldChange(typeKey, index, 'validation', e.target.value)}
          size="small"
          placeholder={t('vat_config_placeholder_regex')}
          className="rounded text-xs font-mono"
        />
      ),
    },
    {
      title: t('vat_config_col_actions'),
      key: 'actions',
      width: 140,
      align: 'center' as const,
      render: (_: any, _record: FieldConfig, index: number) => {
        const fields = getType(typeKey)?.fields || [];
        return (
          <Space size={2}>
            <Tooltip title={t('vat_config_move_up')}>
              <Button
                size="small"
                type="text"
                icon={<ArrowUpOutlined />}
                disabled={!canEditField || index === 0}
                onClick={() => handleMoveField(typeKey, index, -1)}
              />
            </Tooltip>
            <Tooltip title={t('vat_config_move_down')}>
              <Button
                size="small"
                type="text"
                icon={<ArrowDownOutlined />}
                disabled={!canEditField || index === fields.length - 1}
                onClick={() => handleMoveField(typeKey, index, 1)}
              />
            </Tooltip>
            {canDeleteField && (
              <Tooltip title={t('vat_config_delete_field')}>
                <Button
                  size="small"
                  type="text"
                  danger
                  icon={<DeleteOutlined />}
                  onClick={() => handleDeleteField(typeKey, index)}
                />
              </Tooltip>
            )}
          </Space>
        );
      },
    },
  ];

  const renderTypePanel = (typeKey: string) => {
    const typeConfig = getType(typeKey);
    if (!typeConfig) return <Alert type="warning" showIcon title={t('vat_config_type_not_found')} />;
    if (!canView) {
      return (
        <Alert
          type="info"
          showIcon
          title={t('vat_config_no_permission_view_type', { typeKey })}
          className="rounded-lg text-xs"
        />
      );
    }
    const typeIndex = (config.types || []).findIndex((x) => x.type === typeKey);
    const activeLabel = typeDisplayName(typeConfig);
    return (
      <div className="pt-2">
        <div className="bg-slate-50 p-4 rounded-xl mb-4 border border-slate-100 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <Text strong className="block mb-1">
              {t('vat_config_activate_type', { name: activeLabel })}{' '}
              <code className="text-xs bg-slate-200 px-1.5 py-0.5 rounded font-mono">{typeConfig.type}</code>
            </Text>
            <Text type="secondary" className="text-xs">
              {t('vat_config_type_toggle_desc')}
            </Text>
          </div>
          <Space>
            <Tooltip title={t('vat_config_tab_left')}>
              <Button
                size="small"
                type="text"
                icon={<ArrowUpOutlined />}
                disabled={!canEditField || typeIndex <= 0}
                onClick={() => handleMoveType(typeKey, -1)}
              />
            </Tooltip>
            <Tooltip title={t('vat_config_tab_right')}>
              <Button
                size="small"
                type="text"
                icon={<ArrowDownOutlined />}
                disabled={!canEditField || typeIndex < 0 || typeIndex >= (config.types || []).length - 1}
                onClick={() => handleMoveType(typeKey, 1)}
              />
            </Tooltip>
            <Switch
              checked={typeConfig.enabled}
              onChange={(checked) => patchType(typeKey, { enabled: checked })}
              disabled={!canEditField}
            />
          </Space>
        </div>

        {typeConfig.enabled && (
          <div className="space-y-4">
            <div className="flex flex-col gap-1">
              <Text strong className="text-xs text-slate-500 uppercase tracking-wider">
                {t('vat_config_form_title')}
              </Text>
              <Input
                value={typeConfig.title}
                onChange={(e) => patchType(typeKey, { title: e.target.value })}
                placeholder={t('vat_config_form_title_placeholder')}
                className="rounded-lg h-9"
                disabled={!canEditField}
              />
              <Input
                value={typeConfig.titleEn || ''}
                onChange={(e) => patchType(typeKey, { titleEn: e.target.value })}
                placeholder={t('vat_config_form_title_en_placeholder')}
                className="rounded-lg h-9"
                disabled={!canEditField}
              />
            </div>

            <Divider className="my-4" />

            <div>
              <div className="flex justify-between items-center mb-3">
                <Text strong className="text-sm text-slate-800">
                  {t('vat_config_field_list_title', { name: activeLabel })}
                </Text>
                <Badge
                  count={t('vat_config_field_count', {
                    count: (typeConfig.fields || []).filter((f) => f.enabled).length,
                  })}
                  color="blue"
                />
              </div>
              <SmartTable
                responsiveExpanded={false}
                allowBatchExport={false}
                dataSource={typeConfig.fields}
                columns={tableColumns(typeKey)}
                scroll={{ x: 1900 }}
                pagination={false}
                loading={false}
                rowKey={(r: FieldConfig) => `${typeKey}-${r.key}`}
                size="small"
                bordered
                className="shadow-sm rounded-lg overflow-hidden"
                locale={{ emptyText: t('vat_config_no_fields') }}
              />
              {canAddField && (
                <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 mt-3">
                  <div>
                    <div className="font-bold text-slate-800 text-xs">{t('vat_config_add_row')}</div>
                    <div className="text-[10px] text-slate-500">{t('vat_config_add_row_desc')}</div>
                  </div>
                  <Space size={4}>
                    <Input
                      size="small"
                      className="w-14"
                      inputMode="numeric"
                      value={addCount}
                      onChange={(e) => setAddCount(e.target.value.replace(/[^\d]/g, '').slice(0, 2))}
                      placeholder={t('vat_config_placeholder_add_count')}
                      disabled={!canAddField}
                    />
                    <Button
                      size="small"
                      type="primary"
                      shape="circle"
                      icon={<PlusOutlined />}
                      onClick={() => handleAddFields(typeKey)}
                      disabled={!canAddField}
                    />
                  </Space>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  // Không có quyền VIEW → điều hướng 403 (đổi URL, giữ returnUrl).
  if (!canView) {
    return <Navigate to={errorPath(403)} replace />;
  }

  const activeType = getType(activeTab);
  const previewTypes = enabledTypes;

  const renderVatJsonPreview = () => (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="flex justify-between items-center bg-slate-900 select-none">
        <button
          type="button"
          className="native-action flex flex-1 items-center gap-2.5 px-4 py-3"
          aria-expanded={isJsonbOpen}
          onClick={() => setIsJsonbOpen((v) => !v)}
        >
          <div className="flex items-center gap-1.5 mr-1">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block" />
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" />
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
          </div>
          <CodeOutlined className="text-emerald-400 text-base" />
          <span className="font-bold text-slate-100 text-xs uppercase tracking-wider font-mono">
            {t('vat_config_jsonb_data')}
          </span>
        </button>
        <div className="flex items-center gap-2 py-3 pr-4">
          <Button
            size="small"
            type="text"
            icon={<CopyOutlined className="text-slate-300 text-xs" />}
            onClick={(e) => {
              e.stopPropagation();
              void copyToClipboard(JSON.stringify(config, null, 2));
            }}
            className="text-slate-300 hover:text-white hover:bg-slate-800 text-xs font-mono border border-slate-700/80 rounded px-2"
          >
            {t('vat_config_copy')}
          </Button>
          <Button
            type="text"
            size="small"
            icon={isJsonbOpen ? <UpOutlined className="text-slate-300" /> : <DownOutlined className="text-slate-300" />}
            onClick={(e) => {
              e.stopPropagation();
              setIsJsonbOpen((v) => !v);
            }}
          />
        </div>
      </div>
      {isJsonbOpen && (
        <div className="bg-[#0D1117] p-4">
          <div className="relative group">
            <pre className="p-4 bg-slate-950 text-emerald-400 font-mono text-xs rounded-2xl overflow-auto max-h-[500px] shadow-inner leading-relaxed border border-slate-800 whitespace-pre">
              {JSON.stringify(config, null, 2)}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
  const renderVatFormPreview = () => (
    <>
      <div className="bg-slate-50 p-3 rounded-lg text-xs text-slate-500 mb-6 flex gap-2 items-start border border-slate-100">
        <InfoCircleOutlined className="text-blue-500 mt-0.5" />
        <span>{previewLang === 'en' ? t('vat_config_preview_desc_en') : t('vat_config_preview_desc_vi')}</span>
      </div>

      {/* Simulated Client Interface Mock */}
      <div className="border border-slate-200 rounded-2xl bg-white p-4 shadow-sm relative">
        <div className="absolute top-0 right-0 left-0 h-1.5 bg-blue-600 rounded-t-2xl"></div>

        {/* Simulated Header */}
        <div className="text-center mt-3 mb-5">
          <h4 className="text-sm font-bold text-slate-800 m-0">
            {formatPreviewTitle(activeType?.title, activeType?.titleEn)}
          </h4>
        </div>

        {/* Tab select preview if multiple enabled */}
        {previewTypes.length > 1 && (
          <div className="flex bg-slate-100 p-0.5 rounded-lg mb-4 text-xs">
            {previewTypes.map((t) => (
              <button
                key={t.type}
                className={`flex-1 py-1 rounded-md text-center transition-all font-medium ${activeTab === t.type ? 'bg-white shadow-sm text-blue-600' : 'text-slate-500'}`}
                onClick={() => selectTab(t.type)}
              >
                {pvLabel(t.title, t.titleEn)}
              </button>
            ))}
          </div>
        )}

        {/* Render Fields Preview */}
        <div className="space-y-3">
          {!activeType?.enabled ? (
            <Alert
              type="warning"
              title={t('vat_config_preview_disabled')}
              description={
                previewLang === 'en'
                  ? t('vat_config_preview_disabled_desc_en')
                  : t('vat_config_preview_disabled_desc_vi')
              }
              className="rounded-lg text-xs"
            />
          ) : (
            (activeType?.fields || [])
              .filter((f) => f.enabled)
              .map((field) => (
                <div key={field.key} className="flex flex-col gap-1">
                  {field.type !== 'checkbox' && (
                    <div className="flex justify-between">
                      <label className="text-[11px] font-semibold text-slate-600">
                        {pvLabel(field.label, field.labelEn)}
                      </label>
                      {field.required && (
                        <span className="text-rose-500 text-[10px]">
                          * {previewLang === 'en' ? t('vat_config_required_en') : t('vat_config_required')}
                        </span>
                      )}
                    </div>
                  )}
                  {<VatPreviewInput field={field} previewLang={previewLang} />}
                </div>
              ))
          )}

          {activeType?.enabled && (
            <button className="w-full bg-blue-600 text-white rounded-lg h-9 font-medium text-xs mt-3 opacity-90 cursor-not-allowed flex items-center justify-center gap-1">
              <SaveOutlined /> {previewLang === 'en' ? t('vat_config_submit_en') : t('vat_config_submit_vi')}
            </button>
          )}
        </div>
      </div>
    </>
  );

  const renderVatPreviewPanel = () => (
    <Col xs={24} lg={9}>
      <div className="sticky top-6">
        {canPreview ? (
          <Card
            title={
              <div className="flex items-center gap-2 py-1">
                <EyeOutlined className="text-emerald-600" />
                <span>{t('vat_config_preview_title')}</span>
              </div>
            }
            variant="borderless"
            className="shadow-md rounded-xl border border-slate-100 overflow-hidden"
            extra={
              <div className="flex items-center gap-2">
                <Button
                  size="small"
                  icon={<GlobalOutlined />}
                  onClick={async () => {
                    try {
                      const url = await vatRegistrationService.buildRegistrationUrl({
                        site: '1198',
                        receipt: '0001K7PX1230926',
                        amount: '100000',
                      });
                      // Chỉ mở link nội bộ do BE cấp (chặn javascript:/URL lạ).
                      if (typeof url !== 'string' || !url.startsWith('/')) {
                        throw new Error(t('vat_config_link_invalid'));
                      }
                      window.open(url, '_blank', 'noopener');
                    } catch (err: any) {
                      message.error(err instanceof Error ? err.message : t('vat_config_link_error'));
                    }
                  }}
                >
                  {t('vat_config_public_page')}
                </Button>
                <Button
                  size="small"
                  icon={<CopyOutlined />}
                  onClick={async () => {
                    try {
                      const url = await vatRegistrationService.buildRegistrationUrl({
                        site: '1101',
                        receipt: '0001K7PX1230926',
                        amount: '100000',
                      });
                      await copyToClipboard(window.location.origin + url);
                    } catch (err: any) {
                      message.error(err instanceof Error ? err.message : t('vat_config_link_error'));
                    }
                  }}
                >
                  {t('vat_config_copy_link')}
                </Button>
                <Dropdown
                  menu={{
                    items: [
                      {
                        key: 'vi',
                        label: (
                          <Space>
                            <img
                              src="https://flagcdn.com/w20/vn.png"
                              alt="VN"
                              style={{
                                width: 18,
                              }}
                            />{' '}
                            {t('vat_config_lang_vi')}
                          </Space>
                        ),
                        onClick: () => setPreviewLang('vi'),
                      },
                      {
                        key: 'en',
                        label: (
                          <Space>
                            <img
                              src="https://flagcdn.com/w20/us.png"
                              alt="US"
                              style={{
                                width: 18,
                              }}
                            />{' '}
                            {t('vat_config_lang_en')}
                          </Space>
                        ),
                        onClick: () => setPreviewLang('en'),
                      },
                    ],
                  }}
                  placement="bottomRight"
                  trigger={['click']}
                >
                  <Button
                    size="small"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <img
                      src={previewLang === 'vi' ? 'https://flagcdn.com/w20/vn.png' : 'https://flagcdn.com/w20/us.png'}
                      alt={previewLang}
                      style={{
                        width: 18,
                        height: 'auto',
                        borderRadius: 2,
                      }}
                    />
                    {previewLang === 'vi' ? 'VI' : 'EN'}
                  </Button>
                </Dropdown>
                <div className="flex bg-slate-100 p-1 rounded-lg text-xs font-semibold">
                  <button
                    onClick={() => setPreviewMode('ui')}
                    className={`px-3 py-1 rounded-md transition-all ${previewMode === 'ui' ? 'bg-white shadow-sm text-blue-600 font-bold' : 'text-slate-500 hover:text-slate-800'}`}
                  >
                    {t('vat_config_preview_ui')}
                  </button>
                  <button
                    onClick={() => setPreviewMode('json')}
                    className={`px-3 py-1 rounded-md transition-all ${previewMode === 'json' ? 'bg-white shadow-sm text-blue-600 font-bold' : 'text-slate-500 hover:text-slate-800'}`}
                  >
                    {t('vat_config_preview_jsonb')}
                  </button>
                </div>
              </div>
            }
          >
            {previewMode === 'json' ? renderVatJsonPreview() : renderVatFormPreview()}
          </Card>
        ) : (
          <Alert
            type="info"
            showIcon
            title={t('vat_config_no_permission_preview')}
            className="sticky top-6 rounded-xl"
          />
        )}
      </div>
    </Col>
  );

  return (
    <PageContainer noCard={true}>
      <Row gutter={[24, 24]}>
        {/* Settings Column */}
        <Col xs={24} lg={15}>
          <Card
            title={
              <div className="flex items-center gap-2 py-1">
                <SettingOutlined className="text-blue-600" />
                <span>{t('vat_config_settings_title')}</span>
              </div>
            }
            variant="borderless"
            className="shadow-sm rounded-xl overflow-hidden"
            extra={
              <Space>
                <Button icon={<ReloadOutlined />} onClick={loadConfig} loading={loading} disabled={!canView}>
                  {t('vat_config_refresh')}
                </Button>
                <Button
                  type="primary"
                  icon={<SaveOutlined />}
                  onClick={saveConfig}
                  loading={saving}
                  className="bg-blue-600"
                  disabled={!canSave}
                >
                  {t('vat_config_save')}
                </Button>
              </Space>
            }
          >
            <Tabs
              type="editable-card"
              activeKey={activeTab}
              onChange={selectTab}
              hideAdd={!canAddField}
              onEdit={(targetKey, action) => {
                if (action === 'add') {
                  addTypeForm.resetFields();
                  setIsAddTypeOpen(true);
                } else if (action === 'remove' && typeof targetKey === 'string') {
                  confirmDeleteType(targetKey);
                }
              }}
              items={viewableTypes.map((typeItem) => ({
                key: typeItem.type,
                label: (
                  <div className="flex items-center gap-2 px-1">
                    {typeIcon(typeItem.type)}
                    <span>{typeDisplayName(typeItem)}</span>
                    <span
                      className={`inline-block w-2 h-2 rounded-full ${typeItem.enabled ? 'bg-emerald-500' : 'bg-slate-300'}`}
                      title={typeItem.enabled ? t('vat_config_enabled') : t('vat_config_disabled')}
                    />
                  </div>
                ),
                children: renderTypePanel(typeItem.type),
              }))}
            />
            {viewableTypes.length === 0 && (
              <Alert
                type="info"
                showIcon
                title={t('vat_config_no_viewable_types')}
                className="rounded-lg text-xs mt-2"
              />
            )}
          </Card>
        </Col>

        {/* Real-time Dynamic UI Preview Column */}
        {renderVatPreviewPanel()}
      </Row>

      {/* Modal: Thêm loại đối tượng mới (VD: Hộ kinh doanh) */}
      <Modal
        title={
          <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
            <ShopOutlined className="text-blue-500" />
            <span>{t('vat_config_add_type_modal_title')}</span>
          </div>
        }
        open={isAddTypeOpen}
        onCancel={() => setIsAddTypeOpen(false)}
        footer={null}
        width={520}
        destroyOnHidden
      >
        <Form
          form={addTypeForm}
          layout="vertical"
          initialValues={{ enabled: true }}
          onFinish={handleAddTypeSubmit}
          className="pt-4"
        >
          <Form.Item
            name="key"
            label={<span className="font-semibold text-slate-700">{t('vat_config_add_type_key_label')}</span>}
            rules={[
              { required: true, message: t('vat_config_add_type_key_required') },
              { pattern: /^[a-z0-9-]+$/, message: t('vat_config_add_type_key_pattern') },
              { max: 50, message: t('vat_config_add_type_key_max') },
            ]}
            extra={t('vat_config_add_type_key_extra')}
          >
            <Input placeholder={t('vat_config_add_type_key_placeholder')} className="rounded-lg h-9 font-mono" />
          </Form.Item>
          <Form.Item
            name="title"
            label={<span className="font-semibold text-slate-700">{t('vat_config_add_type_title_vi_label')}</span>}
            rules={[{ required: true, message: t('vat_config_add_type_title_vi_required') }]}
          >
            <Input placeholder={t('vat_config_add_type_title_vi_placeholder')} className="rounded-lg h-9" />
          </Form.Item>
          <Form.Item
            name="titleEn"
            label={<span className="font-semibold text-slate-700">{t('vat_config_add_type_title_en_label')}</span>}
            rules={[{ required: true, message: t('vat_config_add_type_title_en_required') }]}
          >
            <Input placeholder={t('vat_config_add_type_title_en_placeholder')} className="rounded-lg h-9" />
          </Form.Item>
          <Form.Item
            name="cloneFrom"
            label={<span className="font-semibold text-slate-700">{t('vat_config_add_type_clone_label')}</span>}
            extra={t('vat_config_add_type_clone_extra')}
          >
            <Select
              allowClear
              placeholder={t('vat_config_add_type_clone_placeholder')}
              className="w-full h-9"
              options={(config.types || []).map((t) => ({ value: t.type, label: `${typeDisplayName(t)} (${t.type})` }))}
            />
          </Form.Item>
          <Form.Item name="enabled" valuePropName="checked" initialValue={true}>
            <Checkbox className="font-medium text-slate-700">{t('vat_config_add_type_enabled_label')}</Checkbox>
          </Form.Item>
          <div className="flex gap-2 justify-end border-t border-slate-100 pt-4 mt-6">
            <Button onClick={() => setIsAddTypeOpen(false)} className="rounded-lg h-9">
              {t('vat_config_cancel')}
            </Button>
            <Button type="primary" htmlType="submit" className="rounded-lg h-9 bg-blue-600 border-none text-white">
              {t('vat_config_add_type')}
            </Button>
          </div>
        </Form>
      </Modal>
    </PageContainer>
  );
}
