import React, { useEffect, useState } from 'react';
import { Badge, Button, Input, Modal, Select, Space, Switch, Table, Tooltip } from 'antd';
import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  DeleteOutlined,
  DownloadOutlined,
  PlusOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import {
  KIND_LABEL,
  KIND_PAPER,
  fetchPrinterInfo,
  findDuplicateDevices,
  newDevice,
  savePrinterConfig,
  testPrinterConnection,
  type DevicePaper,
  type PrinterConfig,
  type PrinterDevice,
  type PrinterKind,
  type PrinterStatus,
} from '@/services/printerService';
import { message } from '@/components/feedback/toastMessage';

const PRINTER_STATUS_TAGS = new Map<unknown, 'success' | 'error'>([
  ['online', 'success'],
  ['offline', 'error'],
]);

interface PrinterConfigModalProps {
  open: boolean;
  config: PrinterConfig;
  statuses: Record<string, PrinterStatus>;
  onClose: () => void;
  onSave: (config: PrinterConfig, statuses: Record<string, PrinterStatus>) => void;
  onTestPdf?: () => void;
}

const statusDot = (status: PrinterStatus, error?: string) => {
  const dot = (
    <span style={{ cursor: status === 'offline' && error ? 'pointer' : 'default' }}>
      <Badge status={PRINTER_STATUS_TAGS.get(status) ?? 'default'} />
    </span>
  );
  if (status === 'offline' && error) {
    return (
      <Tooltip title={error} trigger={['hover', 'click']}>
        {dot}
      </Tooltip>
    );
  }
  return dot;
};

// 1 modal chung cho nhiều máy in: mỗi dòng 1 thiết bị (tên, loại, khổ, IP, port).
// Lưu xong test kết nối luôn từng máy, xanh là OK.
export const PrinterConfigModal: React.FC<PrinterConfigModalProps> = ({
  open,
  config,
  statuses,
  onClose,
  onSave,
  onTestPdf,
}) => {
  const [devices, setDevices] = useState<PrinterDevice[]>([]);
  const [autoCut, setAutoCut] = useState(true);
  const [copyCount, setCopyCount] = useState(1);
  const [rowStatus, setRowStatus] = useState<Record<string, PrinterStatus>>({});
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [testingIds, setTestingIds] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDevices(config.devices.map((d) => ({ ...d })));
    setAutoCut(config.autoCut);
    setCopyCount(config.copyCount);
    setRowStatus({ ...statuses });
    setRowErrors({});
    setTestingIds([]);
  }, [config.autoCut, config.copyCount, config.devices, open, statuses]);

  const patchDevice = (id: string, patch: Partial<PrinterDevice>) => {
    setDevices((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  };

  // Sửa thông số kết nối (loại/khổ/IP/port) là trạng thái cũ hết hiệu lực.
  const patchConnection = (id: string, patch: Partial<PrinterDevice>) => {
    setDevices((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)));
    setRowStatus((prev) => ({ ...prev, [id]: 'unknown' }));
    setRowErrors((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const handleKindChange = (id: string, kind: PrinterKind) => {
    // Đổi loại là khổ giấy tự map theo, vẫn chọn lại được tay.
    patchConnection(id, { kind, paperWidth: KIND_PAPER[kind] });
  };

  const [addCount, setAddCount] = useState('');

  // Ô số dòng rỗng -> thêm 1 dòng, có giá trị N -> thêm N dòng.
  const handleAdd = () => {
    const n = Math.min(10, Math.max(1, Number.parseInt(addCount, 10) || 1));
    setDevices((prev) => [...prev, ...Array.from({ length: n }, () => newDevice('K80'))]);
  };

  const handleDelete = (id: string) => {
    setDevices((prev) => prev.filter((d) => d.id !== id));
  };

  const handleMove = (index: number, dir: -1 | 1) => {
    setDevices((prev) => {
      const next = [...prev];
      const target = index + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const displayName = (device: PrinterDevice) => device.name.trim() || device.ip.trim() || 'Máy chưa đặt tên';

  // TEST là lấy luôn thông tin máy để đưa lên tên (không cần nút riêng).
  // Lấy được model thì tự điền tên + lưu info JSON, không lấy được mới đặt tay.
  const handleTestRow = async (device: PrinterDevice) => {
    if (!device.ip.trim()) {
      message.warning('Chưa nhập IP.');
      return;
    }
    setTestingIds((prev) => [...prev, device.id]);
    try {
      await testPrinterConnection(device, autoCut);
      try {
        const info = await fetchPrinterInfo(device);
        if (info.model) {
          patchDevice(device.id, { name: info.model.slice(0, 40), info });
        } else {
          patchDevice(device.id, { info });
        }
      } catch {
        // Không lấy được tên thì giữ tên tay, test OK thì vẫn tính Online.
      }
      setRowStatus((prev) => ({ ...prev, [device.id]: 'online' }));
      setRowErrors((prev) => {
        const next = { ...prev };
        delete next[device.id];
        return next;
      });
      message.success(`${displayName(device)} nhận lệnh OK`);
    } catch (err: any) {
      const reason = err?.message || `${displayName(device)} kết nối thất bại.`;
      setRowStatus((prev) => ({ ...prev, [device.id]: 'offline' }));
      setRowErrors((prev) => ({ ...prev, [device.id]: reason }));
      message.error(reason);
    } finally {
      setTestingIds((prev) => prev.filter((id) => id !== device.id));
    }
  };

  // Lưu: chỉ test máy nào chưa Online. OK hết thì đóng modal, còn máy lỗi thì
  // giữ modal để kiểm tra thủ công riêng máy đó.
  const handleSave = async () => {
    const missing = devices.filter((d) => !d.ip.trim());
    if (missing.length > 0) {
      message.warning(`Còn ${missing.length} dòng chưa nhập IP.`);
      return;
    }
    const duplicates = findDuplicateDevices(devices);
    if (duplicates.length > 0) {
      message.warning(
        `Trùng thiết bị: ${duplicates.map((g) => g.map((d) => d.name.trim() || d.ip.trim()).join(', ')).join(' | ')}. Xóa bớt dòng trùng rồi lưu lại.`,
      );
      return;
    }
    const next: PrinterConfig = {
      devices: devices.map((d, i) => ({
        ...d,
        name: d.name.trim() || `Máy ${i + 1}`,
        info: d.info || { source: 'manual' as const },
      })),
      autoCut,
      copyCount,
    };
    setDevices(next.devices);
    const merged: Record<string, PrinterStatus> = { ...rowStatus };
    const mergedErrors: Record<string, string> = { ...rowErrors };
    const toTest = next.devices.filter((d) => merged[d.id] !== 'online');
    setIsSaving(true);
    await Promise.all(
      toTest.map(async (device) => {
        setTestingIds((prev) => [...prev, device.id]);
        try {
          await testPrinterConnection(device, autoCut);
          merged[device.id] = 'online';
          delete mergedErrors[device.id];
        } catch (err: any) {
          merged[device.id] = 'offline';
          mergedErrors[device.id] = err?.message || 'Kết nối thất bại.';
        } finally {
          setTestingIds((prev) => prev.filter((id) => id !== device.id));
        }
      }),
    );
    setRowStatus(merged);
    setRowErrors(mergedErrors);
    setIsSaving(false);
    savePrinterConfig(next, merged);
    onSave(next, merged);
    const failed = next.devices.filter((d) => merged[d.id] !== 'online');
    if (failed.length === 0) {
      message.success(`Đã lưu ${next.devices.length} máy in, tất cả Online.`);
      onClose();
    } else {
      message.warning(
        `${failed.length} máy chưa kết nối được (${failed.map((d) => d.name).join(', ')}). Kiểm tra lại từng máy.`,
      );
    }
  };

  const columns = [
    {
      title: 'Tên máy',
      dataIndex: 'name',
      width: 130,
      render: (_: any, record: PrinterDevice) => (
        <Input
          size="small"
          value={record.name}
          onChange={(e) => patchDevice(record.id, { name: e.target.value })}
          placeholder="VD: Quầy 1"
        />
      ),
    },
    {
      title: 'Loại',
      dataIndex: 'kind',
      width: 120,
      render: (_: any, record: PrinterDevice) => (
        <Select
          size="small"
          className="w-full"
          value={record.kind}
          onChange={(value) => handleKindChange(record.id, value as PrinterKind)}
          options={[
            { label: 'K57', value: 'K57' },
            { label: 'K80', value: 'K80' },
            { label: 'A4', value: 'A4' },
          ]}
        />
      ),
    },
    {
      title: 'Khổ giấy',
      dataIndex: 'paperWidth',
      width: 120,
      render: (_: any, record: PrinterDevice) => (
        <Select
          size="small"
          className="w-full"
          value={record.paperWidth}
          onChange={(value) => patchConnection(record.id, { paperWidth: value as DevicePaper })}
          options={[
            { label: 'K80 - 80mm', value: 'k80' },
            { label: 'K57 - 57mm', value: 'k57' },
            { label: 'A4 - 210mm', value: 'a4' },
          ]}
        />
      ),
    },
    {
      title: 'IP',
      dataIndex: 'ip',
      width: 140,
      render: (_: any, record: PrinterDevice) => (
        <Input
          size="small"
          value={record.ip}
          onChange={(e) => patchConnection(record.id, { ip: e.target.value })}
          placeholder="192.168.x.x"
        />
      ),
    },
    {
      title: 'Port',
      dataIndex: 'port',
      width: 80,
      render: (_: any, record: PrinterDevice) => (
        <Input
          size="small"
          value={record.port}
          onChange={(e) => patchConnection(record.id, { port: e.target.value })}
        />
      ),
    },
    {
      title: 'Trạng thái',
      dataIndex: 'id',
      width: 110,
      render: (_: any, record: PrinterDevice) => (
        <Space size={6}>
          {statusDot(rowStatus[record.id] || 'unknown', rowErrors[record.id])}
          <Tooltip title="Kiểm tra">
            <Button
              size="small"
              shape="circle"
              icon={<ReloadOutlined />}
              loading={testingIds.includes(record.id)}
              onClick={() => handleTestRow({ ...record })}
            />
          </Tooltip>
        </Space>
      ),
    },
    {
      title: '',
      dataIndex: 'actions',
      width: 110,
      render: (_: any, record: PrinterDevice, index: number) => (
        <Space size={2}>
          <Tooltip title="Lên">
            <Button
              size="small"
              type="text"
              icon={<ArrowUpOutlined />}
              disabled={index === 0}
              onClick={() => handleMove(index, -1)}
            />
          </Tooltip>
          <Tooltip title="Xuống">
            <Button
              size="small"
              type="text"
              icon={<ArrowDownOutlined />}
              disabled={index === devices.length - 1}
              onClick={() => handleMove(index, 1)}
            />
          </Tooltip>
          <Tooltip title="Xóa máy">
            <Button size="small" type="text" danger icon={<DeleteOutlined />} onClick={() => handleDelete(record.id)} />
          </Tooltip>
        </Space>
      ),
    },
  ];

  const duplicateGroups = findDuplicateDevices(devices);
  const duplicateIds = new Set(duplicateGroups.flat().map((d) => d.id));

  return (
    <Modal
      title={<span className="font-bold">Cấu hình máy in</span>}
      open={open}
      onCancel={onClose}
      width={860}
      centered
      footer={[
        <Button key="close" onClick={onClose}>
          Đóng
        </Button>,
        ...(onTestPdf
          ? [
              <Button key="testpdf" icon={<DownloadOutlined />} onClick={onTestPdf}>
                Test PDF
              </Button>,
            ]
          : []),
        <Button key="save" type="primary" loading={isSaving} onClick={handleSave}>
          Lưu cấu hình
        </Button>,
      ]}
    >
      <div className="space-y-3 text-xs">
        <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-blue-800">
          Mỗi dòng 1 máy in. Bấm <strong>test</strong> là lấy luôn tên máy từ IP (không được mới đặt tay). Đổi{' '}
          <strong>Loại</strong> ({Object.values(KIND_LABEL).join(' / ')}) là <strong>Khổ giấy</strong> tự map theo, vẫn
          chọn lại được tay. <strong>Lưu</strong> chỉ test máy chưa Online; lỗi máy nào thì giữ modal lại để sửa.
          <br />
          <strong>In nhanh</strong> bắn text trực tiếp tới IP máy in, tab nào cũng in được. Muốn ra đúng preview 100%
          thì dùng nút <strong>PDF</strong>.
        </div>

        {duplicateGroups.length > 0 && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-2 text-red-700">
            Trùng thiết bị:{' '}
            {duplicateGroups.map((g) => g.map((d) => d.name.trim() || d.ip.trim()).join(', ')).join(' | ')}. Mỗi IP:Port
            chỉ được 1 dòng.
          </div>
        )}

        <style>{`:root .printer-config-table .ant-table-tbody > .printer-dup-row > td { background: #fef2f2; }`}</style>
        <Table
          className="printer-config-table"
          size="small"
          rowKey="id"
          pagination={false}
          scroll={{ x: 860 }}
          dataSource={devices}
          columns={columns as any}
          locale={{ emptyText: 'Chưa có máy in nào. Bấm "+" để thêm.' }}
          rowClassName={(record) => (duplicateIds.has((record as PrinterDevice).id) ? 'printer-dup-row' : '')}
        />

        <div className="grid grid-cols-3 gap-3">
          <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div>
              <div className="font-bold text-slate-800">Tự động cắt giấy</div>
              <div className="text-[10px] text-slate-500">Gửi lệnh ESC/POS GS V B 0 sau khi in.</div>
            </div>
            <Switch checked={autoCut} onChange={setAutoCut} />
          </div>
          <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="font-bold text-slate-800">Số liên</div>
            <Select
              className="w-28"
              size="small"
              value={copyCount}
              onChange={setCopyCount}
              options={[
                { label: '1 bản', value: 1 },
                { label: '2 bản', value: 2 },
                { label: '3 bản', value: 3 },
              ]}
            />
          </div>
          <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div>
              <div className="font-bold text-slate-800">Thêm máy</div>
              <div className="text-[10px] text-slate-500">Trống là 1 dòng, nhập số là thêm bấy nhiêu.</div>
            </div>
            <Space size={4}>
              <Input
                size="small"
                className="w-14"
                inputMode="numeric"
                value={addCount}
                onChange={(e) => setAddCount(e.target.value.replace(/[^\d]/g, '').slice(0, 2))}
                placeholder="1"
              />
              <Button size="small" type="primary" shape="circle" icon={<PlusOutlined />} onClick={handleAdd} />
            </Space>
          </div>
        </div>
      </div>
    </Modal>
  );
};

export default PrinterConfigModal;
