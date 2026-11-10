import i18n from '../i18n';
import { message } from '../services/toastMessage';

export async function copyToClipboard(text: string, successMessage?: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    if (successMessage) message.success(successMessage);
    return true;
  } catch (error) {
    console.warn('copyToClipboard: Không thể ghi nội dung vào clipboard.', error);
    message.error(i18n.t('clipboard_copy_failed'));
    return false;
  }
}
