"use client";

import type { FileRecord } from "@crate/file-core";
import { cx, IconButton, Segmented, Tooltip } from "@crate/ui";
import { ALargeSmall, ArrowDownToLine, ChevronLeft, ChevronRight, Minus, Pause, Plus, Volume2, X } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useShell } from "@/components/shell/shell-context";
import { enterFullscreen, isFullscreen, leaveFullscreen } from "@/lib/fullscreen";
import type { Prefs } from "@/lib/prefs";
import { minutesLeft, type Place } from "@/lib/reading";
import { canListen, useListen, useVoices } from "./use-listen";
import { itemsOf, useGoTo, usePlace, useScroller } from "./use-place";

/** How read mode shows a format: its pages, its text, or a picture filling the screen. */
export type ReaderKind = "pdf" | "text" | "image";

const TEXT = new Set(["md", "txt", "docx", "odt", "doc", "epub", "cratedoc"]);
const IMAGES = new Set(["png", "jpeg", "gif", "webp", "svg"]);

/** Whether read mode suits a file; the rest use Focus and full screen with their own tools. */
export function readerKind(file: FileRecord): ReaderKind | null {
  return file.formatId === "pdf" ? "pdf" : TEXT.has(file.formatId) ? "text" : IMAGES.has(file.formatId) ? "image" : null;
}

const PAPERS: { value: Prefs["readPaper"]; label: string; swatch: string; ink: string }[] = [
  { value: "auto", label: "Theme", swatch: "linear-gradient(135deg, #ffffff 50%, #1c1b18 50%)", ink: "transparent" },
  { value: "warm", label: "Warm", swatch: "#fbf3e1", ink: "#3a2e1f" },
  { value: "grey", label: "Grey", swatch: "#e6e6e3", ink: "#262626" },
  { value: "night", label: "Night", swatch: "#141312", ink: "#cfcac0" },
];

const SPACING = { tight: 1.45, normal: 1.7, loose: 2 } as const;
const WIDTH = { narrow: "58ch", normal: "72ch", wide: "96ch" } as const;
const FACE = { sans: "inherit", serif: 'ui-serif, "New York", Charter, "Iowan Old Style", "Palatino Linotype", Georgia, serif' } as const;
const clampSize = (n: number) => Math.min(2, Math.max(0.8, Math.round(n * 20) / 20));

export interface Neighbours {
  prev: FileRecord | null;
  next: FileRecord | null;
  open: (f: FileRecord) => void;
}

/**
 * Around every open file: keeps your place in it. In read mode it also fills the screen, sets the
 * page's colour and text the way you like, and shows controls that fade while you read.
 */
export function Reader({ file, kind, neighbours, children }: { file: FileRecord; kind: ReaderKind | null; neighbours: Neighbours; children: ReactNode }) {
  const { prefs, reading } = useShell();
  const host = useRef<HTMLDivElement>(null);
  const scroller = useScroller(host);
  const on = reading && kind !== null;
  const look = `${on}|${prefs.readSize}|${prefs.readFace}|${prefs.readSpacing}|${prefs.readWidth}|${prefs.pdfSpread}`;
  const place = usePlace(file.id, scroller, look);
  return (
    <div
      ref={host}
      className="crate-reader relative min-h-0 flex-1"
      data-reading={on ? "" : undefined}
      data-paper={on ? prefs.readPaper : undefined}
      style={on ? ({ "--read-size": prefs.readSize, "--read-line": SPACING[prefs.readSpacing], "--read-width": WIDTH[prefs.readWidth], "--read-face": FACE[prefs.readFace] } as CSSProperties) : undefined}
    >
      {children}
      {on ? <Controls file={file} kind={kind} scroller={scroller} place={place} neighbours={neighbours} /> : null}
    </div>
  );
}

/** Keeps the screen from dimming while someone reads. */
function useAwake() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let off = false;
    const ask = () => {
      if (document.visibilityState !== "visible" || !("wakeLock" in navigator)) return;
      navigator.wakeLock.request("screen").then(
        (l) => {
          if (off) void l.release();
          else lock = l;
        },
        () => undefined, // Low battery, or not allowed: the screen dims as usual.
      );
    };
    ask();
    document.addEventListener("visibilitychange", ask);
    return () => {
      off = true;
      document.removeEventListener("visibilitychange", ask);
      void lock?.release();
    };
  }, []);
}

/** Scrolls by itself at a steady pace; scrolling by hand moves it along, and it stops at the end. */
function useAutoScroll(scroller: HTMLElement | null, speed: number) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!on || !scroller) return;
    let frame = 0;
    let before = performance.now();
    let at = scroller.scrollTop;
    const step = (t: number) => {
      if (Math.abs(scroller.scrollTop - at) > 2) at = scroller.scrollTop;
      at += ((3 + speed * 3.5) * Math.min(100, t - before)) / 1000;
      before = t;
      scroller.scrollTop = at;
      if (scroller.scrollTop >= scroller.scrollHeight - scroller.clientHeight - 1) setOn(false);
      else frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [on, scroller, speed]);
  return { on: on && !!scroller, toggle: () => setOn((v) => !v) };
}

function Controls({ file, kind, scroller, place, neighbours }: { file: FileRecord; kind: ReaderKind; scroller: HTMLElement | null; place: Place | null; neighbours: Neighbours }) {
  const { prefs, setPrefs, setReading, overlay } = useShell();
  const [awake, setAwake] = useState(true);
  const [panel, setPanel] = useState(false);
  const [held, setHeld] = useState(false);
  const [words, setWords] = useState(0);
  const voices = useVoices();
  const listen = useListen(scroller, { voices, voice: prefs.readVoice, speed: prefs.readSpeed });
  const auto = useAutoScroll(scroller, prefs.scrollSpeed);
  const goTo = useGoTo(scroller);
  useAwake();

  // Fill the screen; leaving full screen (the browser's own Escape) leaves read mode too.
  useEffect(() => {
    let ours = false;
    let gone = false;
    void enterFullscreen().then((did) => {
      ours = did;
      if (gone && did) void leaveFullscreen();
    });
    const change = () => {
      if (ours && !isFullscreen()) {
        ours = false;
        setReading(false);
      }
    };
    document.addEventListener("fullscreenchange", change);
    return () => {
      gone = true;
      document.removeEventListener("fullscreenchange", change);
      if (ours) void leaveFullscreen();
    };
  }, [setReading]);

  // The page takes the keyboard, so Space and the arrow keys scroll it.
  useEffect(() => scroller?.focus({ preventScroll: true }), [scroller]);

  useEffect(() => {
    if (!scroller || kind !== "text") return;
    const t = window.setTimeout(() => {
      let n = 0;
      for (const el of Array.from(itemsOf(scroller))) n += el.textContent?.match(/\S+/g)?.length ?? 0;
      setWords(n);
    }, 200);
    return () => window.clearTimeout(t);
  }, [scroller, kind, file.id]);

  // The controls show when the pointer moves or the screen is tapped, and fade while you read.
  useEffect(() => {
    let timer = 0;
    let x = -1;
    let y = -1;
    const wake = () => {
      setAwake(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setAwake(false), 2600);
    };
    const move = (e: PointerEvent) => {
      // Scrolling sends moves too, with the pointer in the same place.
      if (Math.abs(e.clientX - x) + Math.abs(e.clientY - y) < 3) return;
      x = e.clientX;
      y = e.clientY;
      wake();
    };
    const key = (e: KeyboardEvent) => e.key === "Tab" && wake();
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerdown", wake);
    window.addEventListener("keydown", key);
    wake();
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerdown", wake);
      window.removeEventListener("keydown", key);
    };
  }, []);

  const pageStep = kind === "pdf" && prefs.pdfSpread && (scroller?.clientWidth ?? 0) >= 900 ? 2 : 1;
  const turn = (dir: 1 | -1) => {
    if (kind === "image") {
      const f = dir === 1 ? neighbours.next : neighbours.prev;
      if (f) neighbours.open(f);
    } else if (kind === "pdf" && place) goTo(Math.floor(place.i / pageStep) * pageStep + dir * pageStep);
  };
  const resize = (dir: 1 | -1) => {
    if (kind === "text") setPrefs({ readSize: clampSize(prefs.readSize + dir * 0.1) });
    else if (kind === "pdf") setPrefs({ pdfView: dir === 1 ? "width" : "page" });
  };

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || overlay) return;
    const el = document.activeElement;
    if (el?.closest("input, textarea, select, [contenteditable=true], [role=radiogroup]") && e.key !== "Escape") return;
    if (document.querySelector("[role=dialog], [role=menu]")) return;
    const k = e.key.toLowerCase();
    if (e.key === "Escape") {
      if (el?.closest("[role=search]")) return;
      if (panel) setPanel(false);
      else setReading(false);
    } else if (e.key === "ArrowRight" && kind !== "text") turn(1);
    else if (e.key === "ArrowLeft" && kind !== "text") turn(-1);
    else if (k === "+" || k === "=") resize(1);
    else if (k === "-") resize(-1);
    else if (k === "l" && kind !== "image" && canListen()) {
      if (listen.on) listen.stop();
      else void listen.start();
    } else if (k === "s" && kind !== "image") auto.toggle();
    else return;
    e.preventDefault();
  });
  useEffect(() => {
    const f = (e: KeyboardEvent) => onKey(e);
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, []);

  const progress = place?.p ?? 0;
  const done = progress >= 1 && kind !== "image" && !listen.on;
  const shown = awake || panel || held || (done && !!neighbours.next);
  const left = kind === "text" ? minutesLeft(words, progress) : null;
  const where = kind === "image" ? file.name : place ? (place.pages ? `${place.i + 1} / ${place.n}` : `${Math.round(progress * 100)}%${left ? ` · ${left} min left` : ""}`) : "";

  return (
    <>
      {shown ? null : <style>{`.crate-reader[data-reading], .crate-reader[data-reading] * { cursor: none !important; }`}</style>}
      {kind === "image" ? null : (
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 z-20 h-[3px]">
          <div className="h-full origin-left bg-accent transition-transform duration-300 ease-out motion-reduce:transition-none" style={{ transform: `scaleX(${progress})` }} />
        </div>
      )}
      <div
        data-find-skip
        className={cx("absolute inset-x-0 bottom-0 z-20 flex flex-col items-center gap-2 px-3 pb-[max(16px,env(safe-area-inset-bottom))] transition-[opacity,transform] duration-300 ease-out motion-reduce:transition-none", shown ? "opacity-100" : "translate-y-3 opacity-0", "pointer-events-none [&>*]:pointer-events-auto", !shown && "[&>*]:!pointer-events-none")}
        onFocusCapture={(e) => e.target.matches(":focus-visible") && setHeld(true)}
        onBlurCapture={() => setHeld(false)}
        onPointerEnter={(e) => e.pointerType === "mouse" && setHeld(true)}
        onPointerLeave={() => setHeld(false)}
      >
        {panel ? <ReadingSettings kind={kind} voices={voices} /> : null}
        <div role="toolbar" aria-label="Reading" className="flex max-w-full items-center gap-0.5 overflow-x-auto rounded-full border border-line-subtle bg-raised p-1.5 text-ink shadow-3 [scrollbar-width:none] [&>*]:shrink-0">
          <Tip content="Leave read mode" keys={["Esc"]}>
            <IconButton label="Leave read mode" size="sm" onClick={() => setReading(false)}>
              <X size={16} aria-hidden />
            </IconButton>
          </Tip>
          <Divider />
          {kind === "text" ? null : (
            <IconButton label={kind === "pdf" ? "Previous page" : "Previous picture"} size="sm" disabled={kind === "pdf" ? !place || place.i === 0 : !neighbours.prev} onClick={() => turn(-1)}>
              <ChevronLeft size={16} aria-hidden />
            </IconButton>
          )}
          <span className="max-w-[40vw] truncate px-2 text-xs tabular-nums text-ink-2">{where}</span>
          {kind === "text" ? null : (
            <IconButton label={kind === "pdf" ? "Next page" : "Next picture"} size="sm" disabled={kind === "pdf" ? !place || place.i + pageStep >= place.n : !neighbours.next} onClick={() => turn(1)}>
              <ChevronRight size={16} aria-hidden />
            </IconButton>
          )}
          {kind === "image" ? null : (
            <>
              <Divider />
              {canListen() ? (
                <Tip content={listen.on ? "Stop reading aloud" : "Read aloud from here, or from the text you selected"} keys={["L"]}>
                  <IconButton label={listen.on ? "Stop reading aloud" : "Read aloud"} size="sm" aria-pressed={listen.on} className={cx(listen.on && "!bg-accent !text-accent-ink")} onClick={() => (listen.on ? listen.stop() : void listen.start())}>
                    {listen.on ? <Pause size={15} aria-hidden /> : <Volume2 size={16} aria-hidden />}
                  </IconButton>
                </Tip>
              ) : null}
              <Tip content={auto.on ? "Stop scrolling" : "Scroll by itself"} keys={["S"]}>
                <IconButton label="Auto-scroll" size="sm" aria-pressed={auto.on} className={cx(auto.on && "!bg-accent !text-accent-ink")} onClick={auto.toggle}>
                  <ArrowDownToLine size={15} aria-hidden />
                </IconButton>
              </Tip>
              <Tip content="Page colour, text and voice">
                <IconButton label="Reading settings" size="sm" aria-expanded={panel} className={cx(panel && "!bg-accent/12 !text-accent")} onClick={() => setPanel(!panel)}>
                  <ALargeSmall size={18} aria-hidden />
                </IconButton>
              </Tip>
              {neighbours.next ? (
                <button
                  type="button"
                  title={`Next in this folder: ${neighbours.next.name}`}
                  onClick={() => neighbours.open(neighbours.next!)}
                  className={cx("ml-1 inline-flex h-8 max-w-[220px] items-center gap-1 rounded-full px-3 text-xs font-medium outline-none transition-colors duration-200 focus-visible:shadow-focus max-sm:max-w-[120px]", done ? "bg-accent text-accent-ink" : "text-ink-2 hover:bg-hover hover:text-ink")}
                >
                  <span className="truncate">{done ? `Next: ${neighbours.next.name}` : "Next file"}</span>
                  <ChevronRight size={14} aria-hidden className="shrink-0" />
                </button>
              ) : null}
            </>
          )}
        </div>
      </div>
    </>
  );
}

const Divider = () => <span aria-hidden className="mx-1 h-5 w-px bg-line-subtle" />;

function Tip({ content, keys, children }: { content: string; keys?: string[]; children: ReactNode }) {
  return (
    <Tooltip content={content} shortcut={keys} side="top">
      {children}
    </Tooltip>
  );
}

function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-9 items-center justify-between gap-4">
      <span className="shrink-0 text-xs text-ink-2">{label}</span>
      {children}
    </div>
  );
}

const range = "h-1 w-40 cursor-pointer";
const tint = { accentColor: "var(--accent)" };

function ReadingSettings({ kind, voices }: { kind: ReaderKind; voices: SpeechSynthesisVoice[] }) {
  const { prefs, setPrefs } = useShell();
  const sorted = [...voices].sort((a, b) => Number(b.localService) - Number(a.localService) || a.lang.localeCompare(b.lang) || a.name.localeCompare(b.name));
  return (
    <section aria-label="Reading settings" className="crate-pop max-h-[min(70vh,480px)] w-[340px] max-w-full overflow-y-auto rounded-xl border border-line-subtle bg-raised p-3 text-ink shadow-3">
      <div role="radiogroup" aria-label="Page colour" className="mb-2 grid grid-cols-4 gap-2">
        {PAPERS.map((p) => (
          <button
            key={p.value}
            type="button"
            role="radio"
            aria-checked={prefs.readPaper === p.value}
            onClick={() => setPrefs({ readPaper: p.value })}
            className="group flex flex-col items-center gap-1 rounded-md text-2xs text-ink-2 outline-none focus-visible:shadow-focus"
          >
            <span
              className={cx("grid h-11 w-full place-items-center rounded-md border text-sm font-semibold transition-shadow duration-150", prefs.readPaper === p.value ? "border-accent shadow-[0_0_0_2px_var(--accent)]" : "border-line group-hover:border-line-strong")}
              style={{ background: p.swatch, color: p.ink }}
              aria-hidden
            >
              Aa
            </span>
            {p.label}
          </button>
        ))}
      </div>
      {kind === "text" ? (
        <>
          <Line label="Text size">
            <span className="flex items-center gap-1">
              <IconButton label="Smaller text" size="sm" disabled={prefs.readSize <= 0.8} onClick={() => setPrefs({ readSize: clampSize(prefs.readSize - 0.1) })}>
                <Minus size={14} aria-hidden />
              </IconButton>
              <span aria-live="polite" className="w-11 text-center font-mono text-xs">{Math.round(prefs.readSize * 100)}%</span>
              <IconButton label="Larger text" size="sm" disabled={prefs.readSize >= 2} onClick={() => setPrefs({ readSize: clampSize(prefs.readSize + 0.1) })}>
                <Plus size={14} aria-hidden />
              </IconButton>
            </span>
          </Line>
          <Line label="Typeface">
            <Segmented label="Typeface" value={prefs.readFace} onValueChange={(readFace) => setPrefs({ readFace })} options={[{ value: "sans", label: "Sans" }, { value: "serif", label: "Serif" }]} />
          </Line>
          <Line label="Line spacing">
            <Segmented label="Line spacing" value={prefs.readSpacing} onValueChange={(readSpacing) => setPrefs({ readSpacing })} options={[{ value: "tight", label: "Tight" }, { value: "normal", label: "Normal" }, { value: "loose", label: "Loose" }]} />
          </Line>
          <Line label="Line width">
            <Segmented label="Line width" value={prefs.readWidth} onValueChange={(readWidth) => setPrefs({ readWidth })} options={[{ value: "narrow", label: "Narrow" }, { value: "normal", label: "Normal" }, { value: "wide", label: "Wide" }]} />
          </Line>
        </>
      ) : (
        <>
          <Line label="Pages">
            <Segmented label="Pages" value={prefs.pdfSpread ? "two" : "one"} onValueChange={(v) => setPrefs({ pdfSpread: v === "two" })} options={[{ value: "one", label: "One" }, { value: "two", label: "Two" }]} />
          </Line>
          <Line label="Page size">
            <Segmented label="Page size" value={prefs.pdfView === "width" || prefs.pdfView === "page" ? prefs.pdfView : "auto"} onValueChange={(v) => setPrefs({ pdfView: v === "width" || v === "page" ? v : "auto" })} options={[{ value: "auto", label: "Comfortable" }, { value: "page", label: "Whole page" }, { value: "width", label: "Fit width" }]} />
          </Line>
        </>
      )}
      <Line label="Auto-scroll speed">
        <input type="range" aria-label="Auto-scroll speed" min={1} max={10} step={1} value={prefs.scrollSpeed} onChange={(e) => setPrefs({ scrollSpeed: Number(e.target.value) })} className={range} style={tint} />
      </Line>
      {canListen() ? (
        <>
          <Line label={`Voice speed ${prefs.readSpeed}×`}>
            <input type="range" aria-label="Voice speed" min={0.5} max={2} step={0.1} value={prefs.readSpeed} onChange={(e) => setPrefs({ readSpeed: Number(e.target.value) })} className={range} style={tint} />
          </Line>
          <Line label="Voice">
            <select
              aria-label="Voice"
              value={prefs.readVoice}
              onChange={(e) => setPrefs({ readVoice: e.target.value })}
              className="h-8 w-[190px] rounded-sm border border-line bg-surface px-2 text-xs text-ink outline-none focus-visible:shadow-focus"
            >
              <option value="">Automatic (on this device)</option>
              {sorted.map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name} · {v.lang}
                  {v.localService ? "" : " (online)"}
                </option>
              ))}
            </select>
          </Line>
          <p className="mt-1 text-2xs text-ink-3">Voices come from your browser. One marked “online” sends the text to that voice&apos;s service.</p>
        </>
      ) : null}
    </section>
  );
}
