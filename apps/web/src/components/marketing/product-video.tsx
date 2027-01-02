"use client";

import { cx } from "@crate/ui";
import { Pause, Play, VolumeX } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { FILMS } from "@/lib/video";

/** Sent by a "Watch the video" button; the player on the same page scrolls into view and starts the tour, with sound. */
const WATCH = "crate:watch-video";

/** Plays the video further down the page. Before the page's code has loaded it's a plain link to it. */
export function WatchVideo({ className, children }: { className?: string; children: ReactNode }) {
  const watch = (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    window.dispatchEvent(new Event(WATCH));
  };
  return (
    <a href="#video" onClick={watch} className={className}>
      {children}
    </a>
  );
}

/** The cover; playing by itself without sound; or playing because someone asked, with sound and the browser's controls. */
type Mode = "cover" | "quiet" | "sound";

/** Turning the sound on this early starts from the beginning, so nothing said is missed. */
const START_OVER = 12;
const pill = "pointer-events-auto inline-flex h-9 items-center gap-2 rounded-full bg-black/80 text-[13px] font-medium text-white outline-none transition-colors hover:bg-black focus-visible:shadow-focus";

/**
 * All of Crate in a minute, with a voice, and a row of shorter films that play in the same place. It starts by itself, without sound, once half of it
 * is on screen, and stops when it's scrolled away: browsers only let a page play sound after a click,
 * so a button turns that on. Nothing but the cover loads before then. It waits for a click instead
 * when someone has asked their device for less motion or less data. The headlines are part of the picture, and
 * the words of the voice are in the player's captions. `notes` has a line for under the player, one for each film.
 */
export function ProductVideo({ notes }: { notes: ReactNode[] }) {
  const box = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [mode, setMode] = useState<Mode>("cover");
  const [at, setAt] = useState(0);
  /** The same, for listeners set up once. */
  const now = useRef(0);
  const film = FILMS[at]!;
  /** The picture has arrived, so the cover can go. */
  const [showing, setShowing] = useState(false);
  const [paused, setPaused] = useState(false);
  /** Stopped by the person, or watched to the end: it doesn't start by itself again. */
  const held = useRef(false);
  /** This pause is ours, for being off screen. */
  const ours = useRef(false);

  const withSound = useCallback(() => {
    const v = video.current;
    if (!v) return;
    if (v.ended || (v.muted ? v.currentTime < START_OVER : v.paused)) v.currentTime = 0;
    v.muted = false;
    v.loop = false;
    held.current = false;
    setMode("sound");
    v.focus({ preventScroll: true });
    // A browser that won't start it still shows its own controls.
    void v.play().catch(() => setShowing(true));
  }, []);

  /** Puts a film in the player and starts it. All within the press: later than that, a browser won't allow the sound. */
  const pick = useCallback(
    (i: number) => {
      if (i !== now.current) {
        now.current = i;
        video.current?.pause();
        flushSync(() => {
          setAt(i);
          setShowing(false);
        });
        video.current?.load();
      }
      const el = box.current;
      const r = el?.getBoundingClientRect();
      if (el && r && (r.top < 0 || r.bottom > window.innerHeight)) {
        const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        el.scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" });
      }
      withSound();
    },
    [withSound],
  );

  useEffect(() => {
    const watch = () => pick(0);
    window.addEventListener(WATCH, watch);
    return () => window.removeEventListener(WATCH, watch);
  }, [pick]);

  useEffect(() => {
    const el = box.current;
    const v = video.current;
    if (!el || !v || typeof IntersectionObserver === "undefined") return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    const saving = () => (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
    let begun = false;
    let here = false;
    const io = new IntersectionObserver(
      ([e]) => {
        const seen = e?.intersectionRatio ?? 0;
        if (seen >= 0.5) {
          here = true;
          if (held.current || !v.paused) return;
          if (!begun && v.currentTime === 0) {
            if (calm.matches || saving()) return;
            v.muted = true;
            v.loop = true;
          }
          // Refused, on a phone saving its battery for one: the cover stays, with its play button.
          v.play().then(
            () => {
              if (!begun && v.muted) setMode("quiet");
              begun = true;
            },
            () => undefined,
          );
        } else if (here && seen < 0.2) {
          // Only once it has been on screen: "Watch the video" starts it before the page has scrolled to it.
          here = false;
          if (v.paused || document.fullscreenElement === v || document.pictureInPictureElement === v) return;
          ours.current = true;
          v.pause();
        }
      },
      { threshold: [0, 0.2, 0.5] },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const toggle = () => {
    const v = video.current;
    if (v?.paused) void v.play().catch(() => undefined);
    else v?.pause();
  };

  /** It ends on black, so the cover comes back. */
  const ended = () => {
    if (document.fullscreenElement === video.current) void document.exitFullscreen().catch(() => undefined);
    held.current = true;
    setShowing(false);
    setMode("cover");
  };

  return (
    <>
      <div className="site-screen mt-10">
        <div ref={box} className="site-lens rounded-[30px] border p-2 md:p-3">
          <div className="relative aspect-video overflow-hidden rounded-[22px] bg-black md:rounded-[18px]">
            <video
              ref={video}
              preload="none"
              playsInline
              controls={mode === "sound"}
              tabIndex={mode === "sound" ? 0 : -1}
              onClick={mode === "quiet" ? withSound : undefined}
              onPlaying={() => setShowing(true)}
              onPlay={() => {
                held.current = false;
                setPaused(false);
              }}
              onPause={(e) => {
                if (!ours.current && !e.currentTarget.ended && document.visibilityState === "visible") held.current = true;
                ours.current = false;
                setPaused(true);
              }}
              onEnded={ended}
              aria-label={film.name}
              className={cx("size-full outline-none", mode === "quiet" && "cursor-pointer")}
            >
              <source key={film.small} src={film.small} type="video/mp4" media="(max-width: 767px)" />
              <source key={film.src} src={film.src} type="video/mp4" />
              <track key={film.captions} kind="captions" src={film.captions} srcLang="en" label="English" />
            </video>
            {showing && mode === "quiet" ? (
              <div className="pointer-events-none absolute right-2.5 top-2.5 flex gap-1.5 md:right-4 md:top-4">
                <button type="button" onClick={toggle} aria-label={paused ? "Play the video" : "Pause the video"} className={cx(pill, "w-9 justify-center")}>
                  {paused ? <Play size={14} fill="currentColor" aria-hidden /> : <Pause size={14} fill="currentColor" aria-hidden />}
                </button>
                <button type="button" onClick={withSound} className={cx(pill, "px-3.5")}>
                  <VolumeX size={15} aria-hidden /> Turn on sound
                </button>
              </div>
            ) : null}
            {showing ? null : (
              <button type="button" onClick={withSound} aria-label={`Play the video, ${film.clock}, with sound`} className="group absolute inset-0 size-full cursor-pointer outline-none">
                <img src={film.cover} alt="" width={1600} height={900} loading="lazy" decoding="async" className="size-full object-cover" />
                <span aria-hidden className="absolute inset-0 bg-black/40 transition-colors duration-200 group-hover:bg-black/30" />
                <span
                  aria-hidden
                  className="absolute left-1/2 top-1/2 grid size-16 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white text-[#0A0A0A] transition-[scale] duration-200 group-hover:scale-[1.06] group-focus-visible:shadow-focus group-active:scale-[0.97] md:size-[88px]"
                >
                  <Play fill="currentColor" className="ml-1 size-6 md:size-8" />
                </span>
                <span aria-hidden className="absolute bottom-3 right-3 rounded-[8px] bg-black px-2 py-1 text-[12px] font-medium tabular-nums text-white md:bottom-4 md:right-4 md:text-[13px]">
                  {film.clock}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
      <ul aria-label="Choose a video" className="mt-4 grid grid-cols-2 gap-3 md:mt-5 md:grid-cols-4 md:gap-4">
        {FILMS.map((f, i) => (
          <li key={f.src}>
            <button
              type="button"
              onClick={() => pick(i)}
              aria-pressed={i === at}
              className={cx(
                "group flex size-full flex-col rounded-[20px] border p-1.5 text-left outline-none transition-colors focus-visible:shadow-focus",
                i === at ? "border-white/50 bg-white/[0.1]" : "border-white/[0.12] hover:border-white/30 hover:bg-white/[0.05]",
              )}
            >
              <span className="block overflow-hidden rounded-[14px] bg-black">
                <img src={f.thumb} alt="" width={640} height={360} loading="lazy" decoding="async" className="aspect-video w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
              </span>
              <span className="flex flex-wrap items-baseline justify-between gap-x-2 px-1.5 pb-1 pt-2.5 text-[14.5px] font-medium leading-[1.25] tracking-[-0.01em] text-white">
                {f.label}
                <span className="inline-flex items-center gap-1 text-[12px] tabular-nums text-white/70">
                  <Play size={9} fill="currentColor" aria-hidden /> {f.clock}
                </span>
              </span>
              <span className="block px-1.5 pb-1.5 text-[13px] leading-[1.35] text-white/70">{f.name}</span>
            </button>
          </li>
        ))}
      </ul>
      {notes[at]}
    </>
  );
}
