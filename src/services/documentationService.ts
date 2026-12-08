import type { DocumentationGuide, DocumentationHeading } from '@/types/documentation';

// Chỉ đóng gói hướng dẫn người dùng, không xuất các tài liệu kỹ thuật trong docs/.
const sources = import.meta.glob<string>('/docs/user-guide/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const guideOrder = ['orders', 'products'];

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replaceAll(/[\u0300-\u036f]/g, '')
    .replaceAll(/[đĐ]/g, 'd')
    .toLocaleLowerCase('vi');
}

function readHeadings(markdown: string): DocumentationHeading[] {
  const headings: DocumentationHeading[] = [];
  const occurrences = new Map<string, number>();
  let fence: string | undefined;
  markdown.split(/\r?\n/).forEach((line, index) => {
    const marker = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (marker) {
      if (!fence) fence = marker;
      else if (marker.startsWith(fence[0]) && marker.length >= fence.length) fence = undefined;
      return;
    }
    if (fence) return;
    const match = /^(#{2,3})\s/.exec(line);
    if (!match) return;
    const remainder = line.slice(match[0].length);
    if (!remainder) return;
    const content = remainder.trimStart() || remainder.slice(-1);
    let end = content.trimEnd().length;
    while (end > 1 && content[end - 1] === '#') end--;
    const title = content.slice(0, end).trimEnd() || content[0];
    const base = title
      .normalize('NFD')
      .replaceAll(/[\u0300-\u036f]/g, '')
      .replaceAll(/[đĐ]/g, 'd')
      .toLowerCase()
      .replaceAll(/[^a-z0-9]+/g, '-')
      .replaceAll(/^-|-$/g, '');
    const count = (occurrences.get(base) ?? 0) + 1;
    occurrences.set(base, count);
    headings.push({ id: count === 1 ? base : `${base}-${count}`, title, level: match[1].length, line: index + 1 });
  });
  return headings;
}

export const documentationGuides: readonly DocumentationGuide[] = Object.entries(sources)
  .map(([file, markdown]) => {
    const slug = file.slice(file.lastIndexOf('/') + 1, -3);
    const titleLine = markdown.split(/\r?\n/).find((line) => /^#\s/.test(line) && line.slice(1).trim());
    const title = titleLine?.slice(1).trim() || slug;
    const summary =
      markdown
        .split(/\r?\n/)
        .find((line) => line.trim() && !line.startsWith('#'))
        ?.trim() || '';
    return { slug, title, summary, markdown, headings: readHeadings(markdown) };
  })
  .sort((a, b) => {
    const aOrder = guideOrder.indexOf(a.slug);
    const bOrder = guideOrder.indexOf(b.slug);
    return (
      (aOrder < 0 ? guideOrder.length : aOrder) - (bOrder < 0 ? guideOrder.length : bOrder) ||
      a.title.localeCompare(b.title, 'vi')
    );
  });

export function searchDocumentation(query: string): readonly DocumentationGuide[] {
  const keywords = normalizeSearchText(query).trim().split(/\s+/).filter(Boolean);
  return documentationGuides.filter((guide) => {
    const content = normalizeSearchText(`${guide.title} ${guide.markdown}`);
    return keywords.every((keyword) => content.includes(keyword));
  });
}
