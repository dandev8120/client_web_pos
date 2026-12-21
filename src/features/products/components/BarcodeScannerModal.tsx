import { Alert, Modal } from 'antd';
import { Flashlight, FlashlightOff, Image, RotateCcw, SwitchCamera, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getBarcodeReader, type BarcodeDetection } from '@/services/barcodeReader';
import styles from './BarcodeScannerModal.module.css';

interface BarcodeScannerModalProps {
  onClose: () => void;
  onScan: (codes: string[]) => void;
}

interface ScanBox { x: number; y: number; width: number; height: number }
interface TrackedBox extends ScanBox { text: string }
interface TorchCapabilities extends MediaTrackCapabilities { torch?: boolean }

const SCAN_INTERVAL_MS = 180;
const MAX_FRAME_EDGE = 1920;
const CONFIRM_MS = 650;
const TRACK_LINGER_MS = 450;

function detectionBox(points: BarcodeDetection['points']): ScanBox | null {
  if (!points.length) return null;
  const x = Math.min(...points.map((point) => point.x));
  const y = Math.min(...points.map((point) => point.y));
  const width = Math.max(1, Math.max(...points.map((point) => point.x)) - x);
  const height = Math.max(1, Math.max(...points.map((point) => point.y)) - y);
  const paddingY = Math.max(0, (width * 0.12 - height) / 2);
  return {
    x, y: Math.max(0, y - paddingY),
    width, height: height + paddingY * 2,
  };
}

function cornerPath({ x, y, width, height }: ScanBox): string {
  const right = x + width;
  const bottom = y + height;
  const length = Math.min(width, height) * 0.25;
  return [
    `M ${x} ${y + length} V ${y} H ${x + length}`,
    `M ${right - length} ${y} H ${right} V ${y + length}`,
    `M ${right} ${bottom - length} V ${bottom} H ${right - length}`,
    `M ${x + length} ${bottom} H ${x} V ${bottom - length}`,
  ].join(' ');
}

function preferContinuousFocus(track: MediaStreamTrack) {
  try {
    const capabilities = track.getCapabilities?.() as (MediaTrackCapabilities & { focusMode?: string[] }) | undefined;
    if (capabilities?.focusMode?.includes('continuous')) {
      void track.applyConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] }).catch(() => {});
    }
  } catch {
    // Camera controls vary by browser.
  }
}

function signalScan() {
  try {
    navigator.vibrate?.(35);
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
  const [torchAvailable, setTorchAvailable] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [boxes, setBoxes] = useState<TrackedBox[]>([]);
  const [frame, setFrame] = useState({ width: 1, height: 1 });
  const frameRef = useRef({ width: 1, height: 1 });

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
    signalScan();
    callbacks.current.onScan(fresh);
    finishTimer.current ??= setTimeout(() => callbacks.current.onClose(), CONFIRM_MS);
  };

  useEffect(() => {
    if (!video) return;
    const cameraVideo = video;
    let stopped = false;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { willReadFrequently: true });
    setCameraError(false);
    setTorchAvailable(false);
    setTorchOn(false);
    setBoxes([]);

    async function start() {
      try {
        if (!navigator.mediaDevices?.getUserMedia || !context) throw new Error('Camera unavailable');
        const portrait = window.matchMedia('(orientation: portrait)').matches;
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facing },
            width: { ideal: portrait ? 1080 : 1920 },
            height: { ideal: portrait ? 1920 : 1080 },
          },
          audio: false,
        });
        if (stopped) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        const track = stream.getVideoTracks()[0];
        trackRef.current = track;
        preferContinuousFocus(track);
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
        }
        return;
      }

      const startReader = async () => {
        try {
          const decode = await getBarcodeReader();
          if (stopped) return;
          let missedFrames = 0;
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
                const scale = Math.min(1, MAX_FRAME_EDGE / Math.max(sourceWidth, sourceHeight));
                const width = Math.max(1, Math.round(sourceWidth * scale));
                const height = Math.max(1, Math.round(sourceHeight * scale));
                if (canvas.width !== width || canvas.height !== height) {
                  canvas.width = width;
                  canvas.height = height;
                }
                context.drawImage(video, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, width, height);
                const results = await decode(context.getImageData(0, 0, width, height), missedFrames % 4 === 3);
                if (stopped) return;
                if (results.length) {
                  const sameFrame = frameRef.current.width === width && frameRef.current.height === height;
                  if (!sameFrame) {
                    frameRef.current = { width, height };
                    setFrame(frameRef.current);
                  }
                  lastDetection.current = Date.now();
                  setBoxes((previous) => results.flatMap((result) => {
                    const box = detectionBox(result.points);
                    if (!box) return [];
                    const old = sameFrame ? previous.find((item) => item.text === result.text) : undefined;
                    const blend = (from: number, to: number) => from + (to - from) * 0.6;
                    return [old ? {
                      text: result.text, x: blend(old.x, box.x), y: blend(old.y, box.y),
                      width: blend(old.width, box.width), height: blend(old.height, box.height),
                    } : { ...box, text: result.text }];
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
              // A camera frame can be unavailable during orientation changes.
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
    try {
      const results = await (await getBarcodeReader())(file, true);
      if (!mounted.current) return;
      if (results.length) accept(results.map((result) => result.text));
    } catch {
      // The live camera remains available if the selected image cannot be read.
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <Modal
      open centered closable={false} footer={null} width="80vw"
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
        {!cameraError && boxes.length === 0 && (
          <div className={styles.guide}>
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                <path d={cornerPath({ x: 2, y: 2, width: 96, height: 96 })} />
              </svg>
            <span className={styles.guideHint}>{t('barcode_scan_hint')}</span>
          </div>
        )}
        {boxes.length > 0 && (
          <svg className={styles.detected} viewBox={`0 0 ${frame.width} ${frame.height}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
            {boxes.map((box) => (
              <g key={box.text} className={styles.tracked}
                style={{ transform: `translate(${box.x}px, ${box.y}px) scale(${box.width / 100}, ${box.height / 100})` }}>
                <path d={cornerPath({ x: 0, y: 0, width: 100, height: 100 })} vectorEffect="non-scaling-stroke" />
              </g>
            ))}
          </svg>
        )}
        {cameraError && (
          <div className={styles.error}>
            <Alert type="warning" showIcon title={t('barcode_scan_camera_error')} />
            <button type="button" className={styles.control} aria-label={t('barcode_scan_retry')}
              onClick={() => setAttempt((value) => value + 1)}>
              <RotateCcw size={20} />
            </button>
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
