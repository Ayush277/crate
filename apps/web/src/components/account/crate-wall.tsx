"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as api from "@/lib/account/api";
import { loadSupabase } from "@/lib/account/load";
import { joinedSince, wallFor, type Wall } from "@/lib/account/wall";
import { useAccount } from "./account-context";

type Joined = Awaited<ReturnType<typeof api.listJoined>>;
type Faces = [top: string, left: string, right: string];
interface Colours {
  empty: Faces;
  person: Faces;
  you: Faces;
  gap: string;
}

const HEIGHT = 216;
const HINT = "Each blue crate is one person who joined.";
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });

/** The wall's colours, as the theme in use has them. */
function coloursOf(el: HTMLElement): Colours {
  const css = getComputedStyle(el);
  const three = (name: string): Faces => [1, 2, 3].map((n) => css.getPropertyValue(`--wall-${name}-${n}`).trim()) as Faces;
  return { empty: three("empty"), person: three("person"), you: three("you"), gap: css.getPropertyValue("--wall-gap").trim() };
}

/** One crate standing `up` pixels out of the wall: a lid and two sides that grow with it, and a thin gap around it that covers what is behind. */
function crate(g: CanvasRenderingContext2D, x: number, y: number, size: number, up: number, [top, left, right]: Faces, gap: string) {
  const u = size / 14;
  const w = 7 * u;
  const q = 3.5 * u;
  const outline = (points: [number, number][]) => {
    g.beginPath();
    points.forEach(([px, py], i) => (i ? g.lineTo(x + px, y + py) : g.moveTo(x + px, y + py)));
    g.closePath();
  };
  const face = (fill: string, points: [number, number][]) => {
    outline(points);
    g.fillStyle = fill;
    g.fill();
  };
  face(left, [[-w, -q - up], [0, -up], [0, 2 * q], [-w, q]]);
  face(right, [[w, -q - up], [0, -up], [0, 2 * q], [w, q]]);
  face(top, [[-w, -q - up], [0, -2 * q - up], [w, -q - up], [0, -up]]);
  outline([[-w, -q - up], [0, -2 * q - up], [w, -q - up], [w, q], [0, 2 * q], [-w, q]]);
  g.strokeStyle = gap;
  g.lineWidth = 0.7 * u;
  g.stroke();
}

/**
 * For an admin: everyone who joined, as a wall of crates that rise under the pointer. The first person
 * sits in the middle, your own crate is black (white in the dark), and the rest wait for someone.
 */
export function CrateWall() {
  const { user } = useAccount();
  const [data, setData] = useState<Joined | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [width, setWidth] = useState(0);
  const [over, setOver] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let gone = false;
    void (async () => {
      try {
        const sb = await loadSupabase();
        const d = sb ? await api.listJoined(sb) : null;
        if (!gone && d) setData(d);
      } catch (e) {
        if (!gone) setFailed(e instanceof Error ? e.message : "Couldn't load who has joined.");
      }
    })();
    return () => {
      gone = true;
    };
  }, []);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const seen = new ResizeObserver(([e]) => setWidth(Math.round(e!.contentRect.width)));
    seen.observe(el);
    return () => seen.disconnect();
  }, []);

  /** The wall, and who sits where: the place in `all` of each person, the first to join first. */
  const { wall, sitting } = useMemo((): { wall: Wall | null; sitting: Map<number, { at: string; you: boolean; n: number }> } => {
    const sitting = new Map<number, { at: string; you: boolean; n: number }>();
    if (!width) return { wall: null, sitting };
    const wall = wallFor(width, HEIGHT, data?.joined.length ?? 0);
    const place = new Map(wall.all.map((s, i) => [s, i]));
    // When there are more people than seats, the newest are the ones shown.
    const shown = (data?.joined ?? []).slice(0, wall.seats.length).reverse();
    shown.forEach((p, i) => sitting.set(place.get(wall.seats[i]!)!, { at: p.at, you: p.id === user?.id, n: (data?.total ?? 0) - shown.length + i + 1 }));
    return { wall, sitting };
  }, [width, data, user?.id]);

  useEffect(() => {
    const el = canvas.current;
    const g = el?.getContext("2d");
    if (!el || !g || !wall) return;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const still = calm || document.documentElement.dataset.style === "pro";
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    el.width = width * dpr;
    el.height = HEIGHT * dpr;
    let colours = coloursOf(el);
    let pointer: { x: number; y: number } | null = null;
    let frame = 0;
    const rest = (i: number) => (sitting.has(i) ? wall.size * 0.2 : 0);
    // People rise out of the wall once when it opens, unless the look or the person asks for stillness.
    const up = wall.all.map((_, i) => (still ? rest(i) : 0));
    const goal = (i: number) => {
      if (!pointer) return rest(i);
      const s = wall.all[i]!;
      const near = Math.max(0, 1 - Math.hypot(s.x - pointer.x, s.y - pointer.y) / (wall.size * 2.6));
      return rest(i) + near * near * wall.size * 0.62;
    };
    const draw = () => {
      frame = 0;
      let moving = false;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, width, HEIGHT);
      wall.all.forEach((s, i) => {
        const to = goal(i);
        const left = to - up[i]!;
        if (calm || Math.abs(left) < 0.15) up[i] = to;
        else {
          up[i] = up[i]! + left * 0.16;
          moving = true;
        }
        const who = sitting.get(i);
        crate(g, s.x, s.y, wall.size, up[i]!, who ? (who.you ? colours.you : colours.person) : colours.empty, colours.gap);
      });
      if (moving) frame = requestAnimationFrame(draw);
    };
    const again = () => {
      if (!frame) frame = requestAnimationFrame(draw);
    };
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      pointer = { x: e.clientX - r.left, y: e.clientY - r.top };
      let best = -1;
      let least = wall.size * 0.6;
      wall.all.forEach((s, i) => {
        const d = Math.hypot(s.x - pointer!.x, s.y - rest(i) / 2 - pointer!.y);
        if (d < least) [best, least] = [i, d];
      });
      const who = sitting.get(best);
      setOver(who ? (who.you ? `You, number ${who.n}. Joined ${day(who.at)}.` : `Number ${who.n}. Joined ${day(who.at)}.`) : best < 0 ? null : "Waiting for someone.");
      again();
    };
    const leave = () => {
      pointer = null;
      setOver(null);
      again();
    };
    const dressed = new MutationObserver(() => {
      colours = coloursOf(el);
      again();
    });
    dressed.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-style", "style", "class"] });
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerdown", move);
    el.addEventListener("pointerleave", leave);
    el.addEventListener("pointercancel", leave);
    draw();
    return () => {
      cancelAnimationFrame(frame);
      dressed.disconnect();
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerdown", move);
      el.removeEventListener("pointerleave", leave);
      el.removeEventListener("pointercancel", leave);
    };
  }, [wall, sitting, width]);

  const dates = data?.joined.map((p) => p.at) ?? [];
  const numbers = [
    { label: data?.total === 1 ? "person in Crate" : "people in Crate", n: data?.total },
    { label: "new this week", n: data ? joinedSince(dates, 7) : undefined },
    { label: "new in 30 days", n: data ? joinedSince(dates, 30) : undefined },
  ];
  return (
    <section aria-label="Everyone in Crate" className="overflow-hidden rounded-xl bg-surface shadow-1">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 px-5 pb-4 pt-5 md:px-7">
        <dl className="flex gap-7">
          {numbers.map(({ label, n }) => (
            <div key={label} className="flex flex-col-reverse">
              <dt className="text-xs text-ink-2">{label}</dt>
              <dd className="text-2xl font-semibold tabular-nums tracking-[-0.03em] text-ink">{n ?? "–"}</dd>
            </div>
          ))}
        </dl>
        <p role="status" className="text-xs text-ink-2 max-sm:w-full">
          {failed ?? over ?? HINT}
        </p>
      </div>
      <div ref={box} className="crate-wall" style={{ height: HEIGHT }}>
        <canvas ref={canvas} role="img" aria-label={data ? `${data.total} ${data.total === 1 ? "person has" : "people have"} joined Crate, one crate each.` : "A wall of crates"} className="block size-full" />
      </div>
    </section>
  );
}
