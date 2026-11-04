import { inboxEndpoints } from '../api/endpoints';
import { InboxMapper, InboxMessageDto, InboxNotificationDto } from '../dtos/InboxDto';
import { accessControlService } from './accessControlService';
import { LAYOUT_MESSAGE, LAYOUT_NOTIFICATION } from '../constants/accessControl';

/**
 * Inbox service — Messages / Notifications gọi BE 100% qua apiPos,
 * không còn content set cứng trong DashboardLayout.
 */
export class InboxService {
  public async getMessages(): Promise<InboxMessageDto[]> {
    accessControlService.requireAccess(LAYOUT_MESSAGE);
    const result = await inboxEndpoints.getMessages();
    const json: any = result.data ?? null;
    if (!result.success || !json || json.success === false) {
      throw new Error(json?.message || result.message || 'Không tải được tin nhắn từ máy chủ.');
    }
    const payload = json.data !== undefined && json.data !== null ? json.data : json;
    return InboxMapper.extractList(payload).map(InboxMapper.toMessageDto);
  }

  public async getNotifications(): Promise<InboxNotificationDto[]> {
    accessControlService.requireAccess(LAYOUT_NOTIFICATION);
    const result = await inboxEndpoints.getNotifications();
    const json: any = result.data ?? null;
    if (!result.success || !json || json.success === false) {
      throw new Error(json?.message || result.message || 'Không tải được thông báo từ máy chủ.');
    }
    const payload = json.data !== undefined && json.data !== null ? json.data : json;
    return InboxMapper.extractList(payload).map(InboxMapper.toNotificationDto);
  }
}

export const inboxService = new InboxService();
