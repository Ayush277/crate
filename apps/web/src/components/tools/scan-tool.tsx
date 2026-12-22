"use client";

import { Button, cx, Dialog, IconButton, Segmented, useToast } from "@crate/ui";
import { ArrowLeft, ArrowRight, Crop, RotateCw, X } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { describeError } from "@/lib/library/import";
import { localDay } from "@/lib/tools/money";
import { drawAt, openPicture, toBlob, type Picture } from "@/lib/tools/picture";
import { pageIn, scanPdf, straighten, WHOLE, type Quad, type ScanLook } from "@/lib/tools/scan";
import { Field, panel, PickPicture, SaveResult, useBlobUrl } from "./common";

interface Page {
  id: string;
  src: Picture;
  quad: Quad;
  found: boolean;
  turns: number;
  out: { jpeg: Blob; width: number; height: number };
}
const LOOKS = [
  { value: "clean", label: "Clean colour" },
  { value: "bw", label: "Black & white" },
  { value: "photo", label: "As photographed" },
] as const;

async function render(src: Picture, quad: Quad, look: ScanLook, turns: number) {
  const c = straighten(src, quad, look, turns);
  return { jpeg: await toBlob(c, "image/jpeg", look === "photo" ? 0.85 : 0.8), width: c.width, height: c.height };
}
/** Lets the screen update between pages. */
const breathe = () => new Promise((r) => setTimeout(r, 0));

/** Photos of paper become straight, clean pages in one PDF. */
export default function ScanTool() {
  const toast = useToast();
  const [pages, setPages] = useState<Page[]>([]);
  const [look, setLook] = useState<ScanLook>("clean");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState(() => `Scan ${localDay()}`);
  const [pdf, setPdf] = useState<{ of: Page[]; name: string; blob: Blob } | null>(null);
  const lookNow = useRef(look);

  const add = async (files: { name: string; blob: Blob }[]) => {
    setBusy(true);
    for (const f of files) {
      try {
        await breathe();
        const opened = await openPicture(f.blob);
        // Full-size phone photos would fill the memory after a few pages.
        const k = Math.min(1, 2600 / Math.max(opened.width, opened.height));
        const src = drawAt(opened, opened.width * k, opened.height * k);
        if ("close" in opened) opened.close();
        const quad = pageIn(src);
        const page: Page = { id: crypto.randomUUID(), src, quad: quad ?? WHOLE, found: !!quad, turns: 0, out: await render(src, quad ?? WHOLE, lookNow.current, 0) };
        setPages((p) => [...p, page]);
      } catch (e) {
        toast.show({ message: `“${f.name}”: ${describeError(e)}`, tone: "danger" });
      }
    }
    setBusy(false);
  };
  const redo = async (id: string, change: Partial<Pick<Page, "quad" | "turns">>) => {
    const p = pages.find((x) => x.id === id);
    if (!p) return;
    const next = { ...p, ...change, found: change.quad ? true : p.found };
    next.out = await render(next.src, next.quad, look, next.turns);
    setPages((l) => l.map((x) => (x.id === id ? next : x)));
  };
  const restyle = async (value: ScanLook) => {
    setLook(value);
    lookNow.current = value;
    setBusy(true);
    const next: Page[] = [];
    for (const p of pages) {
      await breathe();
      next.push({ ...p, out: await render(p.src, p.quad, value, p.turns) });
    }
    setPages((l) => l.map((x) => next.find((n) => n.id === x.id) ?? x));
    setBusy(false);
  };
  const move = (i: number, by: number) =>
    setPages((l) => {
      const n = [...l];
      const [p] = n.splice(i, 1);
      n.splice(i + by, 0, p!);
      return n;
    });

  const title = name.trim() || "Scan";
  useEffect(() => {
    if (!pages.length || busy) return;
    let gone = false;
    const timer = setTimeout(() => {
      scanPdf(pages.map((p) => p.out), title).then(
        (blob) => !gone && setPdf({ of: pages, name: title, blob }),
        (e) => !gone && toast.show({ message: `The PDF couldn't be made. ${describeError(e)}`, tone: "danger" }),
      );
    }, 300);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [pages, title, busy, toast]);

  const edited = pages.find((p) => p.id === editing);
  return (
    <div className="flex flex-col gap-4">
      <PickPicture many busy={busy} onPick={(f) => void add(f)} label={pages.length ? "Add pages" : "Choose photos"} />
      {pages.length ? (
        <>
          <Segmented label="Look" className="self-start" value={look} onValueChange={(v) => void restyle(v)} options={LOOKS} />
          <ol aria-label="Pages" className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-3">
            {pages.map((p, i) => (
              <li key={p.id} className={cx(panel, "flex flex-col gap-2 p-2")}>
                <Thumb page={p} index={i} />
                {p.found ? null : <p className="text-2xs text-ink-3">No page edges found, so the whole photo is used. Set the corners if needed.</p>}
                <div className="flex items-center justify-center">
                  <IconButton label={`Move page ${i + 1} earlier`} size="sm" disabled={i === 0} onClick={() => move(i, -1)}>
                    <ArrowLeft size={14} aria-hidden />
                  </IconButton>
                  <IconButton label={`Set the corners of page ${i + 1}`} size="sm" disabled={busy} onClick={() => setEditing(p.id)}>
                    <Crop size={14} aria-hidden />
                  </IconButton>
                  <IconButton label={`Turn page ${i + 1}`} size="sm" disabled={busy} onClick={() => void redo(p.id, { turns: (p.turns + 1) % 4 })}>
                    <RotateCw size={14} aria-hidden />
                  </IconButton>
                  <IconButton label={`Remove page ${i + 1}`} size="sm" onClick={() => setPages(pages.filter((x) => x.id !== p.id))}>
                    <X size={14} aria-hidden />
                  </IconButton>
                  <IconButton label={`Move page ${i + 1} later`} size="sm" disabled={i === pages.length - 1} onClick={() => move(i, 1)}>
                    <ArrowRight size={14} aria-hidden />
                  </IconButton>
                </div>
              </li>
            ))}
          </ol>
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Name" className="w-full max-w-[280px]" value={name} onChange={(e) => setName(e.target.value)} />
            {pdf && pdf.of === pages && pdf.name === title && !busy ? <SaveResult name={`${title}.pdf`} blob={pdf.blob} /> : <p className="pb-1.5 text-sm text-ink-2">Making the PDF…</p>}
          </div>
        </>
      ) : (
        <p className="max-w-[60ch] text-sm text-ink-3">Lay the paper on something darker and keep all four corners in the photo. Nothing is uploaded. Once the PDF is in your library, its printed English text can be searched.</p>
      )}
      {edited ? (
        <Corners
          page={edited}
          onClose={() => setEditing(null)}
          onDone={(quad) => {
            setEditing(null);
            void redo(edited.id, { quad });
          }}
        />
      ) : null}
    </div>
  );
}

function Thumb({ page, index }: { page: Page; index: number }) {
  const url = useBlobUrl(page.out.jpeg);
  return <div className="grid aspect-[3/4] place-items-center overflow-hidden rounded-sm bg-sunken">{url ? <img src={url} alt={`Page ${index + 1}`} className="max-h-full max-w-full object-contain" /> : null}</div>;
}

const CORNERS = ["Top left", "Top right", "Bottom right", "Bottom left"];

/** The photo with four corners to drag onto the paper's corners. Arrow keys move the focused one. */
function Corners({ page, onDone, onClose }: { page: Page; onDone: (q: Quad) => void; onClose: () => void }) {
  const [quad, setQuad] = useState(page.quad);
  const canvas = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const attach = (el: HTMLCanvasElement | null) => {
    canvas.current = el;
    if (!el || el.width > 300) return;
    const k = Math.min(1, 1000 / Math.max(page.src.width, page.src.height));
    const c = drawAt(page.src, page.src.width * k, page.src.height * k);
    el.width = c.width;
    el.height = c.height;
    el.getContext("2d")!.drawImage(c, 0, 0);
  };
  const set = (i: number, x: number, y: number) => setQuad((q) => q.map((p, j) => (j === i ? { x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) } : p)) as Quad);
  const drag = (e: PointerEvent, i: number) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const r = box.current!.getBoundingClientRect();
    set(i, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
  };
  const key = (e: KeyboardEvent, i: number) => {
    const by = e.shiftKey ? 0.02 : 0.004;
    const d = { ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, -by], ArrowDown: [0, by] }[e.key];
    if (!d) return;
    e.preventDefault();
    set(i, quad[i]!.x + d[0]!, quad[i]!.y + d[1]!);
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Set the corners"
      description="Drag each dot onto a corner of the paper."
      width={720}
      tall
      footer={
        <>
          <Button variant="ghost" className="mr-auto" onClick={() => setQuad(WHOLE)}>
            Whole photo
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => onDone(quad)}>
            Done
          </Button>
        </>
      }
    >
      <div className="grid place-items-center p-3">
        <div ref={box} className="relative w-fit touch-none select-none">
          <canvas ref={attach} className="block max-h-[56dvh] max-w-full" />
          <svg aria-hidden viewBox="0 0 1 1" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full">
            <polygon points={quad.map((p) => `${p.x},${p.y}`).join(" ")} fill="var(--accent)" fillOpacity={0.15} stroke="var(--accent)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
          </svg>
          {quad.map((p, i) => (
            <button
              key={i}
              type="button"
              aria-label={`${CORNERS[i]} corner. Use the arrow keys to move it.`}
              className="absolute grid size-9 -translate-x-1/2 -translate-y-1/2 cursor-grab touch-none place-items-center rounded-full outline-none focus-visible:shadow-focus"
              style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}
              onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
              onPointerMove={(e) => drag(e, i)}
              onKeyDown={(e) => key(e, i)}
            >
              <span className="size-4 rounded-full border-2 border-white bg-accent shadow-2" />
            </button>
          ))}
        </div>
      </div>
    </Dialog>
  );
}
