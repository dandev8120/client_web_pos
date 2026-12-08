import i18n from '@/i18n/index';
import { message } from '@/components/feedback/toastMessage';

function copyWithSelection(text: string) {
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const selection = window.getSelection();
  const ranges = selection
    ? Array.from({ length: selection.rangeCount }, (_, index) => selection.getRangeAt(index).cloneRange())
    : [];
  const field = document.createElement('textarea');
  field.value = text;
  field.readOnly = true;
  field.style.cssText = 'position:fixed;inset:0 auto auto 0;opacity:0;font-size:16px;pointer-events:none;';
  document.body.appendChild(field);
  try {
    field.select();
    field.setSelectionRange(0, text.length);
    if (!document.execCommand('copy')) throw new Error('Clipboard selection was rejected.');
  } finally {
    field.remove();
    active?.focus({ preventScroll: true });
    selection?.removeAllRanges();
    ranges.forEach((range) => selection?.addRange(range));
  }
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        copyWithSelection(text);
      }
    } else copyWithSelection(text);
    message.success(i18n.t('clipboard_copied', { value: text }));
    return true;
  } catch (error) {
    console.warn('copyToClipboard: Không thể ghi nội dung vào clipboard.', error);
    message.error(i18n.t('clipboard_copy_failed'));
    return false;
  }
}
