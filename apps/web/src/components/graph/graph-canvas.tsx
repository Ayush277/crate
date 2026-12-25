"use client";

import { cx } from "@crate/ui";
import { useCallback, useEffect, useRef } from "react";
import { step, type Body, type Spring } from "@/lib/graph/layout";
import { isFileNode, type EdgeKind, type GEdge, type GNode } from "@/lib/graph/model";
import { times, type GraphOptions } from "@/lib/graph/options";

/** What the page asks of the drawing: a new number each time it's pressed. */
export interface Asked {
  fit: number;
  zoomIn: number;
  zoomOut: number;
  play: number;
}

interface Dot extends Body, GNode {}

const NAME = 11.5;
const LINE = 14;
const GAP = 5;
const MIN_ZOOM = 0.08;
const MAX_ZOOM = 5;

const LENGTH: Partial<Record<EdgeKind, number>> = { folder: 74, tag: 74, similar: 120 };
const STRENGTH: Partial<Record<EdgeKind, number>> = { similar: 0.35, tag: 0.5 };
const DASH: Partial<Record<EdgeKind, number[]>> = { similar: [2, 4], missing: [4, 3], tag: [1.5, 3] };

interface Colours {
  accent: string;
  text: string;
  text2: string;
  line: string;
  back: string;
  ok: string;
  warn: string;
  family: Record<string, string>;
  font: string;
}

/** Colours as the canvas can use them: worked out by the browser, whatever mix or variable they come from. */
function readColours(el: HTMLElement): Colours {
  const probe = document.createElement("i");
  probe.hidden = true;
  el.append(probe);
  const read = (value: string) => {
    probe.style.color = "";
    probe.style.color = value;
    return getComputedStyle(probe).color;
  };
  const family: Record<string, string> = {};
  for (const f of ["doc", "sheet", "slide", "pdf", "code", "media", "archive", "other"]) family[f] = read(`var(--ff-${f})`);
  const c: Colours = {
    accent: read("var(--accent)"),
    text: read("var(--text)"),
    text2: read("var(--text-2)"),
    line: read("var(--text-3)"),
    back: read("color-mix(in srgb, var(--accent) var(--glass-tint), var(--solid-app))"),
    ok: read("var(--ok)"),
    warn: read("var(--warn)"),
    family,
    font: getComputedStyle(el).fontFamily || "system-ui, sans-serif",
  };
  probe.remove();
  return c;
}

const radius = (n: GNode, size: number) => (n.type === "tag" || n.type === "missing" ? 3.5 : n.type === "folder" ? 6.5 : 5) * size + Math.min(14, Math.sqrt(n.links) * 1.9) * size;

export function GraphCanvas({
  nodes,
  edges,
  options,
  selected,
  center,
  matches,
  connecting,
  asked,
  onSelect,
  onOpen,
  onConnect,
  onMenu,
}: {
  nodes: GNode[];
  edges: GEdge[];
  options: GraphOptions;
  selected: string | null;
  /** The one the graph was opened for: it's brought to the middle. */
  center: string | null;
  matches: ReadonlySet<string> | null;
  connecting: boolean;
  asked: Asked;
  onSelect: (id: string | null) => void;
  onOpen: (id: string) => void;
  onConnect: (a: string, b: string) => void;
  onMenu: (id: string, x: number, y: number) => void;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const sim = useRef<{ dots: Dot[]; index: Map<string, Dot>; springs: Spring[]; alpha: number }>({ dots: [], index: new Map(), springs: [], alpha: 1 });
  const cam = useRef({ x: 0, y: 0, k: 1 });
  const size = useRef({ w: 0, h: 0, dpr: 1 });
  const colours = useRef<Colours | null>(null);
  const hover = useRef<string | null>(null);
  /** What's lit up, and how far everything else has faded: 0 not at all, 1 fully. */
  const focus = useRef<{ id: string | null; near: Set<string>; fade: number }>({ id: null, near: new Set(), fade: 0 });
  const drag = useRef<{ mode: "pan" | "node" | "connect"; id?: string; sx: number; sy: number; cx: number; cy: number; ox: number; oy: number; moved: boolean } | null>(null);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; k: number; wx: number; wy: number } | null>(null);
  const film = useRef<{ order: Dot[]; from: number; every: number } | null>(null);
  const frame = useRef(0);
  const started = useRef(false);
  const still = useRef(false);
  // Until someone moves the view, it keeps the whole graph, or the file they came for, in sight.
  const touched = useRef(false);
  const follow = useRef<string | null>(null);
  const view = useRef({ edges, selected, matches, connecting, options });

  const kick = useCallback((alpha = 0) => {
    sim.current.alpha = Math.max(sim.current.alpha, alpha);
    if (!frame.current) frame.current = requestAnimationFrame(() => loopRef.current());
  }, []);
  const loopRef = useRef<() => void>(() => {});

  const toWorld = (sx: number, sy: number) => {
    const { w, h } = size.current;
    const c = cam.current;
    return { x: (sx - w / 2 - c.x) / c.k, y: (sy - h / 2 - c.y) / c.k };
  };
  /** Zooms so that what's under (sx, sy) stays there. */
  const zoomAt = (sx: number, sy: number, k: number) => {
    const at = toWorld(sx, sy);
    const { w, h } = size.current;
    const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, k));
    cam.current = { k: next, x: sx - w / 2 - at.x * next, y: sy - h / 2 - at.y * next };
    touched.current = true;
    kick();
  };

  const fit = () => {
    const { w, h } = size.current;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const d of sim.current.dots) {
      if (!d.on) continue;
      x0 = Math.min(x0, d.x - d.half);
      x1 = Math.max(x1, d.x + d.half);
      y0 = Math.min(y0, d.y - d.r);
      y1 = Math.max(y1, d.y + d.r + d.below);
    }
    if (!w || x0 > x1) return;
    const k = Math.min(1.5, Math.max(MIN_ZOOM, Math.min((w - 56) / Math.max(1, x1 - x0), (h - 72) / Math.max(1, y1 - y0))));
    cam.current = { k, x: (-(x0 + x1) / 2) * k, y: (-(y0 + y1) / 2) * k };
  };

  const tick = () => {
    const s = sim.current;
    const o = view.current.options;
    step(s.dots, s.springs, s.alpha, { center: times(o.center), repel: times(o.repel), pull: times(o.pull) * 0.5 });
    s.alpha *= 0.985;
  };

  const hit = (sx: number, sy: number): Dot | null => {
    const p = toWorld(sx, sy);
    const { k } = cam.current;
    let best: Dot | null = null;
    let near = Infinity;
    for (const d of sim.current.dots) {
      if (!d.on) continue;
      const away = Math.hypot(d.x - p.x, d.y - p.y) - d.r;
      // The name counts as part of the dot.
      const onName = k > 0.6 && Math.abs(p.x - d.x) < d.half && p.y > d.y && p.y < d.y + d.r + d.below;
      const reach = onName ? 0 : away;
      if ((onName || away < 7 / k) && reach < near) {
        best = d;
        near = reach;
      }
    }
    return best;
  };

  const draw = () => {
    const c = canvas.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx || !wrap.current) return;
    const col = (colours.current ??= readColours(wrap.current));
    const { w, h, dpr } = size.current;
    const { k, x: cx0, y: cy0 } = cam.current;
    const { edges: lines, selected: sel, matches: found, options: o } = view.current;
    const s = sim.current;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, w, h);
    ctx.translate(w / 2 + cx0, h / 2 + cy0);
    ctx.scale(k, k);
    const left = (-w / 2 - cx0) / k;
    const top = (-h / 2 - cy0) / k;
    const inView = (d: Dot) => d.x + d.half > left && d.x - d.half < left + w / k && d.y + d.r + d.below > top && d.y - d.r < top + h / k;

    const { near, fade, id: lit } = focus.current;
    const strength = (id: string) => (fade > 0 && !near.has(id) ? 1 - fade * 0.86 : found && !found.has(id) ? 0.16 : 1);

    // Lines.
    const thick = times(o.thick);
    for (const e of lines) {
      const a = s.index.get(e.a);
      const b = s.index.get(e.b);
      if (!a?.on || !b?.on) continue;
      const mine = lit !== null && (e.a === lit || e.b === lit);
      const quiet = e.kind === "folder" || e.kind === "tag" || e.kind === "similar" || e.kind === "missing";
      ctx.globalAlpha = mine ? (quiet ? 0.45 : 0.6) + fade * 0.35 : (quiet ? 0.34 : 0.62) * Math.min(strength(e.a), strength(e.b));
      ctx.strokeStyle = ctx.fillStyle = mine && fade > 0.3 ? col.accent : e.kind === "drawn" ? col.text2 : col.line;
      ctx.lineWidth = ((mine ? 1.7 : e.kind === "drawn" ? 1.5 : 1.05) * thick) / Math.max(0.6, k);
      ctx.setLineDash((DASH[e.kind] ?? []).map((n) => n / Math.max(0.6, k)));
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      if (e.arrow && o.arrows && k > 0.35) {
        const turn = Math.atan2(b.y - a.y, b.x - a.x);
        const tip = b.r + 2.5;
        const long = 7 * Math.sqrt(thick);
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(b.x - Math.cos(turn) * tip, b.y - Math.sin(turn) * tip);
        for (const side of [-0.42, 0.42]) ctx.lineTo(b.x - Math.cos(turn) * tip - Math.cos(turn + side) * long, b.y - Math.sin(turn) * tip - Math.sin(turn + side) * long);
        ctx.fill();
      }
    }
    ctx.setLineDash([]);

    // The line being drawn to join two files.
    const d = drag.current;
    const from = d?.mode === "connect" && d.id ? s.index.get(d.id) : null;
    if (d && from) {
      const p = toWorld(d.cx, d.cy);
      ctx.globalAlpha = 0.95;
      ctx.strokeStyle = col.accent;
      ctx.lineWidth = 2 / k;
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }

    // Dots.
    for (const n of s.dots) {
      if (!n.on || !inView(n)) continue;
      ctx.globalAlpha = strength(n.id);
      const paint = n.hex ?? (n.type === "file" ? (col.family[n.family] ?? col.family.other!) : n.type === "tag" ? col.ok : col.line);
      ctx.beginPath();
      ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
      if (n.type === "folder" || n.type === "missing") {
        ctx.fillStyle = col.back;
        ctx.fill();
        ctx.strokeStyle = paint;
        ctx.lineWidth = n.type === "folder" ? 2.4 : 1.2;
        ctx.stroke();
      } else {
        ctx.fillStyle = paint;
        ctx.fill();
      }
      const hot = n.id === sel || n.id === hover.current;
      if (hot || found?.has(n.id)) {
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r + 3.5 / k, 0, Math.PI * 2);
        ctx.strokeStyle = hot ? col.accent : col.warn;
        ctx.lineWidth = 2 / k;
        ctx.stroke();
      }
    }

    // Names. The layout keeps them apart at full size; zoomed out they'd be too small to read, so they
    // stay readable and the most connected go first where there isn't room for all.
    const names = o.names >= 1 ? 1 : Math.min(1, Math.max(0, (k - (1 - o.names) * 1.6) * 4 + 1));
    const font = Math.max(NAME, 10 / k);
    const line = font * (LINE / NAME);
    ctx.font = `500 ${font}px ${col.font}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.lineJoin = "round";
    const taken = new Map<string, [number, number, number, number][]>();
    const cell = 160 / k;
    const rank = (n: Dot) => (n.id === hover.current ? 1e6 : 0) + (n.id === sel ? 1e5 : 0) + (near.has(n.id) && fade > 0 ? 1e4 : 0) + (found?.has(n.id) ? 1e4 : 0) + (n.type === "folder" ? 40 : 0) + n.links;
    const list = s.dots.filter((n) => n.on && inView(n));
    list.sort((a, b) => rank(b) - rank(a));
    for (const n of list) {
      const special = rank(n) >= 1e4;
      const shown = special ? 1 : names;
      if (shown <= 0.02) continue;
      const y = n.y + n.r + GAP / Math.min(1, k);
      {
        const half = (n.half * font) / NAME - 2;
        const box: [number, number, number, number] = [n.x - half, y + 2, n.x + half, y + line * n.lines.length - 2];
        const cells: string[] = [];
        for (let i = Math.floor(box[0] / cell); i <= Math.floor(box[2] / cell); i++) for (let j = Math.floor(box[1] / cell); j <= Math.floor(box[3] / cell); j++) cells.push(`${i},${j}`);
        const blocked = cells.some((key) => taken.get(key)?.some((t) => t[0] < box[2] && t[2] > box[0] && t[1] < box[3] && t[3] > box[1]));
        if (blocked && n.id !== hover.current && n.id !== sel) continue;
        for (const key of cells) taken.set(key, [...(taken.get(key) ?? []), box]);
      }
      const how = strength(n.id) * shown;
      ctx.strokeStyle = col.back;
      ctx.lineWidth = font * 0.3;
      ctx.fillStyle = special || n.type === "folder" ? col.text : col.text2;
      n.lines.forEach((text, i) => {
        ctx.globalAlpha = how * 0.9;
        ctx.strokeText(text, n.x, y + i * line);
        ctx.globalAlpha = how;
        ctx.fillText(text, n.x, y + i * line);
      });
    }
    ctx.globalAlpha = 1;
  };

  /** Lights up what's pointed at or chosen, and everything joined to it. */
  const settleFocus = (): boolean => {
    const f = focus.current;
    const want = drag.current?.mode === "connect" ? null : (hover.current ?? view.current.selected);
    if (want !== null && want !== f.id) {
      f.id = want;
      f.near = new Set([want]);
      for (const e of view.current.edges) {
        if (e.a === want) f.near.add(e.b);
        if (e.b === want) f.near.add(e.a);
      }
    }
    const goal = want === null ? 0 : 1;
    f.fade = still.current || Math.abs(goal - f.fade) < 0.02 ? goal : f.fade + (goal - f.fade) * 0.2;
    if (f.fade === 0) f.id = null;
    return f.fade !== goal;
  };

  const loop = () => {
    frame.current = 0;
    const s = sim.current;
    let more = settleFocus();
    const show = film.current;
    if (show) {
      const upTo = Math.floor((performance.now() - show.from) / show.every);
      for (const d of show.order.slice(0, upTo + 1)) {
        if (d.on) continue;
        // It appears beside something it's joined to.
        const friend = s.springs.find((l) => (l.a === d && l.b.on) || (l.b === d && l.a.on));
        const at = friend ? (friend.a === d ? friend.b : friend.a) : { x: 0, y: 0 };
        Object.assign(d, { on: true, x: at.x + (Math.random() - 0.5) * 30, y: at.y + (Math.random() - 0.5) * 30, vx: 0, vy: 0 });
      }
      s.alpha = Math.max(s.alpha, 0.35);
      if (upTo >= show.order.length) film.current = null;
      more = true;
    }
    const holding = drag.current?.mode === "node";
    if (holding) s.alpha = Math.max(s.alpha, 0.25);
    if (s.alpha > 0.004 && (!still.current || holding)) {
      tick();
      more = true;
    }
    if (!touched.current) {
      const d = follow.current ? s.index.get(follow.current) : null;
      if (d) {
        const k = Math.max(1.1, Math.min(cam.current.k, 1.8));
        cam.current = { k, x: -d.x * k, y: -d.y * k };
      } else fit();
    }
    draw();
    if (more) frame.current = requestAnimationFrame(() => loopRef.current());
  };

  useEffect(() => {
    view.current = { edges, selected, matches, connecting, options };
    // eslint-disable-next-line react-hooks/immutability -- the newest loop, for the next frame
    loopRef.current = loop;
    kick();
  });

  // Dots that stay keep their places; new ones start beside something they're joined to, or in a spiral.
  useEffect(() => {
    still.current = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const old = sim.current.index;
    const ctx = canvas.current?.getContext("2d");
    if (ctx && wrap.current) {
      colours.current ??= readColours(wrap.current);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.font = `500 ${NAME}px ${colours.current.font}`;
    }
    const scale = times(options.size) ** 0.6;
    const beside = new Map<string, Dot>();
    for (const e of edges) {
      const [a, b] = [old.get(e.a), old.get(e.b)];
      if (a && !b) beside.set(e.b, a);
      if (b && !a) beside.set(e.a, b);
    }
    const dots = nodes.map((n, i): Dot => {
      const r = radius(n, scale);
      const half = Math.max(r, ...n.lines.map((l) => (ctx ? ctx.measureText(l).width : l.length * 6) / 2)) + 2;
      const body = { r, half, below: GAP + n.lines.length * LINE };
      const was = old.get(n.id);
      if (was) return { ...was, ...n, ...body, on: true };
      const by = beside.get(n.id);
      const turn = i * 2.39996;
      const out = by ? 40 : 26 * Math.sqrt(i + 1);
      return { ...n, ...body, x: (by?.x ?? 0) + Math.cos(turn) * out, y: (by?.y ?? 0) + Math.sin(turn) * out, vx: 0, vy: 0, fx: null, fy: null, on: true };
    });
    const index = new Map(dots.map((d) => [d.id, d]));
    const far = times(options.distance);
    const springs = edges.flatMap((e): Spring[] => {
      const [a, b] = [index.get(e.a), index.get(e.b)];
      return a && b ? [{ a, b, length: (LENGTH[e.kind] ?? 100) * far + a.r + b.r, strength: STRENGTH[e.kind] ?? 1 }] : [];
    });
    film.current = null;
    focus.current.id = null;
    if (hover.current && !index.has(hover.current)) hover.current = null;
    sim.current = { dots, index, springs, alpha: Math.max(sim.current.alpha, started.current ? 0.5 : 1) };
    if (!started.current || still.current) {
      const turns = Math.min(260, Math.ceil(90_000 / Math.max(1, dots.length)));
      for (let i = 0; i < turns; i++) tick();
      started.current = dots.length > 0;
    }
    kick();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when what's drawn changes
  }, [nodes, edges, options.size, options.distance]);

  // The other sliders: loosen everything so it can find its new shape.
  useEffect(() => {
    if (!started.current) return;
    sim.current.alpha = Math.max(sim.current.alpha, 0.6);
    if (still.current) for (let i = 0; i < 200; i++) tick();
    kick();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options.center, options.repel, options.pull]);

  useEffect(() => {
    follow.current = center;
    touched.current = false;
    kick();
  }, [center, kick]);

  useEffect(() => {
    if (!asked.fit) return;
    follow.current = null;
    touched.current = false;
    kick();
  }, [asked.fit, kick]);
  useEffect(() => {
    if (asked.zoomIn) zoomAt(size.current.w / 2, size.current.h / 2, cam.current.k * 1.3);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked.zoomIn]);
  useEffect(() => {
    if (asked.zoomOut) zoomAt(size.current.w / 2, size.current.h / 2, cam.current.k / 1.3);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked.zoomOut]);

  // Time-lapse: everything appears again in the order it was made.
  useEffect(() => {
    if (!asked.play || !sim.current.dots.length) return;
    const order = [...sim.current.dots].sort((a, b) => a.at - b.at);
    for (const d of order) d.on = false;
    follow.current = null;
    touched.current = false;
    film.current = { order, from: performance.now(), every: Math.min(260, 14_000 / order.length) };
    kick(1);
  }, [asked.play, kick]);

  useEffect(() => {
    const el = wrap.current;
    const c = canvas.current;
    if (!el || !c) return;
    const resize = () => {
      const r = el.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      size.current = { w: r.width, h: r.height, dpr };
      c.width = Math.round(r.width * dpr);
      c.height = Math.round(r.height * dpr);
      kick();
    };
    const sized = new ResizeObserver(resize);
    sized.observe(el);
    resize();
    // Another theme, accent or typeface: read the colours again.
    const themed = new MutationObserver(() => {
      colours.current = null;
      kick();
    });
    themed.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style", "data-theme"] });
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = c.getBoundingClientRect();
      zoomAt(e.clientX - r.left, e.clientY - r.top, cam.current.k * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0025)));
    };
    c.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      sized.disconnect();
      themed.disconnect();
      c.removeEventListener("wheel", onWheel);
      cancelAnimationFrame(frame.current);
      frame.current = 0;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const local = (e: { clientX: number; clientY: number }) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const letGo = () => {
    const d = drag.current;
    drag.current = null;
    const held = d?.mode === "node" && d.id ? sim.current.index.get(d.id) : null;
    if (held) held.fx = held.fy = null;
    return d;
  };

  return (
    <div ref={wrap} className="crate-graph absolute inset-0 overflow-hidden">
      <canvas
        ref={canvas}
        tabIndex={0}
        role="img"
        aria-label={`Graph of ${nodes.length} files, folders and tags with ${edges.length} connections. Arrow keys move, plus and minus zoom, zero shows everything. A list follows.`}
        className={cx("block size-full touch-none outline-none focus-visible:shadow-focus", connecting ? "cursor-crosshair" : "cursor-grab active:cursor-grabbing")}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          const p = local(e);
          e.currentTarget.setPointerCapture(e.pointerId);
          fingers.current.set(e.pointerId, p);
          touched.current = true;
          if (fingers.current.size === 2) {
            letGo();
            const [a, b] = [...fingers.current.values()] as [typeof p, typeof p];
            const mid = toWorld((a.x + b.x) / 2, (a.y + b.y) / 2);
            pinch.current = { d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), k: cam.current.k, wx: mid.x, wy: mid.y };
            return;
          }
          const n = hit(p.x, p.y);
          const base = { sx: p.x, sy: p.y, cx: p.x, cy: p.y, ox: cam.current.x, oy: cam.current.y, moved: false };
          if (n && connecting && n.type === "file") drag.current = { ...base, mode: "connect", id: n.id };
          else if (n) drag.current = { ...base, mode: "node", id: n.id };
          else drag.current = { ...base, mode: "pan" };
          kick();
        }}
        onPointerMove={(e) => {
          const p = local(e);
          if (fingers.current.has(e.pointerId)) fingers.current.set(e.pointerId, p);
          const two = pinch.current;
          if (two && fingers.current.size === 2) {
            const [a, b] = [...fingers.current.values()] as [typeof p, typeof p];
            const k = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, (two.k * Math.hypot(a.x - b.x, a.y - b.y)) / two.d));
            cam.current = { k, x: (a.x + b.x) / 2 - size.current.w / 2 - two.wx * k, y: (a.y + b.y) / 2 - size.current.h / 2 - two.wy * k };
            return kick();
          }
          const d = drag.current;
          if (!d) {
            if (e.pointerType === "touch") return;
            const n = hit(p.x, p.y);
            if ((n?.id ?? null) === hover.current) return;
            hover.current = n?.id ?? null;
            e.currentTarget.style.cursor = n ? (connecting ? "crosshair" : "pointer") : "";
            return kick();
          }
          if (Math.hypot(p.x - d.sx, p.y - d.sy) > 4) d.moved = true;
          d.cx = p.x;
          d.cy = p.y;
          if (!d.moved) return;
          if (d.mode === "pan") {
            cam.current.x = d.ox + (p.x - d.sx);
            cam.current.y = d.oy + (p.y - d.sy);
          } else if (d.mode === "node") {
            const n = sim.current.index.get(d.id!);
            const at = toWorld(p.x, p.y);
            if (n) {
              n.fx = at.x;
              n.fy = at.y;
            }
          } else {
            const n = hit(p.x, p.y);
            hover.current = n && n.id !== d.id && n.type === "file" ? n.id : null;
          }
          kick();
        }}
        onPointerUp={(e) => {
          fingers.current.delete(e.pointerId);
          if (pinch.current) {
            if (!fingers.current.size) pinch.current = null;
            return;
          }
          const p = local(e);
          const d = letGo();
          if (!d) return;
          if (d.mode === "connect" && d.moved) {
            const n = hit(p.x, p.y);
            if (n && n.id !== d.id && n.type === "file") onConnect(d.id!, n.id);
          } else if (!d.moved) onSelect(d.id ?? null);
          if (e.pointerType === "touch" || d.mode === "connect") hover.current = null;
          kick(d.mode === "node" && d.moved ? 0.15 : 0);
        }}
        onPointerCancel={(e) => {
          fingers.current.delete(e.pointerId);
          if (!fingers.current.size) pinch.current = null;
          letGo();
          hover.current = null;
          kick();
        }}
        onPointerLeave={() => {
          if (drag.current || hover.current === null) return;
          hover.current = null;
          kick();
        }}
        onDoubleClick={(e) => {
          const p = local(e);
          const n = hit(p.x, p.y);
          if (n && n.type !== "missing") onOpen(n.id);
          else if (!n) zoomAt(p.x, p.y, cam.current.k * 1.6);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          const p = local(e);
          const n = hit(p.x, p.y);
          letGo();
          if (!n || n.type === "missing") return;
          onSelect(n.id);
          onMenu(n.id, e.clientX, e.clientY);
        }}
        onKeyDown={(e) => {
          if (e.metaKey || e.ctrlKey || e.altKey) return;
          const by = e.shiftKey ? 160 : 50;
          const move = { ArrowLeft: [by, 0], ArrowRight: [-by, 0], ArrowUp: [0, by], ArrowDown: [0, -by] }[e.key];
          const mid = [size.current.w / 2, size.current.h / 2] as const;
          if (move) {
            cam.current.x += move[0]!;
            cam.current.y += move[1]!;
            touched.current = true;
            kick();
          } else if (e.key === "+" || e.key === "=") zoomAt(...mid, cam.current.k * 1.2);
          else if (e.key === "-" || e.key === "_") zoomAt(...mid, cam.current.k / 1.2);
          else if (e.key === "0") {
            follow.current = null;
            touched.current = false;
            kick();
          } else if (e.key === "Enter" && selected && isFileNode(selected)) onOpen(selected);
          else if (e.key === "Escape" && selected) onSelect(null);
          else return;
          e.preventDefault();
        }}
      />
    </div>
  );
}
