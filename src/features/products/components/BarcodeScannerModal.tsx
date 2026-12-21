import { PictureOutlined, SyncOutlined } from '@ant-design/icons';
import { Alert, Button, Modal, Space, Typography } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getBarcodeReader } from '@/services/barcodeReader';

interface BarcodeScannerModalProps {
  onClose: () => void;
  onScan: (codes: string[]) => void;
}

const SCAN_INTERVAL_MS = 250;
const REPEAT_DELAY_MS = 1800;
const MAX_FRAME_EDGE = 1600;

export default function BarcodeScannerModal({ onClose, onScan }: Readonly<BarcodeScannerModalProps>) {
  const { t } = useTranslation();
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const onScanRef = useRef(onScan);
  const lastScan = useRef({ code: '', time: 0 });
  const mounted = useRef(false);
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [attempt, setAttempt] = useState(0);
  const [dialogReady, setDialogReady] = useState(false);
  const [cameraError, setCameraError] = useState(false);
  const [scanError, setScanError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [lastCode, setLastCode] = useState('');
  const [fileBusy, setFileBusy] = useState(false);
  const [noCode, setNoCode] = useState(false);

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (!dialogReady) return;
    let stopped = false;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { willReadFrequently: true });
    setLoading(true);
    setCameraError(false);
    setScanError(false);

    async function start() {
      try {
        if (!navigator.mediaDevices?.getUserMedia || !video || !context) throw new Error('Camera unavailable');
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        });
        if (stopped) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        video.srcObject = stream;
        await video.play();
      } catch {
        if (!stopped) {
          stream?.getTracks().forEach((track) => track.stop());
          setCameraError(true);
          setLoading(false);
        }
        return;
      }
      try {
        const decode = await getBarcodeReader();
        if (stopped) return;
        setLoading(false);
        const scan = async () => {
          if (stopped) return;
          try {
            if (!document.hidden && video && context && video.readyState >= 2 && video.videoWidth) {
              const scale = Math.min(1, MAX_FRAME_EDGE / Math.max(video.videoWidth, video.videoHeight));
              const width = Math.max(1, Math.round(video.videoWidth * scale));
              const height = Math.max(1, Math.round(video.videoHeight * scale));
              if (canvas.width !== width || canvas.height !== height) {
                canvas.width = width;
                canvas.height = height;
              }
              context.drawImage(video, 0, 0, width, height);
              const codes = await decode(context.getImageData(0, 0, width, height));
              if (stopped) return;
              const signature = JSON.stringify(codes);
              const now = Date.now();
              if (codes.length && (signature !== lastScan.current.code || now - lastScan.current.time > REPEAT_DELAY_MS)) {
                lastScan.current = { code: signature, time: now };
                setLastCode(codes.join(', '));
                setNoCode(false);
                onScanRef.current(codes);
              }
            }
            timer = setTimeout(() => void scan(), SCAN_INTERVAL_MS);
          } catch {
            if (!stopped) setScanError(true);
          }
        };
        void scan();
      } catch {
        if (!stopped) {
          setLoading(false);
          setScanError(true);
        }
      }
    }
    void start();
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
      if (video) video.srcObject = null;
    };
  }, [dialogReady, facing, attempt]);

  const readFile = async (file?: File) => {
    if (!file) return;
    setFileBusy(true);
    setNoCode(false);
    setScanError(false);
    try {
      const codes = await (await getBarcodeReader())(file);
      if (!mounted.current) return;
      if (codes.length) {
        setLastCode(codes.join(', '));
        onScanRef.current(codes);
      } else {
        setNoCode(true);
      }
    } catch {
      if (mounted.current) setScanError(true);
    } finally {
      if (mounted.current) setFileBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <Modal
      open
      title={t('barcode_scan_title')}
      onCancel={onClose}
      footer={<Button onClick={onClose}>{t('close')}</Button>}
      width={560}
      destroyOnHidden
      afterOpenChange={setDialogReady}
    >
      <Space orientation="vertical" size="middle" className="w-full">
        <div className="overflow-hidden rounded-lg bg-black">
          <video ref={videoRef} autoPlay playsInline muted className="block aspect-video w-full object-contain" />
        </div>
        <Typography.Text type="secondary">{t('barcode_scan_hint')}</Typography.Text>
        {loading && <Typography.Text>{t('barcode_scan_loading')}</Typography.Text>}
        {cameraError && <Alert type="warning" showIcon title={t('barcode_scan_camera_error')} />}
        {scanError && <Alert type="error" showIcon title={t('barcode_scan_error')} />}
        {noCode && <Alert type="info" showIcon title={t('barcode_scan_not_found')} />}
        {lastCode && <Typography.Text copyable>{t('barcode_scan_received')}: {lastCode}</Typography.Text>}
        <Space wrap>
          <Button icon={<SyncOutlined />} onClick={() => {
            if (cameraError || scanError) setAttempt((value) => value + 1);
            else setFacing((value) => value === 'environment' ? 'user' : 'environment');
          }}>{cameraError || scanError ? t('barcode_scan_retry') : t('barcode_scan_switch')}</Button>
          <Button icon={<PictureOutlined />} loading={fileBusy} onClick={() => fileRef.current?.click()}>
            {t('barcode_scan_image')}
          </Button>
          <input ref={fileRef} type="file" accept="image/*" className="hidden"
            onChange={(event) => void readFile(event.target.files?.[0])} />
        </Space>
      </Space>
    </Modal>
  );
}
