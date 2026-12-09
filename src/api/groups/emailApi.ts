import { apiPosPortal } from '@/api/apiClient';
import { ApiResponse } from '@/api/apiResponse';
import {
  EmailServerDto,
  EmailServerRequestDto,
  EmailTemplateDto,
  EmailTemplateRequestDto,
  EmailMessageDto,
  EmailPreviewRequestDto,
  EmailPreviewResultDto,
  EmailTestSendRequestDto,
} from '@/types/emailContracts';

const EMAIL_API_PATH = '/api/v1/email';

export const emailEndpoints = {
  // ── Server ──
  getServers: (): Promise<ApiResponse<EmailServerDto[]>> => apiPosPortal.get<EmailServerDto[]>(`${EMAIL_API_PATH}/servers`),
  createServer: (payload: EmailServerRequestDto): Promise<ApiResponse<EmailServerDto>> =>
    apiPosPortal.post<EmailServerDto, EmailServerRequestDto>(`${EMAIL_API_PATH}/servers`, payload),
  updateServer: (id: string, payload: EmailServerRequestDto): Promise<ApiResponse<EmailServerDto>> =>
    apiPosPortal.put<EmailServerDto, EmailServerRequestDto>(`${EMAIL_API_PATH}/servers/${id}`, payload),
  deleteServer: (id: string): Promise<ApiResponse<boolean>> =>
    apiPosPortal.delete<boolean>(`${EMAIL_API_PATH}/servers/${id}`),

  // ── Mẫu ──
  getTemplates: (): Promise<ApiResponse<EmailTemplateDto[]>> =>
    apiPosPortal.get<EmailTemplateDto[]>(`${EMAIL_API_PATH}/templates`),
  createTemplate: (payload: EmailTemplateRequestDto): Promise<ApiResponse<EmailTemplateDto>> =>
    apiPosPortal.post<EmailTemplateDto, EmailTemplateRequestDto>(`${EMAIL_API_PATH}/templates`, payload),
  updateTemplate: (id: string, payload: EmailTemplateRequestDto): Promise<ApiResponse<EmailTemplateDto>> =>
    apiPosPortal.put<EmailTemplateDto, EmailTemplateRequestDto>(`${EMAIL_API_PATH}/templates/${id}`, payload),
  deleteTemplate: (id: string): Promise<ApiResponse<boolean>> =>
    apiPosPortal.delete<boolean>(`${EMAIL_API_PATH}/templates/${id}`),

  // ── Xem trước & gửi thử ──
  preview: (payload: EmailPreviewRequestDto): Promise<ApiResponse<EmailPreviewResultDto>> =>
    apiPosPortal.post<EmailPreviewResultDto, EmailPreviewRequestDto>(`${EMAIL_API_PATH}/preview`, payload),
  sendTest: (payload: EmailTestSendRequestDto): Promise<ApiResponse<any>> =>
    apiPosPortal.post<any, EmailTestSendRequestDto>(`${EMAIL_API_PATH}/test-send`, payload),

  // ── Lịch sử gửi ──
  searchMessages: (params?: Record<string, any>): Promise<ApiResponse<EmailMessageDto[]>> =>
    apiPosPortal.get<EmailMessageDto[]>(`${EMAIL_API_PATH}/messages`, params),
  getMessage: (id: string): Promise<ApiResponse<any>> => apiPosPortal.get<any>(`${EMAIL_API_PATH}/messages/${id}`),
  getMessageAttachment: (id: string, index: number): Promise<ApiResponse<any>> =>
    apiPosPortal.get<any>(`${EMAIL_API_PATH}/messages/${id}/attachments/${index}`),
  retryMessage: (id: string): Promise<ApiResponse<any>> =>
    apiPosPortal.post<any, undefined>(`${EMAIL_API_PATH}/messages/${id}/retry`, undefined),
  deleteMessage: (id: string): Promise<ApiResponse<boolean>> =>
    apiPosPortal.delete<boolean>(`${EMAIL_API_PATH}/messages/${id}`),
};
