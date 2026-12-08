export const VIETNAM_TIME_ZONE = 'Asia/Ho_Chi_Minh';
export const VIETNAM_OFFSET_MS = 7 * 60 * 60 * 1000;
export function vietnamDate(date = new Date()): string {
  return new Date(date.getTime() + VIETNAM_OFFSET_MS).toISOString().slice(0, 10);
}
export function formatScheduleDate(date: Date, timeZone = VIETNAM_TIME_ZONE): string {
  const offset = timeZone === 'UTC' ? 0 : VIETNAM_OFFSET_MS;
  return new Date(date.getTime() + offset).toISOString().slice(0, 19).replace('T', ' ') +
    (offset ? ' UTC+7' : ' UTC');
}
