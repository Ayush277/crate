"use client";

import type { JSONContent } from "@tiptap/core";
import { Button, cx, Dialog, IconButton, useToast } from "@crate/ui";
import { ChevronLeft, ChevronRight, FileDown, Maximize, Play, X } from "lucide-react";
import { uniqueName, type FileRecord } from "@crate/file-core";
import { useRouter } from "next/navigation";
import { useLibrary } from "@/components/library/library-context";
import { takenNames } from "@/lib/library/ops";
import { fileHref } from "@/lib/places";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { docHtml } from "@/lib/docs/markdown";
import { slideTitle, splitSlides } from "@/lib/docs/slides";

/**
 * Present a document as slides. The document isn't changed: slides are made from it each time
 * (dividers start a new slide, or else top-level headings do), and closing returns to it.
 */
export function PresentDocument({ doc, file, title, onClose }: { doc: JSONContent; file: FileRecord; title: string; onClose: () => void }) {
  const { slides, by } = useMemo(() => splitSlides(doc), [doc]);
  const html = useMemo(() => slides.map((s) => docHtml(s)), [slides]);
  const [presenting, setPresenting] = useState<number | null>(null);
  const { createFile, snapshot } = useLibrary();
  const toast = useToast();
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const savePptx = async () => {
    setSaving(true);
    try {
      const { docToPptx } = await import("@/lib/docs/to-pptx");
      const r = await docToPptx(doc, title);
      const name = uniqueName(`${title}.pptx`, takenNames(snapshot, file.folderId));
      const created = await createFile(name, file.folderId, r.blob);
      toast.show({
        message: `Made “${name}” with ${r.slides} ${r.slides === 1 ? "slide" : "slides"}. Your document is unchanged.${r.skipped.length ? ` Not included: ${r.skipped.join("; ")}.` : ""}`,
        action: { label: "Open", onClick: () => router.push(fileHref(created.id)) },
        duration: 10_000,
      });
    } catch (e) {
      toast.show({ message: `Couldn't make the PowerPoint file. ${e instanceof Error ? e.message : ""}`, tone: "danger" });
    } finally {
      setSaving(false);
    }
  };

  if (presenting !== null) return <Presenter html={html} start={presenting} title={title} onClose={() => setPresenting(null)} />;

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`Present “${title}”`}
      description={
        by === "dividers"
          ? `${slides.length} slides, split at each divider (---). Your document isn't changed.`
          : by === "headings"
            ? `${slides.length} slides, one per heading. Add dividers (---) to choose the breaks yourself. Your document isn't changed.`
            : "One slide. Add dividers (---) or headings to split it into more. Your document isn't changed."
      }
      width={760}
      footer={
        <>
          <Button variant="ghost" className="mr-auto" onClick={onClose}>
            Back to the document
          </Button>
          <Button disabled={saving} icon={<FileDown size={14} aria-hidden />} onClick={() => void savePptx()}>
            {saving ? "Saving…" : "Save as PowerPoint"}
          </Button>
          <Button variant="primary" icon={<Play size={14} aria-hidden />} onClick={() => setPresenting(0)}>
            Start presenting
          </Button>
        </>
      }
    >
      <ol className="grid max-h-[55vh] grid-cols-2 gap-3 overflow-auto p-1 sm:grid-cols-3">
        {slides.map((s, i) => (
          <li key={i}>
            <button type="button" onClick={() => setPresenting(i)} className="group w-full rounded-md text-left outline-none focus-visible:shadow-focus" aria-label={`Present from slide ${i + 1}: ${slideTitle(s)}`}>
              <div className="relative aspect-video overflow-hidden rounded-md border border-line-subtle bg-[#FFFFFF] shadow-0 transition-shadow group-hover:shadow-2">
                <div aria-hidden className="crate-md crate-slide pointer-events-none absolute left-0 top-0 origin-top-left p-12 text-[#18171A]" style={{ width: 1280, height: 720, transform: "scale(0.17)" }} dangerouslySetInnerHTML={{ __html: html[i]! }} />
              </div>
              <span className="mt-1 flex gap-1.5 text-xs">
                <span className="text-ink-3">{i + 1}</span>
                <span className="truncate text-ink">{slideTitle(s)}</span>
              </span>
            </button>
          </li>
        ))}
      </ol>
    </Dialog>
  );
}

function Presenter({ html, start, title, onClose }: { html: string[]; start: number; title: string; onClose: () => void }) {
  const [i, setI] = useState(start);
  const [scale, setScale] = useState(1);
  const root = useRef<HTMLDivElement>(null);
  const go = useCallback((d: number) => setI((x) => Math.max(0, Math.min(html.length - 1, x + d))), [html.length]);

  useEffect(() => {
    const fit = () => setScale(Math.min(window.innerWidth / 1280, (window.innerHeight - 48) / 720));
    fit();
    window.addEventListener("resize", fit);
    root.current?.focus();
    return () => window.removeEventListener("resize", fit);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (["ArrowRight", "ArrowDown", "PageDown", " ", "Enter"].includes(e.key)) go(1);
      else if (["ArrowLeft", "ArrowUp", "PageUp", "Backspace"].includes(e.key)) go(-1);
      else if (e.key === "Home") setI(0);
      else if (e.key === "End") setI(html.length - 1);
      else if (e.key === "Escape" && !document.fullscreenElement) onClose();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, html.length, onClose]);

  const fullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void root.current?.requestFullscreen?.().catch(() => undefined);
  };

  // Swipe left or right on touch screens.
  const touch = useRef<number | null>(null);

  return (
    <div
      ref={root}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={`Presenting ${title}, slide ${i + 1} of ${html.length}`}
      className="fixed inset-0 z-[var(--z-dialog)] flex flex-col bg-[#0E0E10] outline-none"
      onTouchStart={(e) => (touch.current = e.touches[0]?.clientX ?? null)}
      onTouchEnd={(e) => {
        const x = e.changedTouches[0]?.clientX;
        if (touch.current !== null && x !== undefined && Math.abs(x - touch.current) > 50) go(x < touch.current ? 1 : -1);
        touch.current = null;
      }}
    >
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden" onClick={(e) => go(e.clientX > window.innerWidth / 3 ? 1 : -1)}>
        <div style={{ width: 1280 * scale, height: 720 * scale }} className="relative overflow-hidden bg-[#FFFFFF] shadow-3">
          <div key={i} className="crate-md crate-slide absolute left-0 top-0 origin-top-left overflow-hidden p-16 text-[#18171A] animate-[crate-fade_var(--motion-base)_var(--ease-out)]" style={{ width: 1280, height: 720, transform: `scale(${scale})` }} dangerouslySetInnerHTML={{ __html: html[i]! }} />
        </div>
      </div>
      <div className="flex h-12 shrink-0 items-center gap-2 px-3 text-sm text-[#C9C7C2]">
        <IconButton label="Previous slide" size="sm" disabled={i === 0} onClick={() => go(-1)} className="text-[#C9C7C2] hover:bg-white/10 hover:text-white">
          <ChevronLeft size={16} aria-hidden />
        </IconButton>
        <span aria-live="polite" className="tabular-nums">
          {i + 1} / {html.length}
        </span>
        <IconButton label="Next slide" size="sm" disabled={i === html.length - 1} onClick={() => go(1)} className="text-[#C9C7C2] hover:bg-white/10 hover:text-white">
          <ChevronRight size={16} aria-hidden />
        </IconButton>
        <div className="mx-2 h-1 flex-1 overflow-hidden rounded-full bg-white/10" aria-hidden>
          <div className={cx("h-full bg-white/60 transition-[width] duration-300")} style={{ width: `${((i + 1) / html.length) * 100}%` }} />
        </div>
        <IconButton label="Full screen" size="sm" onClick={fullscreen} className="text-[#C9C7C2] hover:bg-white/10 hover:text-white">
          <Maximize size={15} aria-hidden />
        </IconButton>
        <Button size="sm" variant="ghost" icon={<X size={14} aria-hidden />} onClick={onClose} className="text-[#C9C7C2] hover:bg-white/10 hover:text-white">
          Exit
        </Button>
      </div>
    </div>
  );
}
