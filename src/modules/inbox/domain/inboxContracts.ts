import { scalarText } from '@/shared/lib/text';
/**
 * Data Transfer Objects (DTO) and Mapper for inbox domain
 * (Messages / Notifications) — shape 1-1 với BE InboxDtos.cs.
 */

export interface InboxMessageDto {
  id: number;
  user: string;
  msg: string;
  time: string;
}

export interface InboxNotificationDto {
  id: number;
  title: string;
  desc: string;
  time: string;
  read: boolean;
  category: string;
}

function toText(value: unknown, fallback = ''): string {
  return scalarText(value, fallback);
}

function toInt(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export class InboxMapper {
  static toMessageDto(raw: any): InboxMessageDto {
    return {
      id: toInt(raw?.id ?? raw?.Id),
      user: toText(raw?.user ?? raw?.User ?? raw?.sender ?? raw?.Sender),
      msg: toText(raw?.msg ?? raw?.Msg ?? raw?.content ?? raw?.Content),
      time: toText(raw?.time ?? raw?.Time ?? raw?.timeAgo ?? raw?.TimeAgo),
    };
  }

  static toNotificationDto(raw: any): InboxNotificationDto {
    return {
      id: toInt(raw?.id ?? raw?.Id),
      title: toText(raw?.title ?? raw?.Title),
      desc: toText(raw?.desc ?? raw?.Desc ?? raw?.description ?? raw?.Description),
      time: toText(raw?.time ?? raw?.Time ?? raw?.timeAgo ?? raw?.TimeAgo),
      read: Boolean(raw?.read ?? raw?.Read ?? false),
      category: toText(raw?.category ?? raw?.Category),
    };
  }

  static extractList(raw: any): any[] {
    if (!raw) return [];
    if (Array.isArray(raw)) return raw;
    if (Array.isArray(raw?.data)) return raw.data;
    return [];
  }
}
