import React, { useState } from 'react';
import { Modal, Input, Button, Space, Alert, Typography, Radio } from 'antd';
import { FileTextOutlined, ImportOutlined, CheckCircleOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { message } from '../../services/toastMessage';
import { ImportJsonbPayload } from './accessControlTypes';

const { Text } = Typography;

interface ImportJsonbModalProps {
  open: boolean;
  onClose: () => void;
  onImport: (payload: ImportJsonbPayload, mode: 'overwrite' | 'merge') => void;
}

const sampleJsonbTemplate = JSON.stringify(
  {
    functionTree: [
      {
        id: 'demo-module-id',
        functionCode: 'DEMO_MODULE',
        titleName: { vi: 'Module Mẫu', en: 'Demo Module' },
        type: 'MODULE',
        level: 1,
        parentId: null,
        pathId: '/demo-module-id/',
        pathCode: '/DEMO_MODULE/',
        icon: 'appstore',
        url: '/demo',
        sortOrder: 99,
        status: 1,
        children: [],
      },
    ],
    roleFunctionCodes: {
      STORE_MANAGER: ['DEMO_MODULE'],
    },
  },
  null,
  2
);

export const ImportJsonbModal: React.FC<ImportJsonbModalProps> = ({ open, onClose, onImport }) => {
  const { t } = useTranslation();
  const [jsonText, setJsonText] = useState<string>('');
  const [importMode, setImportMode] = useState<'overwrite' | 'merge'>('merge');
  const [errorMsg, setErrorMsg] = useState<string>('');

  const handleApply = () => {
    setErrorMsg('');
    if (!jsonText.trim()) {
      setErrorMsg(t('access_control_import_jsonb_empty_input'));
      return;
    }

    try {
      const parsed = JSON.parse(jsonText);
      let payload: ImportJsonbPayload = {};

      if (Array.isArray(parsed)) {
        // If array, determine if it is functionTree or roles
        if (parsed.length > 0 && parsed[0].functionCode) {
          payload.functionTree = parsed;
        } else if (parsed.length > 0 && parsed[0].code) {
          payload.roles = parsed;
        } else {
          setErrorMsg(t('access_control_import_jsonb_invalid_array'));
          return;
        }
      } else if (typeof parsed === 'object' && parsed !== null) {
        if (parsed.functionTree || parsed.roleFunctionCodes || parsed.roles) {
          payload = parsed;
        } else {
          // Assume it is roleFunctionCodes map { ROLE: ['CODE1', 'CODE2'] }
          payload.roleFunctionCodes = parsed;
        }
      }

      onImport(payload, importMode);
      message.success(t('access_control_import_jsonb_success'));
      onClose();
      setJsonText('');
    } catch (e: any) {
      setErrorMsg(t('access_control_import_jsonb_invalid_json', { message: e.message }));
    }
  };

  const handleLoadSample = () => {
    setJsonText(sampleJsonbTemplate);
    setErrorMsg('');
    message.info(t('access_control_import_jsonb_load_sample_success'));
  };

  return (
    <Modal
      title={
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center text-base">
            <ImportOutlined />
          </div>
          <div>
            <div className="font-bold text-slate-800 text-sm sm:text-base">{t('access_control_import_jsonb_modal_title')}</div>
            <div className="text-xs text-slate-500 font-normal">
              {t('access_control_import_jsonb_modal_subtitle')}
            </div>
          </div>
        </div>
      }
      open={open}
      onCancel={onClose}
      onOk={handleApply}
      okText={t('access_control_import_jsonb_confirm_button')}
      cancelText={t('access_control_common_cancel')}
      width={680}
      destroyOnHidden
    >
      <div className="space-y-3 py-2">
        <Alert
          type="info"
          showIcon
          message={t('access_control_import_jsonb_alert')}
          className="text-xs"
        />

        {errorMsg && (
          <Alert type="error" showIcon message={errorMsg} className="text-xs" />
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-700">{t('access_control_import_jsonb_mode_label')}</span>
            <Radio.Group
              value={importMode}
              onChange={e => setImportMode(e.target.value)}
              size="small"
            >
              <Radio.Button value="merge">{t('access_control_import_jsonb_mode_merge')}</Radio.Button>
              <Radio.Button value="overwrite">{t('access_control_import_jsonb_mode_overwrite')}</Radio.Button>
            </Radio.Group>
          </div>

          <Button size="small" icon={<FileTextOutlined />} onClick={handleLoadSample} className="text-xs">
            {t('access_control_import_jsonb_load_sample_button')}
          </Button>
        </div>

        <div>
          <Input.TextArea
            rows={14}
            value={jsonText}
            onChange={e => {
              setJsonText(e.target.value);
              if (errorMsg) setErrorMsg('');
            }}
            placeholder={t('access_control_import_jsonb_placeholder')}
            className="font-mono text-xs"
          />
        </div>
      </div>
    </Modal>
  );
};

export default ImportJsonbModal;
