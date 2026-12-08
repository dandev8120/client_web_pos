import { Button } from 'antd';
import React, { useEffect, useRef } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useTranslation } from 'react-i18next';
import { columnWidth, measuredColumnWidths } from '@/components/tables/smartTableSizing';

export interface SmartHeaderCellProps extends React.HTMLAttributes<HTMLTableCellElement> {
  onResize?: (
    event: React.SyntheticEvent | null,
    data: { size: { width: number }; widths?: Record<string, number> },
  ) => void;
  onAutoFit?: () => void;
  width?: number | string;
  id?: string;
  resizable?: boolean;
}

function SortableHeader({
  onResize,
  onAutoFit,
  width: _width,
  id,
  resizable = true,
  children,
  ...rest
}: Readonly<SmartHeaderCellProps>) {
  const { t } = useTranslation();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: id! });
  const drag = useRef<{ startX: number; width: number; widths: Record<string, number>; guide: HTMLElement } | null>(
    null,
  );
  const cleanup = () => {
    drag.current?.guide.remove();
    drag.current = null;
  };
  useEffect(() => cleanup, []);
  return (
    <th
      {...rest}
      ref={setNodeRef}
      data-smart-column-key={id}
      style={{
        ...rest.style,
        transform: CSS.Translate.toString(transform),
        transition: isDragging ? 'none' : transition,
        ...(isDragging ? { position: 'relative', zIndex: 1000 } : {}),
      }}
    >
      <div
        {...attributes}
        {...listeners}
        className="inline-block max-w-full select-none cursor-grab active:cursor-grabbing"
      >
        {children}
      </div>
      {resizable && (
        <Button
          type="text"
          className="smart-table-resize-handle"
          style={{
            padding: 0,
            minWidth: 0,
            width: 10,
            height: '100%',
            position: 'absolute',
            border: 0,
            background: 'transparent',
          }}
          aria-label={t('resize_column')}
          title={t('resize_column_hint')}
          onClick={(event) => event.stopPropagation()}
          onDoubleClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onAutoFit?.();
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              event.stopPropagation();
              onAutoFit?.();
            }
            if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
              event.preventDefault();
              event.stopPropagation();
              const cell = event.currentTarget.closest('th')!;
              onResize?.(event, {
                size: {
                  width: columnWidth(cell.getBoundingClientRect().width + (event.key === 'ArrowRight' ? 10 : -10)),
                },
                widths: measuredColumnWidths(cell.closest('.smart-table')),
              });
            }
          }}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.preventDefault();
            event.stopPropagation();
            cleanup();
            const cell = event.currentTarget.closest('th')!;
            const root = cell.closest<HTMLElement>('.smart-table')!;
            const rect = cell.getBoundingClientRect();
            const guide = document.createElement('div');
            guide.className = 'smart-table-resize-guide';
            Object.assign(guide.style, {
              left: `${rect.right}px`,
              top: `${rect.top}px`,
              height: `${Math.max(rect.height, Math.min(root.getBoundingClientRect().bottom, window.innerHeight) - rect.top)}px`,
            });
            document.body.appendChild(guide);
            drag.current = { startX: event.clientX, width: rect.width, widths: measuredColumnWidths(root), guide };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            const current = drag.current;
            if (current)
              current.guide.style.transform = `translateX(${columnWidth(current.width + event.clientX - current.startX) - current.width}px)`;
          }}
          onPointerUp={(event) => {
            const current = drag.current;
            if (!current) return;
            const nextWidth = columnWidth(current.width + event.clientX - current.startX);
            cleanup();
            if (Math.abs(nextWidth - current.width) >= 1)
              onResize?.(event, { size: { width: nextWidth }, widths: current.widths });
          }}
          onPointerCancel={cleanup}
          onLostPointerCapture={cleanup}
        />
      )}
    </th>
  );
}

export function SmartHeaderCell(props: Readonly<SmartHeaderCellProps>) {
  if (props.id) return <SortableHeader {...props} />;
  const { onResize: _onResize, onAutoFit: _onAutoFit, width: _width, id: _id, resizable: _resizable, ...rest } = props;
  return <th {...rest} />;
}
