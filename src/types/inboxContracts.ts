/** InboxController → InboxNotificationQuery, SaveInboxNotification và Inbox* DTO. */
export interface InboxMessageDto {
  id: number;
  user: string;
  msg: string;
  time: string;
}

export interface InboxNotificationDto {
  id: string;
  title: string;
  desc: string;
  preview?: string | null;
  targetUrl?: string | null;
  time: string;
  startsAt: string;
  endsAt: string | null;
  read: boolean;
  starred: boolean;
}

export type InboxValidity = 'All' | 'Upcoming' | 'Active' | 'Expired' | 'ActiveOrUpcoming';
export type InboxReading = 'All' | 'Unread' | 'Read' | 'Starred';

export interface InboxNotificationQuery {
  validity?: InboxValidity;
  reading?: InboxReading;
  page?: number;
  pageSize?: number;
  keyword?: string;
  recipient?: string;
  from?: string;
  to?: string;
}

export interface InboxEnvelope<T> {
  success: boolean;
  data: T;
  message?: string;
  totalItems?: number;
}

export interface InboxMark {
  read?: boolean;
  starred?: boolean;
}

export interface InboxViewer {
  userId: string;
  username: string;
  firstViewedAt: string;
  lastViewedAt: string;
}

export interface SaveInboxNotification {
  title: string;
  content: string;
  preview?: string | null;
  targetUrl?: string | null;
  roles: string[];
  usernames: string[];
  startsAt: string;
  endsAt: string | null;
  isVisible: boolean;
}

export interface ManagedInboxNotification extends SaveInboxNotification {
  id: string;
  modifiedBy: string;
}