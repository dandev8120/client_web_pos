export interface BubblePosition {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

interface BubbleDefinition {
  id: string;
  size: number;
  fx: number;
  fy: number;
  px: number;
  py: number;
  sx: number;
  sy: number;
}

interface Point {
  x: number;
  y: number;
}

export function ensureBubblePosition(
  positions: Map<string, BubblePosition>,
  dot: BubbleDefinition,
  width: number,
  height: number,
): BubblePosition {
  let position = positions.get(dot.id);
  if (!position) {
    position = { x: dot.fx * width, y: dot.fy * height, vx: Math.cos(dot.px) * 24, vy: Math.sin(dot.py) * 24 };
    positions.set(dot.id, position);
  }
  return position;
}

export interface BubbleFrame {
  timestamp: number;
  dt: number;
  width: number;
  height: number;
  gravity: Point;
  mouse: Point;
  mouseActive: boolean;
  mouseRadius: number;
  impulse?: Point;
}

export function advanceBubble(position: BubblePosition, dot: BubbleDefinition, frame: BubbleFrame): void {
  const { dt, timestamp, width, height, gravity, mouse, mouseActive, mouseRadius, impulse } = frame;
  if (impulse) {
    position.vx += impulse.x;
    position.vy += impulse.y;
  }
  const buoyancy = 0.7 + dot.size / 20;
  let ax = Math.sin(timestamp * dot.sx * 0.35 + dot.px) * 10 + gravity.x * 70 * buoyancy;
  let ay = Math.cos(timestamp * dot.sy * 0.35 + dot.py) * 10 + gravity.y * 70 * buoyancy;
  if (mouseActive) {
    const dx = mouse.x - position.x,
      dy = mouse.y - position.y;
    const distance = Math.hypot(dx, dy);
    if (distance < mouseRadius) {
      const pull = (1 - distance / mouseRadius) * 0.6;
      ax += dx * pull;
      ay += dy * pull;
    }
  }
  const margin = dot.size / 2 + 6;
  const insetX = Math.min(36, width / 4),
    insetY = Math.min(36, height / 4);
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
