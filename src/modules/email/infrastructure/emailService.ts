import { emailEndpoints } from './api/emailApi';
import {
  EmailMapper,
  EmailServerDto,
  EmailServerRequestDto,
  EmailTemplateDto,
  EmailTemplateRequestDto,
  EmailMessagePageDto,
  EmailMessageDetailDto,
  EmailPreviewRequestDto,
  EmailPreviewResultDto,
  EmailTestSendRequestDto,
} from '../domain/emailContracts';
import { accessControlService } from '@/modules/access-control/infrastructure/accessControlService';
import {
  SYSTEM_EMAIL_VIEW,
  SYSTEM_EMAIL_CREATE,
  SYSTEM_EMAIL_EDIT,
  SYSTEM_EMAIL_DELETE,
  SYSTEM_EMAIL_SEND_TEST,
} from '@/shared/authorization/functionCodes';

/**
 * Email service — gọi BE 100% (dữ liệu thật), không cache local.
 *
 * Mỗi hàm ghi (save/delete) đều kiểm tra function code qua accessControlService
 * trước khi gọi API, đúng như VatService. FunctionGate ở UI chỉ ẩn/disabled
 * nút, còn đây là chốt chặn thật.
 */
export class EmailService {
  private static instance: EmailService;

  private constructor() {}

  public static getInstance(): EmailService {
    if (!EmailService.instance) {
      EmailService.instance = new EmailService();
    }
    return EmailService.instance;
  }

  // ─────────────── Server ───────────────

  public async getServers(): Promise<EmailServerDto[]> {
    accessControlService.requireAccess(SYSTEM_EMAIL_VIEW);
    const result = await emailEndpoints.getServers();
    return EmailMapper.toServerList(unwrap(result, 'Không tải được cấu hình server email.'));
  }

  public async saveServer(id: string | null, payload: EmailServerRequestDto): Promise<EmailServerDto> {
    accessControlService.requireAccess(id ? SYSTEM_EMAIL_EDIT : SYSTEM_EMAIL_CREATE);
    const result = id
      ? await emailEndpoints.updateServer(id, payload)
      : await emailEndpoints.createServer(payload);
    return EmailMapper.toServer(unwrap(result, 'Không lưu được cấu hình server email.'));
  }

  public async deleteServer(id: string): Promise<void> {
    accessControlService.requireAccess(SYSTEM_EMAIL_DELETE);
    const result = await emailEndpoints.deleteServer(id);
    unwrap(result, 'Không xóa được cấu hình server email.');
  }

  // ─────────────── Mẫu email ───────────────

  public async getTemplates(): Promise<EmailTemplateDto[]> {
    accessControlService.requireAccess(SYSTEM_EMAIL_VIEW);
    const result = await emailEndpoints.getTemplates();
    return EmailMapper.toTemplateList(unwrap(result, 'Không tải được danh sách mẫu email.'));
  }


  public async saveTemplate(id: string | null, payload: EmailTemplateRequestDto): Promise<EmailTemplateDto> {
    accessControlService.requireAccess(id ? SYSTEM_EMAIL_EDIT : SYSTEM_EMAIL_CREATE);
    const result = id
      ? await emailEndpoints.updateTemplate(id, payload)
      : await emailEndpoints.createTemplate(payload);
    return EmailMapper.toTemplate(unwrap(result, 'Không lưu được mẫu email.'));
  }

  public async deleteTemplate(id: string): Promise<void> {
    accessControlService.requireAccess(SYSTEM_EMAIL_DELETE);
    const result = await emailEndpoints.deleteTemplate(id);
    unwrap(result, 'Không xóa được mẫu email.');
  }


  // ─────────────── Xem trước & gửi thử ───────────────

  public async preview(payload: EmailPreviewRequestDto): Promise<EmailPreviewResultDto> {
    accessControlService.requireAccess(SYSTEM_EMAIL_VIEW);
    const result = await emailEndpoints.preview(payload);
    const raw = unwrap<any>(result, 'Không xem trước được mẫu email.');
    return {
      code: String(raw?.code ?? ''),
      renderedSubject: String(raw?.renderedSubject ?? ''),
      renderedBody: String(raw?.renderedBody ?? ''),
      renderedText: raw?.renderedText ?? null,
      placeholders: Array.isArray(raw?.placeholders) ? raw.placeholders : [],
      errors: Array.isArray(raw?.errors) ? raw.errors : [],
    };
  }

  public async sendTest(payload: EmailTestSendRequestDto): Promise<any> {
    // Gửi thử là hành động có tác dụng ra ngoài hệ thống (mail thật tới
    // người nhận thật) nên tách quyền riêng, không dùng chung VIEW.
    accessControlService.requireAccess(SYSTEM_EMAIL_SEND_TEST);
    const result = await emailEndpoints.sendTest(payload);
    return unwrap<any>(result, 'Không gửi thử được email.');
  }

  // ─────────────── Lịch sử gửi ───────────────

  public async searchMessages(params?: Record<string, any>): Promise<EmailMessagePageDto> {
    accessControlService.requireAccess(SYSTEM_EMAIL_VIEW);
    const result = await emailEndpoints.searchMessages(params);
    const payload = unwrap(result, 'Không tải được lịch sử gửi email.');
    const page = (result.pagination ?? result.data) as { totalItems?: number; pageIndex?: number; pageSize?: number };
    const total = Number(page?.totalItems);
    if (!Number.isFinite(total) || total < 0) throw new Error('Invalid email history pagination.');
    return { items: EmailMapper.toMessageList(payload), total,
      pageIndex: Number(page.pageIndex ?? params?.pageIndex ?? 1), pageSize: Number(page.pageSize ?? params?.pageSize ?? 20) };
  }

  public async getMessage(id: string): Promise<EmailMessageDetailDto> {
    accessControlService.requireAccess(SYSTEM_EMAIL_VIEW);
    const result = await emailEndpoints.getMessage(id);
    const raw = unwrap<any>(result, 'Không tải được chi tiết email.');
    return {
      message: EmailMapper.toMessage(raw?.message),
      renderedBody: String(raw?.renderedBody ?? ''),
      renderedText: raw?.renderedText ?? null,
      attachments: Array.isArray(raw?.attachments) ? raw.attachments : [],
    };
  }

  public async getMessageAttachment(id: string, index: number): Promise<{ fileName: string; mimeType: string; contentBase64: string }> {
    accessControlService.requireAccess(SYSTEM_EMAIL_VIEW);
    const result = await emailEndpoints.getMessageAttachment(id, index);
    return unwrap(result, 'Không tải được tệp đính kèm email.');
  }

  public async retryMessage(id: string): Promise<void> {
    accessControlService.requireAccess(SYSTEM_EMAIL_EDIT);
    const result = await emailEndpoints.retryMessage(id);
    unwrap(result, 'Không đưa lại email vào hàng đợi.');
  }

  public async deleteMessage(id: string): Promise<void> {
    accessControlService.requireAccess(SYSTEM_EMAIL_DELETE);
    const result = await emailEndpoints.deleteMessage(id);
    unwrap(result, 'Không xóa được lịch sử gửi email.');
  }
}

/**
 * BE trả 2 lớp: ApiResponse của axios client bọc envelope của BE
 * ({ success, code, message, data }). Mở lớp ngoài rồi mới lấy `data`.
 */
function unwrap<T>(result: any, fallbackMessage: string): T {
  const outer = result ?? {};
  const envelope = outer.data ?? null;

  if (!outer.success) {
    throw new Error(envelope?.message || outer.message || fallbackMessage);
  }
  if (!envelope) {
    throw new Error(outer.message || fallbackMessage);
  }
  if (envelope.success === false) {
    throw new Error(envelope.message || fallbackMessage);
  }

  // BE đã bọc payload trong `data`; nếu không có thì chính envelope là payload.
  return ((envelope.data ?? envelope)) as T;
}

export const emailService = EmailService.getInstance();
