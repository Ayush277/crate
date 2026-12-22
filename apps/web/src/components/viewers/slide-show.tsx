"use client";

import { Button, cx, IconButton } from "@crate/ui";
import { ChevronLeft, ChevronRight, Maximize, Pause, Play, RotateCcw, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { slideDocument } from "@/lib/slides/preview";
import { stepsOf, type Animation, type Motion, type Transition } from "@/lib/slides/motion";
import type { DeckStudio } from "@/lib/slides/studio";
import type { Deck } from "@/lib/slides/outline";
import { SlideFrame } from "./slide-frame";

interface Loaded {
  studio: DeckStudio;
  parts: string[];
  motion: Motion[];
}
const TIME = { fast: 400, med: 750, slow: 1300 } as const;

/**
 * Presents a deck full screen, with its transitions and step-by-step animations. With
 * `presenter`, a second window shows the speaker the notes, the next slide and a timer.
 */
export function SlideShow({ bytes, deck, html, start, presenter, onClose }: { bytes: ArrayBuffer; deck: Deck; html: string[]; start: number; presenter: Window | null; onClose: (slide: number) => void }) {
  // Hidden slides are skipped, unless that's where you started.
  const order = useMemo(() => deck.slides.flatMap((s, i) => (!s.hidden || i === start ? [i] : [])), [deck, start]);
  const [at, setAt] = useState(() => ({ pos: Math.max(0, order.indexOf(start)), step: 0 }));
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [black, setBlack] = useState(false);
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight });
  const [full, setFull] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const cache = useRef(new Map<string, Promise<string>>());
  const [scene, setScene] = useState<{ key: string; html: string; motion: Transition | null; step: Animation[] } | null>(null);

  const slide = order[at.pos]!;
  const motion = loaded?.motion[slide];
  // Animations Crate can't read all of are shown finished, so nothing stays hidden.
  const steps = useMemo(() => (motion && !motion.kept ? stepsOf(motion.animations) : []), [motion]);
  // A first group that doesn't wait for a click is already part of the arrival.
  const auto = steps[0] && steps[0][0]!.start !== "click" ? 1 : 0;
  const clicks = steps.length - auto;

  useEffect(() => {
    let off = false;
    void (async () => {
      const { DeckStudio: S } = await import("@/lib/slides/studio");
      const studio = await S.open(bytes);
      const parts = (await studio.slides()).map((s) => s.part);
      const m = await Promise.all(parts.map((p) => studio.motion(p)));
      if (!off) setLoaded({ studio, parts, motion: m });
    })().catch(() => undefined);
    return () => {
      off = true;
    };
  }, [bytes]);

  const picture = useCallback(
    (index: number, list: Animation[][], shown: number): Promise<string> => {
      const hidden = list.slice(shown).flatMap((g) => g.map((a) => a.id));
      if (!hidden.length || !loaded) return Promise.resolve(html[index] ?? "");
      const key = `${index}:${shown}`;
      let p = cache.current.get(key);
      if (!p) cache.current.set(key, (p = loaded.studio.preview([loaded.parts[index]!], undefined, hidden).then((h) => h[0] ?? html[index] ?? "", () => html[index] ?? "")));
      return p;
    },
    [loaded, html],
  );

  const last = useRef<{ slide: number; step: number } | null>(null);
  useEffect(() => {
    if (!loaded) return;
    let off = false;
    const shown = at.step + auto;
    void picture(slide, steps, shown).then((h) => {
      if (off) return;
      const before = last.current;
      const arriving = before?.slide !== slide;
      const forward = !before || before.slide < slide || (before.slide === slide && before.step < at.step);
      last.current = { slide, step: at.step };
      setScene({ key: `${slide}:${at.step}`, html: h, motion: arriving && forward ? (motion?.transition ?? null) : null, step: !arriving && forward ? (steps[shown - 1] ?? []) : [] });
    });
    // The next click should be instant.
    if (shown < steps.length) void picture(slide, steps, shown + 1);
    return () => {
      off = true;
    };
  }, [loaded, slide, at.step, steps, auto, motion, picture]);

  const close = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    presenter?.close();
    onClose(slide);
  }, [presenter, onClose, slide]);

  const move = useCallback(
    (d: 1 | -1) => {
      setBlack(false);
      setAt((x) => {
        if (d === 1) return x.step < clicks ? { ...x, step: x.step + 1 } : x.pos < order.length - 1 ? { pos: x.pos + 1, step: 0 } : x;
        return x.step > 0 ? { ...x, step: x.step - 1 } : x.pos > 0 ? { pos: x.pos - 1, step: 0 } : x;
      });
    },
    [clicks, order.length],
  );

  // Slides can be timed to move on by themselves.
  const after = motion?.transition.after ?? null;
  useEffect(() => {
    if (after === null || black || at.pos >= order.length - 1) return;
    const t = window.setTimeout(() => setAt((x) => ({ pos: x.pos + 1, step: 0 })), Math.max(300, after * 1000));
    return () => window.clearTimeout(t);
  }, [after, black, at.pos, order.length]);

  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  });
  useEffect(() => {
    root.current?.focus();
    if (!presenter) void root.current?.requestFullscreen?.().catch(() => undefined);
    const fit = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    let was = false;
    const onFull = () => {
      const now = document.fullscreenElement !== null;
      setFull(now);
      fit();
      // Leaving full screen ends the show, as it does in PowerPoint; with a presenter window it carries on.
      if (was && !now && !presenter) closeRef.current();
      was = now;
    };
    window.addEventListener("resize", fit);
    document.addEventListener("fullscreenchange", onFull);
    return () => {
      window.removeEventListener("resize", fit);
      document.removeEventListener("fullscreenchange", onFull);
    };
  }, [presenter]);
  const onKey = (e: KeyboardEvent | globalThis.KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const on = e.target as HTMLElement | null;
    if ((e.key === " " || e.key === "Enter") && on?.closest?.("button")) return;
    if (["ArrowRight", "ArrowDown", "PageDown", " ", "Enter", "n"].includes(e.key)) move(1);
    else if (["ArrowLeft", "ArrowUp", "PageUp", "Backspace", "p"].includes(e.key)) move(-1);
    else if (e.key === "Home") setAt({ pos: 0, step: 0 });
    else if (e.key === "End") setAt({ pos: order.length - 1, step: 0 });
    else if (e.key === "b" || e.key === ".") setBlack((x) => !x);
    else if (e.key === "f") void root.current?.requestFullscreen?.().catch(() => undefined);
    else if (e.key === "Escape") close();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  const fit = (w: number, h: number) => Math.max(0, Math.min(w, (h * deck.width) / deck.height));
  const width = fit(size.w, size.h);
  const info = deck.slides[slide]!;
  const nextIndex = order[at.pos + 1];

  return createPortal(
    <>
      <div
        ref={root}
        tabIndex={-1}
        role="region"
        aria-roledescription="slide"
        aria-label={`Presenting slide ${info.n} of ${deck.slides.length}: ${info.title || "Untitled slide"}. Arrow keys move, B blanks the screen, Escape exits.`}
        onKeyDown={onKey}
        onClick={() => move(1)}
        className="fixed inset-0 z-[var(--z-dialog)] grid cursor-default place-items-center overflow-hidden bg-black outline-none"
      >
        {black ? null : <Scene scene={scene ?? { key: "first", html: html[slide] ?? "", motion: null, step: [] }} deck={deck} width={width} />}
        {presenter && !full ? (
          <p className="absolute inset-x-0 bottom-6 text-center">
            <Button
              size="sm"
              icon={<Maximize size={14} aria-hidden />}
              onClick={(e) => {
                e.stopPropagation();
                void root.current?.requestFullscreen?.().catch(() => undefined);
              }}
            >
              Show this window full screen
            </Button>
          </p>
        ) : null}
      </div>
      {presenter ? (
        <PresenterWindow win={presenter} onKey={onKey} onClose={close}>
          <Speaker
            deck={deck}
            html={html}
            slide={slide}
            next={nextIndex ?? null}
            pos={at.pos}
            count={order.length}
            left={clicks - at.step}
            black={black}
            onMove={move}
            onBlack={() => setBlack(!black)}
            onClose={close}
          />
        </PresenterWindow>
      ) : null}
    </>,
    document.body,
  );
}

/** The slide on screen, arriving over the one before it. */
function Scene({ scene, deck, width }: { scene: { key: string; html: string; motion: Transition | null; step: Animation[] }; deck: Deck; width: number }) {
  const [shown, setShown] = useState(scene);
  const [ready, setReady] = useState<string | null>(null);
  const scale = width / deck.width;
  const height = deck.height * scale;
  const layers = shown.key === scene.key ? [scene] : [shown, scene];
  const calm = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  return (
    <div className="relative overflow-hidden bg-white" style={{ width, height }}>
      {layers.map((l) => {
        const arriving = l.key === scene.key && shown.key !== scene.key;
        const t = l.motion;
        const effect = calm ? "none" : t ? (t.effect === "other" ? "fade" : t.effect) : l.step.some((s) => s.effect !== "appear") ? "fade" : "none";
        const go = arriving && ready === l.key;
        return (
          <iframe
            key={l.key}
            aria-hidden
            tabIndex={-1}
            title="Slide"
            sandbox=""
            referrerPolicy="no-referrer"
            srcDoc={slideDocument(l.html)}
            onLoad={() => {
              if (l.key !== scene.key) return;
              if (effect === "none" || effect === "cut" || shown.key === scene.key) setShown(l);
              else setReady(l.key);
            }}
            className="pointer-events-none absolute left-0 top-0 origin-top-left border-0"
            style={{ width: deck.width, height: deck.height, transform: `scale(${scale})`, visibility: arriving && !go ? "hidden" : undefined, ["--s" as string]: scale, animation: go ? `crate-show-${effect} ${t ? TIME[t.speed] : 450}ms ease both` : undefined }}
            onAnimationEnd={() => arriving && setShown(l)}
          />
        );
      })}
      <style>{`
@keyframes crate-show-fade{from{opacity:0}}
@keyframes crate-show-dissolve{from{opacity:0;filter:blur(6px)}}
@keyframes crate-show-push{from{transform:translateY(calc(${deck.height}px * var(--s))) scale(var(--s))}}
@keyframes crate-show-cover{from{transform:translateX(calc(${deck.width}px * var(--s))) scale(var(--s))}}
@keyframes crate-show-wipe{from{clip-path:inset(0 0 0 100%)}to{clip-path:inset(0)}}
@keyframes crate-show-split{from{clip-path:inset(0 50%)}to{clip-path:inset(0)}}`}</style>
    </div>
  );
}

/** Gives an empty window the app's styles, and an element to draw in. */
function dress(d: Document): HTMLElement {
  d.title = "Presenter view";
  d.head.replaceChildren(...Array.from(document.querySelectorAll('link[rel="stylesheet"],style')).map((n) => d.importNode(n, true)));
  for (const a of Array.from(document.documentElement.attributes)) d.documentElement.setAttribute(a.name, a.value);
  d.body.className = document.body.className;
  const el = d.createElement("div");
  d.body.replaceChildren(el);
  return el;
}

/** Draws into the presenter's own window, in the app's styles. */
function PresenterWindow({ win, onKey, onClose, children }: { win: Window; onKey: (e: globalThis.KeyboardEvent) => void; onClose: () => void; children: React.ReactNode }) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const keys = useRef(onKey);
  const closing = useRef(onClose);
  useEffect(() => {
    keys.current = onKey;
    closing.current = onClose;
  });
  useEffect(() => {
    const d = win.document;
    const el = dress(d);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the element lives in another window, made here
    setHost(el);
    const onDown = (e: globalThis.KeyboardEvent) => keys.current(e);
    d.addEventListener("keydown", onDown);
    // Closing the presenter window ends the show.
    const watch = window.setInterval(() => win.closed && closing.current(), 500);
    const leave = () => win.close();
    window.addEventListener("pagehide", leave);
    return () => {
      window.clearInterval(watch);
      window.removeEventListener("pagehide", leave);
      d.removeEventListener("keydown", onDown);
    };
  }, [win]);
  return host ? createPortal(children, host) : null;
}

function Speaker({ deck, html, slide, next, pos, count, left, black, onMove, onBlack, onClose }: { deck: Deck; html: string[]; slide: number; next: number | null; pos: number; count: number; left: number; black: boolean; onMove: (d: 1 | -1) => void; onBlack: () => void; onClose: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  const [began, setBegan] = useState(() => Date.now());
  const [paused, setPaused] = useState<number | null>(null);
  const [big, setBig] = useState(20);
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(t);
  }, []);
  const s = Math.max(0, Math.floor(((paused ?? now) - began) / 1000));
  const two = (n: number) => String(n).padStart(2, "0");
  const notes = deck.slides[slide]?.notes ?? "";
  return (
    <div className="flex h-screen flex-col gap-4 bg-app p-4 text-ink">
      <header className="flex items-center gap-3">
        <span className="font-mono text-2xl tabular-nums" aria-label="Time so far">
          {s >= 3600 ? `${Math.floor(s / 3600)}:` : ""}
          {two(Math.floor(s / 60) % 60)}:{two(s % 60)}
        </span>
        <IconButton label={paused === null ? "Pause the timer" : "Carry on"} size="sm" onClick={() => (paused === null ? setPaused(Date.now()) : (setBegan(began + Date.now() - paused), setPaused(null)))}>
          {paused === null ? <Pause size={14} aria-hidden /> : <Play size={14} aria-hidden />}
        </IconButton>
        <IconButton label="Start the timer again" size="sm" onClick={() => (setBegan(Date.now()), setPaused(paused === null ? null : Date.now()))}>
          <RotateCcw size={14} aria-hidden />
        </IconButton>
        <span className="flex-1" />
        <span className="text-sm text-ink-2">{new Date(now).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</span>
        <Button size="sm" variant="ghost" icon={<X size={14} aria-hidden />} onClick={onClose}>
          End show
        </Button>
      </header>
      <div className="grid min-h-0 flex-1 grid-cols-[3fr_2fr] gap-4">
        <div className="flex min-h-0 flex-col gap-3">
          <SlideFrame html={html[slide] ?? ""} deck={deck} width={560} className={cx("shadow-2", black && "opacity-30")} />
          <div className="flex items-center gap-2 text-sm">
            <Button icon={<ChevronLeft size={16} aria-hidden />} disabled={pos === 0} onClick={() => onMove(-1)}>
              Back
            </Button>
            <Button variant="primary" onClick={() => onMove(1)}>
              Next <ChevronRight size={16} aria-hidden />
            </Button>
            <Button variant="ghost" aria-pressed={black} onClick={onBlack}>
              {black ? "Show the slide" : "Blank screen"}
            </Button>
            <span aria-live="polite" className="ml-auto text-ink-2">
              Slide {pos + 1} of {count}
              {left > 0 ? ` · ${left} more ${left === 1 ? "click" : "clicks"} here` : ""}
            </span>
          </div>
        </div>
        <div className="flex min-h-0 flex-col gap-3">
          <p className="text-xs font-semibold text-ink-2">Next</p>
          {next === null ? <p className="text-sm text-ink-3">This is the last slide.</p> : <SlideFrame html={html[next] ?? ""} deck={deck} width={300} className="shrink-0 shadow-1" />}
          <div className="flex items-center gap-1 text-xs font-semibold text-ink-2">
            Notes
            <span className="flex-1" />
            <IconButton label="Smaller notes" size="xs" onClick={() => setBig(Math.max(12, big - 2))}>
              A−
            </IconButton>
            <IconButton label="Larger notes" size="xs" onClick={() => setBig(Math.min(40, big + 2))}>
              A+
            </IconButton>
          </div>
          <div tabIndex={0} className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap rounded-md bg-surface p-3 leading-relaxed outline-none focus-visible:shadow-focus" style={{ fontSize: big }}>
            {notes || <span className="text-ink-3">No notes for this slide.</span>}
          </div>
        </div>
      </div>
    </div>
  );
}
