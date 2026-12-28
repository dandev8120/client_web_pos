import { notificationSummary } from '@/utils/notificationRichText';
import type { InboxNotificationDto } from '@/types/inboxContracts';
import { inboxEndpoints } from '@/api/endpoints';
import type { ApiResponse } from '@/api/apiResponse';
import type { InboxEnvelope, InboxMark, SaveInboxNotification, InboxNotificationQuery } from '@/types/inboxContracts';
import { accessControlService } from './accessControlService';
import {
  COMMUNICATION_MESSAGE,
  COMMUNICATION_NOTIFICATION_CREATE,
  COMMUNICATION_NOTIFICATION_DELETE,
  COMMUNICATION_NOTIFICATION_EDIT,
  COMMUNICATION_NOTIFICATION_VISIBILITY,
  COMMUNICATION_NOTIFICATION_INBOX,
  COMMUNICATION_NOTIFICATION_OPEN,
  COMMUNICATION_NOTIFICATION_RESEND,
  COMMUNICATION_NOTIFICATION_RESET_VIEWER,
  COMMUNICATION_NOTIFICATION_STATE,
  COMMUNICATION_NOTIFICATION_VIEW,
} from '@/constants/functionCodes';

const checked = <T>(response: ApiResponse<InboxEnvelope<T>>) => {
  if (!response.success || !response.data?.success) {
    throw new Error(response.message || response.data?.message || 'Inbox request failed.');
  }
  return response.data;
};

function withLegacySummary(item: InboxNotificationDto): InboxNotificationDto {
  if (!item.desc || (item.preview && item.targetUrl)) return item;
  const fallback = notificationSummary(item.desc);
  return { ...item, preview: item.preview ?? fallback.preview, targetUrl: item.targetUrl ?? fallback.targetUrl };
}

const events = new EventTarget();
export const inboxChanged = () => events.dispatchEvent(new Event('change'));
export function subscribeInbox(listener: () => void) {
  events.addEventListener('change', listener);
  return () => events.removeEventListener('change', listener);
}

export const inboxService = {
  async getMessages() {
    accessControlService.requireAccess(COMMUNICATION_MESSAGE);
    return checked(await inboxEndpoints.getMessages()).data;
  },
  async getNotifications(query?: InboxNotificationQuery) {
    accessControlService.requireAccess(COMMUNICATION_NOTIFICATION_INBOX);
    const result = checked(await inboxEndpoints.getNotifications(query));
    return { ...result, data: result.data.map(withLegacySummary) };
  },
  async countUnread() {
    accessControlService.requireAccess(COMMUNICATION_NOTIFICATION_INBOX);
    return checked(await inboxEndpoints.countUnread()).data;
  },
  async open(id: string) {
    accessControlService.requireAccess(COMMUNICATION_NOTIFICATION_OPEN);
    const item = checked(await inboxEndpoints.open(id)).data;
    inboxChanged();
    return withLegacySummary(item);
  },
  async mark(id: string, mark: InboxMark) {
    accessControlService.requireAccess(COMMUNICATION_NOTIFICATION_STATE);
    checked(await inboxEndpoints.mark(id, mark));
    inboxChanged();
  },
  async listAdmin(query: InboxNotificationQuery) {
    accessControlService.requireAccess(COMMUNICATION_NOTIFICATION_VIEW);
    return checked(await inboxEndpoints.listAdmin(query));
  },
  async viewers(id: string, query: InboxNotificationQuery) {
    accessControlService.requireAccess(COMMUNICATION_NOTIFICATION_VIEW);
    return checked(await inboxEndpoints.viewers(id, query));
  },
  async save(draft: SaveInboxNotification, id?: string) {
    accessControlService.requireAccess(id ? COMMUNICATION_NOTIFICATION_EDIT : COMMUNICATION_NOTIFICATION_CREATE);
    return checked(await (id ? inboxEndpoints.update(id, draft) : inboxEndpoints.create(draft))).data;
  },
  async show(id: string, visible: boolean) {
    accessControlService.requireAccess(COMMUNICATION_NOTIFICATION_VISIBILITY);
    checked(await inboxEndpoints.show(id, visible));
  },
  async resend(id: string) {
    accessControlService.requireAccess(COMMUNICATION_NOTIFICATION_RESEND);
    checked(await inboxEndpoints.resend(id));
  },
  async resetViewer(id: string, userId: string) {
    accessControlService.requireAccess(COMMUNICATION_NOTIFICATION_RESET_VIEWER);
    checked(await inboxEndpoints.resetViewer(id, userId));
  },
  async removeMany(ids: string[]) {
    accessControlService.requireAccess(COMMUNICATION_NOTIFICATION_DELETE);
    return checked(await inboxEndpoints.removeMany(ids)).data;
  },
  async remove(id: string) {
    accessControlService.requireAccess(COMMUNICATION_NOTIFICATION_DELETE);
    checked(await inboxEndpoints.remove(id));
  },
};