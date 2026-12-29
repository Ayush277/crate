"use client";

import { IconButton } from "@crate/ui";
import { Pause, Play, X } from "lucide-react";
import { useShell } from "@/components/shell/shell-context";
import { hrefParam } from "@/lib/places";
import { clock } from "@/lib/saved/model";
import { playing, soundIs, stopSound, toggleSound } from "@/lib/saved/now-playing";

/** The podcast playing, while the person is somewhere else in Crate. */
export function SoundBar() {
  const p = playing.use();
  const { href, navigate } = useShell();
  if (!p.id || !soundIs(p.id) || hrefParam(href, "id") === p.id) return null;
  return (
    <div role="region" aria-label="Playing now" className="crate-float fixed bottom-4 right-4 z-30 flex max-w-[320px] items-center gap-1 rounded-xl py-1.5 pl-1.5 pr-1.5 shadow-2 max-md:bottom-20">
      <IconButton label={p.on ? "Pause" : "Play"} onClick={toggleSound}>
        {p.on ? <Pause size={15} aria-hidden /> : <Play size={15} aria-hidden />}
      </IconButton>
      <button type="button" onClick={() => navigate(`/app/saved/?id=${p.id}`)} className="min-w-0 flex-1 rounded-sm px-1 text-left outline-none focus-visible:shadow-focus">
        <span className="block truncate text-sm font-medium text-ink">{p.title}</span>
        <span className="block text-xs tabular-nums text-ink-2">{clock(p.at)}</span>
      </button>
      <IconButton label="Stop and close" size="sm" onClick={stopSound}>
        <X size={14} aria-hidden />
      </IconButton>
    </div>
  );
}
