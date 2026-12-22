"use client";

import { splitName, type FileRecord } from "@crate/file-core";
import { Button, cx, Dialog, IconButton, Segmented, TextField, useToast } from "@crate/ui";
import { ArrowDown, ArrowUp, Loader2, RotateCcw, RotateCw, Trash2, Undo2 } from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { useLibrary } from "@/components/library/library-context";
import { useShell } from "@/components/shell/shell-context";
import { fileHref } from "@/lib/places";
import { describePages, everyN, parseRanges, PdfToolError, rebuild, split, type PageEdit, type Turn } from "@/lib/pdf/tools";
import { FormPanel, SmallerPanel } from "./form-panels";
import { LockPanel, StampPanel, TextPanel, UnlockPanel } from "./more-panels";

const ASSETS = "/vendor/pdfjs";
const MAX_PARTS = 100;
export type PdfToolMode = "pages" | "extract" | "split" | "form" | "smaller" | "stamp" | "text" | "lock";
type Mode = PdfToolMode;

const LIMITS = "Crate makes new PDFs; the original isn't changed. Bookmarks aren't kept, and annotations made in Crate stay with the original (export an annotated copy first to include them).";

export const baseName = (file: FileRecord) => splitName(file.name).base;
const message = (e: unknown) => (e instanceof PdfToolError ? e.message : `Something went wrong: ${e instanceof Error ? e.message : "unknown error"}.`);

/** The PDF, read once: its bytes for pdf-lib and a PDF.js document for thumbnails. */
function useSource(file: FileRecord) {
  const { getBytes } = useLibrary();
  const [state, setState] = useState<{ bytes: Uint8Array; doc: PDFDocumentProxy } | { locked: Uint8Array } | { error: string } | null>(null);
  useEffect(() => {
    let cancelled = false;
    let destroy: (() => Promise<void>) | null = null;
    (async () => {
      try {
        const blob = await getBytes(file);
        if (!blob) throw new PdfToolError("This file's bytes are missing from the library.");
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = `${ASSETS}/pdf.worker.min.mjs`;
        // PDF.js takes ownership of the buffer it's given, so it gets a copy.
        const task = pdfjs.getDocument({ data: bytes.slice(), cMapUrl: `${ASSETS}/cmaps/`, standardFontDataUrl: `${ASSETS}/standard_fonts/`, wasmUrl: `${ASSETS}/wasm/`, enableXfa: false });
        destroy = () => task.destroy();
        task.onPassword = () => {
          if (!cancelled) setState({ locked: bytes });
          void task.destroy();
        };
        const doc = await task.promise;
        if (!cancelled) setState({ bytes, doc });
      } catch (e) {
        if (!cancelled) setState((s) => (s && ("error" in s || "locked" in s) ? s : { error: message(e) }));
      }
    })();
    return () => {
      cancelled = true;
      void destroy?.();
    };
  }, [file, getBytes]);
  return state;
}

/** A page drawn small, only once it scrolls into view. */
function Thumb({ doc, index, turn }: { doc: PDFDocumentProxy; index: number; turn: Turn }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && setSeen(true), { rootMargin: "200px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!seen) return;
    let cancelled = false;
    let task: { cancel: () => void; promise: Promise<void> } | null = null;
    (async () => {
      const page = await doc.getPage(index + 1);
      if (cancelled || !canvas.current) return;
      const rotation = (page.rotate + turn) % 360;
      const base = page.getViewport({ scale: 1, rotation });
      const scale = (112 / Math.max(base.width, base.height)) * (window.devicePixelRatio || 1);
      const vp = page.getViewport({ scale, rotation });
      const c = canvas.current;
      c.width = Math.ceil(vp.width);
      c.height = Math.ceil(vp.height);
      task = page.render({ canvas: c, viewport: vp });
      await task.promise.catch(() => undefined);
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [seen, doc, index, turn]);
  return (
    <div ref={box} className="grid size-[120px] place-items-center rounded-sm bg-sunken">
      <canvas ref={canvas} aria-hidden className="max-h-[112px] max-w-[112px] bg-white shadow-1" />
    </div>
  );
}

const turnBy = (t: Turn, by: 90 | -90): Turn => (((t + by + 360) % 360) as Turn);

function PagesPanel({ doc, pages, setPages }: { doc: PDFDocumentProxy; pages: PageEdit[]; setPages: (p: PageEdit[]) => void }) {
  const [dragging, setDragging] = useState<number | null>(null);
  const move = (from: number, to: number) => {
    if (to < 0 || to >= pages.length || from === to) return;
    const next = [...pages];
    const [p] = next.splice(from, 1);
    next.splice(to, 0, p!);
    setPages(next);
  };
  const set = (i: number, p: PageEdit | null) => setPages(p ? pages.map((x, j) => (j === i ? p : x)) : pages.filter((_, j) => j !== i));
  const drop = (e: DragEvent, to: number) => {
    e.preventDefault();
    if (dragging !== null) move(dragging, to);
    setDragging(null);
  };
  return (
    <ol aria-label="Pages of the new PDF" className="grid max-h-[52vh] grid-cols-[repeat(auto-fill,minmax(136px,1fr))] gap-3 overflow-auto p-1">
      {pages.map((p, i) => (
        <li
          key={`${p.from}-${i}`}
          draggable
          onDragStart={() => setDragging(i)}
          onDragEnd={() => setDragging(null)}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => drop(e, i)}
          className={cx("flex flex-col items-center gap-1.5 rounded-md border border-line-subtle p-2", dragging === i && "opacity-40")}
          aria-label={`Page ${i + 1}: page ${p.from + 1} of the original${p.turn ? `, turned ${p.turn}°` : ""}`}
        >
          <Thumb doc={doc} index={p.from} turn={p.turn} />
          <p className="text-xs text-ink-2">
            {i + 1}
            {p.from !== i ? <span className="text-ink-3"> · was {p.from + 1}</span> : null}
          </p>
          <div className="flex flex-wrap justify-center">
            <IconButton label={`Turn page ${i + 1} left`} size="sm" onClick={() => set(i, { ...p, turn: turnBy(p.turn, -90) })}>
              <RotateCcw size={14} aria-hidden />
            </IconButton>
            <IconButton label={`Turn page ${i + 1} right`} size="sm" onClick={() => set(i, { ...p, turn: turnBy(p.turn, 90) })}>
              <RotateCw size={14} aria-hidden />
            </IconButton>
            <IconButton label={`Move page ${i + 1} earlier`} size="sm" disabled={i === 0} onClick={() => move(i, i - 1)}>
              <ArrowUp size={14} aria-hidden />
            </IconButton>
            <IconButton label={`Move page ${i + 1} later`} size="sm" disabled={i === pages.length - 1} onClick={() => move(i, i + 1)}>
              <ArrowDown size={14} aria-hidden />
            </IconButton>
            <IconButton label={`Remove page ${i + 1}`} size="sm" disabled={pages.length === 1} onClick={() => set(i, null)}>
              <Trash2 size={14} aria-hidden />
            </IconButton>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** Rearrange, turn and remove pages, extract some, or split into several PDFs. Always makes new files. */
export default function PdfToolsDialog({ file, mode: startMode = "pages", onClose }: { file: FileRecord; mode?: PdfToolMode; onClose: () => void }) {
  const source = useSource(file);
  const { createFile, snapshot } = useLibrary();
  const { navigate } = useShell();
  const toast = useToast();
  const [mode, setMode] = useState<Mode>(startMode);
  const [pages, setPages] = useState<PageEdit[] | null>(null);
  const [extract, setExtract] = useState("");
  const [splitBy, setSplitBy] = useState<"every" | "ranges">("every");
  const [every, setEvery] = useState("1");
  const [ranges, setRanges] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ready = source && "doc" in source ? source : null;
  const count = ready?.doc.numPages ?? 0;
  const order = useMemo(() => pages ?? Array.from({ length: count }, (_, from) => ({ from, turn: 0 as Turn })), [pages, count]);
  const changed = order.length !== count || order.some((p, i) => p.from !== i || p.turn !== 0);
  const base = baseName(file);
  const folder = file.folderId ? (snapshot.folders.find((f) => f.id === file.folderId)?.name ?? "Library") : "Library";

  const parts = useMemo((): { groups: number[][] } | { error: string } | null => {
    if (!count || mode !== "split") return null;
    if (splitBy === "ranges") return ranges.trim() ? parseRanges(ranges, count) : null;
    const n = Number(every);
    if (!Number.isInteger(n) || n < 1) return { error: "Enter a whole number of pages, 1 or more." };
    if (n >= count) return { error: `This PDF has ${count} page${count === 1 ? "" : "s"}, so that would make just one file.` };
    return { groups: everyN(count, n) };
  }, [count, mode, splitBy, ranges, every]);

  const save = async (outputs: { name: string; bytes: Uint8Array }[]): Promise<void> => {
    const made: FileRecord[] = [];
    for (const o of outputs) made.push(await createFile(o.name, file.folderId, new Blob([o.bytes as BlobPart], { type: "application/pdf" })));
    onClose();
    if (made.length === 1) {
      toast.show({ message: `Saved “${made[0]!.name}” in ${folder}. The original is unchanged.`, action: { label: "Open", onClick: () => navigate(fileHref(made[0]!.id)) } });
    } else {
      toast.show({ message: `Saved ${made.length} new PDFs in ${folder}. The original is unchanged.` });
    }
  };

  const run = async () => {
    if (!ready) return;
    setError(null);
    setBusy(true);
    try {
      if (mode === "pages") {
        await save([{ name: `${base} (edited).pdf`, bytes: await rebuild(ready.bytes, order) }]);
      } else if (mode === "extract") {
        const r = parseRanges(extract, count);
        if ("error" in r) throw new PdfToolError(r.error);
        const chosen = r.groups.flat();
        await save([{ name: `${base} (pages ${describePages(chosen)}).pdf`, bytes: await rebuild(ready.bytes, chosen.map((from) => ({ from, turn: 0 }))) }]);
      } else {
        if (!parts) throw new PdfToolError("Enter where to split.");
        if ("error" in parts) throw new PdfToolError(parts.error);
        if (parts.groups.length > MAX_PARTS) throw new PdfToolError(`That makes ${parts.groups.length} files; Crate makes at most ${MAX_PARTS} at once.`);
        const out = await split(ready.bytes, parts.groups);
        await save(out.map((bytes, i) => ({ name: `${base} (pages ${describePages(parts.groups[i]!)}).pdf`, bytes })));
      }
    } catch (e) {
      setError(message(e));
      setBusy(false);
    }
  };

  // These have their own buttons and explain themselves.
  const own = mode !== "pages" && mode !== "extract" && mode !== "split";
  const hint: Partial<Record<Mode, string>> = { form: "Fill in the PDF's form and save a filled copy. The original isn't changed.", smaller: "Save a smaller copy. The original isn't changed." };
  const action = mode === "pages" ? "Save as new PDF" : mode === "extract" ? "Extract to new PDF" : `Split into ${parts && "groups" in parts ? parts.groups.length : "…"} PDFs`;
  const disabled = !ready || busy || (mode === "pages" && !changed) || (mode === "extract" && !extract.trim()) || (mode === "split" && !(parts && "groups" in parts));

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && !busy && onClose()}
      title="PDF tools"
      description={hint[mode] ?? (own ? "Saves a changed copy. The original isn't changed." : LIMITS)}
      width={760}
      footer={
        own || (source && "locked" in source) ? undefined : (
        <>
          {mode === "pages" && changed ? (
            <Button variant="ghost" className="mr-auto" icon={<Undo2 size={14} aria-hidden />} onClick={() => setPages(null)}>
              Start over
            </Button>
          ) : null}
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => void run()} disabled={disabled} icon={busy ? <Loader2 size={14} aria-hidden className="animate-spin" /> : undefined}>
            {action}
          </Button>
        </>
        )
      }
    >
      {!source ? (
        <p className="flex items-center gap-2 text-ink-2">
          <Loader2 size={14} aria-hidden className="animate-spin" /> Reading the PDF…
        </p>
      ) : "error" in source ? (
        <p role="alert" className="text-danger">
          {source.error}
        </p>
      ) : "locked" in source ? (
        <UnlockPanel bytes={source.locked} name={base} save={save} onClose={onClose} />
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Segmented
              label="Tool"
              value={mode}
              onValueChange={(v) => {
                setMode(v as Mode);
                setError(null);
              }}
              options={[
                { value: "pages", label: "Pages" },
                { value: "extract", label: "Extract" },
                { value: "split", label: "Split" },
                { value: "form", label: "Form" },
                { value: "smaller", label: "Make smaller" },
                { value: "text", label: "Edit text" },
                { value: "stamp", label: "Watermark" },
                { value: "lock", label: "Password" },
              ]}
            />
            <p className="text-xs text-ink-3">
              {count} page{count === 1 ? "" : "s"} · new files go in {folder}
            </p>
          </div>
          {mode === "pages" ? (
            <>
              <p className="text-xs text-ink-2">Drag pages or use the buttons to reorder, turn or remove them.</p>
              <PagesPanel doc={source.doc} pages={order} setPages={setPages} />
            </>
          ) : mode === "form" ? (
            <FormPanel bytes={source.bytes} name={base} save={save} onClose={onClose} />
          ) : mode === "smaller" ? (
            <SmallerPanel bytes={source.bytes} doc={source.doc} name={base} save={save} onClose={onClose} />
          ) : mode === "stamp" ? (
            <StampPanel bytes={source.bytes} name={base} save={save} onClose={onClose} />
          ) : mode === "text" ? (
            <TextPanel bytes={source.bytes} doc={source.doc} name={base} save={save} onClose={onClose} />
          ) : mode === "lock" ? (
            <LockPanel bytes={source.bytes} name={base} save={save} onClose={onClose} />
          ) : mode === "extract" ? (
            <TextField
              label="Pages to copy into a new PDF"
              placeholder="For example 1-3, 5, 8-"
              value={extract}
              autoFocus
              onChange={(e) => {
                setExtract(e.target.value);
                setError(null);
              }}
            />
          ) : (
            <div className="flex flex-col gap-3">
              <Segmented
                label="Split"
                value={splitBy}
                onValueChange={(v) => setSplitBy(v as "every" | "ranges")}
                options={[
                  { value: "every", label: "Every few pages" },
                  { value: "ranges", label: "By page ranges" },
                ]}
              />
              {splitBy === "every" ? (
                <TextField label="Pages in each new PDF" type="number" min={1} inputMode="numeric" value={every} onChange={(e) => setEvery(e.target.value)} />
              ) : (
                <TextField label="One new PDF for each range" placeholder="For example 1-4, 5-9, 10-" value={ranges} onChange={(e) => setRanges(e.target.value)} />
              )}
              {parts ? (
                "error" in parts ? (
                  <p className="text-xs text-danger">{parts.error}</p>
                ) : (
                  <p className="text-xs text-ink-2">
                    Makes {parts.groups.length} PDF{parts.groups.length === 1 ? "" : "s"}: pages {parts.groups.slice(0, 8).map(describePages).join(" · ")}
                    {parts.groups.length > 8 ? ` · and ${parts.groups.length - 8} more` : ""}
                  </p>
                )
              ) : null}
            </div>
          )}
          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}
        </div>
      )}
    </Dialog>
  );
}
