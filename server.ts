import dotenv from "dotenv";
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import path from "node:path";

const appEnv = process.env.NODE_ENV || "development";
process.env.NODE_ENV ??= appEnv;
const envRoot = process.cwd();
dotenv.config({ path: path.join(envRoot, `.env.${appEnv}`) });
dotenv.config({ path: path.join(envRoot, ".env.local"), override: true });

async function startServer() {
  const { default: app } = await import("./app.js");
  const port = Number(process.env.PORT);
  const httpsEnabled = String(process.env.HTTPS_ENABLED).toLowerCase() === "true";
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
        passphrase: process.env.HTTPS_PFX_PASSPHRASE,
      },
      app
    );
    protocol = "https";
  } else {
    server = http.createServer(app);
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

    const { createServer: createViteServer } = await import("vite");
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
  }

  server.listen(port, "0.0.0.0", () => {
    const address = server.address();
    const listeningPort = address && typeof address !== "string" ? address.port : port;
    console.log(`Server running on ${protocol}://localhost:${listeningPort} (${appEnv})`);
  });
}

startServer().catch(error => {
  console.error("startServer: Không khởi động được máy chủ web.", error);
  process.exitCode = 1;
});
