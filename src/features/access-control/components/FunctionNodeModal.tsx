import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Form, Input, InputNumber, Select, Radio, TreeSelect } from 'antd';
import { AppstoreOutlined, BranchesOutlined } from '@ant-design/icons';
import { FunctionNodeDto } from '@/types/accessControlContracts';
import { FunctionNodeFormData } from '@/utils/accessControlModels';
import { getLocalizedFunctionTitle } from '@/utils/accessControlSelectors';
import { accessControlService } from '@/services/accessControlService';

interface FunctionNodeModalProps {
  open: boolean;
  canReorder: boolean;
  canToggle: boolean;
  editingNode: FunctionNodeDto | null;
  parentNode: FunctionNodeDto | null;
  functionTree: FunctionNodeDto[];
  language: string;
  onClose: () => void;
  onSubmit: (data: FunctionNodeFormData) => void;
}

function buildFunctionFormValues(editingNode: FunctionNodeDto | null, parentNode: FunctionNodeDto | null) {
  return editingNode
    ? {
        functionCode: editingNode.functionCode,
        titleVi: editingNode.titleName?.vi || editingNode.functionCode,
        titleEn: editingNode.titleName?.en || editingNode.functionCode,
        type: editingNode.type || 'ACTION',
        parentId: editingNode.parentId ?? null,
        url: editingNode.url || '',
        icon: editingNode.icon || '',
        sortOrder: editingNode.sortOrder ?? 1,
        status: editingNode.status ?? 1,
      }
    : {
        type: parentNode ? accessControlService.getSuggestedChildType(parentNode.type) : 'MODULE',
        functionCode: parentNode ? `${parentNode.functionCode}_` : '',
        parentId: parentNode?.id ?? null,
        sortOrder: accessControlService.getNextChildSortOrder(parentNode?.id ?? null),
        status: 1,
      };
}

function FunctionFormTitle({
  editingNode,
  parentNode,
}: Readonly<Pick<FunctionNodeModalProps, 'editingNode' | 'parentNode'>>) {
  const { t } = useTranslation();
  if (editingNode) return t('access_control_function_edit_modal_title', { code: editingNode.functionCode });
  if (parentNode) return t('access_control_function_add_child_title', { code: parentNode.functionCode });
  return t('access_control_function_add_modal_title');
}

export const FunctionNodeModal: React.FC<FunctionNodeModalProps> = ({
  open,
  canReorder,
  canToggle,
  editingNode,
  parentNode,
  functionTree,
  language,
  onClose,
  onSubmit,
}) => {
  const { t } = useTranslation();
  const [form] = Form.useForm();
  const isEditing = !!editingNode;
  const [treeData, setTreeData] = useState<any[]>([]);

  // Build tree data once when functionTree or editingNode changes
  useEffect(() => {
    const buildTreeSelectData = (nodes: FunctionNodeDto[]): any[] => {
      return nodes.map((node) => ({
        title: `${getLocalizedFunctionTitle(node, language)} (${node.functionCode})`,
        value: node.id,
        key: node.id,
        disabled: node.id === editingNode?.id,
        children: node.children ? buildTreeSelectData(node.children) : undefined,
      }));
    };
    setTreeData(buildTreeSelectData(functionTree));
  }, [functionTree, editingNode, language]);

  // Form population handled exclusively by afterOpenChange for reliability
  const handleAfterOpenChange = (isOpen: boolean) => {
    if (!isOpen) return;
    if (!editingNode) form.resetFields();
    form.setFieldsValue(buildFunctionFormValues(editingNode, parentNode));
  };

  // Build a unique key to force Form re-mount when switching between nodes/parents
  const parentKey = parentNode ? `child-${parentNode.id}` : 'root';
  const formKey = editingNode ? `edit-${editingNode.id}` : `new-${parentKey}`;

  // initialValues for first render after key change
  const initialValues = buildFunctionFormValues(editingNode, parentNode);

  const handleOk = () => {
    form.validateFields().then((values) => {
      onSubmit(values);
    });
  };

  return (
    <Modal
      title={
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center text-base">
            <AppstoreOutlined />
          </div>
          <div>
            <div className="font-bold text-slate-800 text-sm sm:text-base">
              <FunctionFormTitle editingNode={editingNode} parentNode={parentNode} />
            </div>
            <div className="text-xs text-slate-500 font-normal">
              {isEditing ? t('access_control_function_edit_subtitle') : t('access_control_function_add_modal_subtitle')}
            </div>
          </div>
        </div>
      }
      open={open}
      onCancel={onClose}
      onOk={handleOk}
      afterOpenChange={handleAfterOpenChange}
      okText={isEditing ? t('access_control_function_edit_ok') : t('access_control_function_add_ok')}
      cancelText={t('access_control_common_cancel')}
      width={600}
      destroyOnHidden
    >
      <div className="py-2">
        <Form key={formKey} form={form} layout="vertical" preserve={false} initialValues={initialValues}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4">
            <Form.Item
              name="functionCode"
              label={
                <span className="font-semibold text-slate-700 text-xs">{t('access_control_function_code_label')}</span>
              }
              rules={[
                { required: true, message: t('access_control_function_code_required') },
                {
                  pattern: /^\w+$/,
                  message: t('access_control_function_code_pattern'),
                },
              ]}
            >
              <Input
                disabled={isEditing}
                placeholder={t('access_control_function_code_placeholder')}
                onChange={(e) => form.setFieldsValue({ functionCode: e.target.value.toUpperCase() })}
                className="font-mono uppercase"
              />
            </Form.Item>

            <Form.Item
              name="type"
              label={
                <span className="font-semibold text-slate-700 text-xs">{t('access_control_function_type_label')}</span>
              }
              rules={[{ required: true }]}
            >
              <Select
                options={[
                  { value: 'MODULE', label: t('access_control_function_type_module') },
                  { value: 'MENU', label: t('access_control_function_type_menu') },
                  { value: 'PAGE', label: t('access_control_function_type_page') },
                  { value: 'ACTION', label: t('access_control_function_type_action') },
                  { value: 'SECTION', label: t('access_control_function_type_section') },
                  { value: 'FIELD', label: t('access_control_function_type_field') },
                ]}
              />
            </Form.Item>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4">
            <Form.Item
              name="titleVi"
              label={
                <span className="font-semibold text-slate-700 text-xs">
                  {t('access_control_function_title_vi_label')}
                </span>
              }
              rules={[{ required: true, message: t('access_control_function_title_vi_required') }]}
            >
              <Input placeholder={t('access_control_function_title_vi_placeholder')} />
            </Form.Item>

            <Form.Item
              name="titleEn"
              label={
                <span className="font-semibold text-slate-700 text-xs">
                  {t('access_control_function_title_en_label')}
                </span>
              }
              rules={[{ required: true, message: t('access_control_function_title_en_required') }]}
            >
              <Input placeholder={t('access_control_function_title_en_placeholder')} />
            </Form.Item>
          </div>

          <Form.Item
            name="parentId"
            label={
              <span className="font-semibold text-slate-700 text-xs flex items-center gap-1">
                <BranchesOutlined className="text-blue-500" />
                {t('access_control_function_parent_label')}
              </span>
            }
          >
            <TreeSelect
              allowClear
              placeholder={t('access_control_function_parent_placeholder')}
              treeData={treeData}
              treeDefaultExpandAll
              showSearch
            />
          </Form.Item>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4">
            <Form.Item
              name="url"
              label={
                <span className="font-semibold text-slate-700 text-xs">{t('access_control_function_url_label')}</span>
              }
            >
              <Input placeholder={t('access_control_function_url_placeholder')} className="font-mono" />
            </Form.Item>

            <Form.Item
              name="icon"
              label={
                <span className="font-semibold text-slate-700 text-xs">{t('access_control_function_icon_label')}</span>
              }
            >
              <Input placeholder={t('access_control_function_icon_placeholder')} />
            </Form.Item>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4">
            <Form.Item
              name="sortOrder"
              label={
                <span className="font-semibold text-slate-700 text-xs">
                  {t('access_control_function_sort_order_label')}
                </span>
              }
              rules={[{ required: true }]}
            >
              <InputNumber disabled={isEditing && !canReorder} min={1} max={999} className="w-full font-mono" />
            </Form.Item>

            <Form.Item
              name="status"
              label={
                <span className="font-semibold text-slate-700 text-xs">
                  {t('access_control_function_status_label')}
                </span>
              }
              rules={[{ required: true }]}
            >
              <Radio.Group disabled={isEditing && !canToggle}>
                <Radio value={1}>
                  <span className="text-xs text-emerald-700 font-medium">
                    {t('access_control_function_status_active')}
                  </span>
                </Radio>
                <Radio value={0}>
                  <span className="text-xs text-slate-500 font-medium">
                    {t('access_control_function_status_inactive')}
                  </span>
                </Radio>
              </Radio.Group>
            </Form.Item>
          </div>
        </Form>
      </div>
    </Modal>
  );
};

export default FunctionNodeModal;
