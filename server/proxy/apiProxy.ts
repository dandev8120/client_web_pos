import { trimTrailingSlashes } from '../../src/shared/lib/text.js';
import express from 'express';
import http from 'node:http';
import https from 'node:https';
import { allowSelfSignedLocalApi } from '../config/environment.js';
import { setCorsHeaders } from '../middleware/securityHeaders.js';

export function hasRequestBody(method: string) {
  return !["GET", "HEAD"].includes(method.toUpperCase());
}

export function buildRequestBody(req: express.Request): string | Buffer | undefined {
  if (!hasRequestBody(req.method)) return undefined;
  if (Buffer.isBuffer(req.body)) return req.body;

  const contentType = String(req.headers["content-type"] || "");
  const hasParsedBody = req.body !== undefined && req.body !== null;
  if (contentType.includes("application/x-www-form-urlencoded")) {
    return hasParsedBody ? new URLSearchParams(req.body as Record<string, string>).toString() : undefined;
  }

  if (hasParsedBody) {
    if (typeof req.body === 'string' && !contentType.includes('json')) return req.body;
    return JSON.stringify(req.body);
  }

  return undefined;
}

export class ProxyService {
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
    body: string | Buffer | undefined,
    source: express.Request
  ): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }> {
    return new Promise((resolve, reject) => {
      const url = new URL(targetUrl);
      const isHttps = url.protocol === "https:";
      const bodyBuffer = typeof body === 'string' ? Buffer.from(body) : body;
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
      if (body === undefined && hasRequestBody(method) && !source.readableEnded) {
        source.pipe(proxyReq);
      } else {
        if (bodyBuffer) proxyReq.write(bodyBuffer);
        proxyReq.end();
      }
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
        headers["Content-Type"] = contentType;
      }

      const authHeader = req.headers.authorization;
      if (forwardAuthorization && authHeader) headers.Authorization = String(authHeader);

      const response = await this.request(targetUrl, req.method, headers, buildRequestBody(req), req);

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
