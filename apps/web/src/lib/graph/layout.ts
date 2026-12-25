/** Moves the graph's dots: they push apart, lines pull together, names get room of their own, and everything is drawn to the middle. */

export interface Body {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Held here while it's being dragged. */
  fx: number | null;
  fy: number | null;
  r: number;
  /** Half the width of its name, and how far below the dot the name reaches. */
  half: number;
  below: number;
  /** False while a time-lapse hasn't reached it. */
  on: boolean;
}
export interface Spring {
  a: Body;
  b: Body;
  length: number;
  /** 1 for an ordinary line, less for a loose one. */
  strength: number;
}
export interface Forces {
  center: number;
  repel: number;
  pull: number;
}

const CELL = 170;
const PUSH = 240;
const FAR = 1400;
/** Making room for names doesn't cool down with the rest, so the last thing the graph does is untangle them. */
const ROOM = 0.22;

/** One step. `alpha` cools from 1 to 0 as the graph comes to rest. */
export function step(bodies: readonly Body[], springs: readonly Spring[], alpha: number, forces: Forces) {
  const cells = new Map<string, { x: number; y: number; cx: number; cy: number; list: Body[] }>();
  for (const b of bodies) {
    if (!b.on) continue;
    const cx = Math.floor(b.x / CELL);
    const cy = Math.floor(b.y / CELL);
    const key = `${cx},${cy}`;
    let c = cells.get(key);
    if (!c) cells.set(key, (c = { x: 0, y: 0, cx, cy, list: [] }));
    c.x += b.x;
    c.y += b.y;
    c.list.push(b);
  }
  const all = [...cells.values()];
  for (const c of all) {
    c.x /= c.list.length;
    c.y /= c.list.length;
  }
  const push = PUSH * forces.repel * alpha;

  for (const c of all) {
    for (const d of all) {
      const near = Math.abs(c.cx - d.cx) <= 1 && Math.abs(c.cy - d.cy) <= 1;
      if (!near) {
        // Far away, a whole square of dots pushes as one.
        for (const a of c.list) {
          const dx = a.x - d.x;
          const dy = a.y - d.y;
          const d2 = dx * dx + dy * dy;
          if (d2 > FAR * FAR) continue;
          const f = (push * d.list.length) / d2;
          a.vx += dx * f;
          a.vy += dy * f;
        }
        continue;
      }
      for (const a of c.list)
        for (const b of d.list) {
          if (a === b) continue;
          let dx = a.x - b.x;
          let dy = a.y - b.y;
          if (!dx && !dy) {
            dx = Math.random() - 0.5;
            dy = Math.random() - 0.5;
          }
          const f = push / Math.max(64, dx * dx + dy * dy);
          a.vx += dx * f;
          a.vy += dy * f;
          // Dot and name together are a box, and boxes don't sit on each other.
          const mid = dy + (a.below - b.below) / 2;
          const overX = a.half + b.half + 6 - Math.abs(dx);
          const overY = a.r + b.r + (a.below + b.below) / 2 + 4 - Math.abs(mid);
          if (overX <= 0 || overY <= 0) continue;
          if (overX < overY) a.vx += (dx < 0 ? -1 : 1) * overX * ROOM;
          else a.vy += (mid < 0 ? -1 : 1) * overY * ROOM;
        }
    }
  }

  const lines = new Map<Body, number>();
  for (const s of springs) {
    if (!s.a.on || !s.b.on) continue;
    lines.set(s.a, (lines.get(s.a) ?? 0) + 1);
    lines.set(s.b, (lines.get(s.b) ?? 0) + 1);
  }
  for (const s of springs) {
    if (!s.a.on || !s.b.on) continue;
    const na = lines.get(s.a)!;
    const nb = lines.get(s.b)!;
    const dx = s.b.x - s.a.x;
    const dy = s.b.y - s.a.y;
    const d = Math.max(1, Math.hypot(dx, dy));
    // Something with many lines moves little; the thing on the end of one line comes to it.
    const k = ((d - s.length) / d) * alpha * Math.min(0.9, (s.strength * forces.pull) / Math.min(na, nb));
    const share = nb / (na + nb);
    s.a.vx += dx * k * share;
    s.a.vy += dy * k * share;
    s.b.vx -= dx * k * (1 - share);
    s.b.vy -= dy * k * (1 - share);
  }

  const pull = 0.06 * forces.center * alpha;
  for (const b of bodies) {
    if (!b.on) continue;
    if (b.fx !== null && b.fy !== null) {
      b.x = b.fx;
      b.y = b.fy;
      b.vx = b.vy = 0;
      continue;
    }
    b.vx = Math.max(-60, Math.min(60, (b.vx - b.x * pull) * 0.6));
    b.vy = Math.max(-60, Math.min(60, (b.vy - b.y * pull) * 0.6));
    b.x += b.vx;
    b.y += b.vy;
  }
}
