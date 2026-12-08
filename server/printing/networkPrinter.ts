import dns from 'node:dns';
import express from 'express';
import net from 'node:net';

export function stripVietnamese(input: string) {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replaceAll('đ', 'd')
    .replaceAll('Đ', 'D');
}

export function buildEscPosPayload(content: string, autoCut: boolean, asciiOnly = true) {
  const normalizedContent = asciiOnly ? stripVietnamese(content) : content;
  const init = '\x1b@';
  const codePage = '\x1bt\x00';
  const feed = '\n\n\n';
  const cut = autoCut ? '\x1dV\x42\x00' : '';
  return Buffer.from(`${init}${codePage}${normalizedContent}${feed}${cut}`, 'utf8');
}

export function buildEscPosRasterPayload(raster: { width: number; height: number; bytes: Buffer }, autoCut: boolean) {
  const chunks: Buffer[] = [Buffer.from('\x1b@', 'utf8')]; // init, align trái
  const bytesPerRow = Math.ceil(raster.width / 8);
  const ROWS_PER_CHUNK = 255;

  for (let top = 0; top < raster.height; top += ROWS_PER_CHUNK) {
    const rows = Math.min(ROWS_PER_CHUNK, raster.height - top);
    const header = Buffer.alloc(8);
    header.write('\x1d\x76\x30\x00', 0, 4, 'utf8'); // GS v 0 m=0 (raster nx dots)
    header.writeUInt16LE(bytesPerRow, 4); // xL xH
    header.writeUInt16LE(rows, 6); // yL yH
    chunks.push(header, raster.bytes.subarray(top * bytesPerRow, (top + rows) * bytesPerRow));
  }

  chunks.push(Buffer.from('\n\n\n', 'utf8')); // feed xé
  if (autoCut) chunks.push(Buffer.from('\x1dV\x42\x00', 'utf8'));
  return Buffer.concat(chunks);
}

export function sendToNetworkPrinter(host: string, port: number, payload: Buffer, timeoutMs = 5000) {
  return new Promise<{ bytesWritten: number }>((resolve, reject) => {
    const socket = new net.Socket();
    let settled = false;

    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      if (err) reject(err);
      else resolve({ bytesWritten: payload.byteLength });
    };

    socket.setTimeout(timeoutMs);
    socket.once('timeout', () => finish(new Error(`Printer connection timed out after ${timeoutMs}ms`)));
    socket.once('error', finish);
    socket.connect(port, host, () => {
      socket.write(payload, (err) => {
        if (err) {
          finish(err);
          return;
        }
        socket.end();
      });
    });
    socket.once('close', (hadError) => {
      if (!hadError) finish();
    });
  });
}

export function queryPrinterInfo(host: string, port: number, timeoutMs = 3000) {
  return new Promise<{ bytes: Buffer }>((resolve, reject) => {
    const socket = new net.Socket();
    const chunks: Buffer[] = [];
    let settled = false;

    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      if (err) reject(err);
      else resolve({ bytes: Buffer.concat(chunks) });
    };

    // ESC @ (reset) + GS I 1/2/3 (xin model/type/version).
    const probe = Buffer.from([0x1b, 0x40, 0x1d, 0x49, 0x01, 0x1d, 0x49, 0x02, 0x1d, 0x49, 0x03]);
    socket.setTimeout(timeoutMs);
    socket.once('timeout', () => finish());
    socket.once('error', finish);
    socket.on('data', (data) => chunks.push(Buffer.from(data)));
    socket.connect(port, host, () => {
      socket.write(probe, (err) => {
        if (err) finish(err);
      });
    });
    socket.once('close', (hadError) => {
      if (!hadError) finish();
    });
  });
}

export function isPrivateIPv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  const [a, b] = parts;
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a === 127; // loopback = cùng máy, an toàn
}

export function isPermittedPrinterIp(ip: string): boolean {
  const h = ip.trim().toLowerCase();
  if (h === 'localhost' || h === '::1') return true;
  if (!net.isIP(h)) return false;
  if (net.isIPv4(h)) return isPrivateIPv4(h);
  // IPv6: chỉ dải ULA nội bộ (fc00::/7), chặn link-local/multicast/công cộng.
  return h.startsWith('fc') || h.startsWith('fd');
}

export async function isAllowedPrinterHost(host: string): Promise<boolean> {
  const h = (host || '').trim();
  if (!h || h.length > 255 || h === '0.0.0.0') return false;
  if (h.toLowerCase() === 'localhost') return true;
  if (net.isIP(h)) return isPermittedPrinterIp(h);
  // Hostname: resolve rồi kiểm tra TỪNG địa chỉ (chống DNS rebinding cơ bản).
  try {
    const addrs = await dns.promises.lookup(h, { all: true });
    if (!addrs || addrs.length === 0) return false;
    return addrs.every((a) => isPermittedPrinterIp(a.address));
  } catch {
    return false;
  }
}

export async function getPrinterRequest(req: express.Request) {
  const host = String(req.body?.host || req.body?.printerIp || '').trim();
  const port = Number(req.body?.port || req.body?.printerPort || 9100);
  const autoCut = req.body?.autoCut !== false;
  const requestedCopies = Number(req.body?.copies || req.body?.copyCount || 1);
  if (!Number.isInteger(requestedCopies)) throw new Error('Invalid printer copy count.');
  const copies = Math.min(Math.max(requestedCopies, 1), 3);
  const paperWidth = String(req.body?.paperWidth || 'k80').toUpperCase();
  const receiptNumber = String(req.body?.receiptNumber || 'TEST').trim();
  const content = String(
    req.body?.content ||
      [
        'BITIS POS CENTER',
        `TEST PRINT ${paperWidth}`,
        `RECEIPT: ${receiptNumber}`,
        `TIME: ${new Date().toISOString()}`,
        'NETWORK PRINTER OK',
      ].join('\n'),
  );

  if (!host) {
    throw new Error('Missing printer host.');
  }
  if (!(await isAllowedPrinterHost(host))) {
    throw new Error('Máy in phải nằm trong mạng nội bộ (LAN).');
  }
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error('Invalid printer port.');
  }

  // raster (tùy chọn): { width, height, data(base64 packed 1bpp) } — client render
  // đúng số dot đầu in theo khổ giấy cấu hình (k80=576/k57=384). Vượt bề rộng đầu
  // in là máy in tràn dòng -> in ra rác, nên chặn cứng ở đây.
  let raster: { width: number; height: number; bytes: Buffer } | undefined;
  if (req.body?.raster?.data) {
    const width = Number(req.body.raster.width);
    const height = Number(req.body.raster.height);
    const bytes = Buffer.from(String(req.body.raster.data), 'base64');
    const maxDots = paperWidth === 'K57' ? 384 : 576;
    if (
      !Number.isInteger(width) ||
      width <= 0 ||
      width > maxDots ||
      !Number.isInteger(height) ||
      height <= 0 ||
      height > 8192
    ) {
      throw new Error(`Invalid raster size (max ${maxDots} dots wide for ${paperWidth}).`);
    }
    if (bytes.length !== Math.ceil(width / 8) * height) {
      throw new Error('Invalid raster data length.');
    }
    raster = { width, height, bytes };
  }

  return { host, port, autoCut, copies, content, raster };
}
