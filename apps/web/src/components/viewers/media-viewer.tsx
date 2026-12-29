"use client";

import { useSpot } from "@/lib/spot";
import { getFormat } from "@crate/file-core";
import { useEffect, useRef, useState } from "react";
import { Meta, Sep, ViewerError, ViewerFrame, ViewerNotice, type ViewerProps } from "./frame";

const AUDIO = new Set(["mp3", "wav", "ogg", "m4a", "weba"]);

function duration(s: number): string {
  if (!Number.isFinite(s)) return "Live or unknown length";
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
}

/** Plays audio and video with the browser's own player. Nothing is decoded by Crate itself. */
export default function MediaViewer({ file, blob }: ViewerProps) {
  const audio = AUDIO.has(file.formatId);
  const mime = blob.type || getFormat(file.formatId).mimes[0] || "";
  const [url, setUrl] = useState<string | null>(null);
  const [meta, setMeta] = useState<{ duration: number; width: number; height: number } | null>(null);
  const [rate, setRate] = useState(1);
  const [failed, setFailed] = useState<string | null>(null);
  const el = useRef<HTMLMediaElement | null>(null);

  useEffect(() => {
    // An object URL is an external resource: create it here and revoke it on cleanup.
    const u = URL.createObjectURL(blob);
    setUrl(u); // eslint-disable-line react-hooks/set-state-in-effect
    return () => URL.revokeObjectURL(u);
  }, [blob]);

  // canPlayType is only a hint ("maybe"), so the element's own error is what decides.
  const support = typeof document !== "undefined" ? document.createElement(audio ? "audio" : "video").canPlayType(mime) : "";
  useSpot(file.id, meta !== null, (s) => {
    if (s.at === undefined || !el.current) return false;
    el.current.currentTime = s.at;
    void el.current.play().catch(() => undefined);
    return true;
  });

  if (failed) {
    return (
      <ViewerError file={file} title={`Your browser can't play this ${audio ? "audio" : "video"}`}>
        {failed} The file is still in your library; download it to play it in another app.
      </ViewerError>
    );
  }

  const onError = () => {
    const code = el.current?.error?.code;
    setFailed(
      code === 4
        ? "It uses a codec or container this browser doesn't support."
        : code === 3
          ? "Its data couldn't be decoded; it may be damaged."
          : "The browser stopped while reading it.",
    );
  };

  const onMeta = () => {
    const m = el.current;
    if (!m) return;
    // A recording straight from a browser has no length in it; going to the far end makes the player work it out.
    if (m.duration === Infinity) {
      m.ontimeupdate = () => {
        m.ontimeupdate = null;
        m.currentTime = 0;
        if (m.duration !== Infinity) onMeta();
      };
      m.currentTime = 1e101;
    }
    setMeta({ duration: m.duration, width: (m as HTMLVideoElement).videoWidth ?? 0, height: (m as HTMLVideoElement).videoHeight ?? 0 });
  };

  return (
    <ViewerFrame
      toolbar={
        meta ? (
          <>
            <Meta>{duration(meta.duration)}</Meta>
            <Sep />
            <label className="flex items-center gap-1 text-xs text-ink-2">
              Speed
              <select
                value={rate}
                onChange={(e) => {
                  const r = Number(e.target.value);
                  setRate(r);
                  if (el.current) el.current.playbackRate = r;
                }}
                className="h-7 rounded-sm border border-line bg-surface px-1 text-xs"
              >
                {[0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map((r) => (
                  <option key={r} value={r}>
                    {r}×
                  </option>
                ))}
              </select>
            </label>
            {!audio && meta.width ? (
              <>
                <Sep />
                <Meta>
                  {meta.width} × {meta.height}
                </Meta>
              </>
            ) : null}
          </>
        ) : (
          <Meta>Loading…</Meta>
        )
      }
    >
      <div className="flex h-full min-h-0 flex-col">
        {support === "" ? <ViewerNotice tone="warn">This browser may not support this format. Crate will try to play it.</ViewerNotice> : null}
        <div className="grid min-h-0 flex-1 place-items-center bg-sunken p-4">
          {url ? (
            audio ? (
              <audio ref={(n) => void (el.current = n)} src={url} controls preload="metadata" onLoadedMetadata={onMeta} onError={onError} aria-label={`Play ${file.name}`} className="w-full max-w-xl" />
            ) : (
              // No captions: Crate can't attach a track file to a video yet.
              <video ref={(n) => void (el.current = n)} src={url} controls preload="metadata" playsInline onLoadedMetadata={onMeta} onError={onError} aria-label={`Play ${file.name}`} className="max-h-full max-w-full bg-black" />
            )
          ) : null}
        </div>
      </div>
    </ViewerFrame>
  );
}
