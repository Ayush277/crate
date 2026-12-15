"use client";

import { splitName, type FileRecord } from "@crate/file-core";
import { Button, cx, useToast } from "@crate/ui";
import { ImagePlus, Smile } from "lucide-react";
import { useState } from "react";
import { BannerPicker, BannerStrip, IconPicker } from "@/components/banner/banner-strip";
import { useLibrary } from "@/components/library/library-context";
import { setBanner, setPageIcon, useBanner, usePageIcon } from "@/lib/banners";

const NOTE = "A gradient or your own picture. Kept on this device; the text file itself doesn't change.";

/** Words, reading time and checkbox progress for a note. */
export function noteStats(text: string) {
  const words = text.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu)?.length ?? 0;
  let done = 0;
  let total = 0;
  for (const line of text.split("\n")) {
    const m = /^\s*(?:[-*]\s+)?\[( |x|X)\]/.exec(line);
    if (!m) continue;
    total++;
    if (m[1] !== " ") done++;
  }
  return { words, chars: text.length, minutes: Math.max(1, Math.round(words / 220)), done, total };
}

/**
 * The top of a text file, as in Notion: an optional banner and icon, then the name as a large title
 * you can rename in place, and a line with words, reading time and checklist progress.
 */
export function NoteHead({ file, text, editable }: { file: FileRecord; text: string; editable: boolean }) {
  const { rename } = useLibrary();
  const toast = useToast();
  const key = `file:${file.id}`;
  const banner = useBanner(key);
  const icon = usePageIcon(key);
  const [picking, setPicking] = useState<"banner" | "icon" | null>(null);
  const { base, ext } = splitName(file.name);
  const [title, setTitle] = useState(base);
  const [seen, setSeen] = useState(base);
  if (seen !== base) {
    setSeen(base);
    setTitle(base);
  }
  const s = noteStats(text);

  const commit = async () => {
    const next = title.trim();
    if (!next || next === base) return setTitle(base);
    const err = await rename({ type: "file", file }, ext ? `${next}.${ext}` : next);
    if (err) {
      toast.show({ message: err, tone: "danger" });
      setTitle(base);
    }
  };

  return (
    <div className="group/head shrink-0 border-b border-line-subtle bg-surface">
      <BannerStrip banner={banner} onChange={(b) => setBanner(key, b)} editable note={NOTE} className="h-28" />
      <div className={cx("mx-auto max-w-[860px] px-6 pb-3", banner && icon ? "-mt-8" : "pt-4")}>
        {icon ? (
          <button type="button" onClick={() => setPicking("icon")} aria-label="Change page icon" className="relative text-[44px] leading-none drop-shadow-sm transition-transform hover:scale-105 motion-reduce:transition-none">
            {icon}
          </button>
        ) : null}
        <div className="flex h-6 items-center gap-1 opacity-0 transition-opacity group-hover/head:opacity-100 focus-within:opacity-100">
          {!icon ? (
            <Button size="xs" variant="ghost" icon={<Smile size={13} aria-hidden />} onClick={() => setPicking("icon")}>
              Add icon
            </Button>
          ) : null}
          {!banner ? (
            <Button size="xs" variant="ghost" icon={<ImagePlus size={13} aria-hidden />} onClick={() => setPicking("banner")}>
              Add banner
            </Button>
          ) : null}
        </div>
        {editable ? (
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => void commit()}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
              if (e.key === "Escape") {
                setTitle(base);
                e.currentTarget.blur();
              }
            }}
            aria-label="File name"
            spellCheck={false}
            className="w-full bg-transparent text-[28px] font-bold leading-tight tracking-[-0.02em] text-ink outline-none placeholder:text-ink-3"
            placeholder="Untitled"
          />
        ) : (
          <h1 className="truncate text-[28px] font-bold leading-tight tracking-[-0.02em] text-ink">{base}</h1>
        )}
        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-3">
          <span>
            {s.words.toLocaleString()} {s.words === 1 ? "word" : "words"} · {s.chars.toLocaleString()} characters · {s.minutes} min read
          </span>
          {s.total ? (
            <span className="inline-flex items-center gap-1.5">
              <span className="relative h-1.5 w-20 overflow-hidden rounded-full bg-sunken">
                <span className="absolute inset-y-0 left-0 rounded-full bg-[color:var(--ok,#1f9d55)] transition-[width]" style={{ width: `${(s.done / s.total) * 100}%` }} />
              </span>
              {s.done}/{s.total} done
            </span>
          ) : null}
        </p>
      </div>
      <BannerPicker open={picking === "banner"} onClose={() => setPicking(null)} onPick={(b) => setBanner(key, b)} note={NOTE} />
      <IconPicker open={picking === "icon"} current={icon} onClose={() => setPicking(null)} onPick={(i) => setPageIcon(key, i)} />
    </div>
  );
}
