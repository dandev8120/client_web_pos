import { apiPos } from '@/shared/http/apiClient';
import { ApiResponse } from '@/shared/http/apiResponse';
import { InboxMessageDto, InboxNotificationDto } from '../../domain/inboxContracts';

const INBOX_API_PATH = '/api/v1/inbox';

export const inboxEndpoints = {
  getMessages: (): Promise<ApiResponse<InboxMessageDto[]>> => {
    return apiPos.get<InboxMessageDto[]>(`${INBOX_API_PATH}/messages`);
  },
  getNotifications: (): Promise<ApiResponse<InboxNotificationDto[]>> => {
    return apiPos.get<InboxNotificationDto[]>(`${INBOX_API_PATH}/notifications`);
  },
};
