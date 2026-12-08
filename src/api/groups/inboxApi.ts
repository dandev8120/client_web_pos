import { apiPos } from '@/api/apiClient';
import type {
  InboxEnvelope, InboxMessageDto, InboxNotificationDto, InboxQuery, InboxNotificationDraft,
  ManagedInboxNotification, InboxMark, InboxViewer,
} from '@/types/inboxContracts';

const INBOX_API_PATH = '/api/v1/inbox';
const NOTIFICATIONS = INBOX_API_PATH + '/notifications';

export const INBOX_HUB_PATH = '/api/inbox-hub';

export const inboxEndpoints = {
  getMessages: () => apiPos.get<InboxEnvelope<InboxMessageDto[]>>(INBOX_API_PATH + '/messages'),
  getNotifications: (query?: InboxQuery) => apiPos.get<InboxEnvelope<InboxNotificationDto[]>>(NOTIFICATIONS, query),
  countUnread: () => apiPos.get<InboxEnvelope<number>>(NOTIFICATIONS + '/unread-count'),
  open: (id: string) => apiPos.post<InboxEnvelope<InboxNotificationDto>>(NOTIFICATIONS + '/' + id + '/view', null),
  mark: (id: string, mark: InboxMark) => apiPos.post<InboxEnvelope<null>>(NOTIFICATIONS + '/' + id + '/state', mark),
  listAdmin: (query: InboxQuery) => apiPos.get<InboxEnvelope<ManagedInboxNotification[]>>(NOTIFICATIONS + '/manage', query),
  viewers: (id: string, query: InboxQuery) => apiPos.get<InboxEnvelope<InboxViewer[]>>(NOTIFICATIONS + '/' + id + '/viewers', query),
  create: (draft: InboxNotificationDraft) => apiPos.post<InboxEnvelope<string>>(NOTIFICATIONS, draft),
  update: (id: string, draft: InboxNotificationDraft) => apiPos.put<InboxEnvelope<string>>(NOTIFICATIONS + '/' + id, draft),
  show: (id: string, isVisible: boolean) => apiPos.post<InboxEnvelope<null>>(NOTIFICATIONS + '/' + id + '/visibility', { isVisible }),
  resend: (id: string) => apiPos.post<InboxEnvelope<null>>(NOTIFICATIONS + '/' + id + '/resend', null),
  resetViewer: (id: string, userId: string) =>
    apiPos.post<InboxEnvelope<null>>(NOTIFICATIONS + '/' + id + '/viewers/reset', { userId }),
  removeMany: (ids: string[]) => apiPos.post<InboxEnvelope<number>>(NOTIFICATIONS + '/delete-many', { ids }),
  remove: (id: string) => apiPos.delete<InboxEnvelope<null>>(NOTIFICATIONS + '/' + id),
};