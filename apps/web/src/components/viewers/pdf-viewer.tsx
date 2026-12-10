"use client";

import { Button, IconButton, TextField } from "@crate/ui";
import { ChevronDown, ChevronUp, Lock, Minus, Plus } from "lucide-react";
import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from "pdfjs-dist";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Meta, Sep, ToolbarToggle, ViewerError, ViewerFrame, type ViewerProps } from "./frame";

const ASSETS = "/vendor/pdfjs";
const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];
const GAP = 16;

type Load =
  | { state: "loading" }
  | { state: "password"; retry: (pw: string) => void; wrong: boolean }
  | { state: "error"; title: string; detail: string }
  | { state: "ready"; doc: PDFDocumentProxy; base: { w: number; h: number } };

/** Explains pdf.js failures in plain words. */
function explain(e: unknown): { title: string; detail: string } {
  const name = e && typeof e === "object" && "name" in e ? String((e as { name: unknown }).name) : "";
  if (name === "InvalidPDFException") return { title: "This PDF is damaged", detail: "Its internal structure couldn't be read. It may be incomplete or not really a PDF." };
  if (name === "PasswordException") return { title: "This PDF is locked", detail: "It needs a password to open." };
  if (name === "ResponseException" || name === "UnknownErrorException") return { title: "This PDF couldn't be opened", detail: e instanceof Error ? e.message : "" };
  return { title: "This PDF couldn't be opened", detail: e instanceof Error && e.message ? e.message : "PDF.js reported an unknown error." };
}

/**
 * PDF.js in a worker. Pages render to canvas only when near the viewport. Scripts, forms and
 * XFA are never run; the password, if any, stays in memory for this view only.
 */
export default function PdfViewer({ file, blob }: ViewerProps) {
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [zoom, setZoom] = useState<number | "fit">("fit");
  const [width, setWidth] = useState(0);
  const [page, setPage] = useState(1);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    let doc: PDFDocumentProxy | null = null;
    let destroy: (() => Promise<void>) | null = null;
    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = `${ASSETS}/pdf.worker.min.mjs`;
        const task = pdfjs.getDocument({
          data: new Uint8Array(await blob.arrayBuffer()),
          cMapUrl: `${ASSETS}/cmaps/`,
          standardFontDataUrl: `${ASSETS}/standard_fonts/`,
          wasmUrl: `${ASSETS}/wasm/`,
          iccUrl: `${ASSETS}/iccs/`,
          enableXfa: false,
        });
        destroy = () => task.destroy();
        task.onPassword = (update: (pw: string) => void, reason: number) => {
          if (!cancelled) setLoad({ state: "password", retry: update, wrong: reason === pdfjs.PasswordResponses.INCORRECT_PASSWORD });
        };
        doc = await task.promise;
        const first = await doc.getPage(1);
        const vp = first.getViewport({ scale: 1 });
        if (!cancelled) setLoad({ state: "ready", doc, base: { w: vp.width, h: vp.height } });
      } catch (e) {
        if (!cancelled) setLoad({ state: "error", ...explain(e) });
      }
    })();
    return () => {
      cancelled = true;
      void destroy?.();
    };
  }, [blob]);

  // Track the available width for "fit width".
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, [load.state]);

  const base = load.state === "ready" ? load.base : null;
  const scale = zoom === "fit" ? (base && width ? Math.max(0.25, (width - GAP * 2) / base.w) : 1) : zoom;
  const pages = load.state === "ready" ? load.doc.numPages : 0;

  const goTo = useCallback(
    (n: number) => {
      const target = Math.max(1, Math.min(pages, n));
      scroller.current?.querySelector<HTMLElement>(`[data-page="${target}"]`)?.scrollIntoView({ block: "start" });
      setPage(target);
    },
    [pages],
  );

  const step = (dir: 1 | -1) => {
    const cur = zoom === "fit" ? scale : zoom;
    const next = dir === 1 ? ZOOMS.find((z) => z > cur + 0.001) : [...ZOOMS].reverse().find((z) => z < cur - 0.001);
    if (next) setZoom(next);
  };

  if (load.state === "loading") return <p className="p-6 text-sm text-ink-3" role="status">Opening PDF…</p>;
  if (load.state === "error") return <ViewerError file={file} title={load.title}>{load.detail}</ViewerError>;
  if (load.state === "password") return <PasswordForm wrong={load.wrong} onSubmit={(pw) => { setLoad({ state: "loading" }); load.retry(pw); }} />;

  return (
    <ViewerFrame
      toolbar={
        <>
          <IconButton label="Previous page" size="sm" disabled={page <= 1} onClick={() => goTo(page - 1)}>
            <ChevronUp size={14} aria-hidden />
          </IconButton>
          <IconButton label="Next page" size="sm" disabled={page >= pages} onClick={() => goTo(page + 1)}>
            <ChevronDown size={14} aria-hidden />
          </IconButton>
          <form
            className="flex items-center gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              const v = Number(new FormData(e.currentTarget).get("page"));
              if (Number.isFinite(v)) goTo(v);
            }}
          >
            <label className="sr-only" htmlFor="pdf-page">
              Page number
            </label>
            <input
              id="pdf-page"
              name="page"
              key={page}
              defaultValue={page}
              inputMode="numeric"
              className="h-6 w-10 rounded-xs border border-line bg-surface text-center font-mono text-xs text-ink outline-none focus-visible:shadow-focus"
            />
            <Meta>of {pages}</Meta>
          </form>
          <Sep />
          <IconButton label="Zoom out" size="sm" onClick={() => step(-1)} disabled={scale <= ZOOMS[0]! + 0.001}>
            <Minus size={14} aria-hidden />
          </IconButton>
          <Meta>
            <span aria-live="polite" className="inline-block w-10 text-center font-mono">
              {Math.round(scale * 100)}%
            </span>
          </Meta>
          <IconButton label="Zoom in" size="sm" onClick={() => step(1)} disabled={scale >= ZOOMS.at(-1)! - 0.001}>
            <Plus size={14} aria-hidden />
          </IconButton>
          <ToolbarToggle pressed={zoom === "fit"} onClick={() => setZoom("fit")}>
            Fit width
          </ToolbarToggle>
        </>
      }
    >
      <div ref={scroller} tabIndex={0} role="region" aria-label={`Pages of ${file.name}`} className="h-full overflow-auto bg-sunken outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent)]">
        <div className="flex flex-col items-center" style={{ gap: GAP, padding: GAP }}>
          {Array.from({ length: pages }, (_, i) => (
            <PdfPage key={i} doc={load.doc} n={i + 1} scale={scale} guess={load.base} root={scroller} onVisible={setPage} />
          ))}
        </div>
      </div>
    </ViewerFrame>
  );
}

function PdfPage({
  doc,
  n,
  scale,
  guess,
  root,
  onVisible,
}: {
  doc: PDFDocumentProxy;
  n: number;
  scale: number;
  guess: { w: number; h: number };
  root: React.RefObject<HTMLDivElement | null>;
  onVisible: (n: number) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [near, setNear] = useState(n <= 2);
  const [size, setSize] = useState(guess);
  const [failed, setFailed] = useState<string | null>(null);
  const pageRef = useRef<PDFPageProxy | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    // One observer starts rendering a screen ahead; the other tracks which page you're reading.
    const ahead = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setNear(true), { root: root.current, rootMargin: "100% 0px" });
    const reading = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && onVisible(n), { root: root.current, rootMargin: "-45% 0px -55% 0px" });
    ahead.observe(el);
    reading.observe(el);
    return () => {
      ahead.disconnect();
      reading.disconnect();
    };
  }, [n, root, onVisible]);

  useEffect(() => {
    if (!near) return;
    let task: RenderTask | null = null;
    let cancelled = false;
    (async () => {
      try {
        const page = pageRef.current ?? (await doc.getPage(n));
        pageRef.current = page;
        const base = page.getViewport({ scale: 1 });
        if (!cancelled) setSize({ w: base.width, h: base.height });
        const dpr = window.devicePixelRatio || 1;
        const vp = page.getViewport({ scale: scale * dpr });
        const c = canvas.current;
        if (!c || cancelled) return;
        c.width = Math.floor(vp.width);
        c.height = Math.floor(vp.height);
        task = page.render({ canvas: c, viewport: vp });
        await task.promise;
      } catch (e) {
        const name = e && typeof e === "object" && "name" in e ? String((e as { name: unknown }).name) : "";
        if (!cancelled && name !== "RenderingCancelledException") setFailed(e instanceof Error ? e.message : "Unknown error");
      }
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [near, doc, n, scale]);

  return (
    <div
      ref={box}
      data-page={n}
      role="img"
      aria-label={`Page ${n}`}
      className="relative shrink-0 bg-white shadow-2"
      style={{ width: Math.floor(size.w * scale), height: Math.floor(size.h * scale) }}
    >
      {failed ? (
        <p className="absolute inset-0 grid place-items-center p-4 text-center text-xs text-danger">Page {n} couldn&apos;t be drawn: {failed}</p>
      ) : (
        <canvas ref={canvas} className="block h-full w-full" />
      )}
    </div>
  );
}

function PasswordForm({ wrong, onSubmit }: { wrong: boolean; onSubmit: (pw: string) => void }) {
  const [pw, setPw] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (pw) onSubmit(pw);
  };
  return (
    <form onSubmit={submit} className="mx-auto flex h-full max-w-[360px] flex-col justify-center gap-3 p-8">
      <div className="grid size-10 place-items-center rounded-md bg-sunken text-ink-2">
        <Lock size={18} aria-hidden />
      </div>
      <h3 className="text-md font-semibold">This PDF is password-protected</h3>
      <p className="text-sm text-ink-2">The password is used only to open it here and is never saved.</p>
      <TextField label="Password" type="password" autoFocus autoComplete="off" value={pw} onChange={(e) => setPw(e.target.value)} error={wrong ? "That password didn't work. Try again." : null} />
      <Button type="submit" variant="primary" disabled={!pw}>
        Open
      </Button>
    </form>
  );
}
