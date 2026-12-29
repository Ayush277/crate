"use client";

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { playing, stopSound } from "@/lib/saved/now-playing";

export interface PlayerHandle {
  seek: (at: number, play?: boolean) => void;
  toggle: () => void;
}

/**
 * YouTube's own player, on its no-cookie address. Crate talks to it with messages instead of loading
 * YouTube's script, so nothing of YouTube's runs inside Crate.
 */
export function YouTubePlayer({ video, id, title, start, auto = false, onEnd, ref }: { video: string; /** The saved item, or any name for what's playing. */ id: string; title: string; start: number; auto?: boolean; onEnd?: () => void; ref?: Ref<PlayerHandle> }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [src] = useState(() => `https://www.youtube-nocookie.com/embed/${video}?enablejsapi=1&playsinline=1&rel=0&start=${Math.floor(start)}${auto ? "&autoplay=1" : ""}&origin=${encodeURIComponent(typeof location === "undefined" ? "" : location.origin)}`);
  const end = useRef(onEnd);
  useEffect(() => {
    end.current = onEnd;
  });
  const tell = (func: string, ...args: unknown[]) => frame.current?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), "https://www.youtube-nocookie.com");
  useImperativeHandle(ref, () => ({
    seek: (at, play = true) => {
      tell("seekTo", at, true);
      if (play) tell("playVideo");
      playing.set((p) => (p.id === id ? { ...p, at } : p));
    },
    toggle: () => tell(playing.get().on ? "pauseVideo" : "playVideo"),
  }));
  useEffect(() => {
    stopSound();
    playing.set({ id, title, at: start, length: 0, on: false, problem: "" });
    let knocks = 0;
    // The player answers once it's ready, so it's asked a few times.
    const knock = window.setInterval(() => {
      frame.current?.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "https://www.youtube-nocookie.com");
      if (++knocks > 40) window.clearInterval(knock);
    }, 250);
    const hear = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow || e.origin !== "https://www.youtube-nocookie.com" || typeof e.data !== "string") return;
      let m: { event?: string; info?: unknown };
      try {
        m = JSON.parse(e.data) as typeof m;
      } catch {
        return;
      }
      if (m.event === "onError") playing.set((p) => ({ ...p, problem: "This video can't be played here. Its owner may only allow it on YouTube." }));
      if (m.event !== "infoDelivery" && m.event !== "initialDelivery") return;
      window.clearInterval(knock);
      const i = (m.info ?? {}) as { currentTime?: number; duration?: number; playerState?: number };
      playing.set((p) => ({ ...p, ...(typeof i.currentTime === "number" ? { at: i.currentTime } : {}), ...(i.duration ? { length: i.duration } : {}), ...(typeof i.playerState === "number" ? { on: i.playerState === 1 || i.playerState === 3 } : {}) }));
      if (i.playerState === 0) end.current?.();
    };
    window.addEventListener("message", hear);
    return () => {
      window.clearInterval(knock);
      window.removeEventListener("message", hear);
      playing.set((p) => (p.id === id ? { id: "", title: "", at: 0, length: 0, on: false, problem: "" } : p));
    };
    // One player for one video: another video is another player.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <iframe ref={frame} src={src} title={title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" className="aspect-video w-full rounded-xl border-0 bg-black" />;
}
