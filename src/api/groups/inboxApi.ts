import { apiPosPortal } from '@/api/apiClient';
import type {
  InboxEnvelope, InboxMessageDto, InboxNotificationDto, InboxNotificationQuery, SaveInboxNotification,
  ManagedInboxNotification, InboxMark, InboxViewer,
} from '@/types/inboxContracts';

const INBOX_API_PATH = '/api/v1/inbox';
const NOTIFICATIONS = INBOX_API_PATH + '/notifications';

export const INBOX_HUB_PATH = '/api/inbox-hub';

export const inboxEndpoints = {
  getMessages: () => apiPosPortal.get<InboxEnvelope<InboxMessageDto[]>>(INBOX_API_PATH + '/messages'),
  getNotifications: (query?: InboxNotificationQuery) => apiPosPortal.get<InboxEnvelope<InboxNotificationDto[]>>(NOTIFICATIONS, query),
  countUnread: () => apiPosPortal.get<InboxEnvelope<number>>(NOTIFICATIONS + '/unread-count'),
  open: (id: string) => apiPosPortal.post<InboxEnvelope<InboxNotificationDto>>(NOTIFICATIONS + '/' + id + '/view', null),
  mark: (id: string, mark: InboxMark) => apiPosPortal.post<InboxEnvelope<null>>(NOTIFICATIONS + '/' + id + '/state', mark),
  listAdmin: (query: InboxNotificationQuery) => apiPosPortal.get<InboxEnvelope<ManagedInboxNotification[]>>(NOTIFICATIONS + '/manage', query),
  viewers: (id: string, query: InboxNotificationQuery) => apiPosPortal.get<InboxEnvelope<InboxViewer[]>>(NOTIFICATIONS + '/' + id + '/viewers', query),
  create: (draft: SaveInboxNotification) => apiPosPortal.post<InboxEnvelope<string>>(NOTIFICATIONS, draft),
  update: (id: string, draft: SaveInboxNotification) => apiPosPortal.put<InboxEnvelope<string>>(NOTIFICATIONS + '/' + id, draft),
  show: (id: string, isVisible: boolean) => apiPosPortal.post<InboxEnvelope<null>>(NOTIFICATIONS + '/' + id + '/visibility', { isVisible }),
  resend: (id: string) => apiPosPortal.post<InboxEnvelope<null>>(NOTIFICATIONS + '/' + id + '/resend', null),
  resetViewer: (id: string, userId: string) =>
    apiPosPortal.post<InboxEnvelope<null>>(NOTIFICATIONS + '/' + id + '/viewers/reset', { userId }),
  removeMany: (ids: string[]) => apiPosPortal.post<InboxEnvelope<number>>(NOTIFICATIONS + '/delete-many', { ids }),
  remove: (id: string) => apiPosPortal.delete<InboxEnvelope<null>>(NOTIFICATIONS + '/' + id),
};