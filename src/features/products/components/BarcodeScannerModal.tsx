import { PictureOutlined, SyncOutlined } from '@ant-design/icons';
import { Alert, Button, Modal, Space, Typography } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getBarcodeReader, type BarcodeDetection } from '@/services/barcodeReader';

interface BarcodeScannerModalProps {
  onClose: () => void;
  onScan: (codes: string[]) => void;
}

const SCAN_INTERVAL_MS = 180;
const BOX_LINGER_MS = 650;
const MAX_FRAME_EDGE = 1920;

interface ScanBox { x: number; y: number; width: number; height: number }

function detectionBox(points: BarcodeDetection['points'], width: number, height: number): ScanBox | null {
  if (!points.length) return null;
  const xs = points.map((point) => point.x / width);
  const ys = points.map((point) => point.y / height);
  const left = Math.max(0, Math.min(...xs) - 0.01);
  const top = Math.max(0, Math.min(...ys) - 0.01);
  const right = Math.min(1, Math.max(...xs) + 0.01);
  const bottom = Math.min(1, Math.max(...ys) + 0.01);
  return { x: left, y: top, width: right - left, height: bottom - top };
}

function preferContinuousFocus(stream: MediaStream) {
  const track = stream.getVideoTracks()[0];
  try {
    const capabilities = track?.getCapabilities?.() as (MediaTrackCapabilities & { focusMode?: string[] }) | undefined;
    if (capabilities?.focusMode?.includes('continuous')) {
      void track.applyConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] }).catch(() => {});
    }
  } catch {
    // Some browsers do not expose camera focus controls.
  }
}

function signalScan() {
  try {
    navigator.vibrate?.(35);
  } catch {
    // The visual confirmation remains available on browsers without vibration.
  }
}

export default function BarcodeScannerModal({ onClose, onScan }: Readonly<BarcodeScannerModalProps>) {
  const { t } = useTranslation();
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const onScanRef = useRef(onScan);
  const seenCodes = useRef(new Set<string>());
  const lastDetection = useRef(0);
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
  const [boxes, setBoxes] = useState<ScanBox[]>([]);
  const [videoRatio, setVideoRatio] = useState(16 / 9);
  const updateVideoRatio = (video: HTMLVideoElement) => {
    if (video.videoWidth && video.videoHeight) setVideoRatio(video.videoWidth / video.videoHeight);
  };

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
        preferContinuousFocus(stream);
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
        let missedFrames = 0;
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
              const results = await decode(context.getImageData(0, 0, width, height), missedFrames % 4 === 3);
              if (stopped) return;
              const now = Date.now();
              if (results.length) {
                missedFrames = 0;
                lastDetection.current = now;
                setBoxes(results.map((result) => detectionBox(result.points, width, height)).filter((box): box is ScanBox => box !== null));
              } else {
                missedFrames++;
                if (now - lastDetection.current > BOX_LINGER_MS) setBoxes((current) => current.length ? [] : current);
              }
              const codes = results.map((result) => result.text).filter((code) => {
                if (seenCodes.current.has(code)) return false;
                seenCodes.current.add(code);
                return true;
              });
              if (codes.length) {
                signalScan();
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
      const codes = (await (await getBarcodeReader())(file, true)).map((result) => result.text);
      if (!mounted.current) return;
      if (codes.length) {
        const newCodes = codes.filter((code) => {
          if (seenCodes.current.has(code)) return false;
          seenCodes.current.add(code);
          return true;
        });
        setLastCode(codes.join(', '));
        if (newCodes.length) {
          signalScan();
          onScanRef.current(newCodes);
        }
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
        <div className="relative mx-auto overflow-hidden rounded-lg" style={{ width: `min(100%, ${55 * videoRatio}dvh)` }}>
          <video
            ref={videoRef} autoPlay playsInline muted className="block h-auto w-full"
            onLoadedMetadata={(event) => updateVideoRatio(event.currentTarget)}
            onResize={(event) => updateVideoRatio(event.currentTarget)}
          />
          <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
            {boxes.map((box, index) => (
              <rect key={index} x={box.x} y={box.y} width={box.width} height={box.height}
                fill="rgba(34,197,94,0.12)" stroke="#22c55e" strokeWidth="3" vectorEffect="non-scaling-stroke" />
            ))}
          </svg>
        </div>
        <Typography.Text type="secondary">{t('barcode_scan_hint')}</Typography.Text>
        {loading && <Typography.Text>{t('barcode_scan_loading')}</Typography.Text>}
        {cameraError && <Alert type="warning" showIcon title={t('barcode_scan_camera_error')} />}
        {scanError && <Alert type="error" showIcon title={t('barcode_scan_error')} />}
        {noCode && <Alert type="info" showIcon title={t('barcode_scan_not_found')} />}
        {lastCode && <Typography.Text type="success" copyable>{t('barcode_scan_received')}: {lastCode}</Typography.Text>}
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
