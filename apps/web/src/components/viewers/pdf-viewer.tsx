"use client";

import { hitTest, NOTE_SIZE, type Annotation } from "@crate/file-core";
import { Button, cx, Dialog, IconButton, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, TextField, useToast } from "@crate/ui";
import { Bookmark, BookmarkCheck, ChevronDown, ChevronUp, Copy, Eraser, Highlighter, Lock, Minus, PanelLeft, Plus, Search, StickyNote, Strikethrough, Underline as UnderlineIcon } from "lucide-react";
import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from "pdfjs-dist";
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { useLibrary } from "@/components/library/library-context";
import { downloadBlob } from "@/lib/download";
import { AnnotationNotices, AnnotationToolbar, annotationKeys, fresh, NoteIcon, PageAnnotations, useAnnotations, type Annotations, type Tool, type ToolSettings } from "./pdf-annotations";
import { Meta, Sep, ToolbarToggle, ViewerError, ViewerFrame, type ViewerProps } from "./frame";
import { PdfSidebar, useBookmarks } from "./pdf-sidebar";
import { useShell } from "@/components/shell/shell-context";
import { takePage } from "@/lib/places";
import "./pdf-text-layer.css";
import { PdfFind } from "./pdf-find";
import { ViewerSkeleton } from "./skeleton";
import { useFindShortcut } from "@/components/find/find-bar";

const ASSETS = "/vendor/pdfjs";
const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];
const GAP = 16;
/** About as wide as a sheet of paper is when it opens in an office app. */
const PAPER_W = 800;
let loads = 0;

type Load =
  | { state: "loading" }
  | { state: "password"; retry: (pw: string) => void; wrong: boolean }
  | { state: "error"; title: string; detail: string }
  | { state: "ready"; doc: PDFDocumentProxy; base: { w: number; h: number }; serial: number };

/** Scrolls so a point on a page is back under the pointer. */
function settleOn(scroller: HTMLElement, a: { x: number; y: number; fx: number; fy: number; el: HTMLElement } | null) {
  if (!a) return;
  const r = a.el.getBoundingClientRect();
  scroller.scrollLeft += r.left + a.fx * r.width - a.x;
  scroller.scrollTop += r.top + a.fy * r.height - a.y;
}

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
export default function PdfViewer({ file, blob, editing = false, room = null }: ViewerProps) {
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const notes = useAnnotations(file, room);
  const [settings, setSettings] = useState<ToolSettings>({ tool: "pen", colour: "#e5484d", size: 1 });
  const [selected, setSelected] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const { createFile, saveContent } = useLibrary();
  const toast = useToast();
  // Leaving annotate mode clears the selection; the tool and colour are remembered.
  const [wasEditing, setWasEditing] = useState(editing);
  if (wasEditing !== editing) {
    setWasEditing(editing);
    if (!editing) setSelected(null);
  }
  // Remembered for every PDF; a comfortable reading size at first.
  const { prefs, setPrefs, reading } = useShell();
  // A pinch is for a closer look at this file only, until a zoom is chosen again.
  const [pinched, setPinched] = useState<number | null>(null);
  const [chosen, setChosen] = useState(prefs.pdfView);
  if (chosen !== prefs.pdfView) {
    setChosen(prefs.pdfView);
    setPinched(null);
  }
  const zoom = pinched ?? prefs.pdfView;
  const setZoom = (pdfView: typeof zoom) => {
    setPinched(null);
    setPrefs({ pdfView });
  };
  const sheets = useRef<HTMLDivElement>(null);
  /** The point on a page under the pointer while zooming, to keep it there. */
  const anchor = useRef<{ x: number; y: number; fx: number; fy: number; el: HTMLElement } | null>(null);
  const [space, setSpace] = useState({ w: 0, h: 0 });
  const [page, setPage] = useState(1);
  const scroller = useRef<HTMLDivElement>(null);
  const bookmarks = useBookmarks(file.id);
  const [panel, setPanel] = useState(false);
  const [reveal, setReveal] = useState<string | null>(null);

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
        // A new serial per load: pages from an earlier document are never reused with this one.
        if (!cancelled) setLoad({ state: "ready", doc, base: { w: vp.width, h: vp.height }, serial: ++loads });
      } catch (e) {
        if (!cancelled) setLoad({ state: "error", ...explain(e) });
      }
    })();
    return () => {
      cancelled = true;
      void destroy?.();
    };
  }, [blob]);

  // Track the space there is, for "fit page" and "fit width".
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => measure());
    const measure = () => setSpace((r) => (r.w === el.clientWidth && r.h === el.clientHeight ? r : { w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, [load.state]);

  const base = load.state === "ready" ? load.base : null;
  // Two pages side by side, in read mode on a screen wide enough for them.
  const spread = reading && prefs.pdfSpread && space.w >= 900;
  // Read on a phone, a page runs from edge to edge.
  const edge = reading && space.w < 640 ? 0 : GAP;
  const byWidth = base && space.w ? Math.max(0.25, (space.w - (edge ? GAP * (spread ? 3 : 2) : 0)) / (base.w * (spread ? 2 : 1))) : 1;
  const byHeight = base && space.h ? Math.max(0.25, (space.h - GAP * 2) / base.h) : 1;
  // On a phone the whole page is already as wide as the screen; shrinking it further to fit the height is unreadable.
  const whole = space.w < 640 ? byWidth : Math.min(byWidth, byHeight);
  // Tall pages open as wide as a sheet of paper on screen, so the words can be read; wide ones (slides) open whole.
  const comfortable = base && base.h > base.w && !spread ? Math.min(byWidth, Math.max(whole, PAPER_W / base.w)) : whole;
  const scale = !edge && pinched === null ? byWidth : zoom === "auto" ? comfortable : zoom === "page" ? whole : zoom === "width" ? byWidth : zoom;
  const pages = load.state === "ready" ? load.doc.numPages : 0;

  // The page number, over the pages, while they scroll.
  const [moving, setMoving] = useState(false);
  const rest = useRef(0);
  const onVisible = useCallback((n: number) => setPage(n), []);
  const onScroll = () => {
    setMoving(true);
    window.clearTimeout(rest.current);
    rest.current = window.setTimeout(() => setMoving(false), 900);
  };
  useEffect(() => () => window.clearTimeout(rest.current), []);

  const [finding, setFinding] = useState(false);
  const goTo = useCallback(
    (n: number, glide = false) => {
      const target = Math.max(1, Math.min(pages, n));
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      scroller.current?.querySelector<HTMLElement>(`[data-page="${target}"]`)?.scrollIntoView({ block: "start", behavior: glide && !calm ? "smooth" : "instant" });
      setPage(target);
    },
    [pages],
  );

  // Opened from a search hit or an answer's source: go to that page once the pages are laid out.
  useEffect(() => {
    if (load.state !== "ready") return;
    const want = takePage(file.id);
    if (!want) return;
    const t = window.setTimeout(() => goTo(want), 150);
    return () => window.clearTimeout(t);
  }, [load.state, file.id, goTo]);

  // Pinching a trackpad or a screen, or Ctrl/⌘ with the wheel, zooms around the pointer.
  const live = useRef(scale);
  useEffect(() => {
    live.current = scale;
  });
  useEffect(() => {
    const el = scroller.current;
    if (!el || load.state !== "ready") return;
    let settle = 0;
    let next = 0;
    let frame = 0;
    const zoomTo = (to: number, x: number, y: number) => {
      next = Math.min(4, Math.max(0.25, to));
      window.clearTimeout(settle);
      settle = window.setTimeout(() => {
        const kept = Math.round(next * 1000) / 1000;
        next = 0;
        el.dataset.zoomedAt = String(performance.now());
        if (kept === live.current && sheets.current) sheets.current.style.zoom = "";
        else setPinched(kept);
      }, 200);
      if (frame) return;
      // While it moves, the drawn pages are only stretched; they're drawn sharp once it stops.
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (!next || !sheets.current) return;
        const page = document
          .elementsFromPoint(x, y)
          .map((e) => e.closest<HTMLElement>("[data-page]"))
          .find((e) => e && el.contains(e));
        if (page) {
          const r = page.getBoundingClientRect();
          anchor.current = { x, y, fx: (x - r.left) / r.width, fy: (y - r.top) / r.height, el: page };
        }
        el.dataset.zoomedAt = String(performance.now());
        sheets.current.style.zoom = String(next / live.current);
        settleOn(el, anchor.current);
      });
    };
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoomTo((next || live.current) * Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * 0.009), e.clientX, e.clientY);
    };
    let fingers: { gap: number; scale: number } | null = null;
    const gap = (t: TouchList) => Math.hypot(t[0]!.clientX - t[1]!.clientX, t[0]!.clientY - t[1]!.clientY);
    const onStart = (e: TouchEvent) => {
      fingers = e.touches.length === 2 ? { gap: gap(e.touches), scale: live.current } : null;
    };
    const onMove = (e: TouchEvent) => {
      if (!fingers || e.touches.length !== 2) return;
      e.preventDefault();
      zoomTo((fingers.scale * gap(e.touches)) / fingers.gap, (e.touches[0]!.clientX + e.touches[1]!.clientX) / 2, (e.touches[0]!.clientY + e.touches[1]!.clientY) / 2);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    return () => {
      window.clearTimeout(settle);
      cancelAnimationFrame(frame);
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
    };
  }, [load.state]);
  // The new size is in: drop the stretch and keep the point under the pointer where it was.
  useLayoutEffect(() => {
    if (sheets.current) sheets.current.style.zoom = "";
    if (scroller.current) settleOn(scroller.current, anchor.current);
    anchor.current = null;
  }, [scale]);

  const step = (dir: 1 | -1) => {
    const next = dir === 1 ? ZOOMS.find((z) => z > scale + 0.001) : [...ZOOMS].reverse().find((z) => z < scale - 0.001);
    if (next) setZoom(next);
  };

  const [confirmInto, setConfirmInto] = useState(false);
  const exportCopy = async (to: "download" | "library" | "into") => {
    if (load.state !== "ready") return;
    if (to === "into" && !confirmInto) {
      setConfirmInto(true);
      return;
    }
    setConfirmInto(false);
    setExporting(true);
    try {
      const { exportAnnotated } = await import("@/lib/pdf/annotated-export");
      const pagesUsed = [...new Set(notes.list.map((a: Annotation) => a.page))].filter((n) => n <= load.doc.numPages);
      const transforms = new Map(await Promise.all(pagesUsed.map(async (n) => [n, (await load.doc.getPage(n)).getViewport({ scale: 1 }).transform as unknown as [number, number, number, number, number, number]] as const)));
      const { bytes, notes: caveats } = await exportAnnotated(new Uint8Array(await blob.arrayBuffer()), notes.list, transforms, bookmarks.list);
      const name = `${file.name.replace(/\.pdf$/i, "")} (annotated).pdf`;
      const out = new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "application/pdf" });
      if (to === "into") {
        const count = notes.list.length;
        await saveContent(file, out, file.modifiedAt);
        // The marks are in the PDF now; drawing them again from Crate's list would double them.
        await notes.clear();
        toast.show({ message: `Saved ${count} mark${count === 1 ? "" : "s"} into “${file.name}”.` });
      } else if (to === "download") downloadBlob(name, out);
      else {
        const made = await createFile(name, file.folderId, out);
        toast.show({ message: `Saved “${made.name}” to the library. The original is unchanged.` });
      }
      for (const c of caveats) toast.show({ message: c });
    } catch (e) {
      toast.show({ message: e instanceof Error ? e.message : "The annotated copy couldn't be made. Your annotations are still kept in Crate.", tone: "danger" });
    } finally {
      setExporting(false);
    }
  };

  useFindShortcut(scroller, () => setFinding(true));
  if (load.state === "loading") return <ViewerSkeleton label="Opening PDF…" />;
  if (load.state === "error") return <ViewerError file={file} title={load.title}>{load.detail}</ViewerError>;
  if (load.state === "password") return <PasswordForm wrong={load.wrong} onSubmit={(pw) => { setLoad({ state: "loading" }); load.retry(pw); }} />;

  return (
    <ViewerFrame
      toolbar={
        <>
          <IconButton label="Previous page" size="sm" disabled={page <= 1} onClick={() => goTo(page - 1, true)}>
            <ChevronUp size={14} aria-hidden />
          </IconButton>
          <IconButton label="Next page" size="sm" disabled={page >= pages} onClick={() => goTo(page + 1, true)}>
            <ChevronDown size={14} aria-hidden />
          </IconButton>
          <IconButton label="Find in PDF (⌘F)" size="sm" aria-pressed={finding} onClick={() => setFinding((f) => !f)}>
            <Search size={14} aria-hidden />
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
          <ToolbarToggle pressed={zoom === "page"} onClick={() => setZoom("page")}>
            Fit page
          </ToolbarToggle>
          <ToolbarToggle pressed={zoom === "width"} onClick={() => setZoom("width")}>
            Fit width
          </ToolbarToggle>
          <Sep />
          <IconButton label={panel ? "Hide notes and bookmarks" : "Show notes and bookmarks"} size="sm" aria-pressed={panel} onClick={() => setPanel((p) => !p)}>
            <PanelLeft size={14} aria-hidden />
          </IconButton>
          <IconButton label={bookmarks.has(page) ? `Remove bookmark on page ${page}` : `Bookmark page ${page}`} size="sm" aria-pressed={bookmarks.has(page)} onClick={() => bookmarks.toggle(page)}>
            {bookmarks.has(page) ? <BookmarkCheck size={14} aria-hidden className="text-accent" /> : <Bookmark size={14} aria-hidden />}
          </IconButton>
        </>
      }
    >
      <div className="flex h-full min-h-0 flex-col">
        <Dialog
          open={confirmInto}
          onOpenChange={setConfirmInto}
          title={`Save your marks into “${file.name}”?`}
          description="They become part of the PDF, so every app shows them. After saving, they're part of the page and can't be moved or erased in Crate. Text that the standard PDF font can't show is added as a comment instead."
          footer={
            <>
              <Button variant="ghost" onClick={() => setConfirmInto(false)}>
                Cancel
              </Button>
              <Button variant="primary" onClick={() => void exportCopy("into")}>
                Save to this PDF
              </Button>
            </>
          }
        />
        {editing ? (
          <AnnotationToolbar
            settings={settings}
            onChange={setSettings}
            notes={notes}
            selected={selected}
            onDelete={() => {
              notes.commit(notes.list.filter((a) => a.id !== selected));
              setSelected(null);
            }}
            onExport={(to) => void exportCopy(to)}
            exporting={exporting}
            page={page}
            onClear={(scope) => {
              const gone = notes.list.filter((a) => scope === "all" || a.page === page).length;
              notes.commit(scope === "all" ? [] : notes.list.filter((a) => a.page !== page));
              setSelected(null);
              toast.show({ message: `Erased ${gone} mark${gone === 1 ? "" : "s"}${scope === "page" ? ` on page ${page}` : ""}.`, action: { label: "Undo", onClick: notes.undo } });
            }}
          />
        ) : null}
        {finding ? <PdfFind doc={load.doc} scroller={scroller} goTo={goTo} onClose={() => setFinding(false)} /> : null}
        <AnnotationNotices notes={notes} />
        {/* While annotating this row is always there, so the page doesn't move under the pen after the first mark. */}
        {(editing || notes.list.length) && !room ? (
          <div role="note" data-testid="marks-note" className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-line-subtle bg-sunken px-3 py-1.5 text-xs text-ink-2">
            <span className="min-w-[200px] flex-1">
              Your marks are kept in Crate, beside the PDF. Other apps won&apos;t show them until you save into the PDF.
            </span>
            {editing ? null : (
              <Button size="xs" disabled={exporting || notes.state === "saving"} onClick={() => void exportCopy("into")}>
                Save to this PDF
              </Button>
            )}
          </div>
        ) : null}
        <div className="relative flex min-h-0 flex-1">
        {panel ? (
          <PdfSidebar
            bookmarks={bookmarks}
            notes={notes.list}
            page={page}
            onGo={goTo}
            onClose={() => setPanel(false)}
            onOpenNote={(id, n) => {
              goTo(n);
              setReveal(id);
            }}
          />
        ) : null}
        <div
          ref={scroller}
          data-reader-scroll="pdf"
          onScroll={onScroll}
          tabIndex={0}
          role="region"
          aria-label={`Pages of ${file.name}`}
          onKeyDown={(e) => {
            if (editing && annotationKeys(e, { notes, selected, setSelected, setTool: (tool) => setSettings((s) => ({ ...s, tool })) })) e.preventDefault();
          }}
          className="crate-pdf-canvas min-h-0 flex-1 overflow-auto outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent)]"
        >
          <div ref={sheets} className={spread ? "mx-auto grid w-max grid-cols-[auto_auto] items-start" : "mx-auto flex w-max min-w-full flex-col items-center"} style={{ gap: edge || 8, padding: edge }}>
            {Array.from({ length: pages }, (_, i) => (
              <PdfPage
                key={`${load.doc.fingerprints[0]}:${load.serial}:${i}`}
                doc={load.doc}
                n={i + 1}
                scale={scale}
                guess={load.base}
                root={scroller}
                onVisible={onVisible}
                bookmarked={bookmarks.has(i + 1)}
                reveal={reveal}
                onRevealed={() => setReveal(null)}
                layer={{ notes, active: editing && notes.state !== "unreadable" && notes.state !== "loading", settings, selected, onSelect: setSelected, onTool: (tool) => setSettings((s) => ({ ...s, tool })) }}
              />
            ))}
          </div>
        </div>
        {pages > 1 ? (
          <div aria-hidden className={cx("crate-page-count pointer-events-none absolute bottom-4 left-1/2 z-10 -translate-x-1/2 rounded-full bg-black/75 px-3.5 py-1.5 text-[13px] font-medium tabular-nums text-white shadow-2 transition-opacity duration-300", moving ? "opacity-100" : "opacity-0")}>
            {page} of {pages}
          </div>
        ) : null}
        {pages > 1 ? (
          <div aria-hidden data-reader-hide className="pointer-events-none absolute inset-x-0 top-0 z-10 h-[2px]">
            <span className="block h-full origin-left bg-accent transition-transform duration-300 ease-out" style={{ transform: `scaleX(${page / pages})` }} />
          </div>
        ) : null}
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
  layer,
  bookmarked = false,
  reveal = null,
  onRevealed,
}: {
  doc: PDFDocumentProxy;
  n: number;
  scale: number;
  guess: { w: number; h: number };
  root: React.RefObject<HTMLDivElement | null>;
  onVisible: (n: number) => void;
  layer: { notes: Annotations; active: boolean; settings: ToolSettings; selected: string | null; onSelect: (id: string | null) => void; onTool: (t: Tool) => void };
  bookmarked?: boolean;
  reveal?: string | null;
  onRevealed?: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [near, setNear] = useState(n <= 2);
  /** Marks stay once shown, so a note being typed isn't lost when its page scrolls away. */
  const [seen, setSeen] = useState(n <= 2);
  const [drawn, setDrawn] = useState(false);
  const textAt = useRef(0);
  const [size, setSize] = useState(guess);
  const [failed, setFailed] = useState<string | null>(null);
  const pageRef = useRef<PDFPageProxy | null>(null);
  const textBox = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; at: [number, number]; rects: [number, number, number, number][]; text: string; mark: Annotation | null } | null>(null);
  const toast = useToast();
  const [pending, setPending] = useState<string | null>(null);
  // Notes that are part of the PDF itself (saved into it by Crate or by another app). Read-only here.
  const [fileNotes, setFileNotes] = useState<{ id: string; x: number; y: number; text: string; by: string; colour: string }[]>([]);
  const [openFileNote, setOpenFileNote] = useState<string | null>(null);

  // Right-click anywhere on the page: a note there, or a highlight on the selected text.
  const onContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = box.current;
    if (!el || layer.notes.state === "loading" || layer.notes.state === "unreadable") return;
    e.preventDefault();
    const r = el.getBoundingClientRect();
    const toPage = (x: number, y: number): [number, number] => [((x - r.left) / r.width) * size.w, ((y - r.top) / r.height) * size.h];
    const sel = window.getSelection();
    const rects: [number, number, number, number][] = [];
    let text = "";
    if (sel && !sel.isCollapsed && sel.rangeCount) {
      for (const rect of Array.from(sel.getRangeAt(0).getClientRects())) {
        const inside = rect.width > 1 && rect.height > 1 && rect.right > r.left && rect.left < r.right && rect.bottom > r.top && rect.top < r.bottom;
        if (inside) rects.push([...toPage(Math.max(rect.left, r.left), Math.max(rect.top, r.top)), ...toPage(Math.min(rect.right, r.right), Math.min(rect.bottom, r.bottom))]);
      }
      if (rects.length) text = sel.toString();
    }
    const at = toPage(e.clientX, e.clientY);
    setMenu({ x: e.clientX, y: e.clientY, at, rects, text, mark: hitTest(layer.notes.list, n, at, 10 / scale) });
  };

  const addNote = () => {
    if (!menu) return;
    const note: Annotation = { ...fresh(n, "#f5a524"), kind: "note", at: [menu.at[0] - NOTE_SIZE / 2, menu.at[1] - NOTE_SIZE / 2], text: "" };
    layer.notes.commit([...layer.notes.list, note]);
    setPending(note.id);
  };

  // Erasing works from the right-click menu too, in View mode as well as while annotating.
  const erase = (which: "mark" | "page") => {
    const list = layer.notes.list;
    const next = which === "mark" ? list.filter((a) => a.id !== menu?.mark?.id) : list.filter((a) => a.page !== n);
    const gone = list.length - next.length;
    if (!gone) return;
    layer.notes.commit(next);
    if (layer.selected && !next.some((a) => a.id === layer.selected)) layer.onSelect(null);
    toast.show({ message: which === "mark" ? "Mark erased." : `Erased ${gone} mark${gone === 1 ? "" : "s"} on page ${n}.`, action: { label: "Undo", onClick: layer.notes.undo } });
  };

  const markText = (kind: "highlight" | "underline" | "strike") => {
    if (!menu?.rects.length) return;
    const colour = kind === "highlight" ? "#f5d90a" : layer.settings.colour;
    const marks = menu.rects.map(([x1, y1, x2, y2]): Annotation => {
      if (kind === "highlight") return { ...fresh(n, colour), kind, width: 1, from: [x1, y1], to: [x2, y2] };
      const y = kind === "underline" ? y2 - 0.5 : (y1 + y2) / 2;
      return { ...fresh(n, colour), kind, width: 1.5, from: [x1, y], to: [x2, y] };
    });
    layer.notes.commit([...layer.notes.list, ...marks]);
    window.getSelection()?.removeAllRanges();
  };

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    // One observer draws pages near the view and drops the rest, so long PDFs stay light; the other tracks which page you're reading.
    const ahead = new IntersectionObserver(
      (entries) => {
        const is = entries.at(-1)!.isIntersecting;
        setNear(is);
        if (is) setSeen(true);
      },
      { root: root.current, rootMargin: "150% 0px" },
    );
    const reading = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && onVisible(n), { root: root.current, rootMargin: "-45% 0px -55% 0px" });
    ahead.observe(el);
    reading.observe(el);
    return () => {
      ahead.disconnect();
      reading.disconnect();
    };
  }, [n, root, onVisible]);

  useEffect(() => {
    if (!near) {
      // Far away: free the picture. The text stays, so a long selection still copies.
      const c = canvas.current;
      if (c) c.width = c.height = 0;
      setDrawn(false); // eslint-disable-line react-hooks/set-state-in-effect
      return;
    }
    let task: RenderTask | null = null;
    let text: { cancel: () => void } | null = null;
    let cancelled = false;
    (async () => {
      try {
        const page = pageRef.current ?? (await doc.getPage(n));
        pageRef.current = page;
        const base = page.getViewport({ scale: 1 });
        if (!cancelled) setSize({ w: base.width, h: base.height });
        void page.getAnnotations({ intent: "display" }).then(
          (list: { id?: string; subtype?: string; rect?: number[]; contents?: string; contentsObj?: { str?: string }; titleObj?: { str?: string }; color?: ArrayLike<number> | null }[]) => {
            if (cancelled) return;
            const notes = list
              .filter((a) => a.subtype === "Text" && a.rect && a.rect.length === 4)
              .map((a, i) => {
                const [x1, y1] = base.convertToViewportPoint(a.rect![0]!, a.rect![1]!) as number[];
                const [x2, y2] = base.convertToViewportPoint(a.rect![2]!, a.rect![3]!) as number[];
                const c = a.color && a.color.length >= 3 ? `rgb(${a.color[0]}, ${a.color[1]}, ${a.color[2]})` : "#f5a524";
                return { id: a.id ?? `n${i}`, x: Math.min(x1!, x2!), y: Math.min(y1!, y2!), text: a.contentsObj?.str ?? a.contents ?? "", by: a.titleObj?.str ?? "", colour: c };
              });
            setFileNotes(notes);
          },
          () => undefined,
        );
        // While the size is still changing, the page already drawn is stretched; draw it once it settles.
        if (canvas.current?.width && textAt.current !== scale) await new Promise((r) => setTimeout(r, 90));
        const c = canvas.current;
        if (!c || cancelled) return;
        // Browsers refuse very large canvases; past that size a little sharpness goes instead of the page.
        const dpr = Math.min(window.devicePixelRatio || 1, Math.sqrt(16_000_000 / (base.width * base.height)) / scale);
        const vp = page.getViewport({ scale: scale * dpr });
        // Drawn out of sight and swapped in whole, so zooming never flashes white.
        const sheet = document.createElement("canvas");
        sheet.width = Math.floor(vp.width);
        sheet.height = Math.floor(vp.height);
        task = page.render({ canvas: sheet, viewport: vp });
        await task.promise;
        if (cancelled) return;
        c.width = sheet.width;
        c.height = sheet.height;
        c.getContext("2d")?.drawImage(sheet, 0, 0);
        sheet.width = sheet.height = 0;
        setDrawn(true);
        if (textAt.current === scale) return;
        // Selectable text, laid over the canvas at CSS-pixel scale.
        const tl = textBox.current;
        if (!tl || cancelled) return;
        const { TextLayer } = await import("pdfjs-dist");
        tl.replaceChildren();
        delete tl.dataset.textReady;
        tl.style.setProperty("--total-scale-factor", String(scale));
        tl.style.setProperty("--scale-round-x", "1px");
        tl.style.setProperty("--scale-round-y", "1px");
        const layer = new TextLayer({ textContentSource: page.streamTextContent(), container: tl, viewport: page.getViewport({ scale }) });
        text = layer;
        await layer.render();
        if (cancelled) return;
        textAt.current = scale;
        tl.dataset.textReady = "";
      } catch (e) {
        const name = e && typeof e === "object" && "name" in e ? String((e as { name: unknown }).name) : "";
        if (!cancelled && name !== "RenderingCancelledException") setFailed(e instanceof Error ? e.message : "Unknown error");
      }
    })();
    return () => {
      cancelled = true;
      task?.cancel();
      text?.cancel();
    };
  }, [near, doc, n, scale]);

  return (
    <div
      ref={box}
      data-page={n}
      role="group"
      aria-label={`Page ${n}`}
      onContextMenu={onContextMenu}
      className="relative shrink-0 rounded-[3px] bg-white shadow-[0_0_0_1px_rgb(0_0_0/0.06),0_2px_4px_rgb(0_0_0/0.06),0_16px_36px_-14px_rgb(0_0_0/0.35)]"
      style={{ width: Math.floor(size.w * scale), height: Math.floor(size.h * scale) }}
    >
      {failed ? (
        <p className="absolute inset-0 grid place-items-center p-4 text-center text-xs text-danger">Page {n} couldn&apos;t be drawn: {failed}</p>
      ) : (
        <>
          <div role="img" aria-label={`Page ${n}`} className="h-full w-full">
            <canvas ref={canvas} className="block h-full w-full transition-opacity duration-200 motion-reduce:transition-none" style={{ opacity: drawn ? 1 : 0 }} />
          </div>
          <div ref={textBox} className="textLayer" data-text-layer={n} />
        </>
      )}
      {seen ? <PageAnnotations page={n} size={size} scale={scale} {...layer} pending={pending} onPendingDone={() => setPending(null)} reveal={reveal} onRevealed={onRevealed} /> : null}
      {fileNotes.map((note) => (
        <Fragment key={note.id}>
          <button
            type="button"
            aria-label={`Note in the PDF: ${note.text || "empty"}`}
            aria-expanded={openFileNote === note.id}
            title={note.text}
            onClick={() => setOpenFileNote(openFileNote === note.id ? null : note.id)}
            className="absolute z-[1] outline-none transition-transform duration-150 focus-visible:shadow-focus"
            style={{ left: note.x * scale, top: note.y * scale, width: Math.max(18 * scale, 26), height: Math.max(18 * scale, 26) }}
          >
            <NoteIcon colour={note.colour} />
          </button>
          {openFileNote === note.id ? (
            <div
              role="dialog"
              aria-label="Note in the PDF"
              className="crate-pop absolute z-10 w-64 overflow-hidden rounded-md bg-raised text-sm text-ink shadow-3"
              style={note.x * scale + Math.max(18 * scale, 26) + 268 > size.w * scale ? { right: size.w * scale - note.x * scale + 4, top: note.y * scale } : { left: note.x * scale + Math.max(18 * scale, 26) + 4, top: note.y * scale }}
            >
              <div className="flex items-center gap-2 px-2.5 py-1.5 text-[11px] font-medium text-black/70" style={{ background: note.colour }}>
                <StickyNote size={12} aria-hidden />
                <span>Page {n}{note.by ? ` · ${note.by}` : ""}</span>
              </div>
              <p className="max-h-48 overflow-auto whitespace-pre-wrap break-words p-2.5">{note.text || <span className="text-ink-3">Empty note</span>}</p>
              <p className="border-t border-line-subtle px-2.5 py-1.5 text-2xs text-ink-3">Saved inside the PDF, so every app shows it.</p>
            </div>
          ) : null}
        </Fragment>
      ))}
      {bookmarked ? <Bookmark aria-label={`Page ${n} is bookmarked`} size={22} className="crate-pop absolute -top-1 right-6 fill-accent text-accent" /> : null}
      <Menu open={menu !== null} onOpenChange={(o) => !o && setMenu(null)}>
        <MenuTrigger asChild>
          <span aria-hidden className="pointer-events-none fixed size-0" style={{ left: menu?.x ?? 0, top: menu?.y ?? 0 }} />
        </MenuTrigger>
        <MenuContent label={`Page ${n}`}>
          <MenuItem icon={<StickyNote size={14} aria-hidden />} onSelect={addNote}>
            Add note here
          </MenuItem>
          {menu?.rects.length ? (
            <>
              <MenuSeparator />
              <MenuItem icon={<Highlighter size={14} aria-hidden />} onSelect={() => markText("highlight")}>
                Highlight selected text
              </MenuItem>
              <MenuItem icon={<UnderlineIcon size={14} aria-hidden />} onSelect={() => markText("underline")}>
                Underline selected text
              </MenuItem>
              <MenuItem icon={<Strikethrough size={14} aria-hidden />} onSelect={() => markText("strike")}>
                Strike through selected text
              </MenuItem>
              <MenuItem icon={<Copy size={14} aria-hidden />} onSelect={() => void navigator.clipboard.writeText(menu.text).catch(() => undefined)}>
                Copy text
              </MenuItem>
            </>
          ) : null}
          {menu?.mark || layer.notes.list.some((a) => a.page === n) ? <MenuSeparator /> : null}
          {menu?.mark ? (
            <MenuItem icon={<Eraser size={14} aria-hidden />} onSelect={() => erase("mark")}>
              Erase this {menu.mark.kind === "note" ? "note" : menu.mark.kind === "text" ? "text" : "mark"}
            </MenuItem>
          ) : null}
          {layer.notes.list.some((a) => a.page === n) ? (
            <MenuItem icon={<Eraser size={14} aria-hidden />} onSelect={() => erase("page")}>
              Erase all marks on this page
            </MenuItem>
          ) : null}
        </MenuContent>
      </Menu>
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
