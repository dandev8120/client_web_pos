import { auditPreview } from '@/utils/auditPreview';
import { createClientId } from '@/utils/clientId';
import { getServerNow } from '@/utils/serverClock';

/**
 * Audit Log domain — mọi trường đều là class (không dùng JSONB khô).
 * Cấu trúc gom nhóm: user / request / response / meta để dễ đọc.
 * Body stores a complete preview of captured data without duplicate copies.
 */

export interface AuditLogRawBodyDto {
  preview: unknown;
  encoding?: string;
  fields?: Record<string, string[]>;
  files?: { id: string; fileName: string; contentType: string; length: number; downloadUrl: string }[];
}

export interface AuditLogResponseDto {
  id: string;
  source?: string;
  eventId?: string;
  eventName?: string;
  timestamp: string;
  action: string;
  element: string;
  path: string;
  text?: string;
  value?: string;
  user: {
    sub?: string;
    preferred_username?: string;
    roles?: string[];
    machineName?: string;
    userDomainName?: string;
    operatingSystem?: string;
    processId?: number;
  };
  request?: { method: string; url: string; headers: Record<string, string>; body: AuditLogRawBodyDto | null } | null;
  response?: {
    status: number;
    durationMs: number;
    headers: Record<string, string>;
    body: AuditLogRawBodyDto | null;
    error?: string;
  } | null;
  meta: Record<string, unknown> & {
    traceId: string;
    ipAddress?: string;
    browserName?: string;
    browserVersion?: string;
  };
}

export interface AuditLogExportFileDto {
  content: string;
  fileName: string;
}

export interface AuditLogExportResponseDto {
  data: AuditLogExportFileDto;
}

/** One complete preview of captured data; old queued logs remain readable. */
export class AuditRawBody {
  constructor(
    public preview: unknown,
    public encoding?: string,
    public fields?: AuditLogRawBodyDto['fields'],
    public files?: AuditLogRawBodyDto['files'],
  ) {}

  static from(value: unknown): AuditRawBody {
    return new AuditRawBody(
      typeof value === 'string' ? value : (JSON.stringify(value) ?? 'null'),
    );
  }

  toJSON(): Record<string, unknown> {
    return {
      preview: auditPreview(this.preview),
      ...(this.encoding ? { encoding: this.encoding } : {}),
      ...(this.fields ? { fields: this.fields } : {}),
      ...(this.files ? { files: this.files } : {}),
    };
  }

  static fromJSON(o: any): AuditRawBody {
    if (Object.hasOwn(o ?? {}, 'value')) return AuditRawBody.from(o.value);
    const preview = Object.hasOwn(o ?? {}, 'preview') ? o.preview : '';
    return new AuditRawBody(preview, o?.encoding, o?.fields, o?.files);
  }
}

/** Preserve the API account roles or the Worker machine identity returned by BE. */
export class AuditUser {
  constructor(
    public sub?: string,
    public preferred_username?: string,
    public roles?: string[],
    public machineName?: string,
    public userDomainName?: string,
    public operatingSystem?: string,
    public processId?: number,
  ) {}

  toJSON(): Record<string, unknown> {
    return {
      sub: this.sub,
      preferred_username: this.preferred_username,
      roles: this.roles,
      machineName: this.machineName,
      userDomainName: this.userDomainName,
      operatingSystem: this.operatingSystem,
      processId: this.processId,
    };
  }

  static fromJSON(o: any): AuditUser {
    return new AuditUser(
      o?.sub ?? o?.userId,
      o?.preferred_username ?? o?.userName,
      Array.isArray(o?.roles) ? o.roles : undefined,
      o?.machineName,
      o?.userDomainName,
      o?.operatingSystem,
      o?.processId,
    );
  }
}

export class AuditRequest {
  constructor(
    public method: string,
    public url: string,
    public body: AuditRawBody | null,
    public headers: Record<string, string> = {},
  ) {}

  toJSON(): Record<string, unknown> {
    return { method: this.method, url: this.url, headers: this.headers, body: this.body?.toJSON() ?? null };
  }

  static fromJSON(o: any): AuditRequest {
    return new AuditRequest(
      o?.method ?? 'GET',
      o?.url ?? '',
      o?.body ? AuditRawBody.fromJSON(o.body) : null,
      o?.headers ?? {},
    );
  }
}

export class AuditResponse {
  constructor(
    public status: number,
    public durationMs: number,
    public body: AuditRawBody | null,
    public error?: string,
    public headers: Record<string, string> = {},
  ) {}

  toJSON(): Record<string, unknown> {
    return {
      status: this.status,
      durationMs: this.durationMs,
      headers: this.headers,
      body: this.body?.toJSON() ?? null,
      error: this.error,
    };
  }

  static fromJSON(o: any): AuditResponse {
    return new AuditResponse(
      Number(o?.status) || 0,
      Number(o?.durationMs) || 0,
      o?.body ? AuditRawBody.fromJSON(o.body) : null,
      o?.error,
      o?.headers ?? {},
    );
  }
}

/** Metadata môi trường: trace, IP, trình duyệt, geo, viewport,... */
export class AuditMeta {
  private extras: Record<string, unknown> = {};
  constructor(
    public traceId: string,
    public ipAddress?: string,
    public forwardedFor?: string,
    public browserName?: string,
    public browserVersion?: string,
    public userAgent?: string,
    public platform?: string,
    public language?: string,
    public timezone?: string,
    public viewport?: string,
    public screen?: string,
    public geo?: { latitude: number; longitude: number; accuracy?: number },
    public referrer?: string,
    public locationHref?: string,
    public locationOrigin?: string,
    public routeTitle?: string,
  ) {}

  toJSON(): Record<string, unknown> {
    return {
      ...this.extras,
      traceId: this.traceId,
      ipAddress: this.ipAddress,
      forwardedFor: this.forwardedFor,
      browserName: this.browserName,
      browserVersion: this.browserVersion,
      userAgent: this.userAgent,
      platform: this.platform,
      language: this.language,
      timezone: this.timezone,
      viewport: this.viewport,
      screen: this.screen,
      geo: this.geo,
      referrer: this.referrer,
      locationHref: this.locationHref,
      locationOrigin: this.locationOrigin,
      routeTitle: this.routeTitle,
    };
  }

  static fromJSON(o: any): AuditMeta {
    const meta = new AuditMeta(
      o?.traceId ?? '',
      o?.ipAddress,
      o?.forwardedFor,
      o?.browserName,
      o?.browserVersion,
      o?.userAgent,
      o?.platform,
      o?.language,
      o?.timezone,
      o?.viewport,
      o?.screen,
      o?.geo,
      o?.referrer,
      o?.locationHref,
      o?.locationOrigin,
      o?.routeTitle,
    );
    const known = new Set([...Object.keys(meta), 'sessionId']);
    meta.extras = Object.fromEntries(Object.entries(o ?? {}).filter(([key]) => !known.has(key)));
    return meta;
  }
}

/** Log audit hoàn chỉnh — gom nhóm user/request/response/meta. */
export class AuditLog {
  public readonly id: string;

  constructor(
    public timestamp: string,
    public action: string,
    public element: string,
    public path: string,
    public user: AuditUser,
    public meta: AuditMeta,
    public text?: string,
    public value?: string,
    public request: AuditRequest | null = null,
    public response: AuditResponse | null = null,
    id?: string,
    public eventId?: string,
    public eventName?: string,
    public source = 'Client',
  ) {
    this.id = id || createClientId();
  }

  toJSON(): Record<string, unknown> {
    return {
      id: this.id,
      ...(this.eventId ? { eventId: this.eventId } : {}),
      timestamp: this.timestamp,
      action: this.action,
      eventName: this.eventName,
      source: this.source,
      element: this.element,
      ...(!this.request ? { path: this.path } : {}),
      text: this.text,
      value: this.value,
      user: this.user.toJSON(),
      request: this.request?.toJSON() ?? null,
      response: this.response?.toJSON() ?? null,
      meta: this.meta.toJSON(),
    };
  }

  static fromJSON(o: any): AuditLog {
    let path = o?.path;
    if (!path) {
      try {
        path = new URL(o?.meta?.locationHref || o?.request?.url || '/', 'https://audit.local').pathname;
      } catch {
        path = '/';
      }
    }
    return new AuditLog(
      o?.timestamp ?? new Date().toISOString(),
      o?.action ?? 'ACTION',
      o?.element ?? 'Element',
      path,
      AuditUser.fromJSON(o?.user),
      AuditMeta.fromJSON(o?.meta),
      o?.text,
      o?.value,
      o?.request ? AuditRequest.fromJSON(o.request) : null,
      o?.response ? AuditResponse.fromJSON(o.response) : null,
      o?.id,
      o?.eventId,
      o?.eventName ?? o?.text ?? o?.element ?? o?.action,
      o?.source ?? 'Client',
    );
  }
}

export interface AuditLogInput {
  eventName?: string;
  action: string;
  element: string;
  path: string;
  text?: string;
  value?: string;
  user: AuditUser;
  meta: AuditMeta;
  request?: AuditRequest | null;
  response?: AuditResponse | null;
}

export function createAuditLog(input: AuditLogInput): AuditLog {
  const serverTime = getServerNow();
  return new AuditLog(
    new Date(Number.isFinite(serverTime) ? serverTime : Date.now()).toISOString(),
    input.action,
    input.element,
    input.path,
    input.user,
    input.meta,
    input.text,
    input.value,
    input.request ?? null,
    input.response ?? null,
    undefined,
    undefined,
    undefined,
  );
}
