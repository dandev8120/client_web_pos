import React from 'react';
import { Modal, Form, Input, Select, Radio, Alert } from 'antd';
import { TeamOutlined, CopyOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { RoleResponseDto } from '@/types/accessControlContracts';
import { RoleFormData } from '@/utils/accessControlModels';

interface RoleFormModalProps {
  open: boolean;
  editingRole: RoleResponseDto | null;
  roles: RoleResponseDto[];
  cloneFromRoleCode?: string;
  onClose: () => void;
  onSubmit: (data: RoleFormData) => void;
}

export const RoleFormModal: React.FC<RoleFormModalProps> = ({
  open,
  editingRole,
  roles,
  cloneFromRoleCode,
  onClose,
  onSubmit,
}) => {
  const { t } = useTranslation();
  const [form] = Form.useForm();
  const isEditing = !!editingRole;

  // Form population handled exclusively by afterOpenChange for reliability
  // with Modal + Form combinations

  const handleAfterOpenChange = (isOpen: boolean) => {
    if (isOpen) {
      if (editingRole) {
        form.setFieldsValue({
          code: editingRole.code,
          name: editingRole.name,
          description: editingRole.description,
          status: editingRole.status || 'active',
        });
      } else {
        form.resetFields();
        form.setFieldsValue({
          status: 'active',
          cloneFromRoleCode: cloneFromRoleCode || undefined,
        });
      }
    }
  };

  const handleOk = () => {
    form.validateFields().then((values) => {
      onSubmit(values);
    });
  };

  // Build a unique key to force Form re-mount when switching between roles
  const formKey = editingRole ? `edit-${editingRole.code}` : `new-${cloneFromRoleCode || 'fresh'}`;

  return (
    <Modal
      title={
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center text-base">
            <TeamOutlined />
          </div>
          <div>
            <div className="font-bold text-slate-800 text-sm sm:text-base">
              {isEditing
                ? t('access_control_role_edit_modal_title', { code: editingRole?.code })
                : t('access_control_role_add_modal_title')}
            </div>
            <div className="text-xs text-slate-500 font-normal">
              {isEditing ? t('access_control_role_edit_modal_subtitle') : t('access_control_role_add_modal_subtitle')}
            </div>
          </div>
        </div>
      }
      open={open}
      onCancel={onClose}
      onOk={handleOk}
      afterOpenChange={handleAfterOpenChange}
      okText={isEditing ? t('access_control_role_edit_ok') : t('access_control_role_add_ok')}
      cancelText={t('access_control_common_cancel')}
      width={540}
      destroyOnHidden
    >
      <div className="py-2">
        {editingRole?.isSystemRole && (
          <Alert type="warning" showIcon title={t('access_control_role_system_warning')} className="mb-4 text-xs" />
        )}

        <Form
          key={formKey}
          form={form}
          layout="vertical"
          preserve={false}
          initialValues={
            editingRole
              ? {
                  code: editingRole.code,
                  name: editingRole.name,
                  description: editingRole.description,
                  status: editingRole.status || 'active',
                }
              : {
                  status: 'active',
                  cloneFromRoleCode: cloneFromRoleCode,
                }
          }
        >
          <Form.Item
            name="code"
            label={<span className="font-semibold text-slate-700 text-xs">{t('access_control_role_code_label')}</span>}
            rules={[
              { required: true, message: t('access_control_role_code_required') },
              {
                pattern: /^\w+$/,
                message: t('access_control_role_code_pattern'),
              },
            ]}
          >
            <Input
              placeholder={t('access_control_role_code_placeholder')}
              disabled={isEditing}
              onChange={(e) => form.setFieldsValue({ code: e.target.value.toUpperCase() })}
              className="font-mono uppercase"
            />
          </Form.Item>

          <Form.Item
            name="name"
            label={<span className="font-semibold text-slate-700 text-xs">{t('access_control_role_name_label')}</span>}
            rules={[{ required: true, message: t('access_control_role_name_required') }]}
          >
            <Input placeholder={t('access_control_role_name_placeholder')} />
          </Form.Item>

          <Form.Item
            name="description"
            label={
              <span className="font-semibold text-slate-700 text-xs">{t('access_control_role_description_label')}</span>
            }
          >
            <Input.TextArea rows={3} placeholder={t('access_control_role_description_placeholder')} />
          </Form.Item>

          {!isEditing && (
            <Form.Item
              name="cloneFromRoleCode"
              label={
                <span className="font-semibold text-slate-700 text-xs flex items-center gap-1">
                  <CopyOutlined className="text-purple-500" />
                  {t('access_control_role_clone_label')}
                </span>
              }
            >
              <Select
                placeholder={t('access_control_role_clone_placeholder')}
                allowClear
                options={roles.map((r) => ({
                  value: r.code,
                  label: `${r.name || r.code} (${r.code})`,
                }))}
              />
            </Form.Item>
          )}

          <Form.Item
            name="status"
            label={
              <span className="font-semibold text-slate-700 text-xs">{t('access_control_role_status_label')}</span>
            }
            rules={[{ required: true }]}
          >
            <Radio.Group>
              <Radio value="active">
                <span className="text-xs text-emerald-700 font-medium">{t('access_control_role_status_active')}</span>
              </Radio>
              <Radio value="inactive">
                <span className="text-xs text-slate-500 font-medium">{t('access_control_role_status_inactive')}</span>
              </Radio>
            </Radio.Group>
          </Form.Item>
        </Form>
      </div>
    </Modal>
  );
};

export default RoleFormModal;
