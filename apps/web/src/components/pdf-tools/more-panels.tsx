"use client";

import { Button, cx, inputClass, TextField } from "@crate/ui";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { useEffect, useRef, useState } from "react";
import type { PdfLine } from "@/lib/pdf/edit-text";
import type { Corner, Numbers, Watermark } from "@/lib/pdf/stamp";
import { lock, open, PdfToolError, rebuild, unlock } from "@/lib/pdf/tools";

type Save = (outputs: { name: string; bytes: Uint8Array }[]) => Promise<void>;
interface PanelProps {
  bytes: Uint8Array;
  name: string;
  save: Save;
  onClose: () => void;
}
const message = (e: unknown) => (e instanceof PdfToolError ? e.message : `Something went wrong: ${e instanceof Error ? e.message : "unknown error"}.`);
const select = cx(inputClass, "h-8 py-0");

function Actions({ busy, disabled, label, onClose, onRun }: { busy: boolean; disabled: boolean; label: string; onClose: () => void; onRun: () => void }) {
  return (
    <div className="flex justify-end gap-2 border-t border-line-subtle pt-3">
      <Button variant="ghost" onClick={onClose} disabled={busy}>
        Cancel
      </Button>
      <Button variant="primary" onClick={onRun} disabled={busy || disabled} icon={busy ? <Loader2 size={14} aria-hidden className="animate-spin" /> : undefined}>
        {label}
      </Button>
    </div>
  );
}

/** Draws one page of a PDF to fit a width. Returns its size on screen. */
async function draw(doc: PDFDocumentProxy, n: number, canvas: HTMLCanvasElement, width: number, maxHeight: number) {
  const page = await doc.getPage(n);
  const base = page.getViewport({ scale: 1 });
  const vp = page.getViewport({ scale: Math.min(width / base.width, maxHeight / base.height) });
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.ceil(vp.width * dpr);
  canvas.height = Math.ceil(vp.height * dpr);
  canvas.style.width = `${vp.width}px`;
  canvas.style.height = `${vp.height}px`;
  await page.render({ canvas, viewport: vp, transform: [dpr, 0, 0, dpr, 0, 0] }).promise;
  return { page, vp };
}

const CORNERS: [Corner, string][] = [["bottom-center", "Bottom middle"], ["bottom-right", "Bottom right"], ["bottom-left", "Bottom left"], ["top-center", "Top middle"], ["top-right", "Top right"], ["top-left", "Top left"]];
const FORMATS = ["{n}", "Page {n}", "Page {n} of {total}", "{n} / {total}"];

/** A watermark, page numbers, or both, with a preview of a page. */
export function StampPanel({ bytes, name, save, onClose }: PanelProps) {
  const [marked, setMarked] = useState(true);
  const [numbered, setNumbered] = useState(false);
  const [mark, setMark] = useState<Watermark>({ text: "DRAFT", size: 90, angle: 45, opacity: 0.18, color: "#c0392b" });
  const [nums, setNums] = useState<Numbers>({ at: "bottom-center", format: "Page {n} of {total}", first: 1, skipFirst: false, size: 10 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const ready = (marked && mark.text.trim() !== "") || numbered;

  useEffect(() => {
    let off = false;
    const t = window.setTimeout(async () => {
      try {
        const [{ stamp }, pdfjs] = await Promise.all([import("@/lib/pdf/stamp"), import("pdfjs-dist")]);
        // Only the first page is drawn, so typing stays quick on a long PDF.
        const one = await open(await rebuild(bytes, [{ from: 0, turn: 0 }]));
        await stamp(one, marked ? mark : null, numbered ? { ...nums, skipFirst: false } : null);
        const task = pdfjs.getDocument({ data: await one.save(), standardFontDataUrl: "/vendor/pdfjs/standard_fonts/", cMapUrl: "/vendor/pdfjs/cmaps/", wasmUrl: "/vendor/pdfjs/wasm/" });
        const doc = await task.promise;
        if (!off && canvas.current) await draw(doc, 1, canvas.current, 260, 360);
        await task.destroy();
        if (!off) setError(null);
      } catch (e) {
        if (!off) setError(message(e));
      }
    }, 250);
    return () => {
      off = true;
      window.clearTimeout(t);
    };
  }, [bytes, marked, numbered, mark, nums]);

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const { stamp } = await import("@/lib/pdf/stamp");
      const doc = await open(bytes);
      await stamp(doc, marked ? mark : null, numbered ? nums : null);
      await save([{ name: `${name} (${marked ? "watermark" : "numbered"}).pdf`, bytes: await doc.save() }]);
    } catch (e) {
      setError(message(e));
      setBusy(false);
    }
  };

  const slider = (label: string, value: number, min: number, max: number, step: number, set: (n: number) => void) => (
    <label className="flex items-center gap-2 text-xs text-ink-2">
      <span className="w-14">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => set(Number(e.target.value))} className="min-w-0 flex-1 accent-[var(--accent)]" />
    </label>
  );
  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-4 sm:grid-cols-[1fr_280px]">
        <div className="flex flex-col gap-4">
          <section className="flex flex-col gap-2">
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" checked={marked} onChange={(e) => setMarked(e.target.checked)} /> Watermark
            </label>
            {marked ? (
              <>
                <TextField label="Words" value={mark.text} maxLength={80} onChange={(e) => setMark({ ...mark, text: e.target.value })} />
                {slider("Size", mark.size, 20, 200, 1, (size) => setMark({ ...mark, size }))}
                {slider("Turn", mark.angle, -90, 90, 5, (angle) => setMark({ ...mark, angle }))}
                {slider("Strength", mark.opacity, 0.05, 1, 0.01, (opacity) => setMark({ ...mark, opacity }))}
                <label className="flex items-center gap-2 text-xs text-ink-2">
                  <span className="w-14">Colour</span>
                  <input type="color" value={mark.color} onChange={(e) => setMark({ ...mark, color: e.target.value })} className="h-6 w-8 cursor-pointer rounded-sm border border-line bg-transparent p-0" />
                </label>
              </>
            ) : null}
          </section>
          <section className="flex flex-col gap-2">
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" checked={numbered} onChange={(e) => setNumbered(e.target.checked)} /> Page numbers
            </label>
            {numbered ? (
              <>
                <div className="flex flex-wrap gap-2 text-xs text-ink-2">
                  <label className="flex flex-col gap-1">
                    Where
                    <select className={select} value={nums.at} onChange={(e) => setNums({ ...nums, at: e.target.value as Corner })}>
                      {CORNERS.map(([id, label]) => (
                        <option key={id} value={id}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    Looks like
                    <select className={select} value={nums.format} onChange={(e) => setNums({ ...nums, format: e.target.value })}>
                      {FORMATS.map((f) => (
                        <option key={f} value={f}>
                          {f.replace("{n}", "1").replace("{total}", "9")}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    Start at
                    <input type="number" min={0} max={99999} className={cx(select, "w-20")} value={nums.first} onChange={(e) => setNums({ ...nums, first: Math.max(0, Math.round(Number(e.target.value)) || 0) })} />
                  </label>
                </div>
                <label className="flex items-center gap-2 text-xs text-ink-2">
                  <input type="checkbox" checked={nums.skipFirst} onChange={(e) => setNums({ ...nums, skipFirst: e.target.checked })} /> Leave the first page without a number
                </label>
              </>
            ) : null}
          </section>
        </div>
        <div className="grid place-items-center rounded-md bg-sunken p-2">
          <canvas ref={canvas} role="img" aria-label="Preview of the first page" className="bg-white shadow-1" />
        </div>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <Actions busy={busy} disabled={!ready} label="Save a copy" onClose={onClose} onRun={() => void run()} />
    </div>
  );
}

/** Puts a password on a PDF. */
export function LockPanel({ bytes, name, save, onClose }: PanelProps) {
  const [pw, setPw] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async () => {
    setBusy(true);
    try {
      await save([{ name: `${name} (locked).pdf`, bytes: await lock(bytes, pw) }]);
    } catch (e) {
      setError(message(e));
      setBusy(false);
    }
  };
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (pw && pw === again) void run();
      }}
    >
      <p className="text-sm text-ink-2">The copy opens only with this password, in any PDF app. Crate doesn&apos;t keep it: if you forget it, nobody can open the copy. The original stays in your library without a password.</p>
      <TextField label="Password" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
      <TextField label="Password again" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} error={again && again !== pw ? "These don't match." : null} />
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <Actions busy={busy} disabled={!pw || pw !== again} label="Save locked copy" onClose={onClose} onRun={() => void run()} />
    </form>
  );
}

/** A PDF that's already locked: the only thing to do is save a copy without its password. */
export function UnlockPanel({ bytes, name, save, onClose }: PanelProps) {
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      await save([{ name: `${name} (no password).pdf`, bytes: await unlock(bytes, pw) }]);
    } catch (e) {
      setError(message(e));
      setBusy(false);
    }
  };
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (pw) void run();
      }}
    >
      <p className="text-sm text-ink-2">This PDF has a password. Enter it to save a copy without one, which you can then edit with the other tools.</p>
      <TextField label="Password" type="password" autoComplete="off" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} error={error} />
      <Actions busy={busy} disabled={!pw} label="Save copy without password" onClose={onClose} onRun={() => void run()} />
    </form>
  );
}

interface Spot {
  line: PdfLine;
  box: { left: number; top: number; width: number; height: number };
}

/** Click a line on the page and type over it. */
export function TextPanel({ bytes, doc, name, save, onClose }: PanelProps & { doc: PDFDocumentProxy }) {
  const [n, setN] = useState(1);
  const [spots, setSpots] = useState<{ page: number; list: Spot[] } | null>(null);
  const [edits, setEdits] = useState<Record<number, Record<number, { line: PdfLine; text: string }>>>({});
  const [active, setActive] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let off = false;
    void (async () => {
      try {
        const [{ linesOf }, source] = await Promise.all([import("@/lib/pdf/edit-text"), open(bytes)]);
        if (off || !canvas.current) return;
        const { page, vp } = await draw(doc, n, canvas.current, 700, 4000);
        const words = (await page.getTextContent()).items.flatMap((i) => ("str" in i ? [{ str: i.str, x: i.transform[4] as number, y: i.transform[5] as number, width: i.width, size: Math.hypot(i.transform[2] as number, i.transform[3] as number) }] : []));
        const list = linesOf(source, n - 1, words).map((line): Spot => {
          const a = vp.convertToViewportPoint(line.x, line.y + line.size * 0.85) as number[];
          const b = vp.convertToViewportPoint(line.x + line.width, line.y - line.size * 0.25) as number[];
          return { line, box: { left: Math.min(a[0]!, b[0]!), top: Math.min(a[1]!, b[1]!), width: Math.abs(b[0]! - a[0]!), height: Math.abs(b[1]! - a[1]!) } };
        });
        if (!off) setSpots({ page: n, list });
      } catch (e) {
        if (!off) setError(message(e));
      }
    })();
    return () => {
      off = true;
    };
  }, [bytes, doc, n]);

  const here = edits[n] ?? {};
  const change = (i: number, line: PdfLine, text: string) => {
    const next = { ...here };
    if (text === line.text) delete next[i];
    else next[i] = { line, text };
    setEdits({ ...edits, [n]: next });
  };
  const count = Object.values(edits).reduce((s, p) => s + Object.keys(p).length, 0);
  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const { changeLines } = await import("@/lib/pdf/edit-text");
      const out = await open(bytes);
      for (const [page, list] of Object.entries(edits)) if (Object.keys(list).length) await changeLines(out, Number(page) - 1, Object.values(list));
      await save([{ name: `${name} (edited).pdf`, bytes: await out.save() }]);
    } catch (e) {
      setError(message(e));
      setBusy(false);
    }
  };
  const list = spots?.page === n ? spots.list : null;
  const go = (d: number) => {
    setActive(null);
    setError(null);
    setN(n + d);
  };
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2 text-xs text-ink-2">
        <span className="min-w-0 flex-1">Click a line and type. The new words keep its place, size and colour, in the closest standard font. Clear a line to take it out.</span>
        <Button size="sm" variant="ghost" aria-label="Previous page" disabled={n === 1} onClick={() => go(-1)} icon={<ChevronLeft size={14} aria-hidden />} />
        Page {n} of {doc.numPages}
        <Button size="sm" variant="ghost" aria-label="Next page" disabled={n === doc.numPages} onClick={() => go(1)} icon={<ChevronRight size={14} aria-hidden />} />
      </div>
      <div className="max-h-[50vh] overflow-auto rounded-md bg-sunken">
        <div className="relative mx-auto w-fit">
          <canvas ref={canvas} aria-hidden className="block bg-white" />
          {list?.map(({ line, box }, i) => {
            const text = here[i]?.text ?? line.text;
            const changed = here[i] !== undefined;
            const style = { left: box.left - 2, top: box.top - 1, height: box.height + 2, fontSize: box.height * 0.82 };
            return active === i ? (
              <input
                key={i}
                autoFocus
                aria-label={`Line ${i + 1}`}
                value={text}
                onChange={(e) => change(i, line, e.target.value)}
                onBlur={() => setActive(null)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") setActive(null);
                  if (e.key === "Escape") {
                    e.stopPropagation();
                    change(i, line, line.text);
                    setActive(null);
                  }
                }}
                className="absolute z-10 rounded-[2px] bg-white px-0.5 leading-none text-black outline outline-2 outline-[var(--accent)]"
                style={{ ...style, width: Math.max(box.width + 60, text.length * box.height * 0.5) }}
              />
            ) : (
              <button
                key={i}
                type="button"
                aria-label={`Change “${line.text.slice(0, 80)}”`}
                onClick={() => setActive(i)}
                className={cx("absolute cursor-text overflow-hidden whitespace-pre rounded-[2px] px-0.5 text-left leading-none outline-none hover:outline hover:outline-1 hover:outline-[var(--accent)] focus-visible:shadow-focus", changed ? "z-[1] bg-white text-black outline outline-1 outline-[var(--accent)]" : "text-transparent")}
                style={{ ...style, minWidth: box.width + 4 }}
              >
                {changed ? text : ""}
              </button>
            );
          })}
        </div>
      </div>
      {list && !list.length ? <p className="text-sm text-ink-2">Nothing on this page can be changed: it&apos;s a scan or drawing, or its text is stored in a way Crate can&apos;t edit.</p> : null}
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <Actions busy={busy} disabled={!count} label={count ? `Save copy with ${count} ${count === 1 ? "change" : "changes"}` : "Save a copy"} onClose={onClose} onRun={() => void run()} />
    </div>
  );
}
