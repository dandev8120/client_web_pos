import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Empty, Button, Drawer, Flex, Grid, Space, Spin, Typography, theme } from 'antd';
import { CopyOutlined, MinusOutlined, PlusOutlined } from '@ant-design/icons';
import type { AuditLog } from '@/types/auditLogContracts';
import { message } from '@/components/feedback/toastMessage';
import { copyToClipboard } from '@/utils/clipboard';

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.1;

function AuditJsonViewer({ log }: Readonly<{ log: AuditLog }>) {
  const { token } = theme.useToken();
  const viewport = useRef<HTMLTextAreaElement>(null);
  const [zoom, setZoom] = useState(1);
  const zoomRef = useRef(zoom);
  const anchor = useRef<{ x: number; y: number; contentX: number; contentY: number } | null>(null);
  const json = useMemo(() => JSON.stringify(log.toJSON(), null, 2), [log]);

  const changeZoom = (value: number, clientX?: number, clientY?: number) => {
    const view = viewport.current;
    if (!view) return;
    const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(value * 100) / 100));
    if (next === zoomRef.current) return;
    const rect = view.getBoundingClientRect();
    const x = clientX == null ? view.clientWidth / 2 : clientX - rect.left;
    const y = clientY == null ? view.clientHeight / 2 : clientY - rect.top;
    anchor.current = {
      x, y, contentX: (view.scrollLeft + x) / zoomRef.current,
      contentY: (view.scrollTop + y) / zoomRef.current,
    };
    zoomRef.current = next;
    setZoom(next);
  };

  useLayoutEffect(() => {
    const view = viewport.current;
    const point = anchor.current;
    if (view && point) {
      view.scrollLeft = point.contentX * zoom - point.x;
      view.scrollTop = point.contentY * zoom - point.y;
    }
    anchor.current = null;
  }, [zoom]);

  useEffect(() => {
    const view = viewport.current;
    if (!view) return;
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      changeZoom(zoomRef.current * Math.exp(-event.deltaY * 0.002), event.clientX, event.clientY);
    };
    view.addEventListener('wheel', wheel, { passive: false });
    return () => view.removeEventListener('wheel', wheel);
  }, []);

  return (
    <Flex vertical gap="small" style={{ height: '100%', minHeight: 0 }}>
      <Flex justify="space-between" align="center" gap="small" wrap>
        <Space.Compact>
          <Button icon={<MinusOutlined />} aria-label="Thu nhỏ" disabled={zoom <= MIN_ZOOM}
            onClick={() => changeZoom(zoom - ZOOM_STEP)} />
          <Button onClick={() => changeZoom(1)} title="Về kích thước ban đầu">
            {Math.round(zoom * 100)}%
          </Button>
          <Button icon={<PlusOutlined />} aria-label="Phóng to" disabled={zoom >= MAX_ZOOM}
            onClick={() => changeZoom(zoom + ZOOM_STEP)} />
        </Space.Compact>
        <Typography.Text type="secondary">Ctrl/⌘ + cuộn chuột để phóng tại vị trí trỏ</Typography.Text>
      </Flex>
      <textarea ref={viewport} readOnly wrap="off" aria-label="Nội dung nhật ký" value={json}
        style={{ flex: 1, minHeight: 0, overflow: 'auto', border: '1px solid ' + token.colorBorder,
          borderRadius: token.borderRadiusLG, background: token.colorFillAlter, overscrollBehavior: 'contain',
          resize: 'none', padding: 16, fontFamily: token.fontFamilyCode, fontSize: 12 * zoom,
          lineHeight: 1.6, color: token.colorText }} />
    </Flex>
  );
}

interface AuditDetailDrawerProps {
  open: boolean;
  log: AuditLog | null;
  loading: boolean;
  error: string | null;
  onClose: () => void;
}

export function AuditDetailDrawer({ open, log, loading, error, onClose }: Readonly<AuditDetailDrawerProps>) {
  const screens = Grid.useBreakpoint();
  useEffect(() => { if (open && error) message.error(error); }, [open, error]);
  return (
    <Drawer placement="right" title="Chi tiết nhật ký" open={open} onClose={onClose}
      size={screens.md ? 'min(92vw, 1600px)' : '100%'}
      styles={{ body: { display: 'flex', flexDirection: 'column', overflow: 'hidden' },
        header: { flexWrap: 'wrap', gap: 8 } }}
      extra={<Button icon={<CopyOutlined />} disabled={!log || loading}
        onClick={() => log && void copyToClipboard(JSON.stringify(log.toJSON(), null, 2))}>Copy JSON</Button>}>
      {loading && <Flex align="center" justify="center" style={{ flex: 1 }}><Spin /></Flex>}
      {!loading && error && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={error} />}
      {!loading && log && <AuditJsonViewer key={log.id} log={log} />}
    </Drawer>
  );
}
