import { Alert, Button, Modal, Space } from 'antd';
import { Flashlight, FlashlightOff, Image, RotateCcw, SwitchCamera } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { createLiveBarcodeReader, getBarcodeReader, type BarcodeDetection } from '@/services/barcodeReader';
import { drawBarcodeFrame } from '@/utils/barcodeFrame';

interface BarcodeScannerModalProps {
  onClose: () => void;
  onScan: (codes: string[]) => void;
}

type Point = BarcodeDetection['points'][number];
interface TrackedBox { text: string; points: Point[] }
interface TorchCapabilities extends MediaTrackCapabilities { torch?: boolean }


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
    navigator.vibrate?.(success ? 60 : [70, 45, 70]);
  } catch {
    // The viewfinder still gives visual confirmation.
  }
}


export default function BarcodeScannerModal({ onClose, onScan }: Readonly<BarcodeScannerModalProps>) {
  const { t } = useTranslation();
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [attempt, setAttempt] = useState(0);
  const [cameraIssue, setCameraIssue] = useState<'barcode_scan_camera_error' | 'barcode_scan_error'>();
  const [imageError, setImageError] = useState(false);
  const [torchAvailable, setTorchAvailable] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [boxes, setBoxes] = useState<TrackedBox[]>([]);
  const [received, setReceived] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const acceptedCodes = useRef(new Set<string>());
  const mounted = useRef(false);
  const callbacks = useRef({ onClose, onScan });
  const finishTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => { callbacks.current = { onClose, onScan }; }, [onClose, onScan]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearTimeout(finishTimer.current);
    };
  }, []);

  const accept = useCallback((results: BarcodeDetection[]) => {
    const fresh = [...new Set(results.map(({ text }) => text).filter(Boolean))]
      .filter((code) => !acceptedCodes.current.has(code));
    if (!fresh.length) return;
    for (const code of fresh) acceptedCodes.current.add(code);
    signalScan(true);
    setImageError(false);
    setReceived(true);
    callbacks.current.onScan(fresh);
    finishTimer.current ??= setTimeout(() => callbacks.current.onClose(), 450);
  }, []);

  useEffect(() => {
    if (!video) return;
    const preview = video;
    let stopped = false;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let frameCallback: number | undefined;
    let pass = 0;
    let failures = 0;
    const liveReader = createLiveBarcodeReader(() => new Worker(
      new URL('../../../workers/barcodeReader.worker.ts', import.meta.url), { type: 'module' },
    ));
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { willReadFrequently: true });
    setCameraIssue(undefined);
    setImageError(false);
    setTorchAvailable(false);
    setTorchOn(false);
    setBoxes([]);

    function schedule() {
      if (stopped) return;
      if (typeof preview.requestVideoFrameCallback === 'function') {
        frameCallback = preview.requestVideoFrameCallback(() => void scan());
      } else {
        timer = setTimeout(() => void scan(), 40);
      }
    }

    async function scan() {
      if (stopped || !context) return;
      try {
        if (!document.hidden && preview.readyState >= 2) {
          const frame = drawBarcodeFrame(context, preview, pass);
          if (frame) {
            const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
            const results = await liveReader.decode(pixels, frame.thorough);
            if (stopped) return;
            failures = 0;
            if (results.length) {
              setBoxes(results.filter((item) => item.points.length === 4)
                .map((item) => ({ text: item.text, points: item.points.map(frame.toPreview) })));
              accept(results);
              pass = 0;
            } else {
              pass++;
            }
          }
        }
      } catch {
        if (stopped) return;
        if (++failures >= 3) {
          setCameraIssue('barcode_scan_error');
          signalScan(false);
          return;
        }
      }
      schedule();
    }

    async function start() {
      try {
        if (!context) throw new Error('Camera canvas unavailable');
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } },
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
        preview.srcObject = stream;
        // Safari may reject play while the modal is entering the viewport.
        for (let retry = 0; !stopped; retry++) {
          try {
            await preview.play();
            schedule();
            return;
          } catch (error) {
            if (stopped || retry >= 4) throw error;
            await new Promise((resolve) => setTimeout(resolve, 150));
          }
        }
      } catch {
        if (stopped) return;
        stream?.getTracks().forEach((track) => track.stop());
        trackRef.current = null;
        setTorchAvailable(false);
        setCameraIssue('barcode_scan_camera_error');
        signalScan(false);
      }
    }
    void start();
    return () => {
      stopped = true;
      clearTimeout(timer);
      if (frameCallback !== undefined) preview.cancelVideoFrameCallback(frameCallback);
      liveReader.dispose();
      stream?.getTracks().forEach((track) => track.stop());
      trackRef.current = null;
      preview.srcObject = null;
    };
  }, [video, facing, attempt, accept]);

  const toggleTorch = async () => {
    const track = trackRef.current;
    if (!track || !torchAvailable) return;
    try {
      await track.applyConstraints({ advanced: [{ torch: !torchOn } as MediaTrackConstraintSet] });
      if (trackRef.current === track) setTorchOn(!torchOn);
    } catch {
      if (trackRef.current === track) setTorchAvailable(false);
    }
  };

  const readFile = async (file?: File) => {
    if (!file) return;
    setImageError(false);
    try {
      const results = await (await getBarcodeReader())(file, true);
      if (!mounted.current) return;
      if (results.length) accept(results);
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
    <Modal open centered title={t('barcode_scan_title')} onCancel={onClose}
      width={{ xs: '100%', sm: 560 }}
      footer={<Space wrap>
        {torchAvailable && <Button aria-pressed={torchOn} onClick={() => void toggleTorch()}
          icon={torchOn ? <Flashlight size={18} /> : <FlashlightOff size={18} />}>{t('barcode_scan_flash')}</Button>}
        <Button icon={<Image size={18} />} onClick={() => fileRef.current?.click()}>{t('barcode_scan_image')}</Button>
        <Button icon={<SwitchCamera size={18} />} onClick={() => setFacing((value) => value === 'environment' ? 'user' : 'environment')}>
          {t('barcode_scan_switch')}
        </Button>
      </Space>}
    >
      <div className="relative h-[min(55dvh,440px)] overflow-hidden rounded-lg bg-black">
        <video ref={setVideo} autoPlay playsInline muted className="size-full object-cover" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-[10%] inset-y-[22%] rounded-lg border border-white/80" />
        {boxes.length > 0 && <svg className="pointer-events-none absolute inset-0 size-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {boxes.map((box) => <path key={box.text} d={cornerPath(box.points)} fill="none" stroke="#ffdd35" strokeWidth={3} vectorEffect="non-scaling-stroke" />)}
        </svg>}
      </div>
      {received && <Alert className="mt-2" type="success" showIcon title={t('barcode_scan_received')} />}
      {cameraIssue && <Alert className="mt-2" type="warning" showIcon title={t(cameraIssue)}
        action={<Button icon={<RotateCcw size={16} />} onClick={() => setAttempt((value) => value + 1)}>{t('barcode_scan_retry')}</Button>} />}
      {imageError && <Alert className="mt-2" type="warning" showIcon title={t('barcode_scan_not_found')} />}
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={(event) => void readFile(event.target.files?.[0])} />
    </Modal>
  );
}
