import express from 'express';
import crypto from 'node:crypto';
import { appEnv } from '../config/environment.js';

export const cspHeader = buildContentSecurityPolicy();

export function createTraceId() {
  return crypto.randomUUID();
}

export function getRequestIp(req: express.Request) {
  const forwardedFor = String(req.headers['x-forwarded-for'] || '')
    .split(',')
    .map((value) => value.trim())
    .find(Boolean);

  return forwardedFor || req.socket.remoteAddress || '';
}

export function setCorsHeaders(res: express.Response) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'X-Requested-With, Content-Type, Authorization');
}

export function originOf(raw: string | undefined) {
  if (!raw) return '';
  try {
    return new URL(raw).origin;
  } catch {
    return '';
  }
}

export function configuredOrigins(names: string[]) {
  return [
    ...new Set(
      names
        .map((name) => process.env[name])
        .map(originOf)
        .filter(Boolean),
    ),
  ];
}

function toWebSocketOrigin(origin: string) {
  if (origin.startsWith('https://')) return `wss://${origin.slice('https://'.length)}`;
  if (origin.startsWith('http://')) return `ws://${origin.slice('http://'.length)}`;
  return '';
}

export function buildContentSecurityPolicy(isHttps = true) {
  if (appEnv === 'production') {
    const posPortalOrigins = configuredOrigins([
      'VITE_POS_PORTAL_API_URL',
      'POS_PORTAL_API_URL',
    ]);
    const apiOrigins = [
      ...posPortalOrigins,
      ...configuredOrigins([
        'VITE_SF_API_URL',
        'VITE_AUTH_SERVICE_API_URL',
        'VITE_CATALOG_SERVICE_API_URL',
        'VITE_SAP_GATEWAY_API_URL',
        'VITE_OIDC_AUTHORITY',
      ]),
    ];
    const wsOrigins = apiOrigins.map(toWebSocketOrigin).filter(Boolean);
    const imageOrigins = ["'self'", 'data:', 'blob:', 'https://flagcdn.com', ...posPortalOrigins].join(' ');
    const connectOrigins = [
      "'self'",
      'https:',
      'wss:',
      'ws:',
      ...(isHttps ? [] : ['http:']),
      'https://flagcdn.com',
      ...apiOrigins,
      ...wsOrigins,
    ]
      .filter(Boolean)
      .join(' ');
    const directives = [
      "default-src 'self'",
      "script-src 'self' 'wasm-unsafe-eval'",
      // antd/goey-toast inject <style> runtime → bắt buộc unsafe-inline cho style.
      "style-src 'self' 'unsafe-inline'",
      `img-src ${imageOrigins}`,
      "font-src 'self' data:",
      `connect-src ${connectOrigins}`,
      // OIDC uses same-origin framing; the production portal host is the only external parent allowed.
      "frame-ancestors 'self' https://poscenter.bitisgroup.vn",
      "base-uri 'self'",
      "form-action 'self'",
      "object-src 'none'",
    ];
    if (isHttps) directives.push('upgrade-insecure-requests');
    return directives.join('; ');
  }
  return '';
}

export function setSecurityHeaders(req: express.Request, res: express.Response, next: express.NextFunction) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (appEnv === 'production') {
    // X-Frame-Options cannot express the trusted-origin allowlist in CSP.
    res.removeHeader('X-Frame-Options');
  } else {
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  }
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(), payment=(), usb=()');
  // HSTS chỉ khi production + đang HTTPS (kể cả sau proxy TLS, qua x-forwarded-proto).
  // Không bật ở dev để tránh kẹt localhost.
  const isHttps =
    req.secure ||
    String(req.headers['x-forwarded-proto'] || '')
      .split(',')[0]
      .trim()
      .toLowerCase() === 'https';
  const policy = isHttps ? cspHeader : buildContentSecurityPolicy(false);
  if (policy) res.setHeader('Content-Security-Policy', policy);
  if (appEnv === 'production' && isHttps) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
}
