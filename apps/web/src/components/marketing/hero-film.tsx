"use client";

import { cx } from "@crate/ui";
import { Pause, Play, Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { HERO_FILM as film, WATCH } from "@/lib/video";

const pill = "inline-flex h-9 items-center gap-2 rounded-full bg-black/80 text-[13px] font-medium text-white outline-none transition-colors hover:bg-black focus-visible:shadow-focus";

/**
 * The film on the first screen: nineteen seconds of what Crate does. It starts by itself, without sound (the
 * only way a browser allows), and goes round again; a button starts it over with the voice. It stops while it's
 * off screen. The cover is its opening picture and holds the space, so nothing moves when the film arrives.
 * Someone who asked their device for less motion or less data gets the cover and a play button.
 */
export function HeroFilm() {
  const box = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [showing, setShowing] = useState(false);
  const [paused, setPaused] = useState(true);
  const [sound, setSound] = useState(false);
  /** Stopped by the person: it stays stopped. */
  const held = useRef(false);

  useEffect(() => {
    const el = box.current;
    const v = video.current;
    if (!el || !v) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const saving = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
    if (calm || saving) held.current = true;
    // On a first visit the opening screen (FirstVisit) is still over the page: load now, start as it lifts.
    const opening = document.documentElement.hasAttribute("data-intro");
    if (opening && !held.current) v.preload = "auto";
    const io = new IntersectionObserver(
      ([e]) => {
        const seen = e?.intersectionRatio ?? 0;
        if (seen >= 0.12) {
          if (!held.current && v.paused) void v.play().catch(() => undefined);
        } else if (seen < 0.04 && !v.paused && document.fullscreenElement !== v) v.pause();
      },
      { threshold: [0, 0.04, 0.12] },
    );
    const start = setTimeout(() => io.observe(el), opening ? 1900 : 0);
    // "Watch the video" plays the long one further down, so this one goes quiet.
    const hush = () => {
      v.muted = true;
      v.loop = true;
      setSound(false);
    };
    window.addEventListener(WATCH, hush);
    return () => {
      clearTimeout(start);
      io.disconnect();
      window.removeEventListener(WATCH, hush);
    };
  }, []);

  const play = () => {
    const v = video.current;
    if (!v) return;
    held.current = !v.paused;
    if (v.paused) void v.play().catch(() => undefined);
    else v.pause();
  };

  const voice = (on: boolean) => {
    const v = video.current;
    if (!v) return;
    v.muted = !on;
    v.loop = !on;
    setSound(on);
    if (!on) return;
    v.currentTime = 0;
    held.current = false;
    void v.play().catch(() => undefined);
  };

  return (
    <div ref={box} className="site-lens rounded-[30px] border p-2 md:p-3">
      <div className="relative aspect-video overflow-hidden rounded-[22px] bg-[#2447ff] md:rounded-[18px]">
        <img src={film.cover} alt="" width={1600} height={900} decoding="async" className="absolute inset-0 size-full object-cover" />
        <video
          ref={video}
          muted
          loop
          playsInline
          preload="none"
          tabIndex={-1}
          aria-label={film.name}
          onPlay={() => setPaused(false)}
          onPlaying={() => setShowing(true)}
          onPause={() => setPaused(true)}
          // Heard to the end: it carries on without sound.
          onEnded={() => {
            voice(false);
            void video.current?.play().catch(() => undefined);
          }}
          className={cx("absolute inset-0 size-full object-cover", !showing && "opacity-0")}
        >
          <source src={film.small} type="video/mp4" media="(max-width: 767px)" />
          <source src={film.src} type="video/mp4" />
          <track kind="captions" src={film.captions} srcLang="en" label="English" />
        </video>
        {showing ? (
          <div className="absolute bottom-2 right-2 flex gap-1.5 max-md:flex-col md:bottom-4 md:right-4">
            <button type="button" onClick={play} aria-label={paused ? "Play the film" : "Pause the film"} className={cx(pill, "w-9 justify-center")}>
              {paused ? <Play size={14} fill="currentColor" aria-hidden /> : <Pause size={14} fill="currentColor" aria-hidden />}
            </button>
            {/* Only the icon on a phone, one above the other: wider, they would cover the film's own words. */}
            <button type="button" onClick={() => voice(!sound)} className={cx(pill, "justify-center max-md:w-9 md:px-3.5")}>
              {sound ? <Volume2 size={15} aria-hidden /> : <VolumeX size={15} aria-hidden />} <span className="max-md:sr-only">{sound ? "Turn off sound" : "Turn on sound"}</span>
            </button>
          </div>
        ) : (
          <button type="button" onClick={() => voice(true)} aria-label={`Play the film, ${film.clock}, with sound`} className="group absolute inset-0 size-full cursor-pointer outline-none">
            <span
              aria-hidden
              className="absolute bottom-3 right-3 grid size-11 place-items-center rounded-full bg-white text-[#0A0A0A] transition-[scale] duration-200 group-hover:scale-[1.06] group-focus-visible:shadow-focus group-active:scale-[0.97] md:bottom-4 md:right-4 md:size-14"
            >
              <Play fill="currentColor" className="ml-0.5 size-4 md:size-5" />
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
