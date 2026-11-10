import { subscribeLocalStorage } from '../utils/subscribeLocalStorage';
import { getAxiosErrorMessage, httpClient } from '../api/httpClient';
import { STORAGE_KEYS } from '../constants/storageKeys';

// 1 modal chung quản lý nhiều máy in. Khổ giấy khác nhau -> thiết bị khác nhau.
export type PrinterKind = 'K57' | 'K80' | 'A4';
export type DevicePaper = 'k57' | 'k80' | 'a4';
export type PrinterStatus = 'unknown' | 'online' | 'offline';

export interface PrinterInfo {
  model?: string | null;
  hex?: string;
  bytes?: number;
  fetchedAt?: string;
  source: 'auto' | 'manual';
}

export interface PrinterDevice {
  id: string;
  name: string;
  kind: PrinterKind;
  paperWidth: DevicePaper;
  ip: string;
  port: string;
  info?: PrinterInfo;
}

export interface PrinterConfig {
  devices: PrinterDevice[];
  autoCut: boolean;
  copyCount: number;
}

export type PrintSide = 'thermal' | 'a4';

export const KIND_PAPER: Record<PrinterKind, DevicePaper> = { K57: 'k57', K80: 'k80', A4: 'a4' };
export const KIND_LABEL: Record<PrinterKind, string> = { K57: 'K57 - 57mm', K80: 'K80 - 80mm', A4: 'A4' };

export const isThermalKind = (kind: PrinterKind) => kind === 'K57' || kind === 'K80';
export const sideOf = (kind: PrinterKind): PrintSide => (isThermalKind(kind) ? 'thermal' : 'a4');

export function newDevice(kind: PrinterKind = 'K80'): PrinterDevice {
  const id = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `printer-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  // Tên để trống: ưu tiên lấy tự động từ IP, không lấy được mới đặt tay.
  return { id, name: '', kind, paperWidth: KIND_PAPER[kind], ip: '', port: '9100' };
}

const CONFIG_KEY = STORAGE_KEYS.PRINTER_CONFIG;
export const PRINTER_CONFIG_UPDATED_EVENT = 'printer-config-updated';

export function subscribePrinterConfig(onChange: () => void): () => void {
  return subscribeLocalStorage([CONFIG_KEY], onChange, PRINTER_CONFIG_UPDATED_EVENT);
}

function sanitizeDevice(raw: any, index: number): PrinterDevice | null {
  if (!raw || typeof raw !== 'object') return null;
  const kind: PrinterKind = raw.kind === 'K57' || raw.kind === 'A4' ? raw.kind : 'K80';
  const paper: DevicePaper = raw.paperWidth === 'k57' || raw.paperWidth === 'a4' ? raw.paperWidth : 'k80';
  const info = raw.info && typeof raw.info === 'object' ? raw.info : undefined;
  return {
    id: String(raw.id || `printer-${Date.now()}-${index}`),
    name: String(raw.name || ''),
    kind,
    paperWidth: paper,
    ip: String(raw.ip || raw.printerIp || '').trim(),
    port: String(raw.port || raw.printerPort || '9100').trim(),
    ...(info ? { info: { source: 'manual' as const, ...info } } : {}),
  };
}

// Đọc cấu hình, tự migrate từ cấu hình 1 máy cũ {printerType, printerIp, ...}.
export function loadPrinterConfig(): PrinterConfig {
  const fallback: PrinterConfig = { devices: [], autoCut: true, copyCount: 1 };
  try {
    const saved = localStorage.getItem(CONFIG_KEY);
    if (!saved) return fallback;
    const parsed = JSON.parse(saved);
    if (Array.isArray(parsed.devices)) {
      return {
        devices: parsed.devices.map(sanitizeDevice).filter(Boolean) as PrinterDevice[],
        autoCut: parsed.autoCut !== false,
        copyCount: Number(parsed.copyCount) || 1,
      };
    }
    // Dạng cũ 1 máy: đổi thành 1 thiết bị trong list.
    if (parsed.printerIp || parsed.ip) {
      const paper = parsed.paperWidth === 'k57' ? 'k57' : 'k80';
      return {
        devices: [{
          id: 'printer-legacy-1',
          name: 'Máy 1',
          kind: paper === 'k57' ? 'K57' : 'K80',
          paperWidth: paper,
          ip: String(parsed.printerIp || parsed.ip || '').trim(),
          port: String(parsed.printerPort || parsed.port || '9100').trim(),
        }],
        autoCut: parsed.autoCut !== false,
        copyCount: Number(parsed.copyCount || parsed.copies) || 1,
      };
    }
    return fallback;
  } catch {
    return fallback;
  }
}

export function savePrinterConfig(config: PrinterConfig, statuses?: Record<string, PrinterStatus>) {
  localStorage.setItem(CONFIG_KEY, JSON.stringify({
    devices: config.devices,
    autoCut: config.autoCut,
    copyCount: config.copyCount,
    ...(statuses ? { statuses } : {}),
  }));
  window.dispatchEvent(new Event(PRINTER_CONFIG_UPDATED_EVENT));
}

// Trạng thái Online/Lỗi lưu chung để mọi màn hình (bill, theme settings)
// đều biết máy nào fail -> coi như không có máy đó.
export function loadPrinterStatuses(): Record<string, PrinterStatus> {
  try {
    const saved = localStorage.getItem(CONFIG_KEY);
    if (!saved) return {};
    const parsed = JSON.parse(saved);
    if (parsed.statuses && typeof parsed.statuses === 'object') {
      const out: Record<string, PrinterStatus> = {};
      for (const [id, s] of Object.entries(parsed.statuses)) {
        if (s === 'online' || s === 'offline') out[id] = s;
      }
      return out;
    }
    return {};
  } catch {
    return {};
  }
}

const clampCopies = (n: any) => Math.min(3, Math.max(1, Number(n) || 1));

function deviceLabel(device: PrinterDevice) {
  return `${device.name || 'Máy in'} (${device.ip}:${device.port || 9100})`;
}

// Test 1 máy: chỉ cần biết có nhận lệnh không (không in bill thật).
export async function testPrinterConnection(device: PrinterDevice, autoCut: boolean): Promise<void> {
  const host = device.ip.trim();
  const port = Number(device.port || 9100);
  try {
    const response = await httpClient.post('/api/printer/test', {
      host,
      port,
      paperWidth: device.paperWidth.toUpperCase(),
      autoCut,
      copies: 1,
      receiptNumber: 'TEST',
      content: [
        'BITIS - TEST MAY IN',
        `Loai: ${device.kind}`,
        `May in: ${host}:${port}`,
        `Thoi gian: ${new Date().toLocaleString('vi-VN')}`,
        'OK - May in nhan lenh',
      ].join('\n'),
    });
    if (response.data?.success === false) {
      throw new Error(response.data?.message || `Không thể kết nối ${host}:${port}`);
    }
  } catch (err) {
    throw new Error(getAxiosErrorMessage(err, `Không thể kết nối ${host}:${port}`).message);
  }
}

// Lấy thông tin máy từ IP (model/serial). Không in gì ra giấy.
// Không lấy được -> người dùng tự đặt tên tay.
export async function fetchPrinterInfo(device: PrinterDevice): Promise<PrinterInfo> {
  const host = device.ip.trim();
  const port = Number(device.port || 9100);
  try {
    const response = await httpClient.post('/api/printer/info', { host, port });
    if (response.data?.success === false) {
      throw new Error(response.data?.message || `Không lấy được thông tin ${host}:${port}`);
    }
    return {
      model: response.data?.model || null,
      hex: response.data?.hex,
      bytes: response.data?.bytes,
      fetchedAt: new Date().toISOString(),
      source: 'auto',
    };
  } catch (err) {
    throw new Error(getAxiosErrorMessage(err, `Không lấy được thông tin ${host}:${port}`).message);
  }
}

// Gửi lệnh in bill tới 1 máy.
export async function sendPrintJob(
  device: PrinterDevice,
  content: string,
  receiptNumber: string,
  autoCut: boolean,
  copyCount: number,
): Promise<void> {
  const host = device.ip.trim();
  const port = Number(device.port || 9100);
  try {
    const response = await httpClient.post('/api/printer/print', {
      host,
      port,
      paperWidth: device.paperWidth.toUpperCase(),
      autoCut,
      copies: clampCopies(copyCount),
      receiptNumber,
      content,
    });
    if (response.data?.success === false) {
      throw new Error(response.data?.message || `Không thể in tới ${deviceLabel(device)}`);
    }
  } catch (err) {
    throw new Error(getAxiosErrorMessage(err, `Không thể in tới ${deviceLabel(device)}`).message);
  }
}

// Xếp ứng viên in: cùng phía (nhiệt/A4) trước, online trước, còn lại sau.
// Không có máy cùng phía -> lấy máy đầu tiên phía bên kia.
export function resolvePrintCandidates(
  devices: PrinterDevice[],
  side: PrintSide,
  statusOf: (id: string) => PrinterStatus = () => 'unknown',
): PrinterDevice[] {
  const usable = devices.filter(d => d.ip.trim() && statusOf(d.id) !== 'offline');
  const rank = (d: PrinterDevice) => (statusOf(d.id) === 'online' ? 0 : 1);
  const same = usable.filter(d => sideOf(d.kind) === side).sort((a, b) => rank(a) - rank(b));
  const other = usable.filter(d => sideOf(d.kind) !== side).sort((a, b) => rank(a) - rank(b));
  return [...same, ...other];
}

export function sameSideCandidates(devices: PrinterDevice[], side: PrintSide): PrinterDevice[] {
  return devices.filter(d => d.ip.trim() && sideOf(d.kind) === side);
}

// Nhóm thiết bị trùng nhau theo IP:Port (thêm rồi không được thêm nữa).
export function findDuplicateDevices(devices: PrinterDevice[]): PrinterDevice[][] {
  const groups = new Map<string, PrinterDevice[]>();
  for (const device of devices) {
    const ip = device.ip.trim().toLowerCase();
    if (!ip) continue;
    const key = `${ip}:${(device.port || '9100').trim()}`;
    const group = groups.get(key) || [];
    group.push(device);
    groups.set(key, group);
  }
  return [...groups.values()].filter(group => group.length > 1);
}
