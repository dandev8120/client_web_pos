import type { Variants } from 'motion/react';
import { motion } from 'motion/react';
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
  const posRef = useRef(new Map<string, { x: number; y: number }>());
  const anchorRef = useRef(new Map<string, { fx: number; fy: number; vx: number; vy: number }>());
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
    for (const map of [dotEls.current, posRef.current, anchorRef.current, kickRef.current]) {
      for (const id of map.keys()) if (!activeIds.has(id)) map.delete(id);
    }
    setBursts(previous => {
      const entries = Object.entries(previous).filter(([id]) => activeIds.has(id));
      return entries.length === Object.keys(previous).length ? previous : Object.fromEntries(entries);
    });
  }, [allDots]);

  /* RAF: neo TRÔI khắp màn + lang thang + bám chuột + cú bật tỏa */
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let width = root.clientWidth;
    let height = root.clientHeight;
    const observer = new ResizeObserver(([entry]) => {
      width = entry.contentRect.width;
      height = entry.contentRect.height;
    });
    observer.observe(root);
    let raf = 0;
    const loop = (ts: number) => {
      if (document.hidden) return;
      const mouseActive = mouseRef.current.x >= 0 && ts - mouseRef.current.t < MOUSE_IDLE_MS;
      const interval = 1000 / (mouseActive || kickRef.current.size > 0 ? 60 : 30) - 1;
      if (lastTsRef.current !== null && ts - lastTsRef.current < interval) {
        raf = requestAnimationFrame(loop);
        return;
      }
      const el = rootRef.current;
      if (el) {
        const dt = Math.min(0.05, lastTsRef.current == null ? 0.016 : (ts - lastTsRef.current) / 1000);
        lastTsRef.current = ts;
        const W = width, H = height;
        const m = mouseRef.current;
        const mouseActive = m.x >= 0 && ts - m.t < MOUSE_IDLE_MS;
        const list = dotsRef.current;
        const smoothing = 1 - Math.pow(0.8, dt * 60);
        list.forEach(d => {
          const wrap = dotEls.current.get(d.id);
          if (!wrap) return;
          // neo trôi chậm, dội mép khung → đàn dot tự dàn đều, không tụ lõm
          let a = anchorRef.current.get(d.id);
          if (!a) {
            const ang = Math.random() * Math.PI * 2, sp = 0.012 + Math.random() * 0.02;
            a = { fx: d.fx, fy: d.fy, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp };
            anchorRef.current.set(d.id, a);
          }
          a.fx += a.vx * dt; a.fy += a.vy * dt;
          if (a.fx < 0.02 || a.fx > 0.98) { a.vx *= -1; a.fx = Math.min(0.98, Math.max(0.02, a.fx)); }
          if (a.fy < 0.02 || a.fy > 0.98) { a.vy *= -1; a.fy = Math.min(0.98, Math.max(0.02, a.fy)); }
          const ax = a.fx * W + Math.sin(ts * d.sx + d.px) * d.ax;
          const ay = a.fy * H + Math.cos(ts * d.sy + d.py) * d.ay;
          let tx = ax, ty = ay;
          if (mouseActive) {
            const dxm = m.x - ax, dym = m.y - ay;
            const dist = Math.hypot(dxm, dym) || 1;
            if (dist < MOUSE_RADIUS) {
              // hút mạnh về chuột + xoáy quanh chuột cho sống động
              const fall = 1 - dist / MOUSE_RADIUS;
              const f = fall * 0.9;
              const sw = Math.sin(ts * 0.005 + d.px * 3) * 46 * fall;
              tx = ax + dxm * f + (-dym / dist) * sw;
              ty = ay + dym * f + (dxm / dist) * sw;
            } else {
              // ngoài tầm: cả đàn vẫn nghiêng về phía chuột
              tx = ax + dxm * 0.12;
              ty = ay + dym * 0.12;
            }
          }
          let p = posRef.current.get(d.id);
          if (!p) { p = { x: tx, y: ty }; posRef.current.set(d.id, p); }
          // nghiêng máy → cả đàn đổ theo trọng lực
          const gv = gravityRef.current;
          const gx = tx + gv.x * 140, gy = ty + gv.y * 140;
          p.x += (gx - p.x) * smoothing;
          p.y += (gy - p.y) * smoothing;
          // cú bật tỏa khi mới sinh: tắt dần rồi thôi
          const k = kickRef.current.get(d.id);
          let kx = 0, ky = 0;
          if (k) {
            const decay = Math.pow(0.25, dt);
            k.x *= decay; k.y *= decay;
            if (Math.abs(k.x) < 0.5 && Math.abs(k.y) < 0.5) kickRef.current.delete(d.id);
            else { kx = k.x; ky = k.y; }
          }
          wrap.style.transform = `translate(${p.x + kx}px, ${p.y + ky}px)`;
        });
      }
      raf = requestAnimationFrame(loop);
    };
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
  }, []);

  /* Cảm biến máy: nghiêng → đổ theo | lắc mạnh → văng tung tóe */
  useEffect(() => {
    const clamp1 = (v: number) => Math.min(1, Math.max(-1, v));
    const dz = (v: number) => (Math.abs(v) < 3 ? 0 : v); // vùng chết chống rung tay
    const onOrient = (e: DeviceOrientationEvent) => {
      gravityRef.current = {
        x: clamp1(dz(e.gamma ?? 0) / 35),
        y: clamp1(dz((e.beta ?? 45) - 45) / 35),
      };
    };
    let lastA = { x: 0, y: 0, z: 0 };
    const onMotion = (e: DeviceMotionEvent) => {
      const a = e.accelerationIncludingGravity;
      if (!a) return;
      const jerk =
        Math.abs((a.x ?? 0) - lastA.x) +
        Math.abs((a.y ?? 0) - lastA.y) +
        Math.abs((a.z ?? 0) - lastA.z);
      lastA = { x: a.x ?? 0, y: a.y ?? 0, z: a.z ?? 0 };
      const now = performance.now();
      if (jerk > 30 && now - lastShakeRef.current > 800) {
        lastShakeRef.current = now;
        // lắc máy: đá văng toàn bộ đàn
        dotEls.current.forEach((_, id) => {
          const ang = Math.random() * Math.PI * 2, sp = 80 + Math.random() * 120;
          kickRef.current.set(id, { x: Math.cos(ang) * sp, y: Math.sin(ang) * sp });
        });
      }
    };
    window.addEventListener('deviceorientation', onOrient);
    window.addEventListener('devicemotion', onMotion);
    return () => {
      window.removeEventListener('deviceorientation', onOrient);
      window.removeEventListener('devicemotion', onMotion);
    };
  }, []);

  /* iOS bắt xin quyền cảm biến bằng 1 cú chạm — gọi trong cú click đầu */
  const motionGrantedRef = useRef(false);
  const ensureMotionPermission = () => {
    try {
      const DOE = DeviceOrientationEvent as any;
      if (typeof DOE?.requestPermission === 'function' && !motionGrantedRef.current) {
        motionGrantedRef.current = true;
        DOE.requestPermission().catch(() => {});
      }
    } catch { /* Android/desktop không cần */ }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLButtonElement>) => {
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
    posRef.current.set(id, { x: px, y: py }); // neo vị trí thật ngay → không nhảy frame đầu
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
      className="native-action relative flex min-h-[calc(100vh-160px)] select-none items-center justify-center overflow-hidden"
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      onClick={handleSpawn}
    >
      {/* Dots tương tác chuột */}
      {allDots.map(d => (
        <div
          key={d.id}
          ref={el => { dotEls.current.set(d.id, el); }}
          className="pointer-events-none absolute left-0 top-0"
          style={{ willChange: 'transform' }}
        >
          <motion.div
            className="absolute cursor-pointer rounded-full"
            style={{
              width: d.size, height: d.size,
              marginLeft: -d.size / 2, marginTop: -d.size / 2,
              background: d.color, boxShadow: `0 0 14px 4px ${d.color}`,
              pointerEvents: 'auto',
            }}
            animate={{ scale: [1, 1.8, 1], opacity: [1, 0.25, 1] }}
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
        className="z-10 flex items-center gap-3 px-4 sm:gap-4"
        initial={{ opacity: 0, scale: 0.85, filter: 'blur(12px)' }}
        animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
      >
        <img src="/images/logo.png" alt="Logo" draggable={false} className="h-12 object-contain sm:h-16 md:h-20" />
        <h1 className="m-0 whitespace-nowrap text-2xl font-bold text-slate-800 sm:text-4xl md:text-5xl">
          Welcome <SplitText text={appName} />
        </h1>
      </motion.div>
    </button>
  );
};

export default Home;
