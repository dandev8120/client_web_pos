import { STORAGE_KEYS } from '@/constants/storageKeys';
import { isEmailAddress } from '@/utils/text';
function uniqueEmails(values: string[]): string[] {
  return [...new Set(values.map((email) => email.trim().toLowerCase()).filter(isEmailAddress))];
}
export const reportRecipientService = {
  get(userId?: string): string[] {
    if (!userId) return [];
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEYS.REPORT_RECIPIENTS + ':' + encodeURIComponent(userId)) || '[]');
      return Array.isArray(saved) ? uniqueEmails(saved.filter((value): value is string => typeof value === 'string')) : [];
    } catch (error) {
      console.warn('Không đọc được email đã lưu.', error);
      return [];
    }
  },
  remember(userId: string | undefined, emails: string[]): string[] {
    if (!userId) return [];
    const merged = uniqueEmails([...this.get(userId), ...emails]);
    try {
      localStorage.setItem(STORAGE_KEYS.REPORT_RECIPIENTS + ':' + encodeURIComponent(userId), JSON.stringify(merged));
    } catch (error) {
      console.warn('Không lưu được gợi ý email.', error);
    }
    return merged;
  },
};
