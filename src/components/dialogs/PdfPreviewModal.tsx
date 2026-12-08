import React, { useEffect, useRef, useState } from 'react';
import { Button, Modal, Spin, Typography } from 'antd';
import { DownloadOutlined } from '@ant-design/icons';
import * as pdfjsLib from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

// Worker 1 lần cho cả app.
if (pdfjsLib.GlobalWorkerOptions.workerSrc !== workerUrl) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;
}

interface PdfPreviewModalProps {
  open: boolean;
  blob: Blob | null;
  fileName: string;
  onClose: () => void;
  onDownload?: () => void;
  width?: number | string;
  canDownload?: boolean;
}

// Xem trước PDF (render bằng pdfjs) để biết bản in ra sao mà không tốn giấy.
export const PdfPreviewModal: React.FC<PdfPreviewModalProps> = ({
  open,
  blob,
  fileName,
  onClose,
  onDownload,
  width = 860,
  canDownload = true,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [pageCount, setPageCount] = useState(0);
  const [isRendering, setIsRendering] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !blob) return;
    let cancelled = false;
    setIsRendering(true);
    setError(null);
    setPageCount(0);

    let currentRenderTask: any = null;
    let loadingTask: ReturnType<typeof pdfjsLib.getDocument> | null = null;

    void (async () => {
      try {
        const buffer = await blob.arrayBuffer();
        if (cancelled) return;
        loadingTask = pdfjsLib.getDocument({ data: buffer.slice(0) });
        const pdf = await loadingTask.promise;
        if (cancelled) return;
        setPageCount(pdf.numPages);
        const container = containerRef.current;
        if (container) container.innerHTML = '';
        const maxWidth = 800;
        for (const index of Array.from({ length: pdf.numPages }).keys()) {
          if (cancelled) break;
          const page = await pdf.getPage(index + 1);
          const viewport = page.getViewport({ scale: 1 });
          const scale = Math.min(2.5, maxWidth / viewport.width);
          const scaled = page.getViewport({ scale });
          const canvas = document.createElement('canvas');
          canvas.width = Math.floor(scaled.width);
          canvas.height = Math.floor(scaled.height);
          canvas.style.width = '100%';
          canvas.style.height = 'auto';
          canvas.style.marginBottom = '12px';
          canvas.style.border = '1px solid #e2e8f0';
          canvas.style.borderRadius = '4px';
          canvas.style.boxShadow = '0 2px 8px rgba(0,0,0,0.06)';
          container?.appendChild(canvas);
          currentRenderTask = page.render({ canvas, viewport: scaled });
          await currentRenderTask.promise;
          currentRenderTask = null;
        }
      } catch (err: any) {
        if (!cancelled && err?.name !== 'RenderingCancelledException') {
          setError(err?.message || 'Không xem trước được PDF.');
        }
      } finally {
        if (!cancelled) setIsRendering(false);
      }
    })();

    return () => {
      cancelled = true;
      if (currentRenderTask) {
        try {
          currentRenderTask.cancel();
        } catch {
          /* ignore cancel error */
        }
      }
      // destroy also releases the loaded document/transport and its worker.
      void loadingTask?.destroy().catch(() => {
        /* Teardown must not update an unmounted preview. */
      });
    };
  }, [open, blob]);

  const footerButtons = [
    <Button key="close" onClick={onClose}>
      Đóng
    </Button>,
  ];

  if (canDownload && onDownload) {
    footerButtons.push(
      <Button key="download" type="primary" icon={<DownloadOutlined />} onClick={onDownload} title={fileName}>
        Tải PDF
      </Button>,
    );
  }

  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={width}
      centered
      zIndex={1200}
      title={
        <div style={{ minWidth: 0, paddingInlineEnd: 24 }}>
          <span className="font-bold">Xem trước hóa đơn VAT ({pageCount > 0 ? `${pageCount} trang` : '...'})</span>
          <Typography.Text
            type="secondary"
            ellipsis={{ tooltip: fileName }}
            style={{ display: 'block', maxWidth: '100%' }}
          >
            {fileName}
          </Typography.Text>
        </div>
      }
      footer={footerButtons}
    >
      {isRendering && (
        <div className="flex items-center justify-center gap-2 py-6 text-slate-500">
          <Spin size="small" /> Đang dựng bản xem trước...
        </div>
      )}
      {error && <div className="py-4 text-center text-rose-600">{error}</div>}
      <div
        ref={containerRef}
        className="max-h-[75vh] overflow-auto bg-slate-100 p-4 rounded-lg flex flex-col items-center"
      />
    </Modal>
  );
};

export default PdfPreviewModal;
