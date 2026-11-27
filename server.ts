import { trimTrailingSlashes } from './src/utils/text';
import dotenv from "dotenv";
import { requirePrinterAuthorization } from "./server/printerAuthorization";
import dns from "node:dns";
import express from "express";
import compression from "compression";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import path from "node:path";
import { createServer as createViteServer } from "vite";

const appEnv = process.env.NODE_ENV || "development";
const envRoot = process.cwd();
dotenv.config({ path: path.join(envRoot, `.env.${appEnv}`) });
dotenv.config({ path: path.join(envRoot, ".env.local"), override: true });

// CSP tính 1 lần SAU khi dotenv load (production mới có, dev bỏ qua để HMR sống).
const cspHeader = buildContentSecurityPolicy();

const jsonBodyParser = express.json({ limit: "10mb" });
const formBodyParser = express.urlencoded({ extended: true, limit: "10mb" });
const allowSelfSignedLocalApi =
  String(process.env.POS_CENTER_API_ALLOW_SELF_SIGNED || "").toLowerCase() === "true";

function createTraceId() {
  return crypto.randomUUID();
}

function getRequestIp(req: express.Request) {
  const forwardedFor = String(req.headers["x-forwarded-for"] || "")
    .split(",")
    .map(value => value.trim())
    .find(Boolean);

  return forwardedFor || req.socket.remoteAddress || "";
}

function setCorsHeaders(res: express.Response) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "X-Requested-With, Content-Type, Authorization");
}

function originOf(raw: string | undefined) {
  if (!raw) return "";
  try {
    return new URL(raw).origin;
  } catch {
    return "";
  }
}

// CSP chỉ bật ở production: HTML prod không inline script nên lock được;
// dev HMR (react-refresh/@vite/client inline) sẽ vỡ nếu bật.
function buildContentSecurityPolicy() {
  if (appEnv === "production") {
    const posCenterOrigin = originOf(
      process.env.VITE_POS_CENTER_API_URL || process.env.VITE_API_POS_HOST || process.env.VITE_API_BASE_URL || process.env.POS_CENTER_API_URL
    );
    const imageOrigins = ["'self'", "data:", "blob:", "https://flagcdn.com", posCenterOrigin].filter(Boolean).join(" ");
    const connectOrigins = [
      "'self'",
      "https://flagcdn.com",
      posCenterOrigin,
      originOf(process.env.VITE_SF_API_URL),
      originOf(process.env.VITE_AUTH_SERVICE_API_URL),
      originOf(process.env.VITE_CATALOG_SERVICE_API_URL),
      originOf(process.env.VITE_SAP_GATEWAY_API_URL),
      originOf(process.env.VITE_OIDC_AUTHORITY || process.env.IDENTITY_SERVER_BASE_URL),
    ].filter(Boolean).join(" ");
    return [
      "default-src 'self'",
      "script-src 'self'",
      // antd/goey-toast inject <style> runtime → bắt buộc unsafe-inline cho style.
      "style-src 'self' 'unsafe-inline'",
      `img-src ${imageOrigins}`,
      "font-src 'self' data:",
      `connect-src ${connectOrigins}`,
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "object-src 'none'",
      "upgrade-insecure-requests",
    ].join("; ");
  }
  return "";
}

function setSecurityHeaders(req: express.Request, res: express.Response, next: express.NextFunction) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()");
  if (cspHeader) res.setHeader("Content-Security-Policy", cspHeader);
  // HSTS chỉ khi production + đang HTTPS (kể cả sau proxy TLS, qua x-forwarded-proto).
  // Không bật ở dev để tránh kẹt localhost.
  const isHttps = req.secure || String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim().toLowerCase() === "https";
  if (appEnv === "production" && isHttps) {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  next();
}

function listenOnConfiguredPort(server: http.Server | https.Server, port: number, protocol: string) {
  server.listen(port, "0.0.0.0", () => {
    console.log(`Server running on ${protocol}://localhost:${port} (${appEnv})`);
  });
}

function hasRequestBody(method: string) {
  return !["GET", "HEAD"].includes(method.toUpperCase());
}

function buildRequestBody(req: express.Request): string | undefined {
  if (!hasRequestBody(req.method)) return undefined;

  const contentType = String(req.headers["content-type"] || "");
  const hasParsedBody = req.body !== undefined && req.body !== null;
  if (contentType.includes("application/x-www-form-urlencoded")) {
    return hasParsedBody ? new URLSearchParams(req.body as Record<string, string>).toString() : undefined;
  }

  if (hasParsedBody) {
    return JSON.stringify(req.body);
  }

  return undefined;
}

function stripVietnamese(input: string) {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replaceAll("đ", "d")
    .replaceAll("Đ", "D");
}

function buildEscPosPayload(content: string, autoCut: boolean, asciiOnly = true) {
  const normalizedContent = asciiOnly ? stripVietnamese(content) : content;
  const init = "\x1b@";
  const codePage = "\x1bt\x00";
  const feed = "\n\n\n";
  const cut = autoCut ? "\x1dV\x42\x00" : "";
  return Buffer.from(`${init}${codePage}${normalizedContent}${feed}${cut}`, "utf8");
}

/**
 * ESC/POS raster (GS v 0 m=0) từ ảnh 1-bit đã pack phía client.
 * Client render preview đúng số dot đầu in (576/384) -> máy in dot 1:1, nét 203dpi.
 * Chunk 255 dòng/lệnh — an toàn cho máy in RAM nhỏ, tương thích rộng.
 */
function buildEscPosRasterPayload(
  raster: { width: number; height: number; bytes: Buffer },
  autoCut: boolean,
) {
  const chunks: Buffer[] = [Buffer.from("\x1b@", "utf8")]; // init, align trái
  const bytesPerRow = Math.ceil(raster.width / 8);
  const ROWS_PER_CHUNK = 255;

  for (let top = 0; top < raster.height; top += ROWS_PER_CHUNK) {
    const rows = Math.min(ROWS_PER_CHUNK, raster.height - top);
    const header = Buffer.alloc(8);
    header.write("\x1d\x76\x30\x00", 0, 4, "utf8"); // GS v 0 m=0 (raster nx dots)
    header.writeUInt16LE(bytesPerRow, 4);           // xL xH
    header.writeUInt16LE(rows, 6);                  // yL yH
    chunks.push(header, raster.bytes.subarray(top * bytesPerRow, (top + rows) * bytesPerRow));
  }

  chunks.push(Buffer.from("\n\n\n", "utf8")); // feed xé
  if (autoCut) chunks.push(Buffer.from("\x1dV\x42\x00", "utf8"));
  return Buffer.concat(chunks);
}

function sendToNetworkPrinter(host: string, port: number, payload: Buffer, timeoutMs = 5000) {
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
    socket.once("timeout", () => finish(new Error(`Printer connection timed out after ${timeoutMs}ms`)));
    socket.once("error", finish);
    socket.connect(port, host, () => {
      socket.write(payload, err => {
        if (err) {
          finish(err);
          return;
        }
        socket.end();
      });
    });
    socket.once("close", hadError => {
      if (!hadError) finish();
    });
  });
}

/**
 * Hỏi thông tin máy in (model/serial) qua lệnh ESC/POS GS I — KHÔNG in gì ra giấy.
 * Máy nào không hỗ trợ thì không trả lời, client sẽ cho đặt tên tay.
 */
function queryPrinterInfo(host: string, port: number, timeoutMs = 3000) {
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
    socket.once("timeout", () => finish());
    socket.once("error", finish);
    socket.on("data", data => chunks.push(Buffer.from(data)));
    socket.connect(port, host, () => {
      socket.write(probe, err => {
        if (err) finish(err);
      });
    });
    socket.once("close", hadError => {
      if (!hadError) finish();
    });
  });
}

// Máy in phải nằm trong mạng nội bộ — chống SSRF qua /api/printer/*
// (quét mạng nội bộ, gọi metadata cloud 169.254.169.254, loopback lạ...).
function isPrivateIPv4(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  const [a, b] = parts;
  return a === 10
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168)
    || a === 127; // loopback = cùng máy, an toàn
}

function isPermittedPrinterIp(ip: string): boolean {
  const h = ip.trim().toLowerCase();
  if (h === "localhost" || h === "::1") return true;
  if (!net.isIP(h)) return false;
  if (net.isIPv4(h)) return isPrivateIPv4(h);
  // IPv6: chỉ dải ULA nội bộ (fc00::/7), chặn link-local/multicast/công cộng.
  return h.startsWith("fc") || h.startsWith("fd");
}

async function isAllowedPrinterHost(host: string): Promise<boolean> {
  const h = (host || "").trim();
  if (!h || h.length > 255 || h === "0.0.0.0") return false;
  if (h.toLowerCase() === "localhost") return true;
  if (net.isIP(h)) return isPermittedPrinterIp(h);
  // Hostname: resolve rồi kiểm tra TỪNG địa chỉ (chống DNS rebinding cơ bản).
  try {
    const addrs = await dns.promises.lookup(h, { all: true });
    if (!addrs || addrs.length === 0) return false;
    return addrs.every(a => isPermittedPrinterIp(a.address));
  } catch {
    return false;
  }
}

async function getPrinterRequest(req: express.Request) {
  const host = String(req.body?.host || req.body?.printerIp || "").trim();
  const port = Number(req.body?.port || req.body?.printerPort || 9100);
  const autoCut = req.body?.autoCut !== false;
  const requestedCopies = Number(req.body?.copies || req.body?.copyCount || 1);
  if (!Number.isInteger(requestedCopies)) throw new Error('Invalid printer copy count.');
  const copies = Math.min(Math.max(requestedCopies, 1), 3);
  const paperWidth = String(req.body?.paperWidth || "k80").toUpperCase();
  const receiptNumber = String(req.body?.receiptNumber || "TEST").trim();
  const content = String(req.body?.content || [
    "BITIS POS CENTER",
    `TEST PRINT ${paperWidth}`,
    `RECEIPT: ${receiptNumber}`,
    `TIME: ${new Date().toISOString()}`,
    "NETWORK PRINTER OK",
  ].join("\n"));

  if (!host) {
    throw new Error("Missing printer host.");
  }
  if (!(await isAllowedPrinterHost(host))) {
    throw new Error("Máy in phải nằm trong mạng nội bộ (LAN).");
  }
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error("Invalid printer port.");
  }

  // raster (tùy chọn): { width, height, data(base64 packed 1bpp) } — client render
  // đúng số dot đầu in theo khổ giấy cấu hình (k80=576/k57=384). Vượt bề rộng đầu
  // in là máy in tràn dòng -> in ra rác, nên chặn cứng ở đây.
  let raster: { width: number; height: number; bytes: Buffer } | undefined;
  if (req.body?.raster?.data) {
    const width = Number(req.body.raster.width);
    const height = Number(req.body.raster.height);
    const bytes = Buffer.from(String(req.body.raster.data), "base64");
    const maxDots = paperWidth === "K57" ? 384 : 576;
    if (!Number.isInteger(width) || width <= 0 || width > maxDots || !Number.isInteger(height) || height <= 0 || height > 8192) {
      throw new Error(`Invalid raster size (max ${maxDots} dots wide for ${paperWidth}).`);
    }
    if (bytes.length !== Math.ceil(width / 8) * height) {
      throw new Error("Invalid raster data length.");
    }
    raster = { width, height, bytes };
  }

  return { host, port, autoCut, copies, content, raster };
}

class ProxyService {
  private shouldAllowSelfSigned(targetUrl: string) {
    if (!allowSelfSignedLocalApi) return false;

    try {
      const url = new URL(targetUrl);
      return url.protocol === "https:" && ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
    } catch {
      return false;
    }
  }

  private request(
    targetUrl: string,
    method: string,
    headers: Record<string, string>,
    body: string | undefined
  ): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }> {
    return new Promise((resolve, reject) => {
      const url = new URL(targetUrl);
      const isHttps = url.protocol === "https:";
      const bodyBuffer = body ? Buffer.from(body) : undefined;
      const requestHeaders = bodyBuffer
        ? { ...headers, "Content-Length": String(bodyBuffer.byteLength) }
        : headers;
      const requestOptions: http.RequestOptions & https.RequestOptions = {
        method,
        headers: requestHeaders,
        rejectUnauthorized: !this.shouldAllowSelfSigned(targetUrl),
      };

      const client = isHttps ? https : http;
      const proxyReq = client.request(url, requestOptions, response => {
        const chunks: Buffer[] = [];

        response.on("data", chunk => {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        });
        response.on("end", () => {
          resolve({
            status: response.statusCode || 502,
            headers: response.headers,
            body: Buffer.concat(chunks),
          });
        });
      });

      proxyReq.on("error", reject);
      if (bodyBuffer) proxyReq.write(bodyBuffer);
      proxyReq.end();
    });
  }

  public async forward(
    req: express.Request,
    res: express.Response,
    baseUrl: string,
    targetPath: string,
    extraHeaders: Record<string, string> = {},
    forwardAuthorization = true
  ) {
    const cleanBaseUrl = trimTrailingSlashes(baseUrl);
    const targetUrl = `${cleanBaseUrl}${targetPath}`;
    const contentType = String(req.headers["content-type"] || "application/json");

    try {
      const headers: Record<string, string> = {
        Accept: String(req.headers.accept || "application/json"),
        ...extraHeaders,
      };
      const requestId = req.headers["x-request-id"];
      if (typeof requestId === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(requestId)) {
        headers["X-Request-Id"] = requestId;
      }
      for (const key of ["x-client-app", "x-client-version", "x-client-platform", "x-device-id"]) {
        const value = req.headers[key];
        if (typeof value === "string") headers[key] = value;
      }

      if (hasRequestBody(req.method)) {
        headers["Content-Type"] = contentType.includes("application/x-www-form-urlencoded")
          ? "application/x-www-form-urlencoded"
          : "application/json";
      }

      const authHeader = req.headers.authorization;
      if (forwardAuthorization && authHeader) headers.Authorization = String(authHeader);

      const response = await this.request(targetUrl, req.method, headers, buildRequestBody(req));

      Object.entries(response.headers).forEach(([key, value]) => {
        const lowerKey = key.toLowerCase();
        if (value !== undefined && !["content-encoding", "content-length", "transfer-encoding"].includes(lowerKey)) {
          res.setHeader(key, value);
        }
      });

      setCorsHeaders(res);
      return res.status(response.status).send(response.body);
    } catch (err: any) {
      console.error(`[Proxy] ${req.method} ${targetUrl}`, err.message || err);
      return res.status(502).json({
        success: false,
        code: 502,
        message: err.message || "Network request failed",
      });
    }
  }
}

async function startServer() {
  const app = express();
  // Không lộ stack công nghệ qua header.
  app.disable("x-powered-by");
  const proxyService = new ProxyService();
  const port = Number(process.env.PORT || "44374");
  const identityServerBaseUrl = trimTrailingSlashes((
    process.env.VITE_OIDC_AUTHORITY ||
    process.env.IDENTITY_SERVER_BASE_URL ||
    "https://identityserver.bitisgroup.vn"
  ));
  const posCenterBaseUrl = process.env.VITE_POS_CENTER_API_URL || process.env.VITE_API_POS_HOST || process.env.VITE_API_BASE_URL || process.env.POS_CENTER_API_URL || "";
  const httpsEnabled = String(process.env.HTTPS_ENABLED || "").toLowerCase() === "true";
  const hmrEnabled = process.env.VITE_DEV_HMR_ENABLED === "true";
  let server: http.Server | https.Server;
  let protocol = "http";

  if (httpsEnabled) {
    const pfxPath = path.resolve(process.cwd(), process.env.HTTPS_PFX_PATH || ".certs/localhost.pfx");
    if (!fs.existsSync(pfxPath)) {
      throw new Error(`HTTPS certificate not found at ${pfxPath}`);
    }

    server = https.createServer(
      {
        pfx: fs.readFileSync(pfxPath),
        passphrase: process.env.HTTPS_PFX_PASSPHRASE || "",
      },
      app
    );
    protocol = "https";
  } else {
    server = http.createServer(app);
  }

  app.use(setSecurityHeaders);
  app.use((req, res, next) => {
    const retiredCookies = [
      process.env.APP_SESSION_COOKIE_NAME || "session_id",
      process.env.APP_CSRF_COOKIE_NAME || "csrf_token",
    ];
    const cookieNames = new Set((req.headers.cookie || "").split(";").map(value => value.trim().split("=", 1)[0]));
    for (const name of retiredCookies) {
      if (cookieNames.has(name)) res.clearCookie(name, { path: "/" });
    }
    next();
  });
  app.use(
    compression({
      threshold: 1024,
    })
  );
  app.use(jsonBodyParser);
  app.use(formBodyParser);

  app.options(/.*/, (_req, res) => {
    setCorsHeaders(res);
    res.sendStatus(204);
  });

  app.get("/api/health", (_req, res) => {
    res.json({
      status: "ok",
      environment: appEnv,
    });
  });

  app.get("/api/audit/client-context", (req, res) => {
    const forwardedFor = String(req.headers["x-forwarded-for"] || "");

    return res.json({
      success: true,
      context: {
        traceId: createTraceId(),
        ipAddress: getRequestIp(req),
        forwardedFor: forwardedFor || undefined,
        userAgent: req.headers["user-agent"] || "",
        acceptLanguage: req.headers["accept-language"] || "",
        host: req.headers.host || "",
        protocol,
        capturedAt: new Date().toISOString(),
      },
    });
  });

  app.use("/api/printer", requirePrinterAuthorization(identityServerBaseUrl));

  app.post("/api/printer/info", async (req, res) => {
    try {
      const host = String(req.body?.host || "").trim();
      const port = Number(req.body?.port || 9100);
      if (!host) {
        throw new Error("Missing printer host.");
      }
      if (!(await isAllowedPrinterHost(host))) {
        throw new Error("Máy in phải nằm trong mạng nội bộ (LAN).");
      }
      if (!Number.isInteger(port) || port <= 0 || port > 65535) {
        throw new Error("Invalid printer port.");
      }
      const { bytes } = await queryPrinterInfo(host, port);
      const model = bytes
        .toString("utf8")
        .replace(/[^\x20-\x7E\xC0-\u024F\u1E00-\u1EFF]+/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 64);
      return res.json({
        success: true,
        reachable: true,
        model: model || null,
        hex: bytes.toString("hex").slice(0, 256),
        bytes: bytes.length,
        printer: { host, port },
      });
    } catch (err: any) {
      return res.status(502).json({
        success: false,
        message: err.message || "Printer info failed.",
      });
    }
  });

  app.post("/api/printer/test", async (req, res) => {
    try {
      const printer = await getPrinterRequest(req);
      const payload = buildEscPosPayload(printer.content, printer.autoCut, true);
      const result = await sendToNetworkPrinter(printer.host, printer.port, payload);
      return res.json({
        success: true,
        message: "Test print sent to network printer.",
        printer: { host: printer.host, port: printer.port },
        bytesWritten: result.bytesWritten,
      });
    } catch (err: any) {
      return res.status(502).json({
        success: false,
        message: err.message || "Printer test failed.",
      });
    }
  });

  app.post("/api/printer/print", async (req, res) => {
    try {
      const printer = await getPrinterRequest(req);
      let bytesWritten = 0;

      for (let index = 0; index < printer.copies; index += 1) {
        let payload: Buffer;
        if (printer.raster) {
          payload = buildEscPosRasterPayload(printer.raster, printer.autoCut);
        } else {
          const copyLabel = printer.copies > 1 ? "COPY ".concat(String(index + 1), "/").concat(String(printer.copies), "\n") : "";
          payload = buildEscPosPayload(`${copyLabel}${printer.content}`, printer.autoCut, true);
        }
        const result = await sendToNetworkPrinter(printer.host, printer.port, payload, printer.raster ? 15000 : 5000);
        bytesWritten += result.bytesWritten;
      }

      return res.json({
        success: true,
        message: "Print job sent to network printer.",
        printer: { host: printer.host, port: printer.port },
        copies: printer.copies,
        bytesWritten,
      });
    } catch (err: any) {
      return res.status(502).json({
        success: false,
        message: err.message || "Print job failed.",
      });
    }
  });

  app.use("/.well-known", (req, res) => {
    return proxyService.forward(req, res, identityServerBaseUrl, `/.well-known${req.url}`, {
      Host: new URL(identityServerBaseUrl).host,
    });
  });

  app.use("/oidc-proxy", (req, res) => {
    return proxyService.forward(req, res, identityServerBaseUrl, req.url, {
      Host: new URL(identityServerBaseUrl).host,
    });
  });

  if (posCenterBaseUrl) {
    // Public catalog images use expiring opaque IDs; an img request has no device header.
    app.get(/^\/api\/stock-center\/images\/[a-f0-9]{64}$/i, (req, res) => {
      return proxyService.forward(req, res, posCenterBaseUrl, req.path, {}, false);
    });
    app.use("/api/receipts-center", (req, res) => {
      return proxyService.forward(req, res, posCenterBaseUrl, `/api/receipts-center${req.url}`, {
        "X-Client-App": "POS-CENTER-BITIS",
      });
    });
  }

  if (appEnv !== "production") {
    if (!hmrEnabled) {
      app.get("/@vite/client", (_req, res) => {
        res.type("application/javascript").send(`
const noop = () => {};
const sheets = new Map();
export class ErrorOverlay extends HTMLElement {}
export function updateStyle(id, content) {
  let style = sheets.get(id) || document.querySelector(\`style[data-vite-dev-id="\${id}"]\`);
  if (!style) {
    style = document.createElement("style");
    style.setAttribute("type", "text/css");
    style.setAttribute("data-vite-dev-id", id);
    document.head.appendChild(style);
    sheets.set(id, style);
  }
  style.textContent = content;
}
export function removeStyle(id) {
  const style = sheets.get(id) || document.querySelector(\`style[data-vite-dev-id="\${id}"]\`);
  if (style) style.remove();
  sheets.delete(id);
}
export function injectQuery(url) { return url; }
export function createHotContext() {
  return {
    data: {},
    accept: noop,
    acceptExports: noop,
    dispose: noop,
    prune: noop,
    decline: noop,
    invalidate: noop,
    on: noop,
    off: noop,
    send: noop
  };
}
`);
      });
    }

    const vite = await createViteServer({
      mode: appEnv,
      envDir: envRoot,
      server: {
        middlewareMode: true,
        hmr: hmrEnabled ? { server } : false,
        ws: hmrEnabled ? undefined : false,
      },
      appType: "custom",
    });
    app.use(vite.middlewares);
    // Trang public /vat PHẢI trả vat.html (entry src/vat-invoice-portal/main.tsx),
    // KHÔNG trả index.html — nếu trả index.html thì browser sẽ boot cả
    // App admin (auditLogger/accessControl/auditWorker/...) gây rò rỉ bundle.
    const isVatPublicPath = (requestPath: string) =>
      requestPath === '/vat' || requestPath === '/vat/' || requestPath === '/vat.html';
    app.use("/", async (req, res, next) => {
      try {
        // LƯU Ý: app.use("*") strip mount-point khỏi req.url/req.path
        // (probe thực tế: req.path luôn là "/") nên PHẢI đọc từ originalUrl.
        const pathname = (req.originalUrl || req.url || '').split('?')[0];
        const useVat = isVatPublicPath(pathname);
        const htmlPath = path.resolve(process.cwd(), useVat ? 'vat.html' : 'index.html');
        let html = fs.readFileSync(htmlPath, "utf-8");
        html = await vite.transformIndexHtml(req.originalUrl, html);

        if (!hmrEnabled) {
          html = html.replace(/<script[^>]+src="\/@vite\/client"[^>]*><\/script>\s*/g, "");
        }

        res.status(200).set({ "Content-Type": "text/html" }).end(html);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath, {
      setHeaders(res, filePath) {
        if (filePath.endsWith('.html') || /(?:service-worker|sw)\.js$/.test(filePath)) {
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        }
      },
    }));
    // /vat và /vat.html → bundle public độc lập (dist/vat.html),
    // mọi route còn lại mới fallback về index.html (admin).
    app.get(["/vat", "/vat/", "/vat.html"], (_req, res) => {
      res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
      res.sendFile(path.join(distPath, "vat.html"));
    });
    app.get(/.*/, (_req, res) => {
      res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  listenOnConfiguredPort(server, port, protocol);
}

startServer().catch(error => {
  console.error("startServer: Không khởi động được máy chủ web.", error);
  process.exitCode = 1;
});
