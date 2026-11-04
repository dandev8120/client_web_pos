import { getServerNow } from '../utils/serverClock';

/**
 * Audit Log domain — mọi trường đều là class (không dùng JSONB khô).
 * Cấu trúc gom nhóm: user / request / response / meta để dễ đọc.
 * Raw body (Object/Array/string) gom vào AuditRawBody, GHI ĐẦY ĐỦ, không MASK.
 */

export type RawBodyKind = 'object' | 'array' | 'string' | 'formdata' | 'blob' | 'number' | 'boolean' | 'null';

export interface AuditLogRawBodyDto {
  kind: RawBodyKind;
  size: number;
  preview: string;
  value: unknown;
  truncated?: boolean;
}

export interface AuditLogResponseDto {
  id: string;
  timestamp: string;
  action: string;
  element: string;
  path: string;
  text?: string;
  value?: string;
  user: { userId?: string; userName?: string; userEmail?: string; roles: string[]; sessionId?: string };
  request?: { method: string; url: string; path: string; body: AuditLogRawBodyDto | null } | null;
  response?: { status: number; durationMs: number; body: AuditLogRawBodyDto | null; error?: string } | null;
  meta: Record<string, unknown> & { traceId: string; ipAddress?: string; browserName?: string; browserVersion?: string };
}

export interface AuditLogExportFileDto {
  content: string;
  fileName: string;
}

export interface AuditLogExportResponseDto {
  data: AuditLogExportFileDto;
}

/** Gom body raw (Object/Array/string...) — lưu full value, kèm preview + size để dễ nhìn. */
export class AuditRawBody {
  constructor(
    public kind: RawBodyKind,
    public size: number,
    public preview: string,
    public value: unknown,
  ) {}

  static from(value: unknown, serializedJson?: string): AuditRawBody {
    if (value === null || value === undefined) {
      return new AuditRawBody('null', 0, 'null', null);
    }
    if (typeof FormData !== 'undefined' && value instanceof FormData) {
      return new AuditRawBody('formdata', value.getAll('*').length, '[FormData]', null);
    }
    if (typeof Blob !== 'undefined' && value instanceof Blob) {
      return new AuditRawBody('blob', value.size, `[Blob ${value.type || 'unknown'}]`, null);
    }
    if (typeof value === 'string') {
      const s = value as string;
      return new AuditRawBody('string', s.length, s.length > 120 ? `${s.slice(0, 120)}…` : s, s);
    }
    if (typeof value === 'number' || typeof value === 'boolean') {
      const s = String(value);
      return new AuditRawBody((typeof value as RawBodyKind), s.length, s, value);
    }
    const json = serializedJson ?? JSON.stringify(value);
    const kind: RawBodyKind = Array.isArray(value) ? 'array' : 'object';
    const size = Array.isArray(value) ? value.length : Object.keys(value as object).length;
    return new AuditRawBody(kind, size, json.length > 120 ? `${json.slice(0, 120)}…` : json, value);
  }

  toJSON(): Record<string, unknown> {
    return { kind: this.kind, size: this.size, preview: this.preview, value: this.value };
  }

  static fromJSON(o: any): AuditRawBody {
    return new AuditRawBody(o?.kind ?? 'null', Number(o?.size) || 0, o?.preview ?? '', o?.value);
  }
}

/** Người thực hiện — lấy từ session/OIDC. */
export class AuditUser {
  constructor(
    public userId?: string,
    public userName?: string,
    public userEmail?: string,
    public roles: string[] = [],
    public sessionId?: string,
  ) {}

  toJSON(): Record<string, unknown> {
    return {
      userId: this.userId,
      userName: this.userName,
      userEmail: this.userEmail,
      roles: this.roles,
      sessionId: this.sessionId,
    };
  }

  static fromJSON(o: any): AuditUser {
    return new AuditUser(o?.userId, o?.userName, o?.userEmail, o?.roles ?? [], o?.sessionId);
  }

  static fromRaw(r: { userId?: string; userName?: string; userEmail?: string; roles?: string[]; sessionId?: string }): AuditUser {
    return new AuditUser(r.userId, r.userName, r.userEmail, r.roles ?? [], r.sessionId);
  }
}

/** Thông tin request (chỉ có ở log API). */
export class AuditRequest {
  constructor(
    public method: string,
    public url: string,
    public path: string,
    public body: AuditRawBody | null,
  ) {}

  toJSON(): Record<string, unknown> {
    return {
      method: this.method,
      url: this.url,
      path: this.path,
      body: this.body?.toJSON() ?? null,
    };
  }

  static fromJSON(o: any): AuditRequest {
    return new AuditRequest(
      o?.method ?? 'GET',
      o?.url ?? '',
      o?.path ?? '',
      o?.body ? AuditRawBody.fromJSON(o.body) : null,
    );
  }
}

/** Thông tin response (chỉ có ở log API). */
export class AuditResponse {
  constructor(
    public status: number,
    public durationMs: number,
    public body: AuditRawBody | null,
    public error?: string,
  ) {}

  toJSON(): Record<string, unknown> {
    return {
      status: this.status,
      durationMs: this.durationMs,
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
    );
  }
}

/** Metadata môi trường: trace, IP, trình duyệt, geo, viewport,... */
export class AuditMeta {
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
    public sessionId?: string,
  ) {}

  toJSON(): Record<string, unknown> {
    return {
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
      sessionId: this.sessionId,
    };
  }

  static fromJSON(o: any): AuditMeta {
    return new AuditMeta(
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
      o?.sessionId,
    );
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
  ) {
    this.id = id || (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${timestamp}-${action}-${Math.random()}`);
  }

  toJSON(): Record<string, unknown> {
    return {
      id: this.id,
      timestamp: this.timestamp,
      action: this.action,
      element: this.element,
      path: this.path,
      text: this.text,
      value: this.value,
      user: this.user.toJSON(),
      request: this.request?.toJSON() ?? null,
      response: this.response?.toJSON() ?? null,
      meta: this.meta.toJSON(),
    };
  }

  static fromJSON(o: any): AuditLog {
    return new AuditLog(
      o?.timestamp ?? new Date().toISOString(),
      o?.action ?? 'ACTION',
      o?.element ?? 'Element',
      o?.path ?? '/',
      AuditUser.fromJSON(o?.user),
      AuditMeta.fromJSON(o?.meta),
      o?.text,
      o?.value,
      o?.request ? AuditRequest.fromJSON(o.request) : null,
      o?.response ? AuditResponse.fromJSON(o.response) : null,
      o?.id,
    );
  }
}

export interface AuditLogInput {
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
  );
}

