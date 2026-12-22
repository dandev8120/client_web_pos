import { Alert, Modal } from 'antd';
import { Flashlight, FlashlightOff, Image, RotateCcw, SwitchCamera, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { createLiveBarcodeReader, getBarcodeReader, type BarcodeDetection } from '@/services/barcodeReader';
import styles from './BarcodeScannerModal.module.css';

interface BarcodeScannerModalProps {
  onClose: () => void;
  onScan: (codes: string[]) => void;
}

type Point = BarcodeDetection['points'][number];
interface TrackedBox { text: string; points: Point[] }
interface TorchCapabilities extends MediaTrackCapabilities { torch?: boolean }

const SCAN_INTERVAL_MS = 16;
const MAX_FRAME_EDGE = 1280;
const DETAIL_FRAME_EDGE = 1800;
const SCAN_ROTATIONS = [0, 30, -30, 60, -60, 45, -45, 90];
const CONFIRM_MS = 650;
const TRACK_LINGER_MS = 450;

function cornerPath(points: Point[]): string {
  if (points.length !== 4) return '';
  const interpolate = (from: Point, to: Point) => ({
    x: from.x + (to.x - from.x) * 0.24,
    y: from.y + (to.y - from.y) * 0.24,
  });
  return points.map((point, index) => {
    const before = interpolate(point, points[(index + 3) % 4]);
    const after = interpolate(point, points[(index + 1) % 4]);
    return `M ${before.x} ${before.y} L ${point.x} ${point.y} L ${after.x} ${after.y}`;
  }).join(' ');
}

function configureCamera(track: MediaStreamTrack) {
  try {
    const capabilities = track.getCapabilities?.() as (MediaTrackCapabilities & {
      focusMode?: string[]; zoom?: { min: number; max: number };
    }) | undefined;
    const settings: MediaTrackConstraintSet & { focusMode?: string; zoom?: number } = {};
    if (capabilities?.focusMode?.includes('continuous')) settings.focusMode = 'continuous';
    if (capabilities?.zoom && capabilities.zoom.min <= 1 && capabilities.zoom.max >= 1) settings.zoom = 1;
    if (Object.keys(settings).length) void track.applyConstraints({ advanced: [settings] }).catch(() => {});
  } catch {
    // Camera controls vary by browser.
  }
}

function signalScan(success: boolean) {
  try {
    navigator.vibrate?.(success ? 35 : [70, 45, 70]);
  } catch {
    // The viewfinder still gives visual confirmation.
  }
}

export default function BarcodeScannerModal({ onClose, onScan }: Readonly<BarcodeScannerModalProps>) {
  const { t } = useTranslation();
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const viewfinderRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const callbacks = useRef({ onClose, onScan });
  const acceptedCodes = useRef(new Set<string>());
  const lastDetection = useRef(0);
  const mounted = useRef(false);
  const finishTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [attempt, setAttempt] = useState(0);
  const [cameraError, setCameraError] = useState(false);
  const [readerError, setReaderError] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [torchAvailable, setTorchAvailable] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [boxes, setBoxes] = useState<TrackedBox[]>([]);

  useEffect(() => { callbacks.current = { onClose, onScan }; }, [onClose, onScan]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearTimeout(finishTimer.current);
    };
  }, []);

  const accept = (codes: string[]) => {
    const fresh = codes.filter((code) => {
      if (acceptedCodes.current.has(code)) return false;
      acceptedCodes.current.add(code);
      return true;
    });
    if (!fresh.length) return;
    setImageError(false);
    signalScan(true);
    callbacks.current.onScan(fresh);
    finishTimer.current ??= setTimeout(() => callbacks.current.onClose(), CONFIRM_MS);
  };

  useEffect(() => {
    if (!video) return;
    const cameraVideo = video;
    let stopped = false;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const liveReader = createLiveBarcodeReader(() => new Worker(
      new URL('../../../workers/barcodeReader.worker.ts', import.meta.url), { type: 'module' },
    ));
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { willReadFrequently: true });
    setCameraError(false);
    setReaderError(false);
    setImageError(false);
    setTorchAvailable(false);
    setTorchOn(false);
    setBoxes([]);

    async function start() {
      try {
        if (!navigator.mediaDevices?.getUserMedia || !context) throw new Error('Camera unavailable');
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facing },
          },
          audio: false,
        });
        if (stopped) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        const track = stream.getVideoTracks()[0];
        trackRef.current = track;
        configureCamera(track);
        try {
          setTorchAvailable(Boolean((track.getCapabilities?.() as TorchCapabilities | undefined)?.torch));
        } catch {
          setTorchAvailable(false);
        }
        cameraVideo.srcObject = stream;
        // Safari can reject play while the modal is still entering the viewport.
        for (let attempt = 0; ; attempt++) {
          try {
            await cameraVideo.play();
            break;
          } catch (error) {
            if (stopped) return;
            if (attempt >= 4) throw error;
            await new Promise((resolve) => setTimeout(resolve, 150));
          }
        }
      } catch {
        if (!stopped) {
          stream?.getTracks().forEach((track) => track.stop());
          setCameraError(true);
          signalScan(false);
        }
        return;
      }

      const startReader = async () => {
        try {
          if (stopped) return;
          let missedFrames = 0;
          let readerFailures = 0;
          const scan = async () => {
            if (stopped) return;
            try {
              if (!document.hidden && video && context && video.readyState >= 2 && video.videoWidth) {
                const view = viewfinderRef.current?.getBoundingClientRect();
                if (!view?.width || !view.height) {
                  timer = setTimeout(() => void scan(), SCAN_INTERVAL_MS);
                  return;
                }
                // Read the entire visible camera area, accounting for object-fit: cover.
                const cover = Math.max(view.width / video.videoWidth, view.height / video.videoHeight);
                const offsetX = (video.videoWidth * cover - view.width) / 2;
                const offsetY = (video.videoHeight * cover - view.height) / 2;
                const sourceX = Math.max(0, offsetX / cover);
                const sourceY = Math.max(0, offsetY / cover);
                const sourceWidth = Math.min(video.videoWidth - sourceX, view.width / cover);
                const sourceHeight = Math.min(video.videoHeight - sourceY, view.height / cover);
                if (sourceWidth <= 0 || sourceHeight <= 0) {
                  timer = setTimeout(() => void scan(), SCAN_INTERVAL_MS);
                  return;
                }
                const rotation = SCAN_ROTATIONS[missedFrames % SCAN_ROTATIONS.length];
                const thorough = missedFrames > 0 && missedFrames % SCAN_ROTATIONS.length === SCAN_ROTATIONS.length - 1;
                const edge = thorough ? DETAIL_FRAME_EDGE : MAX_FRAME_EDGE;
                const scale = Math.min(1, edge / Math.max(sourceWidth, sourceHeight));
                const width = Math.max(1, Math.round(sourceWidth * scale));
                const height = Math.max(1, Math.round(sourceHeight * scale));
                if (canvas.width !== width || canvas.height !== height) {
                  canvas.width = width;
                  canvas.height = height;
                }
                context.drawImage(video, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, width, height);
                const results = await liveReader.decode(context.getImageData(0, 0, width, height), thorough, rotation);
                if (stopped) return;
                readerFailures = 0;
                if (results.length) {
                  lastDetection.current = Date.now();
                  setBoxes((previous) => results.flatMap((result) => {
                    if (result.points.length !== 4) return [];
                    const old = previous.find((item) => item.text === result.text);
                    const points = result.points.map((raw, index) => {
                      const point = { x: raw.x * 1000 / width, y: raw.y * 1000 / height };
                      const prior = old?.points[index];
                      return prior ? {
                        x: prior.x + (point.x - prior.x) * 0.8,
                        y: prior.y + (point.y - prior.y) * 0.8,
                      } : point;
                    });
                    return [{ text: result.text, points }];
                  }));
                  accept(results.map((result) => result.text));
                  missedFrames = 0;
                } else {
                  missedFrames++;
                  if (Date.now() - lastDetection.current > TRACK_LINGER_MS) {
                    setBoxes((current) => current.length ? [] : current);
                  }
                }
              }
            } catch {
              // Brief frame failures can occur during orientation changes.
              if (++readerFailures >= 3) {
                setReaderError(true);
                signalScan(false);
                return;
              }
            }
            if (!stopped) timer = setTimeout(() => void scan(), SCAN_INTERVAL_MS);
          };
          void scan();
        } catch {
          if (!stopped) timer = setTimeout(() => void startReader(), 1000);
        }
      };
      void startReader();
    }
    void start();
    return () => {
      stopped = true;
      clearTimeout(timer);
      liveReader.dispose();
      stream?.getTracks().forEach((track) => track.stop());
      trackRef.current = null;
      if (video) video.srcObject = null;
    };
    // Callbacks are read through refs so the camera survives form updates.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [video, facing, attempt]);

  const toggleTorch = async () => {
    const track = trackRef.current;
    if (!track || !torchAvailable) return;
    try {
      await track.applyConstraints({ advanced: [{ torch: !torchOn } as MediaTrackConstraintSet] });
      setTorchOn(!torchOn);
    } catch {
      setTorchAvailable(false);
      setTorchOn(false);
    }
  };

  const readFile = async (file?: File) => {
    if (!file) return;
    setImageError(false);
    try {
      const results = await (await getBarcodeReader())(file, true);
      if (!mounted.current) return;
      if (results.length) accept(results.map((result) => result.text));
      else {
        setImageError(true);
        signalScan(false);
      }
    } catch {
      if (mounted.current) {
        setImageError(true);
        signalScan(false);
      }
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <Modal
      open centered closable={false} footer={null} width="100vw"
      onCancel={onClose} destroyOnHidden
      classNames={{ container: styles.container, body: styles.body }}
      wrapClassName={styles.modalWrap}
      aria-label={t('barcode_scan_title')}
      style={{ top: 0, paddingBottom: 0 }}
    >
      <div ref={viewfinderRef} className={styles.viewfinder}>
        <video ref={setVideo} autoPlay playsInline muted className={styles.video} />
        <div className={styles.topBar}>
          <button type="button" className={styles.control} onClick={onClose} aria-label={t('close')}><X size={22} /></button>
          <span>{t('barcode_scan_title')}</span>
        </div>
        <div className={styles.guide} aria-hidden="true">
          <span className={styles.cornerTopLeft} />
          <span className={styles.cornerTopRight} />
          <span className={styles.cornerBottomRight} />
          <span className={styles.cornerBottomLeft} />
        </div>
        {boxes.length > 0 && (
          <svg className={styles.detected} viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
            {boxes.map((box) => (
              <path key={box.text} d={cornerPath(box.points)} vectorEffect="non-scaling-stroke" />
            ))}
          </svg>
        )}
        {(cameraError || readerError || imageError) && (
          <div className={styles.error}>
            <Alert type="warning" showIcon title={t(cameraError ? 'barcode_scan_camera_error' : imageError ? 'barcode_scan_not_found' : 'barcode_scan_error')} />
            {!imageError && (
              <button type="button" className={styles.control} aria-label={t('barcode_scan_retry')}
                onClick={() => setAttempt((value) => value + 1)}>
                <RotateCcw size={20} />
              </button>
            )}
          </div>
        )}
        <div className={styles.bottomBar}>
          {torchAvailable && (
            <button type="button" className={styles.control} aria-label={t('barcode_scan_flash')}
              aria-pressed={torchOn} onClick={() => void toggleTorch()}>
              {torchOn ? <Flashlight size={22} /> : <FlashlightOff size={22} />}
            </button>
          )}
          <button type="button" className={styles.control} aria-label={t('barcode_scan_image')} onClick={() => fileRef.current?.click()}>
            <Image size={22} />
          </button>
          <button type="button" className={styles.control} aria-label={t('barcode_scan_switch')}
            onClick={() => setFacing((value) => value === 'environment' ? 'user' : 'environment')}>
            <SwitchCamera size={22} />
          </button>
        </div>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={(event) => void readFile(event.target.files?.[0])} />
      </div>
    </Modal>
  );
}
