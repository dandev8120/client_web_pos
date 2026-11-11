import { copyToClipboard } from '../../utils/clipboard';
import React, { useState, useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Button, Alert, Tabs, Select, Table, Upload, message as antMessage } from 'antd';
import {
  DownloadOutlined,
  UploadOutlined,
  FileExcelOutlined,
  CopyOutlined,
  CheckOutlined,
  DeleteOutlined,
  PlusOutlined,
} from '@ant-design/icons';
import { FunctionNodeDto, RoleResponseDto } from '../../dtos/AccessControlDto';
import { accessControlService } from '../../services/accessControlService';
import { message } from '../../services/toastMessage';

interface ImportExportModalProps {
  open: boolean;
  onClose: () => void;
  functionTree: FunctionNodeDto[];
  roles: RoleResponseDto[];
  roleFunctionCodes: Record<string, string[]>;
  userSubjects: string[];
  subjectKind: 'role' | 'user';
  onImportRoles: (rows: { code: string; name: string; functionCodes: string[] }[]) => void;
  onImportUsers: (rows: { subject: string; functionCodes: string[] }[]) => void;
}

interface RoleRow {
  key: string;
  code: string;
  name: string;
  functionCodes: string[];
}

interface UserRow {
  key: string;
  subject: string;
  functionCodes: string[];
}

function escapeCsv(val: string): string {
  if (val.includes(',') || val.includes('"') || val.includes('\n')) {
    return `"${val.replaceAll("\"", '""')}"`;
  }
  return val;
}

function downloadFile(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: `${mime};charset=utf-8;` });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      result.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result;
}

export const ImportExportModal: React.FC<ImportExportModalProps> = ({
  open,
  onClose,
  functionTree,
  roles,
  roleFunctionCodes,
  userSubjects,
  subjectKind,
  onImportRoles,
  onImportUsers,
}) => {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<string>(subjectKind === 'user' ? 'users' : 'roles');
  const [importRows, setImportRows] = useState<RoleRow[]>([]);
  const [userImportRows, setUserImportRows] = useState<UserRow[]>([]);
  const [copied, setCopied] = useState(false);

  const allFunctionCodes = useMemo(() => {
    const codes: string[] = [];
    const walk = (nodes: FunctionNodeDto[]) => {
      nodes.forEach(n => {
        if (n.status === 1) codes.push(n.functionCode);
        if (n.children) walk(n.children);
      });
    };
    walk(functionTree);
    return codes;
  }, [functionTree]);

  const roleRows: RoleRow[] = useMemo(() => {
    return roles.map(r => ({
      key: r.code,
      code: r.code,
      name: r.name || r.code,
      functionCodes: r.functionCodes || [],
    }));
  }, [roles]);

  const userRows: UserRow[] = useMemo(() => {
    return userSubjects.map(s => ({
      key: s,
      subject: s,
      functionCodes: accessControlService.getUserGrants(s),
    }));
  }, [userSubjects]);

  const handleExportCsv = useCallback(() => {
    const isUser = activeTab === 'users';
    const header = isUser ? 'username,function_codes' : 'role_code,role_name,function_codes';
    const rows = isUser
      ? userRows.map(r => `${escapeCsv(r.subject)},${escapeCsv(r.functionCodes.join(';'))}`)
      : roleRows.map(r => `${escapeCsv(r.code)},${escapeCsv(r.name)},${escapeCsv(r.functionCodes.join(';'))}`);
    const csv = '﻿' + [header, ...rows].join('\n');
    downloadFile(csv, `${isUser ? 'user-grants' : 'role-permissions'}-${new Date().toISOString().slice(0, 10)}.csv`, 'text/csv');
    message.success(t('access_control_import_export_export_csv_success', { count: rows.length }));
  }, [activeTab, userRows, roleRows]);

  const handleExportJson = useCallback(() => {
    const isUser = activeTab === 'users';
    const data = isUser
      ? Object.fromEntries(userRows.map(r => [r.subject, r.functionCodes]))
      : Object.fromEntries(roleRows.map(r => [r.code, r.functionCodes]));
    const json = JSON.stringify(data, null, 2);
    downloadFile(json, `${isUser ? 'user-grants' : 'role-permissions'}-${new Date().toISOString().slice(0, 10)}.json`, 'application/json');
    message.success(t('access_control_import_export_export_json_success', { count: isUser ? userRows.length : roleRows.length }));
  }, [activeTab, userRows, roleRows]);

  const handleCopyJson = useCallback(async () => {
    const isUser = activeTab === 'users';
    const data = isUser
      ? Object.fromEntries(userRows.map(r => [r.subject, r.functionCodes]))
      : Object.fromEntries(roleRows.map(r => [r.code, r.functionCodes]));
    if (!await copyToClipboard(JSON.stringify(data, null, 2), t('access_control_import_export_copy_json_success'))) return;
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, [activeTab, userRows, roleRows]);

  const handleFileImport = useCallback(async (file: File) => {
      const text = await file.text();
      if (!text) return;
      const lines = text.split(/\r?\n/).filter(l => l.trim());
      if (lines.length < 2) {
        antMessage.warning(t('access_control_import_export_file_no_data'));
        return;
      }
      const isUser = activeTab === 'users';
      const header = parseCsvLine(lines[0]);
      const codeIdx = isUser ? header.findIndex(h => h.toLowerCase().includes('user')) : header.findIndex(h => h.toLowerCase().includes('code'));
      const fnIdx = header.findIndex(h => h.toLowerCase().includes('function') || h.toLowerCase().includes('grant'));
      if (codeIdx === -1 || fnIdx === -1) {
        antMessage.error(t('access_control_import_export_file_missing_columns'));
        return;
      }
      const rows: { code: string; name: string; functionCodes: string[] }[] = [];
      const userRowsParsed: { subject: string; functionCodes: string[] }[] = [];
      for (let i = 1; i < lines.length; i++) {
        const cols = parseCsvLine(lines[i]);
        const code = (cols[codeIdx] || '').trim();
        const fns = (cols[fnIdx] || '').trim().split(';').map(s => s.trim()).filter(Boolean);
        if (!code) continue;
        if (isUser) {
          userRowsParsed.push({ subject: code, functionCodes: fns });
        } else {
          const nameIdx = header.findIndex(h => h.toLowerCase().includes('name'));
          rows.push({ code, name: nameIdx >= 0 ? (cols[nameIdx] || '').trim() : code, functionCodes: fns });
        }
      }
      if (isUser) {
        setUserImportRows(userRowsParsed.map((r, i) => ({ ...r, key: `import-${i}` })));
        antMessage.success(t('access_control_import_export_read_user_rows_success', { count: userRowsParsed.length }));
      } else {
        setImportRows(rows.map((r, i) => ({ ...r, key: `import-${i}` })));
        antMessage.success(t('access_control_import_export_read_role_rows_success', { count: rows.length }));
      }
  }, [activeTab]);

  const handleConfirmImport = useCallback(() => {
    if (activeTab === 'users') {
      if (userImportRows.length === 0) {
        antMessage.warning(t('access_control_import_export_no_data_to_import'));
        return;
      }
      onImportUsers(userImportRows);
      setUserImportRows([]);
    } else {
      if (importRows.length === 0) {
        antMessage.warning(t('access_control_import_export_no_data_to_import'));
        return;
      }
      onImportRoles(importRows);
      setImportRows([]);
    }
    onClose();
  }, [activeTab, importRows, userImportRows, onImportRoles, onImportUsers, onClose]);

  const handleAddRow = useCallback(() => {
    if (activeTab === 'users') {
      setUserImportRows(prev => [...prev, { key: `new-${Date.now()}`, subject: '', functionCodes: [] }]);
    } else {
      setImportRows(prev => [...prev, { key: `new-${Date.now()}`, code: '', name: '', functionCodes: [] }]);
    }
  }, [activeTab]);

  const handleDeleteRow = useCallback((key: string) => {
    if (activeTab === 'users') {
      setUserImportRows(prev => prev.filter(r => r.key !== key));
    } else {
      setImportRows(prev => prev.filter(r => r.key !== key));
    }
  }, [activeTab]);

  const handleUpdateRow = useCallback((key: string, field: string, value: any) => {
    if (activeTab === 'users') {
      setUserImportRows(prev => prev.map(r => r.key === key ? { ...r, [field]: value } : r));
    } else {
      setImportRows(prev => prev.map(r => r.key === key ? { ...r, [field]: value } : r));
    }
  }, [activeTab]);

  const roleColumns = [
    {
      title: t('access_control_import_export_col_role_code'),
      dataIndex: 'code',
      key: 'code',
      render: (text: string, record: RoleRow) => (
        <input
          className="w-full px-2 py-1 border border-slate-200 rounded text-xs"
          value={text}
          onChange={e => handleUpdateRow(record.key, 'code', e.target.value)}
          placeholder={t('access_control_import_export_role_code_placeholder')}
        />
      ),
    },
    {
      title: t('access_control_import_export_col_name'),
      dataIndex: 'name',
      key: 'name',
      render: (text: string, record: RoleRow) => (
        <input
          className="w-full px-2 py-1 border border-slate-200 rounded text-xs"
          value={text}
          onChange={e => handleUpdateRow(record.key, 'name', e.target.value)}
          placeholder={t('access_control_import_export_role_name_placeholder')}
        />
      ),
    },
    {
      title: t('access_control_import_export_col_function_codes'),
      dataIndex: 'functionCodes',
      key: 'functionCodes',
      render: (codes: string[], record: RoleRow) => (
        <Select
          mode="tags"
          className="w-full"
          value={codes}
          onChange={val => handleUpdateRow(record.key, 'functionCodes', val)}
          placeholder={t('access_control_import_export_function_codes_placeholder')}
          options={allFunctionCodes.map(c => ({ value: c, label: c }))}
        />
      ),
    },
    {
      title: '',
      key: 'action',
      width: 40,
      render: (_: any, record: RoleRow) => (
        <Button size="small" type="text" danger icon={<DeleteOutlined />} onClick={() => handleDeleteRow(record.key)} />
      ),
    },
  ];

  const userColumns = [
    {
      title: t('access_control_import_export_col_username'),
      dataIndex: 'subject',
      key: 'subject',
      render: (text: string, record: UserRow) => (
        <input
          className="w-full px-2 py-1 border border-slate-200 rounded text-xs"
          value={text}
          onChange={e => handleUpdateRow(record.key, 'subject', e.target.value)}
          placeholder={t('access_control_import_export_username_placeholder')}
        />
      ),
    },
    {
      title: t('access_control_import_export_col_function_codes'),
      dataIndex: 'functionCodes',
      key: 'functionCodes',
      render: (codes: string[], record: UserRow) => (
        <Select
          mode="tags"
          className="w-full"
          value={codes}
          onChange={val => handleUpdateRow(record.key, 'functionCodes', val)}
          placeholder={t('access_control_import_export_function_codes_placeholder')}
          options={allFunctionCodes.map(c => ({ value: c, label: c }))}
        />
      ),
    },
    {
      title: '',
      key: 'action',
      width: 40,
      render: (_: any, record: UserRow) => (
        <Button size="small" type="text" danger icon={<DeleteOutlined />} onClick={() => handleDeleteRow(record.key)} />
      ),
    },
  ];

  return (
    <Modal
      title={
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center text-base">
            <FileExcelOutlined />
          </div>
          <div>
            <div className="font-bold text-slate-800 text-sm sm:text-base">{t('access_control_import_export_modal_title')}</div>
            <div className="text-xs text-slate-500 font-normal">
              {t('access_control_import_export_modal_subtitle')}
            </div>
          </div>
        </div>
      }
      open={open}
      onCancel={onClose}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button key="close" onClick={onClose} className="min-h-[44px]">{t('access_control_import_export_close')}</Button>
          <Button key="copy" icon={copied ? <CheckOutlined /> : <CopyOutlined />} onClick={handleCopyJson} className="min-h-[44px]">
            {t('access_control_import_export_copy_json_button')}
          </Button>
          <Button key="export-csv" icon={<DownloadOutlined />} onClick={handleExportCsv} className="min-h-[44px]">
            {t('access_control_import_export_export_csv_button')}
          </Button>
          <Button key="export-json" icon={<DownloadOutlined />} onClick={handleExportJson} className="min-h-[44px]">
            {t('access_control_import_export_export_json_button')}
          </Button>
        </div>
      }
      width="92vw"
      style={{ maxWidth: 900 }}
      destroyOnHidden
    >
      <div className="py-2">
        <Tabs
          activeKey={activeTab}
          onChange={setActiveTab}
          items={[
            {
              key: 'roles',
              label: t('access_control_import_export_tab_roles'),
              children: (
                <div className="pt-2 space-y-3">
                  <Alert
                    type="info"
                    showIcon
                    title={t('access_control_import_export_csv_format_roles')}
                    className="text-xs"
                  />
                  <div className="flex items-center gap-2 flex-wrap">
                    <Upload
                      accept=".csv"
                      showUploadList={false}
                      beforeUpload={(file) => {
                        handleFileImport(file as File).catch(error => antMessage.error(error instanceof Error ? error.message : String(error)));
                        return false;
                      }}
                    >
                      <Button size="small" icon={<UploadOutlined />}>{t('access_control_import_export_import_csv_button')}</Button>
                    </Upload>
                    <Button size="small" icon={<PlusOutlined />} onClick={handleAddRow}>
                      {t('access_control_import_export_add_row_button')}
                    </Button>
                    <Button
                      size="small"
                      type="primary"
                      onClick={handleConfirmImport}
                      disabled={importRows.length === 0}
                    >
                      {t('access_control_import_export_confirm_import_button', { count: importRows.length })}
                    </Button>
                  </div>
                  <Table<RoleRow>
                    rowKey="key"
                    columns={roleColumns}
                    dataSource={importRows}
                    pagination={false}
                    size="small"
                    scroll={{ x: 'max-content', y: 300 }}
                    locale={{ emptyText: t('access_control_import_export_empty_text') }}
                  />
                </div>
              ),
            },
            {
              key: 'users',
              label: t('access_control_import_export_tab_users'),
              children: (
                <div className="pt-2 space-y-3">
                  <Alert
                    type="info"
                    showIcon
                    title={t('access_control_import_export_csv_format_users')}
                    className="text-xs"
                  />
                  <div className="flex items-center gap-2 flex-wrap">
                    <Upload
                      accept=".csv"
                      showUploadList={false}
                      beforeUpload={(file) => {
                        handleFileImport(file as File).catch(error => antMessage.error(error instanceof Error ? error.message : String(error)));
                        return false;
                      }}
                    >
                      <Button size="small" icon={<UploadOutlined />}>{t('access_control_import_export_import_csv_button')}</Button>
                    </Upload>
                    <Button size="small" icon={<PlusOutlined />} onClick={handleAddRow}>
                      {t('access_control_import_export_add_row_button')}
                    </Button>
                    <Button
                      size="small"
                      type="primary"
                      onClick={handleConfirmImport}
                      disabled={userImportRows.length === 0}
                    >
                      {t('access_control_import_export_confirm_import_button', { count: userImportRows.length })}
                    </Button>
                  </div>
                  <Table<UserRow>
                    rowKey="key"
                    columns={userColumns}
                    dataSource={userImportRows}
                    pagination={false}
                    size="small"
                    scroll={{ x: 'max-content', y: 300 }}
                    locale={{ emptyText: t('access_control_import_export_empty_text') }}
                  />
                </div>
              ),
            },
          ]}
        />
      </div>
    </Modal>
  );
};

export default ImportExportModal;
