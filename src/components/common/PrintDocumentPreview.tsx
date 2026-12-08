import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

// Scale the screen preview only; the separate print portal keeps the physical paper size.
export function PrintDocumentPreview({ children, a4 }: Readonly<{ children: ReactNode; a4: boolean }>) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState({ scale: 1, height: 0, offset: 0 });
  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const sheet = sheetRef.current;
    if (!viewport || !sheet || !a4) return;
    const measure = () => {
      const scale = Math.min(1, viewport.clientWidth / sheet.offsetWidth);
      const height = sheet.offsetHeight * scale;
      const offset = Math.max(0, viewport.clientWidth - sheet.offsetWidth * scale) / 2;
      setLayout((previous) =>
        previous.scale === scale && previous.height === height && previous.offset === offset
          ? previous
          : { scale, height, offset },
      );
    };
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    observer.observe(sheet);
    measure();
    return () => observer.disconnect();
  }, [a4]);

  return (
    <div
      ref={viewportRef}
      className="print-document-wrapper"
      style={{ width: '100%', minWidth: 0, overflow: 'hidden' }}
    >
      <div style={a4 ? { height: layout.height || undefined, position: 'relative' } : undefined}>
        <div
          ref={sheetRef}
          id="printable-invoice-content"
          className={a4 ? 'bg-white' : 'bg-slate-200 p-4 print:bg-white print:p-0'}
          style={
            a4
              ? {
                  width: '210mm',
                  maxWidth: 'none',
                  marginLeft: layout.offset,
                  transform: `scale(${layout.scale})`,
                  transformOrigin: 'top left',
                }
              : undefined
          }
        >
          {children}
        </div>
      </div>
    </div>
  );
}
