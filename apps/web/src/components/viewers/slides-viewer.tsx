"use client";

import { useSpot } from "@/lib/spot";
import { formatBytes } from "@crate/file-core";
import { Button, cx, Dialog, IconButton, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, useToast } from "@crate/ui";
import { ArrowDown, ArrowUp, ChevronDown, ChevronLeft, ChevronRight, Copy, Download, EyeOff, FileText, GalleryVertical, MonitorSpeaker, MoreHorizontal, NotebookText, Pencil, Play, Trash2 } from "lucide-react";
import dynamic from "next/dynamic";
import { useLibrary } from "@/components/library/library-context";
import { readLeft, saveLeft } from "@/lib/left-at";
import { changeSlides, type SlideOp } from "@/lib/slides/edit";
import { SlideShow } from "./slide-show";
import { SlideFrame, useNear, useSize } from "./slide-frame";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { FindBar } from "@/components/find/find-bar";
import { countInHtml, findPattern, markHtml, NO_OPTIONS, type FindOptions } from "@/lib/find";
import { downloadBlob } from "@/lib/download";
import { DeckError, outlineMarkdown, readDeck, type Deck, type SlideOutline } from "@/lib/slides/outline";
import { PREVIEW_LIMIT_BYTES, renderSlides } from "@/lib/slides/preview";
import { PdfCopyDialog, usePdfCopy } from "./slides-pdf";
import { Meta, Sep, ToolbarToggle, ViewerError, ViewerFrame, ViewerNotice, ViewSwitch, type ViewerProps } from "./frame";

const SlideStudio = dynamic(() => import("@/components/editors/slide-studio").then((m) => m.SlideStudio), { ssr: false, loading: () => <p role="status" className="p-6 text-sm text-ink-3">Opening the editor…</p> });

type Previews = { state: "ready"; html: string[] } | { state: "off"; reason: "large" } | { state: "failed"; message: string } | { state: "loading" };
type Load = { state: "loading" } | { state: "error"; title: string; detail: string } | { state: "ready"; deck: Deck };

/** Mounts its slide only while near the viewport. */
function LazyThumb({ html, deck, root }: { html: string | undefined; deck: Deck; root: HTMLElement | null }) {
  const [ref, near] = useNear<HTMLDivElement>(root);
  const w = 128;
  return (
    <div ref={ref} style={{ width: w, height: (deck.height / deck.width) * w }} className="overflow-hidden rounded-xs border border-line bg-white">
      {near && html !== undefined ? <SlideFrame html={html} deck={deck} width={w - 2} /> : null}
    </div>
  );
}

function SlideText({ slide }: { slide: SlideOutline }) {
  const parts: string[] = [];
  if (slide.pictures) parts.push(`${slide.pictures} ${slide.pictures === 1 ? "picture" : "pictures"}`);
  if (slide.charts) parts.push(`${slide.charts} ${slide.charts === 1 ? "chart" : "charts"}`);
  if (slide.media) parts.push(`${slide.media} audio or video ${slide.media === 1 ? "clip" : "clips"}`);
  return (
    <>
      {slide.blocks.length === 0 ? <p className="text-ink-3">No text on this slide.</p> : null}
      {slide.blocks.map((b, i) => {
        if (b.kind === "table") {
          const [head, ...rest] = b.rows;
          return (
            <table key={i} className="my-2 border-collapse text-xs">
              <thead>
                <tr>{head?.map((c, j) => <th key={j} scope="col" className="border border-line px-2 py-1 text-left font-semibold">{c}</th>)}</tr>
              </thead>
              <tbody>
                {rest.map((r, k) => (
                  <tr key={k}>{r.map((c, j) => <td key={j} className="whitespace-pre-wrap border border-line px-2 py-1">{c}</td>)}</tr>
                ))}
              </tbody>
            </table>
          );
        }
        return (
          <p key={i} className="flex gap-2 whitespace-pre-wrap" style={{ paddingLeft: b.level * 20 }}>
            <span aria-hidden className="text-ink-3">•</span>
            <span>
              {b.level > 0 ? <span className="sr-only">{`Level ${b.level + 1}: `}</span> : null}
              {b.text}
            </span>
          </p>
        );
      })}
      {parts.length ? <p className="mt-2 text-xs text-ink-3">Also on this slide: {parts.join(", ")}.</p> : null}
      {slide.notes ? (
        <div className="mt-3 border-l-2 border-line pl-3">
          <p className="text-xs font-semibold text-ink-2">Speaker notes</p>
          <p className="whitespace-pre-wrap text-ink-2">{slide.notes}</p>
        </div>
      ) : null}
    </>
  );
}

/** Every match in the deck: which slide, and which one on it. */
const hitsIn = (html: string[], re: RegExp) => html.flatMap((h, slide) => Array.from({ length: countInHtml(h, re) }, (_, n) => ({ slide, n })));

const slideName = (s: SlideOutline) => s.title || "Untitled slide";

const PPTX_MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

export default function SlidesViewer({ file, blob, editable = false, note, onEditCopy }: ViewerProps & { editable?: boolean; note?: string; onEditCopy?: () => void }) {
  const [editMode, setMode] = useState(() => editable && readLeft(file.id).editor === true);
  const setEditMode = (on: boolean) => {
    setMode(on);
    saveLeft(file.id, { editor: on });
  };
  const [saving, setSaving] = useState(false);
  const { saveContent } = useLibrary();
  const toast = useToast();
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [previews, setPreviews] = useState<Previews>({ state: "loading" });
  const [view, setView] = useState<"slides" | "outline">("slides");
  const [current, setCurrent] = useState(() => readLeft(file.id).slide ?? 0);
  useEffect(() => saveLeft(file.id, { slide: current }), [file.id, current]);
  const [presenting, setPresenting] = useState<{ win: Window | null; bytes: ArrayBuffer } | null>(null);
  const [finding, setFinding] = useState(false);
  const [query, setQuery] = useState("");
  const [options, setOptions] = useState<FindOptions>(NO_OPTIONS);
  const [hit, setHit] = useState(0);
  const [rail, setRail] = useState<HTMLElement | null>(null);
  const [stageRef, stage] = useSize<HTMLDivElement>();
  const bytesRef = useRef<ArrayBuffer | null>(null);
  const [textOpen, setTextOpen] = useState(false);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const [slideMenu, setSlideMenu] = useState<{ x: number; y: number; index: number } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{ op: SlideOp; then: number } | null>(null);
  const [pdfDialog, setPdfDialog] = useState(false);
  const pdfCopy = usePdfCopy(file);

  const draw = useCallback(async (deck: Deck) => {
    setPreviews({ state: "loading" });
    try {
      const html = await renderSlides(bytesRef.current!, deck);
      setPreviews(html.length ? { state: "ready", html } : { state: "failed", message: "It found no slides to draw." });
    } catch (e) {
      setPreviews({ state: "failed", message: e instanceof Error ? e.message : String(e) });
    }
  }, []);

  // While the editor is open it owns the deck; this view reads the saved file again afterwards.
  useEffect(() => {
    if (editMode) return;
    let cancelled = false;
    (async () => {
      try {
        const bytes = await blob.arrayBuffer();
        bytesRef.current = bytes;
        const deck = await readDeck(bytes);
        if (cancelled) return;
        setLoad({ state: "ready", deck });
        if (blob.size > PREVIEW_LIMIT_BYTES) {
          setPreviews({ state: "off", reason: "large" });
          setView("outline");
        } else await draw(deck);
      } catch (e) {
        if (cancelled) return;
        if (e instanceof DeckError) setLoad({ state: "error", title: e.title, detail: e.message });
        else setLoad({ state: "error", title: "This presentation couldn't be read", detail: e instanceof Error ? e.message : String(e) });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [blob, draw, editMode]);

  // Keep the selected thumbnail in view.
  useEffect(() => {
    rail?.querySelector(`[data-slide="${current}"]`)?.scrollIntoView({ block: "nearest" });
  }, [current, rail]);

  useSpot(file.id, !editMode && load.state === "ready", (s) => {
    if (!s.page) return false;
    setView("slides");
    setCurrent(s.page - 1);
    return true;
  });

  if (editMode)
    return (
      <SlideStudio
        file={file}
        blob={blob}
        start={current}
        onDone={(i) => {
          setCurrent(i);
          setView("slides");
          setEditMode(false);
        }}
      />
    );
  if (load.state === "loading") return <p className="p-6 text-sm text-ink-3" role="status">Opening presentation…</p>;
  if (load.state === "error") return <ViewerError file={file} title={load.title}>{load.detail}</ViewerError>;

  const { deck } = load;
  const count = deck.slides.length;
  if (count && current >= count && previews.state !== "loading") setCurrent(count - 1);
  // The editor may have added slides this view hasn't read yet.
  const slide = deck.slides[Math.min(current, count - 1)]!;
  const go = (i: number) => setCurrent(Math.max(0, Math.min(count - 1, i)));
  const html = previews.state === "ready" ? previews.html : null;
  const smartArt = deck.slides.filter((s) => s.smartArt).length;
  const media = deck.slides.filter((s) => s.media).length;

  const onNavKey = (e: KeyboardEvent) => {
    const next = ["ArrowRight", "ArrowDown", "PageDown", " ", "Enter"];
    const prev = ["ArrowLeft", "ArrowUp", "PageUp", "Backspace"];
    if (next.includes(e.key)) go(current + 1);
    else if (prev.includes(e.key)) go(current - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(count - 1);
    else return;
    e.preventDefault();
  };

  const present = (withNotes: boolean) => {
    // Opened by the click itself, or the browser blocks it.
    const win = withNotes ? window.open("", "crate-presenter", "popup,width=1120,height=720") : null;
    if (withNotes && !win) toast.show({ message: "Your browser blocked the presenter window. Allow pop-ups for Crate, then try again.", tone: "danger" });
    else if (bytesRef.current) setPresenting({ win, bytes: bytesRef.current });
  };

  const re = finding && view === "slides" && html ? findPattern(query, options) : null;
  const hits = re ? hitsIn(html!, re) : [];
  const at = Math.min(hit, Math.max(0, hits.length - 1));
  const find = (i: number, list = hits) => {
    setHit(i);
    if (list[i]) setCurrent(list[i].slide);
  };
  const search = (q: string, o: FindOptions) => {
    setQuery(q);
    setOptions(o);
    const p = findPattern(q, o);
    find(0, p && html ? hitsIn(html, p) : []);
  };
  const shown = html?.[current];
  const marked = shown !== undefined && re ? markHtml(shown, re, hits[at]?.slide === current ? hits[at].n : -1) : shown;

  const reorder = async (op: SlideOp, then: number, confirmed = false) => {
    if (op.kind === "delete" && !confirmed) return setPendingDelete({ op, then });
    setSaving(true);
    try {
      const out = await changeSlides(await blob.arrayBuffer(), op);
      await saveContent(file, new Blob([out], { type: PPTX_MIME }), file.modifiedAt);
      setCurrent(Math.max(0, then));
      toast.show({ message: op.kind === "duplicate" ? "Slide duplicated." : op.kind === "delete" ? "Slide deleted." : "Slide moved." });
    } catch (e) {
      toast.show({ message: `Couldn't change the slides. ${e instanceof Error ? e.message : ""}`, tone: "danger" });
    } finally {
      setSaving(false);
    }
  };

  const fit = (w: number, h: number) => Math.max(0, Math.min(w, (h * deck.width) / deck.height));

  return (
    <ViewerFrame
      findable={view === "outline" || !html}
      onFind={view === "slides" && html ? () => setFinding(true) : undefined}
      finder={
        finding && view === "slides" && html ? (
          <FindBar label="Find in slides" query={query} onQuery={(q) => search(q, options)} options={options} onOptions={(o) => search(query, o)} count={hits.length} index={at} onNext={() => hits.length && find((at + 1) % hits.length)} onPrev={() => hits.length && find((at - 1 + hits.length) % hits.length)} onClose={() => setFinding(false)} />
        ) : null
      }
      toolbar={
        <>
          {editable ? (
            <>
              <Button size="sm" variant="primary" icon={<Pencil size={14} aria-hidden />} disabled={saving} onClick={() => setEditMode(true)}>
                <span className="md:hidden">Edit</span>
                <span className="max-md:hidden">Edit slides</span>
              </Button>
              <Sep />
            </>
          ) : null}
          {onEditCopy ? (
            <>
              <Button size="sm" variant="primary" icon={<Pencil size={14} aria-hidden />} onClick={onEditCopy}>
                Edit a PowerPoint copy
              </Button>
              <Sep />
            </>
          ) : null}
          <ViewSwitch value={view} onChange={setView} label="View" options={[["slides", "Slides"], ["outline", "Outline"]]} />
          {editable ? (
            <>
              <Menu>
                <MenuTrigger asChild>
                  <Button size="sm" variant="ghost" className="max-md:hidden" icon={<GalleryVertical size={14} aria-hidden />} disabled={saving}>
                    Slide <ChevronDown size={12} aria-hidden />
                  </Button>
                </MenuTrigger>
                <SlideMenuItems index={current} count={count} onOp={reorder} />
              </Menu>
            </>
          ) : null}
          <span className="flex-1" />
          <Button size="sm" variant="ghost" className="!text-accent" icon={<Play size={14} aria-hidden />} disabled={!html} onClick={() => present(false)}>
            Present
          </Button>
          <Menu>
            <MenuTrigger asChild>
              <IconButton label="More: presenter view, PDF copy, outline" size="sm">
                <MoreHorizontal size={14} aria-hidden />
              </IconButton>
            </MenuTrigger>
            <MenuContent align="end">
              <MenuItem icon={<MonitorSpeaker size={14} aria-hidden />} disabled={!html} onSelect={() => present(true)}>
                Presenter view (notes and timer)
              </MenuItem>
              <MenuItem icon={<FileText size={14} aria-hidden />} disabled={previews.state === "loading" || pdfCopy.busy} onSelect={() => setPdfDialog(true)}>
                PDF copy…
              </MenuItem>
              <MenuItem icon={<Download size={14} aria-hidden />} onSelect={() => downloadBlob(file.name.replace(/\.(pptx|odp)$/i, "") + " outline.md", new Blob([outlineMarkdown(deck, file.name)], { type: "text/markdown" }))}>
                Save outline
              </MenuItem>
            </MenuContent>
          </Menu>
        </>
      }
    >
      <div className="flex h-full min-h-0 flex-col">
        {note ? <ViewerNotice tone="warn">{note}</ViewerNotice> : null}
        {previews.state === "ready" ? (
          <ViewerNotice tone={smartArt || media ? "warn" : "info"}>
            Approximate preview: fonts, embedded audio and video, and some styling can differ from PowerPoint.
            {smartArt ? ` SmartArt (on ${smartArt} ${smartArt === 1 ? "slide" : "slides"}) isn't drawn.` : ""}
            {media ? ` Audio and video (on ${media} ${media === 1 ? "slide" : "slides"}) don't play.` : ""} The Outline shows the exact text.
          </ViewerNotice>
        ) : previews.state === "failed" ? (
          <ViewerNotice tone="warn">The preview couldn&apos;t draw this deck ({previews.message}). The Outline shows its text.</ViewerNotice>
        ) : previews.state === "off" ? (
          <ViewerNotice keep>
            This deck is {formatBytes(blob.size)}, so it opens as an outline to save memory.{" "}
            <button type="button" className="font-medium text-accent underline" onClick={() => void draw(deck)}>
              Draw slides anyway
            </button>
          </ViewerNotice>
        ) : null}

        {view === "outline" ? (
          <div tabIndex={0} role="region" aria-label={`Outline of ${file.name}`} className="min-h-0 flex-1 overflow-auto bg-surface px-6 py-4 text-sm text-ink outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent)]">
            <ol className="mx-auto max-w-[72ch] space-y-6">
              {deck.slides.map((s, i) => (
                <li key={s.n} aria-current={i === current ? "true" : undefined}>
                  <h3 className="mb-1 flex items-center gap-2 text-md font-semibold">
                    <span className="font-mono text-xs text-ink-3">{s.n}</span>
                    <button type="button" className="text-left hover:underline" onClick={() => (go(i), setView("slides"))}>
                      {slideName(s)}
                    </button>
                    {s.hidden ? <span className="rounded-xs bg-sunken px-1.5 py-0.5 text-2xs font-medium text-ink-2">Hidden</span> : null}
                  </h3>
                  <SlideText slide={s} />
                </li>
              ))}
            </ol>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 max-md:flex-col">
            {/* Down the side; along the bottom on a phone. */}
            <nav ref={setRail} data-reader-hide aria-label="Slides" className="shrink-0 overflow-auto border-line-subtle bg-app p-2 [scrollbar-width:thin] max-md:order-last max-md:border-t md:w-[184px] md:border-r">
              <ol className="max-md:flex max-md:gap-1 md:space-y-1.5">
                {deck.slides.map((s, i) => (
                  <li key={s.n}>
                    <button
                      type="button"
                      data-slide={i}
                      aria-current={i === current ? "true" : undefined}
                      aria-label={`Slide ${s.n}: ${slideName(s)}${s.hidden ? " (hidden)" : ""}`}
                      onClick={() => go(i)}
                      onContextMenu={(e) => {
                        if (!editable) return;
                        e.preventDefault();
                        go(i);
                        setSlideMenu({ x: e.clientX, y: e.clientY, index: i });
                      }}
                      onKeyDown={(e) => {
                        if (!editable || !e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
                        e.preventDefault();
                        const to = i + (e.key === "ArrowUp" ? -1 : 1);
                        if (to >= 0 && to < count) void reorder({ kind: "move", from: i, to }, to);
                      }}
                      className={cx("flex w-full gap-2 rounded-sm p-1 text-left outline-none transition-[background-color,transform] duration-150 focus-visible:shadow-focus", i === current ? "bg-selected" : "hover:bg-hover")}
                    >
                      <span className={cx("w-5 shrink-0 pt-0.5 text-right text-2xs tabular-nums max-md:hidden", i === current ? "font-semibold text-accent" : "text-ink-3")}>{s.n}</span>
                      <span className={cx("relative rounded-sm transition-shadow duration-150", s.hidden && "opacity-50", i === current && "shadow-[0_0_0_2px_var(--bg-app),0_0_0_4px_var(--accent)]")}>
                        {html ? <LazyThumb html={html[i]} deck={deck} root={rail} /> : <span className="block w-[128px] truncate text-xs text-ink-2">{slideName(s)}</span>}
                        {s.hidden ? <EyeOff size={12} aria-hidden className="absolute right-1 top-1 text-ink-3" /> : null}
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            </nav>
            <div className="flex min-h-0 crate-pdf-canvas min-w-0 flex-1 flex-col">
              <div
                ref={stageRef}
                tabIndex={0}
                role="region"
                aria-roledescription="slide"
                aria-label={`Slide ${slide.n} of ${count}: ${slideName(slide)}`}
                onKeyDown={onNavKey}
                onTouchStart={(e) => {
                  swipe.current = e.touches.length === 1 ? { x: e.touches[0]!.clientX, y: e.touches[0]!.clientY } : null;
                }}
                onTouchEnd={(e) => {
                  const from = swipe.current;
                  swipe.current = null;
                  const t = e.changedTouches[0];
                  if (!from || !t) return;
                  const dx = t.clientX - from.x;
                  if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(t.clientY - from.y) * 1.5) go(current + (dx < 0 ? 1 : -1));
                }}
                className="grid min-h-0 flex-1 place-items-center overflow-hidden p-4 outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent)]"
              >
                {marked !== undefined ? (
                  <div key={current}>
                    <SlideFrame html={marked} deck={deck} width={fit(stage.w - 32, stage.h - 32)} className="rounded-[3px] shadow-[0_0_0_1px_rgb(0_0_0/0.06),0_2px_4px_rgb(0_0_0/0.05),0_18px_40px_-16px_rgb(0_0_0/0.35)]" />
                  </div>
                ) : previews.state === "loading" ? (
                  <p role="status" className="text-sm text-ink-3">Drawing slides…</p>
                ) : (
                  <div className="w-full max-w-[72ch] rounded-md bg-surface p-6 text-sm text-ink shadow-1">
                    <h3 className="mb-2 text-lg font-semibold">{slideName(slide)}</h3>
                    <SlideText slide={slide} />
                  </div>
                )}
              </div>
              <Dialog
                open={pendingDelete !== null}
                onOpenChange={(o) => !o && setPendingDelete(null)}
                title={pendingDelete?.op.kind === "delete" ? `Delete slide ${pendingDelete.op.index + 1}?` : ""}
                description="It's removed from this file, with its speaker notes. Crate doesn't keep old versions, so download a copy first if you might want it back."
                footer={
                  <>
                    <Button variant="ghost" onClick={() => setPendingDelete(null)}>
                      Cancel
                    </Button>
                    <Button
                      variant="danger"
                      onClick={() => {
                        const p = pendingDelete!;
                        setPendingDelete(null);
                        void reorder(p.op, p.then, true);
                      }}
                    >
                      Delete slide
                    </Button>
                  </>
                }
              />
              <Menu open={slideMenu !== null} onOpenChange={(o) => !o && setSlideMenu(null)}>
                <MenuTrigger asChild>
                  <span aria-hidden className="pointer-events-none fixed size-0" style={{ left: slideMenu?.x ?? 0, top: slideMenu?.y ?? 0 }} />
                </MenuTrigger>
                {slideMenu ? <SlideMenuItems index={slideMenu.index} count={count} onOp={reorder} /> : <MenuContent>{null}</MenuContent>}
              </Menu>
              {html && textOpen ? (
                <section aria-label="Slide text" className="max-h-[38%] shrink-0 overflow-auto border-t border-line-subtle bg-surface px-5 py-3 text-sm text-ink">
                  <SlideText slide={slide} />
                </section>
              ) : null}
              <div data-reader-hide className="flex h-11 shrink-0 items-center gap-1 border-t border-line-subtle bg-raised px-2 text-xs">
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  {html ? (
                    <ToolbarToggle pressed={textOpen} onClick={() => setTextOpen(!textOpen)} label="Notes and text">
                      <NotebookText size={14} aria-hidden /> <span className="max-sm:sr-only">{slide.notes ? "Notes" : "Text"}</span>
                    </ToolbarToggle>
                  ) : null}
                  {slide.hidden ? <span className="truncate rounded-xs bg-sunken px-1.5 py-0.5 font-medium text-ink-2">Hidden in slideshows</span> : null}
                </div>
                <IconButton label="Previous slide" size="sm" disabled={current === 0} onClick={() => go(current - 1)}>
                  <ChevronLeft size={16} aria-hidden />
                </IconButton>
                <form
                  className="flex items-center gap-1.5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const v = Number(new FormData(e.currentTarget).get("slide"));
                    if (Number.isFinite(v)) go(v - 1);
                  }}
                >
                  <label className="sr-only" htmlFor="slide-number">
                    Slide number
                  </label>
                  <input id="slide-number" name="slide" key={current} defaultValue={current + 1} inputMode="numeric" className="h-7 w-10 rounded-sm border border-line bg-surface text-center tabular-nums text-ink outline-none focus-visible:shadow-focus" />
                  <Meta>of {count}</Meta>
                </form>
                <span aria-live="polite" className="sr-only">
                  Slide {slide.n} of {count}
                </span>
                <IconButton label="Next slide" size="sm" disabled={current >= count - 1} onClick={() => go(current + 1)}>
                  <ChevronRight size={16} aria-hidden />
                </IconButton>
                <span className="flex-1" />
              </div>
            </div>
          </div>
        )}
      </div>

      {presenting && html ? (
        <SlideShow
          bytes={presenting.bytes}
          deck={deck}
          html={html}
          start={current}
          presenter={presenting.win}
          onClose={(i) => {
            setPresenting(null);
            setCurrent(i);
          }}
        />
      ) : null}
      {pdfDialog ? (
        <PdfCopyDialog
          file={file}
          busy={pdfCopy.busy}
          onClose={() => setPdfDialog(false)}
          onConfirm={() => void pdfCopy.run(deck, html).then(() => setPdfDialog(false))}
        />
      ) : null}
    </ViewerFrame>
  );
}

/** Duplicate, move and delete, shared by the toolbar's Slide menu and the filmstrip's right-click menu. */
function SlideMenuItems({ index, count, onOp }: { index: number; count: number; onOp: (op: SlideOp, then: number) => Promise<void> | void }) {
  return (
    <MenuContent label={`Slide ${index + 1}`}>
      <MenuItem icon={<Copy size={14} aria-hidden />} onSelect={() => void onOp({ kind: "duplicate", index }, index + 1)}>
        Duplicate slide
      </MenuItem>
      <MenuItem icon={<ArrowUp size={14} aria-hidden />} disabled={index === 0} onSelect={() => void onOp({ kind: "move", from: index, to: index - 1 }, index - 1)}>
        Move up <span className="ml-auto pl-6 text-xs text-ink-3">Alt ↑</span>
      </MenuItem>
      <MenuItem icon={<ArrowDown size={14} aria-hidden />} disabled={index >= count - 1} onSelect={() => void onOp({ kind: "move", from: index, to: index + 1 }, index + 1)}>
        Move down <span className="ml-auto pl-6 text-xs text-ink-3">Alt ↓</span>
      </MenuItem>
      <MenuSeparator />
      <MenuItem icon={<Trash2 size={14} aria-hidden />} danger disabled={count < 2} onSelect={() => void onOp({ kind: "delete", index }, Math.min(index, count - 2))}>
        Delete slide
      </MenuItem>
    </MenuContent>
  );
}
