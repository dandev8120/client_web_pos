import type { Variants } from 'motion/react';
import { motion, useReducedMotion } from 'motion/react';
import React,{ useEffect,useMemo,useRef,useState } from 'react';
import metadata from '../../metadata.json';

const appName = (metadata as any)?.shortName || 'POS CENTER';

/* ── Split Text ── */
const splitVariants: Variants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.04 } },
};
const charVariants: Variants = {
  hidden: { opacity: 0, y: 20, filter: 'blur(8px)' },
  visible: {
    opacity: 1, y: 0, filter: 'blur(0px)',
    transition: { duration: 0.45, ease: [0.25, 0.46, 0.45, 0.94] },
  },
};
const SplitText: React.FC<{ text: string }> = ({ text }) => (
  <motion.span variants={splitVariants} initial="hidden" animate="visible" aria-label={text}>
    {text.split('').map((ch, i) => (
      <motion.span key={`${ch}-${i}`} variants={charVariants}
        style={{ display: 'inline-block', whiteSpace: ch === ' ' ? 'pre' : undefined }}>
        {ch}
      </motion.span>
    ))}
  </motion.span>
);

/* ── Dots: neo theo tỉ lệ khung (responsive) + lang thang sin ── */
const DOT_COLORS = ['#93c5fd', '#c4b5fd', '#6ee7b7', '#fca5a5', '#fcd34d', '#818cf8', '#f9a8d4', '#67e8f9'];
const rand = (seed: number) => {
  let s = seed;
  return () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
};
const rnd = rand(20260920);
/* Màu ngẫu nhiên thật — không set cứng: quay hue HSL */
const randomColor = () => `hsl(${Math.floor(Math.random() * 360)} 90% 65%)`;
interface DotCfg {
  id: string;
  size: number; color: string;
  fx: number; fy: number;      // neo (0-1) theo khung
  ax: number; ay: number;      // biên độ lang thang (px)
  sx: number; sy: number;      // tốc độ lang thang
  px: number; py: number;      // pha
  blink: number; delay: number;
}
const BASE_DOTS: DotCfg[] = Array.from({ length: 60 }, (_, i) => ({
  id: `b${i}`,
  size: 8 + rnd() * 8,
  color: DOT_COLORS[i % DOT_COLORS.length],
  fx: rnd(), fy: rnd(),
  ax: 40 + rnd() * 60, ay: 40 + rnd() * 60,
  sx: 0.0003 + rnd() * 0.0006, sy: 0.0003 + rnd() * 0.0006,
  px: rnd() * Math.PI * 2, py: rnd() * Math.PI * 2,
  blink: 1.2 + rnd() * 1.6,
  delay: rnd() * 2,
}));

const MOUSE_RADIUS = 300;   // tầm hút chuột (px)
const MOUSE_IDLE_MS = 500; // quá từng này không di chuột → bay tự do
const MAX_EXTRA_DOTS = 120; // trần dot sinh thêm (giữ 60fps)
let extraSeq = 0;

/* ── Main ── */
const Home: React.FC = () => {
  const rootRef = useRef<HTMLButtonElement>(null);
  const dotEls = useRef(new Map<string, HTMLDivElement | null>());
  const reducedMotion = useReducedMotion();
  const posRef = useRef(new Map<string, { x: number; y: number; vx: number; vy: number }>());
  const kickRef = useRef(new Map<string, { x: number; y: number }>());
  const lastTsRef = useRef<number | null>(null);
  const mouseRef = useRef({ x: -9999, y: -9999, t: 0 });
  const gravityRef = useRef({ x: 0, y: 0 }); // trọng lực từ nghiêng máy (-1..1)
  const lastShakeRef = useRef(0);
  const [extras, setExtras] = useState<DotCfg[]>([]);
  const [bursts, setBursts] = useState<Record<string, number>>({});
  const allDots = useMemo(() => extras.length ? [...BASE_DOTS, ...extras] : BASE_DOTS, [extras]);
  const dotsRef = useRef(allDots);
  dotsRef.current = allDots;

  useEffect(() => {
    const activeIds = new Set(allDots.map(dot => dot.id));
    for (const map of [dotEls.current, posRef.current, kickRef.current]) {
      for (const id of map.keys()) if (!activeIds.has(id)) map.delete(id);
    }
    setBursts(previous => {
      const entries = Object.entries(previous).filter(([id]) => activeIds.has(id));
      return entries.length === Object.keys(previous).length ? previous : Object.fromEntries(entries);
    });
  }, [allDots]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let width = root.clientWidth;
    let height = root.clientHeight;
    let raf = 0;
    const gravity = { x: 0, y: 0 };
    const loop = (timestamp: number) => {
      raf = 0;
      if (document.hidden || width < 1 || height < 1) return;
      const mouse = mouseRef.current;
      const mouseActive = mouse.x >= 0 && timestamp - mouse.t < MOUSE_IDLE_MS;
      const interval = 1000 / (mouseActive || kickRef.current.size ? 60 : 30) - 1;
      const elapsed = lastTsRef.current === null ? interval : timestamp - lastTsRef.current;
      if (!reducedMotion && elapsed < interval) { raf = requestAnimationFrame(loop); return; }
      const dt = Math.min(0.04, elapsed / 1000);
      lastTsRef.current = timestamp;
      const smoothing = 1 - Math.exp(-dt * 7);
      gravity.x += (gravityRef.current.x - gravity.x) * smoothing;
      gravity.y += (gravityRef.current.y - gravity.y) * smoothing;
      for (const dot of dotsRef.current) {
        const element = dotEls.current.get(dot.id);
        if (!element) continue;
        let position = posRef.current.get(dot.id);
        if (!position) {
          position = { x: dot.fx * width, y: dot.fy * height, vx: Math.cos(dot.px) * 24, vy: Math.sin(dot.py) * 24 };
          posRef.current.set(dot.id, position);
        }
        if (!reducedMotion) {
          const impulse = kickRef.current.get(dot.id);
          if (impulse) {
            position.vx += impulse.x;
            position.vy += impulse.y;
            kickRef.current.delete(dot.id);
          }
          const buoyancy = 0.7 + dot.size / 20;
          let ax = Math.sin(timestamp * dot.sx * 0.35 + dot.px) * 10 + gravity.x * 70 * buoyancy;
          let ay = Math.cos(timestamp * dot.sy * 0.35 + dot.py) * 10 + gravity.y * 70 * buoyancy;
          if (mouseActive) {
            const dx = mouse.x - position.x, dy = mouse.y - position.y;
            const distance = Math.hypot(dx, dy);
            if (distance < MOUSE_RADIUS) {
              const pull = (1 - distance / MOUSE_RADIUS) * 0.6;
              ax += dx * pull;
              ay += dy * pull;
            }
          }
          const margin = dot.size / 2 + 6;
          const insetX = Math.min(36, width / 4), insetY = Math.min(36, height / 4);
          ax += Math.max(0, insetX - position.x) * 1.2 - Math.max(0, position.x - width + insetX) * 1.2;
          ay += Math.max(0, insetY - position.y) * 1.2 - Math.max(0, position.y - height + insetY) * 1.2;
          const damping = Math.exp(-dt * 0.65);
          position.vx = Math.max(-260, Math.min(260, (position.vx + ax * dt) * damping));
          position.vy = Math.max(-260, Math.min(260, (position.vy + ay * dt) * damping));
          position.x += position.vx * dt;
          position.y += position.vy * dt;
          if (position.x < margin || position.x > width - margin) position.vx *= -0.6;
          if (position.y < margin || position.y > height - margin) position.vy *= -0.6;
          position.x = Math.max(margin, Math.min(width - margin, position.x));
          position.y = Math.max(margin, Math.min(height - margin, position.y));
        }
        element.style.transform = `translate3d(${position.x}px, ${position.y}px, 0)`;
      }
      if (!reducedMotion) raf = requestAnimationFrame(loop);
    };
    const observer = new ResizeObserver(([entry]) => {
      const nextWidth = entry.contentRect.width, nextHeight = entry.contentRect.height;
      if (width > 0 && height > 0 && nextWidth > 0 && nextHeight > 0) {
        for (const position of posRef.current.values()) {
          position.x *= nextWidth / width;
          position.y *= nextHeight / height;
        }
      }
      width = nextWidth;
      height = nextHeight;
      if (!raf && !document.hidden) raf = requestAnimationFrame(loop);
    });
    observer.observe(root);
    const syncVisibility = () => {
      cancelAnimationFrame(raf);
      lastTsRef.current = null;
      if (!document.hidden) raf = requestAnimationFrame(loop);
    };
    document.addEventListener('visibilitychange', syncVisibility);
    syncVisibility();
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      document.removeEventListener('visibilitychange', syncVisibility);
    };
  }, [reducedMotion]);

  useEffect(() => {
    if (reducedMotion) return;
    let baseline: { beta: number; gamma: number } | null = null;
    let lastAcceleration: { x: number; y: number; z: number } | null = null;
    const clamp = (value: number) => Math.max(-1, Math.min(1, value));
    const onOrient = (event: DeviceOrientationEvent) => {
      if (event.beta === null || event.gamma === null || !Number.isFinite(event.beta) || !Number.isFinite(event.gamma)) return;
      baseline ??= { beta: event.beta, gamma: event.gamma };
      const angle = (screen.orientation?.angle ?? window.orientation ?? 0) * Math.PI / 180;
      const x = clamp((event.gamma - baseline.gamma) / 25);
      const y = clamp((event.beta - baseline.beta) / 25);
      gravityRef.current = { x: x * Math.cos(angle) + y * Math.sin(angle), y: y * Math.cos(angle) - x * Math.sin(angle) };
    };
    const onMotion = (event: DeviceMotionEvent) => {
      const acceleration = event.acceleration;
      const sample = acceleration && (Number.isFinite(acceleration.x) || Number.isFinite(acceleration.y) || Number.isFinite(acceleration.z))
        ? acceleration : event.accelerationIncludingGravity;
      if (!sample) return;
      const next = { x: sample.x ?? 0, y: sample.y ?? 0, z: sample.z ?? 0 };
      const previous = lastAcceleration;
      lastAcceleration = next;
      if (!previous) return;
      const jerk = Math.hypot(next.x - previous.x, next.y - previous.y, next.z - previous.z);
      const now = performance.now();
      if (jerk > 12 && now - lastShakeRef.current > 500) {
        lastShakeRef.current = now;
        for (const dot of dotsRef.current) {
          const angle = Math.random() * Math.PI * 2, speed = 140 + Math.random() * 100;
          kickRef.current.set(dot.id, { x: Math.cos(angle) * speed, y: Math.sin(angle) * speed });
        }
      }
    };
    const reset = () => {
      baseline = null;
      lastAcceleration = null;
      gravityRef.current = { x: 0, y: 0 };
    };
    window.addEventListener('deviceorientation', onOrient);
    window.addEventListener('devicemotion', onMotion);
    window.addEventListener('orientationchange', reset);
    document.addEventListener('visibilitychange', reset);
    return () => {
      window.removeEventListener('deviceorientation', onOrient);
      window.removeEventListener('devicemotion', onMotion);
      window.removeEventListener('orientationchange', reset);
      document.removeEventListener('visibilitychange', reset);
    };
  }, [reducedMotion]);

  const motionGrantedRef = useRef(false);
  const ensureMotionPermission = () => {
    if (motionGrantedRef.current || reducedMotion) return;
    motionGrantedRef.current = true;
    type SensorPermission = { requestPermission?: () => Promise<string> };
    const sensors: SensorPermission[] = [];
    if (typeof DeviceOrientationEvent !== 'undefined') sensors.push(DeviceOrientationEvent as unknown as SensorPermission);
    if (typeof DeviceMotionEvent !== 'undefined') sensors.push(DeviceMotionEvent as unknown as SensorPermission);
    for (const sensor of sensors) {
      if (sensor.requestPermission) void sensor.requestPermission().catch(error => console.warn('Home: Không lấy được quyền cảm biến.', error));
    }
  };

  const handleMouseMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
    const r = rootRef.current?.getBoundingClientRect();
    if (!r) return;
    mouseRef.current = { x: e.clientX - r.left, y: e.clientY - r.top, t: performance.now() };
  };
  const handleMouseLeave = () => {
    mouseRef.current = { x: -9999, y: -9999, t: 0 };
  };

  /* Spam click → sinh dot mới màu HSL ngẫu nhiên ngay điểm bấm */
  const handleSpawn = (e: React.MouseEvent<HTMLButtonElement>) => {
    ensureMotionPermission();
    const r = rootRef.current?.getBoundingClientRect();
    if (!r || r.width < 1 || r.height < 1) return;
    const id = `e${++extraSeq}`;
    const px = e.detail === 0 ? r.width / 2 : e.clientX - r.left;
    const py = e.detail === 0 ? r.height / 2 : e.clientY - r.top;
    posRef.current.set(id, { x: px, y: py, vx: 0, vy: 0 }); // neo vị trí thật ngay → không nhảy frame đầu
    const kang = Math.random() * Math.PI * 2, ksp = 60 + Math.random() * 90;
    kickRef.current.set(id, { x: Math.cos(kang) * ksp, y: Math.sin(kang) * ksp }); // bật tỏa ra
    const dot: DotCfg = {
      id,
      size: 8 + Math.random() * 9,
      color: randomColor(),
      fx: px / r.width,
      fy: py / r.height,
      ax: 40 + Math.random() * 70, ay: 40 + Math.random() * 70,
      sx: 0.0003 + Math.random() * 0.0007, sy: 0.0003 + Math.random() * 0.0007,
      px: Math.random() * Math.PI * 2, py: Math.random() * Math.PI * 2,
      blink: 1.1 + Math.random() * 1.6,
      delay: 0,
    };
    setExtras(prev => [...prev.slice(-(MAX_EXTRA_DOTS - 1)), dot]);
  };

  return (
    <button type="button"   
      ref={rootRef}
      className="native-action relative flex w-full min-w-0 select-none items-center justify-center overflow-hidden"
      style={{ minHeight: 'calc(100svh - 160px)', contain: 'layout paint', isolation: 'isolate', touchAction: 'pan-y' }}
      onPointerMove={handleMouseMove}
      onPointerLeave={handleMouseLeave}
      onClick={handleSpawn}
    >
      {/* Dots tương tác chuột */}
      {allDots.map(d => (
        <div
          key={d.id}
          ref={el => {
            dotEls.current.set(d.id, el);
            const position = posRef.current.get(d.id);
            if (el && reducedMotion && position) el.style.transform = `translate3d(${position.x}px, ${position.y}px, 0)`;
          }}
          className="pointer-events-none absolute left-0 top-0"
          style={{ willChange: reducedMotion ? undefined : 'transform' }}
        >
          <motion.div
            className="absolute cursor-pointer rounded-full"
            style={{
              width: d.size, height: d.size,
              marginLeft: -d.size / 2, marginTop: -d.size / 2,
              background: d.color, boxShadow: `0 0 14px 4px ${d.color}`,
              pointerEvents: 'auto',
            }}
            animate={reducedMotion ? { opacity: 0.7 } : { scale: [1, 1.12, 1], opacity: [0.65, 0.9, 0.65] }}
            transition={{ duration: d.blink, repeat: Infinity, ease: 'easeInOut', delay: d.delay }}
            whileTap={{ scale: 2.4 }}
            onClick={() => setBursts(prev => ({ ...prev, [d.id]: (prev[d.id] || 0) + 1 }))}
          />
          {(bursts[d.id] || 0) > 0 && (
            <motion.span
              key={bursts[d.id]}
              className="pointer-events-none absolute rounded-full border-2"
              style={{
                width: d.size, height: d.size,
                marginLeft: -d.size / 2, marginTop: -d.size / 2,
                borderColor: d.color,
              }}
              initial={{ scale: 1, opacity: 0.9 }}
              animate={{ scale: 4, opacity: 0 }}
              transition={{ duration: 0.6, ease: 'easeOut' }}
            />
          )}
        </div>
      ))}

      {/* Logo + Title */}
      <motion.div
        className="z-10 flex min-w-0 flex-col items-center gap-3 px-4 text-center sm:flex-row sm:gap-4"
        initial={{ opacity: 0, scale: 0.85, filter: 'blur(12px)' }}
        animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
      >
        <img src="/images/logo.png" alt="Logo" draggable={false} className="h-12 object-contain sm:h-16 md:h-20" />
        <h1 className="m-0 min-w-0 max-w-full whitespace-normal break-words text-2xl font-bold text-slate-800 sm:text-4xl md:text-5xl">
          Welcome <SplitText text={appName} />
        </h1>
      </motion.div>
    </button>
  );
};

export default Home;
