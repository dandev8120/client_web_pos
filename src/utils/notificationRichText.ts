import type { JSONContent } from '@tiptap/react';

const FORMAT = 'tiptap:v1\n';
const NODE_TYPES = new Set(['doc', 'paragraph', 'heading', 'bulletList', 'orderedList', 'listItem', 'blockquote', 'horizontalRule', 'hardBreak', 'text']);
const MARK_TYPES = new Set(['bold', 'italic', 'underline', 'strike', 'code']);

export function notificationLink(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.href;
  } catch {
    return undefined;
  }
  return undefined;
}

function readNodes(content: unknown, depth: number): JSONContent[] {
  if (depth > 24 || !Array.isArray(content)) return [];
  return content.flatMap((value: unknown): JSONContent[] => {
    if (!value || typeof value !== 'object' || !('type' in value) || typeof value.type !== 'string' || !NODE_TYPES.has(value.type)) return [];
    const node = value as JSONContent;
    if (node.type === 'text') {
      if (typeof node.text !== 'string' || !node.text) return [];
      return [{ type: 'text', text: node.text, marks: readMarks(node.marks) }];
    }
    if (node.type === 'doc') return [];
    const next: JSONContent = { type: node.type, content: readNodes(node.content, depth + 1) };
    if (node.type === 'heading') next.attrs = { level: node.attrs?.level === 3 ? 3 : 2 };
    return [next];
  });
}

function readMarks(marks: unknown): NonNullable<JSONContent['marks']> {
  if (!Array.isArray(marks)) return [];
  return marks.flatMap((mark) => {
    if (typeof mark?.type !== 'string') return [];
    if (MARK_TYPES.has(mark.type)) return [{ type: mark.type }];
    if (mark.type === 'link') {
      const href = notificationLink(mark.attrs?.href);
      return href ? [{ type: 'link', attrs: { href } }] : [];
    }
    if (mark.type === 'textStyle' && typeof mark.attrs?.color === 'string' && /^#[\da-f]{6}$/i.test(mark.attrs.color))
      return [{ type: 'textStyle', attrs: { color: mark.attrs.color } }];
    return [];
  });
}

export function decodeNotificationContent(value: string): JSONContent {
  if (value.startsWith(FORMAT)) {
    try {
      const doc = JSON.parse(value.slice(FORMAT.length));
      if (doc?.type === 'doc') {
        const content = readNodes(doc.content, 0);
        return { type: 'doc', content: content.length > 0 ? content : [{ type: 'paragraph' }] };
      }
    } catch {
      // Keep malformed legacy content readable as text.
    }
  }

  return { type: 'doc', content: value.split(/\r?\n/).map((line) =>
    ({ type: 'paragraph', content: line ? [{ type: 'text', text: line }] : [] })) };
}

export function notificationSummary(value: string) {
  const fragments: string[] = [];
  let link: string | undefined;
  function visit(node: JSONContent) {
    if (node.text) fragments.push(node.text);
    if (!link) link = notificationLink(node.marks?.find((mark) => mark.type === 'link')?.attrs?.href);
    node.content?.forEach(visit);
  }
  visit(decodeNotificationContent(value));
  const text = fragments.join(' ').replace(/\s+/g, ' ').trim();
  return { preview: Array.from(text).slice(0, 120).join(''), targetUrl: link };
}

export const encodeNotificationContent = (doc: JSONContent) => FORMAT + JSON.stringify(doc);