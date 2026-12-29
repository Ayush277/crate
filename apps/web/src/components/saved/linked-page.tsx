"use client";

import type { FileRecord } from "@crate/file-core";
import { Button, IconButton, NameText } from "@crate/ui";
import { ExternalLink, Link2, Play, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { SpotLight } from "@/components/library/spot-light";
import { useShell } from "@/components/shell/shell-context";
import { FileViewer } from "@/components/viewers/viewer";
import { fileHref } from "@/lib/places";
import { clock, type Mark } from "@/lib/saved/model";
import { playing } from "@/lib/saved/now-playing";
import { askSpot } from "@/lib/spot";

/** The page showing now, in a viewer that lays its pages out one under another. 1 for everything else. */
function pageShowing(root: HTMLElement | null): number {
  const pages = [...(root?.querySelectorAll<HTMLElement>("[data-page]") ?? [])].filter((p) => Number(p.dataset.page) > 0);
  const box = root?.getBoundingClientRect();
  if (!pages.length || !box) return 1;
  const line = box.top + box.height * 0.4;
  return Number((pages.findLast((p) => p.getBoundingClientRect().top <= line) ?? pages[0]!).dataset.page);
}

/** A file beside the video, open at the page that belongs to this moment. */
export function LinkedPage({ file, page, marks, onLink, onPlay, onClose }: { file: FileRecord; /** Where to open, with a count so the same page can be asked for again. */ page: { n: number; ask: number }; marks: readonly Mark[]; onLink: (page: number) => void; onPlay: (at: number) => void; onClose: () => void }) {
  const { navigate } = useShell();
  const root = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState(page.n);
  const at = Math.floor(playing.use().at);
  useEffect(() => {
    askSpot(file.id, { page: page.n });
  }, [file.id, page]);
  useEffect(() => {
    const t = window.setInterval(() => setNow(pageShowing(root.current)), 500);
    return () => window.clearInterval(t);
  }, [file.id]);
  const paged = file.formatId === "pdf";
  const here = marks.filter((m) => m.fileId === file.id && (!paged || m.page === now));
  return (
    <section aria-label={`Linked file: ${file.name}`} data-linked className="crate-solid flex h-[min(calc(100dvh-140px),900px)] min-w-0 flex-col overflow-hidden rounded-xl bg-surface shadow-1 max-lg:h-[70dvh]">
      <header className="flex items-center gap-1.5 border-b border-line-subtle px-3 py-2">
        <NameText name={file.name} className="min-w-0 text-sm font-medium text-ink" />
        {paged ? <span className="shrink-0 rounded-xs bg-accent/10 px-1.5 text-xs text-accent">Page {now}</span> : null}
        <span className="ml-auto" />
        <IconButton label="Open the file" size="sm" onClick={() => navigate(fileHref(file.id))}>
          <ExternalLink size={14} aria-hidden />
        </IconButton>
        <IconButton label="Close the file" size="sm" onClick={onClose}>
          <X size={14} aria-hidden />
        </IconButton>
      </header>
      <div className="flex min-h-10 flex-wrap items-center gap-1.5 border-b border-line-subtle px-3 py-1.5">
        <Button size="sm" icon={<Link2 size={13} aria-hidden />} onClick={() => onLink(now)}>
          Link {paged ? `page ${now}` : "it"} to {clock(at)}
        </Button>
        {here.map((m) => (
          <Button key={m.id} size="sm" variant="ghost" icon={<Play size={12} aria-hidden />} onClick={() => onPlay(m.at)} title={m.text}>
            Play from {clock(m.at)}
          </Button>
        ))}
      </div>
      <div ref={root} className="crate-viewer flex min-h-0 flex-1 flex-col overflow-hidden" data-glance>
        <SpotLight file={file} within="[data-linked] .crate-viewer" />
        <FileViewer key={file.id} file={file} editing={false} live={false} />
      </div>
    </section>
  );
}
