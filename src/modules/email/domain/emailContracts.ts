// ============================================================================
//  DTO cấu hình email — mirror với BE (Bitis.PosV2.Application.Models.EmailDtos).
//  BE trả camelCase nên shape dưới đây khớp thẳng với JSON, chỉ cần ép kiểu
//  cho an toàn khi BE trả null/rác.
// ============================================================================

// ── SMTP server ──
export interface EmailServerDto {
  /** SmartTable yêu cầu `key` trên record (giống OrderSummaryRow của Orders). */
  key: string;
  id: string;
  name: string;
  host: string;
  port: number;
  username?: string | null;
  /** Đã lưu mật khẩu hay chưa. Gửi password rỗng = giữ mật khẩu cũ. */
  hasPassword: boolean;
  enableSsl: boolean;
  enableStartTls: boolean;
  defaultSender?: string | null;
  defaultSenderName?: string | null;
  isDefault: boolean;
  enabled: boolean;
  timeoutMs: number;
  maxRetries: number;
  sortOrder: number;
  createdAt?: string | null;
  modifiedAt?: string | null;
  createdBy?: string | null;
  modifiedBy?: string | null;
}

export interface EmailServerRequestDto {
  name: string;
  host: string;
  port: number;
  username?: string | null;
  password?: string | null;
  enableSsl: boolean;
  enableStartTls: boolean;
  defaultSender?: string | null;
  defaultSenderName?: string | null;
  isDefault: boolean;
  enabled: boolean;
  timeoutMs: number;
  maxRetries: number;
  sortOrder: number;
}

// ── Mẫu email ──
export interface EmailTemplateVariableDto {
  key: string;
  dataKey?: string | null;
  label: string;
  sample?: string | null;
  required: boolean;
  group?: string | null;
  sortOrder: number;
}

export interface EmailTemplateDto {
  key: string;
  id: string;
  /** Mã nghiệp vụ — duy nhất, và là thứ service BE truyền vào lúc gửi. */
  usageCode: string;
  name: string;
  description?: string | null;
  subject: string;
  htmlBody: string;
  textBody?: string | null;
  enabled: boolean;
  variables: EmailTemplateVariableDto[];
  createdAt?: string | null;
  modifiedAt?: string | null;
  createdBy?: string | null;
  modifiedBy?: string | null;
}

export interface EmailTemplateRequestDto {
  usageCode: string;
  name: string;
  description?: string | null;
  subject: string;
  htmlBody: string;
  textBody?: string | null;
  enabled: boolean;
  variables: EmailTemplateVariableDto[];
}

// ── Xem trước & gửi thử ──
export interface EmailPreviewRequestDto {
  templateId?: string | null;
  subject?: string | null;
  htmlBody?: string | null;
  data: Record<string, any>;
}

export interface EmailPreviewResultDto {
  code: string;
  renderedSubject: string;
  renderedBody: string;
  renderedText?: string | null;
  placeholders: string[];
  errors: string[];
}

export interface EmailTestSendRequestDto {
  serverId?: string | null;
  server?: EmailServerRequestDto | null;
  templateId?: string | null;
  subject?: string | null;
  htmlBody?: string | null;
  to: string[];
  cc: string[];
  bcc: string[];
  data: Record<string, any>;
}

// ── Lịch sử gửi ──
export type EmailMessageStatus = 'PENDING' | 'SENDING' | 'SENT' | 'FAILED';

export interface EmailMessageDto {
  key: string;
  id: string;
  usageCode: string;
  sender: string;
  toRecipients: string[];
  ccRecipients: string[];
  bccRecipients: string[];
  renderedSubject: string;
  attachmentCount: number;
  status: EmailMessageStatus;
  attempts: number;
  lastError?: string | null;
  sentAt?: string | null;
  correlationId?: string | null;
  createdAt: string;
}

export interface EmailMessageDetailDto {
  message: EmailMessageDto;
  renderedBody: string;
  renderedText?: string | null;
  attachments: { fileName: string; mimeType: string; sizeBytes: number; isInline: boolean }[];
}

export interface EmailMessageAttachmentDownloadDto {
  fileName: string;
  mimeType: string;
  contentBase64: string;
}

// ── Mapper: chuẩn hoá dữ liệu BE trước khi đưa vào UI ──
export const EmailMapper = {
  toServer(raw: any): EmailServerDto {
    const id = String(raw?.id ?? '');
    return {
      key: id,
      id,
      name: String(raw?.name ?? ''),
      host: String(raw?.host ?? ''),
      port: Number(raw?.port ?? 587),
      username: raw?.username ?? null,
      hasPassword: Boolean(raw?.hasPassword),
      enableSsl: raw?.enableSsl !== false,
      enableStartTls: Boolean(raw?.enableStartTls),
      defaultSender: raw?.defaultSender ?? null,
      defaultSenderName: raw?.defaultSenderName ?? null,
      isDefault: Boolean(raw?.isDefault),
      enabled: raw?.enabled !== false,
      timeoutMs: Number(raw?.timeoutMs ?? 30000),
      maxRetries: Number(raw?.maxRetries ?? 3),
      sortOrder: Number(raw?.sortOrder ?? 0),
      createdAt: raw?.createdAt ?? null,
      modifiedAt: raw?.modifiedAt ?? null,
      createdBy: raw?.createdBy ?? null,
      modifiedBy: raw?.modifiedBy ?? null,
    };
  },

  toServerList(raw: any): EmailServerDto[] {
    return Array.isArray(raw) ? raw.map(EmailMapper.toServer) : [];
  },

  toTemplate(raw: any): EmailTemplateDto {
    const id = String(raw?.id ?? '');
    return {
      key: id,
      id,
      usageCode: String(raw?.usageCode ?? ''),
      name: String(raw?.name ?? ''),
      description: raw?.description ?? null,
      subject: String(raw?.subject ?? ''),
      htmlBody: String(raw?.htmlBody ?? ''),
      textBody: raw?.textBody ?? null,
      enabled: raw?.enabled !== false,
      variables: (Array.isArray(raw?.variables) ? raw.variables : []).map((v: any) => ({
        key: String(v?.key ?? ''),
        dataKey: v?.dataKey ?? null,
        label: String(v?.label ?? ''),
        sample: v?.sample ?? null,
        required: Boolean(v?.required),
        group: v?.group ?? null,
        sortOrder: Number(v?.sortOrder ?? 0),
      })),
      createdAt: raw?.createdAt ?? null,
      modifiedAt: raw?.modifiedAt ?? null,
      createdBy: raw?.createdBy ?? null,
      modifiedBy: raw?.modifiedBy ?? null,
    };
  },

  toTemplateList(raw: any): EmailTemplateDto[] {
    return Array.isArray(raw) ? raw.map(EmailMapper.toTemplate) : [];
  },

  toMessage(raw: any): EmailMessageDto {
    const id = String(raw?.id ?? '');
    return {
      key: id,
      id,
      usageCode: String(raw?.usageCode ?? ''),
      sender: String(raw?.sender ?? ''),
      toRecipients: Array.isArray(raw?.toRecipients) ? raw.toRecipients : [],
      ccRecipients: Array.isArray(raw?.ccRecipients) ? raw.ccRecipients : [],
      bccRecipients: Array.isArray(raw?.bccRecipients) ? raw.bccRecipients : [],
      renderedSubject: String(raw?.renderedSubject ?? ''),
      attachmentCount: Number(raw?.attachmentCount ?? 0),
      status: (raw?.status ?? 'PENDING') as EmailMessageStatus,
      attempts: Number(raw?.attempts ?? 0),
      lastError: raw?.lastError ?? null,
      sentAt: raw?.sentAt ?? null,
      correlationId: raw?.correlationId ?? null,
      createdAt: String(raw?.createdAt ?? new Date().toISOString()),
    };
  },

  toMessageList(raw: any): EmailMessageDto[] {
    return Array.isArray(raw) ? raw.map(EmailMapper.toMessage) : [];
  },
};
export interface EmailMessagePageDto {
  items: EmailMessageDto[];
  total: number;
  pageIndex: number;
  pageSize: number;
}
