"use client";

import { cx } from "@crate/ui";
import { Play } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { VIDEO } from "@/lib/video";

/** Sent by a "Watch the video" button; the player on the same page scrolls into view and starts. */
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

/**
 * What Crate is and how to use it, in 75 seconds. Only the cover loads until someone presses play, so
 * the page opens as fast as it did without a video. The captions are part of the picture.
 */
export function ProductVideo({ className }: { className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);

  const play = useCallback(() => {
    setStarted(true);
    video.current?.focus({ preventScroll: true });
    // A browser that won't start it still shows its own controls.
    void video.current?.play().catch(() => undefined);
  }, []);

  useEffect(() => {
    const watch = () => {
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      box.current?.scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" });
      play();
    };
    window.addEventListener(WATCH, watch);
    return () => window.removeEventListener(WATCH, watch);
  }, [play]);

  /** It ends on black, so the cover comes back. */
  const ended = () => {
    if (document.fullscreenElement === video.current) void document.exitFullscreen().catch(() => undefined);
    setStarted(false);
  };

  return (
    <div ref={box} className={cx("site-lens rounded-[30px] border p-2 md:p-3", className)}>
      <div className="relative aspect-video overflow-hidden rounded-[22px] bg-black md:rounded-[18px]">
        <video
          ref={video}
          src={VIDEO.src}
          poster={started ? VIDEO.cover : undefined}
          preload="none"
          playsInline
          controls={started}
          tabIndex={started ? 0 : -1}
          onEnded={ended}
          aria-label={VIDEO.name}
          className="size-full outline-none"
        />
        {started ? null : (
          <button type="button" onClick={play} aria-label="Play the video, 75 seconds, with sound" className="group absolute inset-0 size-full cursor-pointer outline-none">
            <img src={VIDEO.cover} alt="" width={1600} height={900} loading="lazy" decoding="async" className="size-full object-cover" />
            <span aria-hidden className="absolute inset-0 bg-black/40 transition-colors duration-200 group-hover:bg-black/30" />
            <span
              aria-hidden
              className="absolute left-1/2 top-1/2 grid size-16 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white text-[#0A0A0A] transition-[scale] duration-200 group-hover:scale-[1.06] group-focus-visible:shadow-focus group-active:scale-[0.97] md:size-[88px]"
            >
              <Play fill="currentColor" className="ml-1 size-6 md:size-8" />
            </span>
            <span aria-hidden className="absolute bottom-3 right-3 rounded-[8px] bg-black px-2 py-1 text-[12px] font-medium tabular-nums text-white md:bottom-4 md:right-4 md:text-[13px]">
              1:15
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
