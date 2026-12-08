import React from 'react';

export const MIN_COLUMN_WIDTH = 50;
export const columnWidth = (width: number) => Math.max(MIN_COLUMN_WIDTH, Math.ceil(width));

export function renderedTextLines(value: unknown): string[] {
  if (value == null || typeof value === 'boolean') return [];
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint')
    return String(value).split(/\r?\n/);
  if (Array.isArray(value)) return value.flatMap(renderedTextLines);
  if (!React.isValidElement<Record<string, any>>(value)) return [];
  const props = value.props;
  if (props.value != null) {
    const option = props.options?.find((item: { value: unknown }) => item.value === props.value);
    return renderedTextLines(option?.label ?? props.value);
  }
  const lines = renderedTextLines(props.children);
  const inline =
    typeof value.type === 'string' && ['span', 'a', 'strong', 'em', 'code', 'small', 'b'].includes(value.type);
  const horizontal =
    props.orientation === 'horizontal' || (props.className?.includes('flex') && !props.className.includes('flex-col'));
  return inline || horizontal ? [lines.join('')] : lines;
}

export function measuredColumnWidths(root: HTMLElement | null): Record<string, number> {
  const widths: Record<string, number> = {};
  root?.querySelectorAll<HTMLElement>('th[data-smart-column-key]').forEach((cell) => {
    if (cell.closest('.smart-table') === root && cell.getBoundingClientRect().width > 0)
      widths[cell.dataset.smartColumnKey!] = cell.getBoundingClientRect().width;
  });
  return widths;
}

export function autoFitColumnWidth(root: HTMLElement, key: string, title: unknown, values: unknown[]): number {
  const cells = Array.from(root.querySelectorAll<HTMLElement>('[data-smart-column-key]')).filter(
    (cell) => cell.dataset.smartColumnKey === key && cell.closest('.smart-table') === root,
  );
  const header = cells.find((cell) => cell.tagName === 'TH');
  const body = cells.filter((cell) => cell.tagName !== 'TH');
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) return MIN_COLUMN_WIDTH;
  const measure = (lines: string[], element?: HTMLElement) => {
    const style = window.getComputedStyle(element ?? root);
    context.font = style.font || `${style.fontSize} ${style.fontFamily}`;
    return lines.reduce((max, line) => Math.max(max, context.measureText(line).width), 0);
  };
  const padding = (element: HTMLElement) => {
    const style = window.getComputedStyle(element);
    return (
      (Number.parseFloat(style.paddingLeft) || 0) +
      (Number.parseFloat(style.paddingRight) || 0) +
      (Number.parseFloat(style.borderLeftWidth) || 0) +
      (Number.parseFloat(style.borderRightWidth) || 0)
    );
  };
  const decorations = body.reduce((max, cell) => {
    const controls = Array.from(cell.querySelectorAll<HTMLElement>('button, .anticon, .ant-typography-copy'))
      .filter((element) => !element.parentElement?.closest('button, .ant-typography-copy'))
      .reduce((width, element) => width + element.getBoundingClientRect().width + 8, 0);
    const chrome = Array.from(cell.querySelectorAll<HTMLElement>('.ant-tag, input, .ant-select-selector')).reduce(
      (width, element) => width + padding(element),
      0,
    );
    return Math.max(max, padding(cell) + controls + chrome);
  }, 24);
  const headerWidth =
    measure(renderedTextLines(title), header) +
    (header ? padding(header) : 24) +
    (header?.querySelector('.ant-table-filter-trigger, .ant-table-column-sorter') ? 24 : 0);
  const contentWidth = values.reduce<number>(
    (max, value) => Math.max(max, measure(renderedTextLines(value), body[0])),
    0,
  );
  return columnWidth(Math.max(headerWidth, contentWidth + decorations + 8));
}
