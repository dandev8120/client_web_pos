import { trimTrailingSlashes } from './src/utils/text.js';
import { requirePrinterAuthorization } from './server/printerAuthorization.js';
import express from 'express';
import compression from 'compression';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { appEnv } from './server/config/environment.js';
import { ProxyService } from './server/proxy/apiProxy.js';
import {
  setSecurityHeaders,
  setCorsHeaders,
  createTraceId,
  getRequestIp,
} from './server/middleware/securityHeaders.js';
import {
  isAllowedPrinterHost,
  queryPrinterInfo,
  getPrinterRequest,
  buildEscPosPayload,
  sendToNetworkPrinter,
  buildEscPosRasterPayload,
} from './server/printing/networkPrinter.js';

const jsonBodyParser = express.json({ limit: '10mb' });

const formBodyParser = express.urlencoded({ extended: true, limit: '10mb' });

export function createWebApp(serveAssets = appEnv === 'production') {
  const app = express();

  app.disable('x-powered-by');
  const proxyService = new ProxyService();
  const identityServerBaseUrl = trimTrailingSlashes(
    process.env.VITE_OIDC_AUTHORITY || 'https://identityserver.bitisgroup.vn',
  );
  const posPortalBaseUrl =
    process.env.VITE_POS_PORTAL_API_URL || process.env.POS_PORTAL_API_URL;
  app.use(setSecurityHeaders);
  if (appEnv === 'production') {
    // Tài nguyên chạy trên trình duyệt được công khai; mã nguồn/cấu hình và source map không được phục vụ.
    app.use((req, res, next) => {
      const pathname = req.path;
      if (
        /^\/(?:src|server|build|node_modules|@vite|@fs|@id)(?:\/|$)/i.test(pathname) ||
        (/(?:^|\/)\.[^/]+/.test(pathname) && !pathname.startsWith('/.well-known/')) ||
        /\.(?:map|tsx?|jsx|pfx|pem|key)$/i.test(pathname)
      ) {
        res.sendStatus(404);
        return;
      }
      next();
    });
  }
  app.use(
    compression({
      threshold: 1024,
    }),
  );
  app.use(jsonBodyParser);
  app.use(formBodyParser);

  app.options(/.*/, (_req, res) => {
    setCorsHeaders(res);
    res.sendStatus(204);
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      environment: appEnv,
    });
  });

  app.get('/api/audit/client-context', (req, res) => {
    const forwardedFor = String(req.headers['x-forwarded-for'] || '');

    return res.json({
      success: true,
      context: {
        traceId: createTraceId(),
        ipAddress: getRequestIp(req),
        forwardedFor: forwardedFor || undefined,
        userAgent: req.headers['user-agent'] || '',
        acceptLanguage: req.headers['accept-language'] || '',
        host: req.headers.host || '',
        protocol:
          req.secure ||
          String(req.headers['x-forwarded-proto'] || '')
            .split(',')[0]
            .trim() === 'https'
            ? 'https'
            : 'http',
        capturedAt: new Date().toISOString(),
      },
    });
  });

  app.use('/api/printer', requirePrinterAuthorization(identityServerBaseUrl));

  app.post('/api/printer/info', async (req, res) => {
    try {
      const host = String(req.body?.host || '').trim();
      const port = Number(req.body?.port || 9100);
      if (!host) {
        throw new Error('Missing printer host.');
      }
      if (!(await isAllowedPrinterHost(host))) {
        throw new Error('Máy in phải nằm trong mạng nội bộ (LAN).');
      }
      if (!Number.isInteger(port) || port <= 0 || port > 65535) {
        throw new Error('Invalid printer port.');
      }
      const { bytes } = await queryPrinterInfo(host, port);
      const model = bytes
        .toString('utf8')
        .replace(/[^\x20-\x7E\xC0-\u024F\u1E00-\u1EFF]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 64);
      return res.json({
        success: true,
        reachable: true,
        model: model || null,
        hex: bytes.toString('hex').slice(0, 256),
        bytes: bytes.length,
        printer: { host, port },
      });
    } catch (err: any) {
      return res.status(502).json({
        success: false,
        message: err.message || 'Printer info failed.',
      });
    }
  });

  app.post('/api/printer/test', async (req, res) => {
    try {
      const printer = await getPrinterRequest(req);
      const payload = buildEscPosPayload(printer.content, printer.autoCut, true);
      const result = await sendToNetworkPrinter(printer.host, printer.port, payload);
      return res.json({
        success: true,
        message: 'Test print sent to network printer.',
        printer: { host: printer.host, port: printer.port },
        bytesWritten: result.bytesWritten,
      });
    } catch (err: any) {
      return res.status(502).json({
        success: false,
        message: err.message || 'Printer test failed.',
      });
    }
  });

  app.post('/api/printer/print', async (req, res) => {
    try {
      const printer = await getPrinterRequest(req);
      let bytesWritten = 0;

      for (const index of Array.from({ length: printer.copies }).keys()) {
        let payload: Buffer;
        if (printer.raster) {
          payload = buildEscPosRasterPayload(printer.raster, printer.autoCut);
        } else {
          const copyLabel =
            printer.copies > 1 ? 'COPY '.concat(String(index + 1), '/').concat(String(printer.copies), '\n') : '';
          payload = buildEscPosPayload(`${copyLabel}${printer.content}`, printer.autoCut, true);
        }
        const result = await sendToNetworkPrinter(printer.host, printer.port, payload, printer.raster ? 15000 : 5000);
        bytesWritten += result.bytesWritten;
      }

      return res.json({
        success: true,
        message: 'Print job sent to network printer.',
        printer: { host: printer.host, port: printer.port },
        copies: printer.copies,
        bytesWritten,
      });
    } catch (err: any) {
      return res.status(502).json({
        success: false,
        message: err.message || 'Print job failed.',
      });
    }
  });

  app.use('/.well-known', (req, res) => {
    return proxyService.forward(req, res, identityServerBaseUrl, `/.well-known${req.url}`, {
      Host: new URL(identityServerBaseUrl).host,
    });
  });

  app.use('/oidc-proxy', (req, res) => {
    return proxyService.forward(req, res, identityServerBaseUrl, req.url, {
      Host: new URL(identityServerBaseUrl).host,
    });
  });

  if (posPortalBaseUrl) {
    // Public catalog images use expiring opaque IDs; an img request has no device header.
    app.get(/^\/api\/stock-center\/images\/[a-f0-9]{64}$/i, (req, res) => {
      return proxyService.forward(req, res, posPortalBaseUrl, req.path, {}, false);
    });
    app.use('/api/receipts-center', (req, res) => {
      return proxyService.forward(req, res, posPortalBaseUrl, `/api/receipts-center${req.url}`, {
        'X-Client-App': 'POS-CENTER-BITIS',
      });
    });
    app.use('/api', (req, res) => {
      return proxyService.forward(req, res, posPortalBaseUrl, `/api${req.url}`);
    });
  }

  app.use(['/api', '/oidc-proxy', '/.well-known'], (_req, res) => {
    res.status(404).json({ success: false, code: 404, message: 'Endpoint not found.' });
  });

  if (serveAssets) {
    const publicPath = path.join(process.cwd(), 'public');
    const portalHtml = readFileSync(path.join(publicPath, 'index.html'), 'utf-8');
    const vatHtml = readFileSync(path.join(publicPath, 'vat.html'), 'utf-8');
    app.use(
      express.static(publicPath, {
        index: false,
        setHeaders(res, filePath) {
          if (filePath.endsWith('.html') || /(?:service-worker|sw)\.js$/.test(filePath)) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (filePath === path.join(publicPath, 'images', 'logo.png')) {
            res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400');
          }
        },
      }),
    );
    // /vat và /vat.html → entry VAT riêng trong public/vat.html,
    // mọi route còn lại mới fallback về index.html (admin).
    app.get(['/vat', '/vat/', '/vat.html'], (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.type('html').send(vatHtml);
    });
    app.get(/.*/, (req, res, next) => {
      if (/\.(?:[cm]?js|css|map|svg|png|jpe?g|webp|ico|woff2?|pdf)$/.test(req.path)) return next();
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.type('html').send(portalHtml);
    });
  }

  return app;
}

export default createWebApp();
