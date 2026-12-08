import { scalarText } from '@/utils/text';
/**
 * Escape text trước khi nối vào HTML string (document.write / innerHTML / SVG...).
 * Ngăn tag-breakout (<script>, </style>...) từ dữ liệu BE/user nhập.
 * Dùng cho cả ngữ cảnh text và attribute; với giá trị CSS chỉ cho phép
 * ký tự an toàn (không escape là đủ chặn tag-breakout, validate thêm nếu cần chặt).
 */
const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(value: unknown): string {
  return scalarText(value).replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);
}
