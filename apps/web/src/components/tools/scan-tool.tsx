"use client";

import { Button, cx, Dialog, IconButton, Segmented, useToast } from "@crate/ui";
import { ArrowLeft, ArrowRight, Crop, ImagePlus, RotateCw, SlidersHorizontal, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { useLibrary } from "@/components/library/library-context";
import { describeError } from "@/lib/library/import";
import { localDay } from "@/lib/tools/money";
import { drawAt, openPicture, toBlob, type Picture } from "@/lib/tools/picture";
import { develop, flatten, pageIn, scanPdf, WHOLE, type Quad, type ScanLook } from "@/lib/tools/scan";
import { onScannerMail, takeForScanner } from "@/lib/tools/scan-inbox";
import { Field, panel, PickPicture, SaveResult, useBlobUrl } from "./common";

interface Page {
  id: string;
  /** The photo, kept packed: open ones would fill a phone's memory after a few pages. */
  photo: Blob;
  quad: Quad;
  found: boolean;
  turns: number;
  look: ScanLook;
  light: number;
  out: { jpeg: Blob; width: number; height: number };
}
type Style = Pick<Page, "quad" | "turns" | "look" | "light">;
const LOOKS = [
  { value: "clean", label: "Colour" },
  { value: "grey", label: "Grey" },
  { value: "bw", label: "Black & white" },
  { value: "photo", label: "Original" },
] as const;

/** Lets the screen update between pages. */
const breathe = () => new Promise((r) => setTimeout(r, 0));

async function withPhoto<T>(photo: Blob, run: (src: Picture) => T | Promise<T>): Promise<T> {
  const src = await openPicture(photo);
  try {
    return await run(src);
  } finally {
    if ("close" in src) src.close();
  }
}
const render = (photo: Blob, s: Style) =>
  withPhoto(photo, async (src) => {
    const c = develop(flatten(src, s.quad), s.look, s.light, s.turns);
    return { jpeg: await toBlob(c, "image/jpeg", s.look === "photo" ? 0.85 : 0.8), width: c.width, height: c.height };
  });

/** The scan in progress, so going to another tab and back doesn't lose it. Gone when Crate is closed. */
let draft: { pages: Page[]; name: string } = { pages: [], name: "" };
const newName = () => `Scan ${localDay()}`;

/** Photos of paper become straight, clean pages in one PDF. */
export default function ScanTool() {
  const toast = useToast();
  const { getBytes, status } = useLibrary();
  const [pages, setPages] = useState<Page[]>(draft.pages);
  const [name, setName] = useState(() => draft.name || newName());
  const [busy, setBusy] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const [dropping, setDropping] = useState(false);
  const [pdf, setPdf] = useState<{ of: Page[]; name: string; blob: Blob } | null>(null);
  const look = pages.length && pages.every((p) => p.look === pages[0]!.look) ? pages[0]!.look : null;
  const nextLook = useRef<ScanLook>("clean");
  useEffect(() => {
    draft = { pages, name };
    if (look) nextLook.current = look;
  }, [pages, name, look]);

  const add = useCallback(
    async (files: { name: string; blob: Blob }[]) => {
      setBusy((n) => n + files.length);
      for (const f of files) {
        try {
          await breathe();
          const page = await withPhoto(f.blob, async (opened) => {
            const k = Math.min(1, 2600 / Math.max(opened.width, opened.height));
            const src = drawAt(opened, opened.width * k, opened.height * k);
            const quad = pageIn(src);
            const style: Style = { quad: quad ?? WHOLE, turns: 0, look: nextLook.current, light: 0 };
            const photo = await toBlob(src, "image/jpeg", 0.92);
            return { id: crypto.randomUUID(), photo, found: !!quad, ...style, out: await render(photo, style) };
          });
          setPages((p) => [...p, page]);
        } catch (e) {
          toast.show({ message: `“${f.name}”: ${describeError(e)}`, tone: "danger" });
        }
        setBusy((n) => n - 1);
      }
    },
    [toast],
  );

  // Photos sent here with “Scan to PDF” in the library.
  const ready = status.state === "ready";
  useEffect(() => {
    if (!ready) return;
    const collect = async () => {
      const files = takeForScanner();
      if (!files.length) return;
      const got = await Promise.all(files.map(async (f) => ({ name: f.name, blob: await getBytes(f).catch(() => null) })));
      const found = got.flatMap((x) => (x.blob ? [{ name: x.name, blob: x.blob }] : []));
      if (found.length < got.length) toast.show({ message: "A picture's contents are missing.", tone: "danger" });
      if (found.length) void add(found);
    };
    void collect();
    return onScannerMail(() => void collect());
  }, [ready, getBytes, add, toast]);

  // Photos dropped anywhere on this page become scan pages instead of going into the library.
  useEffect(() => {
    const photos = (e: DragEvent) => !!e.dataTransfer?.types.includes("Files");
    const over = (e: DragEvent) => {
      if (!photos(e)) return;
      e.preventDefault();
      e.stopPropagation();
      setDropping(true);
    };
    const leave = (e: DragEvent) => {
      if (!photos(e)) return;
      e.stopPropagation();
      if (!e.relatedTarget) setDropping(false);
    };
    const drop = (e: DragEvent) => {
      if (!photos(e)) return;
      e.preventDefault();
      e.stopPropagation();
      setDropping(false);
      const files = [...(e.dataTransfer?.files ?? [])];
      const good = files.filter((f) => f.type.startsWith("image/") || /\.(heic|heif)$/i.test(f.name));
      if (good.length < files.length) toast.show({ message: "Only photos can be scanned. Other files were left out." });
      if (good.length) void add(good.map((f) => ({ name: f.name, blob: f })));
    };
    const all = [["dragenter", over], ["dragover", over], ["dragleave", leave], ["drop", drop]] as const;
    for (const [n, f] of all) window.addEventListener(n, f, true);
    return () => {
      for (const [n, f] of all) window.removeEventListener(n, f, true);
    };
  }, [add, toast]);

  const change = async (ids: string[], to: Partial<Style>) => {
    setBusy((n) => n + ids.length);
    for (const id of ids) {
      const p = pages.find((x) => x.id === id);
      try {
        await breathe();
        if (!p) continue;
        const next = { ...p, ...to, found: to.quad ? true : p.found };
        next.out = await render(next.photo, next);
        setPages((l) => l.map((x) => (x.id === id ? next : x)));
      } catch (e) {
        toast.show({ message: describeError(e), tone: "danger" });
      } finally {
        setBusy((n) => n - 1);
      }
    }
  };
  const move = (i: number, by: number) =>
    setPages((l) => {
      const n = [...l];
      const [p] = n.splice(i, 1);
      n.splice(i + by, 0, p!);
      return n;
    });

  const title = name.trim() || "Scan";
  const working = busy > 0;
  useEffect(() => {
    if (!pages.length || working) return;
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
  }, [pages, title, working, toast]);

  const at = pages.findIndex((p) => p.id === open);
  return (
    <div className="flex flex-col gap-4">
      {pages.length ? (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <PickPicture many busy={working} main={false} onPick={(f) => void add(f)} label="Add pages" />
            <Button variant="ghost" disabled={working} className="ml-auto" onClick={() => (setPages([]), setPdf(null), setName(newName()))}>
              Start again
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-ink-2">All pages</span>
            <div className={cx("max-w-full overflow-x-auto", working && "pointer-events-none opacity-60")}>
              <Segmented label="Look of all pages" value={look ?? "clean"} onValueChange={(v) => void change(pages.map((p) => p.id), { look: v })} options={LOOKS} />
            </div>
            {look ? null : <span className="text-xs text-ink-3">Pages have different looks</span>}
            {working ? <span role="status" className="text-xs text-ink-2">Working on {busy} {busy === 1 ? "page" : "pages"}…</span> : null}
          </div>
          <ol aria-label="Pages" className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-3">
            {pages.map((p, i) => (
              <li key={p.id} className={cx(panel, "flex flex-col gap-2 p-2")}>
                <button type="button" aria-label={`Edit page ${i + 1}`} disabled={working} onClick={() => setOpen(p.id)} className="group relative rounded-sm outline-none focus-visible:shadow-focus">
                  <Thumb page={p} index={i} />
                  <span className="absolute bottom-1.5 right-1.5 flex items-center gap-1 rounded-sm bg-raised px-2 py-1 text-xs font-medium text-ink shadow-1">
                    <SlidersHorizontal size={12} aria-hidden /> Edit
                  </span>
                </button>
                {p.found ? null : <p className="text-2xs text-ink-3">No page edges found, so the whole photo is used. Set the corners if needed.</p>}
                <div className="flex items-center justify-between">
                  <IconButton label={`Move page ${i + 1} earlier`} size="sm" disabled={i === 0} onClick={() => move(i, -1)}>
                    <ArrowLeft size={14} aria-hidden />
                  </IconButton>
                  <span className="text-xs tabular-nums text-ink-3">{i + 1}</span>
                  <IconButton label={`Remove page ${i + 1}`} size="sm" disabled={working} onClick={() => setPages(pages.filter((x) => x.id !== p.id))}>
                    <X size={14} aria-hidden />
                  </IconButton>
                  <IconButton label={`Move page ${i + 1} later`} size="sm" disabled={i === pages.length - 1} onClick={() => move(i, 1)}>
                    <ArrowRight size={14} aria-hidden />
                  </IconButton>
                </div>
              </li>
            ))}
          </ol>
          <div className="flex flex-wrap items-end gap-3 border-t border-line-subtle pt-4">
            <Field label="Name" className="w-full max-w-[280px]" value={name} onChange={(e) => setName(e.target.value)} />
            {pdf && pdf.of === pages && pdf.name === title && !working ? <SaveResult name={`${title}.pdf`} blob={pdf.blob} label="Save as PDF" /> : <p className="pb-1.5 text-sm text-ink-2">Making the PDF…</p>}
          </div>
        </>
      ) : (
        <div className={cx("flex flex-col items-center gap-4 rounded-lg border-2 border-dashed px-5 py-12 text-center", dropping ? "border-accent bg-selected" : "border-line")}>
          <span className="grid size-12 place-items-center rounded-full bg-accent/12 text-accent">
            <ImagePlus size={22} aria-hidden />
          </span>
          <div>
            <p className="text-md font-semibold text-ink">{working ? `Finding the edges of ${busy} ${busy === 1 ? "page" : "pages"}…` : "Drop photos of your pages here"}</p>
            <p className="mx-auto mt-1 max-w-[52ch] text-sm text-ink-2">Take a photo of each page, then add them all at once. Crate finds the edges, straightens each page and makes one PDF. Nothing is uploaded.</p>
          </div>
          <PickPicture many busy={working} onPick={(f) => void add(f)} label="Choose photos" />
        </div>
      )}
      {at >= 0 ? (
        <PageEditor
          key={pages[at]!.id}
          page={pages[at]!}
          number={at + 1}
          of={pages.length}
          onGo={(by) => setOpen(pages[at + by]?.id ?? null)}
          onClose={() => setOpen(null)}
          onApply={(style, everywhere) => {
            const me = pages[at]!;
            const same = (["look", "light", "turns"] as const).every((k) => style[k] === me[k]) && style.quad === me.quad;
            void (async () => {
              if (!same) await change([me.id], style.quad === me.quad ? { look: style.look, light: style.light, turns: style.turns } : style);
              if (everywhere) await change(pages.filter((p) => p.id !== me.id).map((p) => p.id), { look: style.look, light: style.light });
            })();
          }}
        />
      ) : null}
    </div>
  );
}

/** One page, large: its look, how light it is, which way up, and its corners. */
function PageEditor({ page, number, of, onGo, onApply, onClose }: { page: Page; number: number; of: number; onGo: (by: 1 | -1) => void; onApply: (s: Style, everywhere: boolean) => void; onClose: () => void }) {
  const [style, setStyle] = useState<Style>({ quad: page.quad, turns: page.turns, look: page.look, light: page.light });
  const [everywhere, setEverywhere] = useState(false);
  const [src, setSrc] = useState<Picture | null>(null);
  const [setting, setSetting] = useState(false);
  const view = useRef<HTMLCanvasElement>(null);
  const flat = useRef<{ quad: Quad; canvas: HTMLCanvasElement } | null>(null);
  useEffect(() => {
    let gone = false;
    void openPicture(page.photo).then((p) => !gone && setSrc(p));
    return () => {
      gone = true;
    };
  }, [page.photo]);
  // Drawn smaller than the real page, so the slider keeps up with the finger.
  useEffect(() => {
    if (!src) return;
    const frame = requestAnimationFrame(() => {
      if (flat.current?.quad !== style.quad) flat.current = { quad: style.quad, canvas: flatten(src, style.quad, 1000) };
      const c = develop(flat.current.canvas, style.look, style.light, style.turns);
      const el = view.current;
      if (!el) return;
      el.width = c.width;
      el.height = c.height;
      el.getContext("2d")!.drawImage(c, 0, 0);
    });
    return () => cancelAnimationFrame(frame);
  }, [src, style]);
  const set = (s: Partial<Style>) => setStyle((x) => ({ ...x, ...s }));
  const leave = (then: () => void) => {
    onApply(style, everywhere);
    then();
  };
  if (setting && src) return <Corners src={src} quad={style.quad} onClose={() => setSetting(false)} onDone={(quad) => (set({ quad }), setSetting(false))} />;
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`Page ${number} of ${of}`}
      width={760}
      tall
      footer={
        <>
          {of > 1 ? (
            <div className="mr-auto flex gap-1">
              <IconButton label="Previous page" disabled={number === 1} onClick={() => leave(() => onGo(-1))}>
                <ArrowLeft size={16} aria-hidden />
              </IconButton>
              <IconButton label="Next page" disabled={number === of} onClick={() => leave(() => onGo(1))}>
                <ArrowRight size={16} aria-hidden />
              </IconButton>
            </div>
          ) : null}
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => leave(onClose)}>
            Done
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="grid h-[46dvh] place-items-center rounded-md bg-sunken p-3">
          <canvas ref={view} role="img" aria-label={`Page ${number} as it will be saved`} className="max-h-[calc(46dvh-1.5rem)] max-w-full bg-white shadow-2" />
        </div>
        <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-3">
          <div className="max-w-full overflow-x-auto">
            <Segmented label="Look" value={style.look} onValueChange={(look) => set({ look })} options={LOOKS} />
          </div>
          <label className="flex items-center gap-2 text-xs font-medium text-ink-2">
            Darker
            <input type="range" aria-label="Lightness" min={-1} max={1} step={0.05} value={style.light} onChange={(e) => set({ light: Number(e.target.value) })} onDoubleClick={() => set({ light: 0 })} className="w-36 accent-[var(--accent)]" />
            Lighter
          </label>
          <div className="flex gap-2">
            <Button size="sm" disabled={!src} icon={<Crop size={14} aria-hidden />} onClick={() => setSetting(true)}>
              Corners
            </Button>
            <Button size="sm" icon={<RotateCw size={14} aria-hidden />} onClick={() => set({ turns: (style.turns + 1) % 4 })}>
              Turn
            </Button>
          </div>
        </div>
        {of > 1 ? (
          <label className="flex items-center justify-center gap-2 text-sm text-ink-2">
            <input type="checkbox" checked={everywhere} onChange={(e) => setEverywhere(e.target.checked)} className="size-4 accent-[var(--accent)]" />
            Use this look on every page
          </label>
        ) : null}
      </div>
    </Dialog>
  );
}

function Thumb({ page, index }: { page: Page; index: number }) {
  const url = useBlobUrl(page.out.jpeg);
  return <div className="grid aspect-[3/4] place-items-center overflow-hidden rounded-sm bg-sunken">{url ? <img src={url} alt={`Page ${index + 1}`} className="max-h-full max-w-full object-contain" /> : null}</div>;
}

const CORNERS = ["Top left", "Top right", "Bottom right", "Bottom left"];

/** The photo with four corners to drag onto the paper's corners. Arrow keys move the focused one. */
function Corners({ src, quad: start, onDone, onClose }: { src: Picture; quad: Quad; onDone: (q: Quad) => void; onClose: () => void }) {
  const [quad, setQuad] = useState(start);
  const canvas = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const attach = (el: HTMLCanvasElement | null) => {
    canvas.current = el;
    if (!el || el.width > 300) return;
    const k = Math.min(1, 1000 / Math.max(src.width, src.height));
    const c = drawAt(src, src.width * k, src.height * k);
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
