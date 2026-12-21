"use client";

import { formatBytes } from "@crate/file-core";
import { Button, cx, Dialog, IconButton, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, useToast } from "@crate/ui";
import { ArrowDown, ArrowUp, ChevronDown, ChevronLeft, ChevronRight, Copy, Download, EyeOff, FileText, GalleryVertical, Pencil, Play, Save, Trash2 } from "lucide-react";
import { useLibrary } from "@/components/library/library-context";
import { applyTextEdits, changeSlides, readEditable, type EditSlide, type SlideOp } from "@/lib/slides/edit";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { downloadBlob } from "@/lib/download";
import { DeckError, outlineMarkdown, readDeck, type Deck, type SlideOutline } from "@/lib/slides/outline";
import { PREVIEW_LIMIT_BYTES, renderSlides, slideDocument } from "@/lib/slides/preview";
import { OpenChoiceDialog, PdfCopyDialog, shouldAskHowToOpen, usePdfCopy } from "./slides-pdf";
import { Meta, Sep, ViewerError, ViewerFrame, ViewerNotice, ViewSwitch, type ViewerProps } from "./frame";

type Previews = { state: "ready"; html: string[] } | { state: "off"; reason: "large" } | { state: "failed"; message: string } | { state: "loading" };
type Load = { state: "loading" } | { state: "error"; title: string; detail: string } | { state: "ready"; deck: Deck };

/** One slide, drawn in a sandboxed iframe (no scripts, no network) and scaled to the given width. */
function SlideFrame({ html, deck, width, className }: { html: string; deck: Deck; width: number; className?: string }) {
  const scale = width / deck.width;
  return (
    <div className={cx("relative overflow-hidden bg-white", className)} style={{ width, height: deck.height * scale }}>
      <iframe
        // The outline beside it is the accessible version of this slide.
        aria-hidden
        tabIndex={-1}
        title="Slide preview"
        sandbox=""
        referrerPolicy="no-referrer"
        srcDoc={slideDocument(html)}
        className="pointer-events-none absolute left-0 top-0 origin-top-left border-0"
        style={{ width: deck.width, height: deck.height, transform: `scale(${scale})` }}
      />
    </div>
  );
}

/** Mounts its slide only while near the viewport, so long decks don't build hundreds of iframes. */
function LazyThumb({ html, deck, root }: { html: string | undefined; deck: Deck; root: HTMLElement | null }) {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || !root) return;
    const io = new IntersectionObserver(([e]) => setNear(Boolean(e?.isIntersecting)), { root, rootMargin: "400px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [root]);
  const w = 128;
  return (
    <div ref={ref} style={{ width: w, height: (deck.height / deck.width) * w }} className="overflow-hidden rounded-xs border border-line bg-white">
      {near && html !== undefined ? <SlideFrame html={html} deck={deck} width={w - 2} /> : null}
    </div>
  );
}

/** Tracks an element's size. A callback ref, so it works for elements that mount after the first render. */
function useSize<T extends HTMLElement>() {
  const [el, setEl] = useState<T | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e && setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [setEl, size] as const;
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

const slideName = (s: SlideOutline) => s.title || "Untitled slide";

const PPTX_MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

/** Text boxes and speaker notes of one slide as fields; only changed paragraphs are written back. */
function SlideEditor({ slide, edits, onEdit }: { slide: EditSlide; edits: Record<string, string>; onEdit: (key: string, text: string) => void }) {
  const field = "w-full resize-y rounded-sm border border-line bg-surface px-2 py-1 text-sm text-ink outline-none focus:shadow-focus disabled:opacity-60";
  return (
    <div className="space-y-3">
      {slide.boxes.length === 0 ? <p className="text-xs text-ink-3">This slide has no text boxes.</p> : null}
      {slide.boxes.map((b, i) => (
        <fieldset key={i} className="space-y-1">
          <legend className="mb-1 text-xs font-medium text-ink-2">{b.name}</legend>
          {b.paras.map((p) => (
            <textarea
              key={p.key}
              aria-label={`${b.name}, paragraph`}
              rows={Math.max(1, (edits[p.key] ?? p.text).split("\n").length)}
              disabled={p.locked}
              title={p.locked ? "Has a slide number or date field; edit it in PowerPoint" : undefined}
              value={edits[p.key] ?? p.text}
              onChange={(e) => onEdit(p.key, e.target.value)}
              className={field}
              style={{ marginLeft: p.level * 16, width: `calc(100% - ${p.level * 16}px)` }}
            />
          ))}
        </fieldset>
      ))}
      <fieldset className="space-y-1">
        <legend className="mb-1 text-xs font-medium text-ink-2">Speaker notes</legend>
        {slide.notes.length ? (
          slide.notes.map((p) => (
            <textarea key={p.key} aria-label="Speaker notes paragraph" rows={Math.max(1, (edits[p.key] ?? p.text).split("\n").length)} value={edits[p.key] ?? p.text} onChange={(e) => onEdit(p.key, e.target.value)} className={field} />
          ))
        ) : (
          <p className="text-xs text-ink-3">{slide.hasNotesPage ? "The notes page has no text box." : "This slide has no notes page. Add one in PowerPoint, Keynote or LibreOffice to write notes here."}</p>
        )}
      </fieldset>
    </div>
  );
}

export default function SlidesViewer({ file, blob, editable = false }: ViewerProps & { editable?: boolean }) {
  const [editMode, setEditMode] = useState(false);
  const [editables, setEditables] = useState<EditSlide[] | null>(null);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const { saveContent } = useLibrary();
  const toast = useToast();
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [previews, setPreviews] = useState<Previews>({ state: "loading" });
  const [view, setView] = useState<"slides" | "outline">("slides");
  const [current, setCurrent] = useState(0);
  const [presenting, setPresenting] = useState(false);
  const [rail, setRail] = useState<HTMLElement | null>(null);
  const [stageRef, stage] = useSize<HTMLDivElement>();
  const presentRef = useRef<HTMLDivElement>(null);
  const bytesRef = useRef<ArrayBuffer | null>(null);
  const [slideMenu, setSlideMenu] = useState<{ x: number; y: number; index: number } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{ op: SlideOp; then: number } | null>(null);
  const [asking, setAsking] = useState(() => shouldAskHowToOpen(file.id));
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

  useEffect(() => {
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
  }, [blob, draw]);

  useEffect(() => {
    if (!editMode) return;
    let cancelled = false;
    blob
      .arrayBuffer()
      .then(readEditable)
      .then(
        (s) => !cancelled && setEditables(s),
        (e) => {
          if (cancelled) return;
          setEditMode(false);
          toast.show({ message: `This deck's text can't be edited here. ${e instanceof Error ? e.message : ""}`, tone: "danger" });
        },
      );
    return () => {
      cancelled = true;
    };
  }, [blob, editMode, toast]);

  useEffect(() => {
    const onChange = () => setPresenting(document.fullscreenElement === presentRef.current && presentRef.current !== null);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  useEffect(() => {
    if (presenting) presentRef.current?.focus();
  }, [presenting]);

  // Keep the selected thumbnail in view.
  useEffect(() => {
    rail?.querySelector(`[data-slide="${current}"]`)?.scrollIntoView({ block: "nearest" });
  }, [current, rail]);

  if (load.state === "loading") return <p className="p-6 text-sm text-ink-3" role="status">Opening presentation…</p>;
  if (load.state === "error") return <ViewerError file={file} title={load.title}>{load.detail}</ViewerError>;

  const { deck } = load;
  const count = deck.slides.length;
  const slide = deck.slides[current]!;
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

  const present = async () => {
    try {
      await presentRef.current?.requestFullscreen();
    } catch {
      /* Fullscreen can be refused (e.g. inside an iframe); the slide view still works. */
    }
  };

  const changed = Object.keys(edits).length;
  const saveEdits = async () => {
    setSaving(true);
    try {
      const out = await applyTextEdits(await blob.arrayBuffer(), edits);
      await saveContent(file, new Blob([out], { type: PPTX_MIME }), file.modifiedAt);
      setEdits({});
      toast.show({ message: `Saved ${changed} ${changed === 1 ? "change" : "changes"} to “${file.name}”.` });
    } catch (e) {
      toast.show({ message: `Couldn't save. ${e instanceof Error ? e.message : ""}`, tone: "danger" });
    } finally {
      setSaving(false);
    }
  };
  const onEdit = (key: string, text: string) =>
    setEdits((all) => {
      const original = editables?.flatMap((s) => [...s.boxes.flatMap((b) => b.paras), ...s.notes]).find((p) => p.key === key)?.text;
      const next = { ...all };
      if (text === original) delete next[key];
      else next[key] = text;
      return next;
    });
  const editSlide = editables?.[current] ?? null;

  const reorder = async (op: SlideOp, then: number, confirmed = false) => {
    if (changed) return toast.show({ message: "Save or discard your text changes first." });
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
      findable
      toolbar={
        <>
          <ViewSwitch value={view} onChange={setView} label="View" options={[["slides", "Slides"], ["outline", "Outline"]]} />
          <Sep />
          <IconButton label="Previous slide" size="sm" disabled={current === 0} onClick={() => go(current - 1)}>
            <ChevronLeft size={14} aria-hidden />
          </IconButton>
          <IconButton label="Next slide" size="sm" disabled={current >= count - 1} onClick={() => go(current + 1)}>
            <ChevronRight size={14} aria-hidden />
          </IconButton>
          <form
            className="flex items-center gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              const v = Number(new FormData(e.currentTarget).get("slide"));
              if (Number.isFinite(v)) go(v - 1);
            }}
          >
            <label className="sr-only" htmlFor="slide-number">
              Slide number
            </label>
            <input id="slide-number" name="slide" key={current} defaultValue={current + 1} inputMode="numeric" className="h-6 w-10 rounded-xs border border-line bg-surface text-center font-mono text-xs text-ink outline-none focus-visible:shadow-focus" />
            <Meta>of {count}</Meta>
          </form>
          <Sep />
          <Button size="sm" variant="ghost" icon={<Play size={14} aria-hidden />} disabled={!html} onClick={() => void present()}>
            Present
          </Button>
          <Button size="sm" variant="ghost" icon={<FileText size={14} aria-hidden />} disabled={previews.state === "loading" || pdfCopy.busy} onClick={() => setPdfDialog(true)}>
            PDF copy
          </Button>
          <Button size="sm" variant="ghost" icon={<Download size={14} aria-hidden />} onClick={() => downloadBlob(file.name.replace(/\.pptx$/i, "") + " outline.md", new Blob([outlineMarkdown(deck, file.name)], { type: "text/markdown" }))}>
            Save outline
          </Button>
          {editable ? (
            <>
              <Sep />
              <Menu>
                <MenuTrigger asChild>
                  <Button size="sm" variant="ghost" icon={<GalleryVertical size={14} aria-hidden />} disabled={saving}>
                    Slide <ChevronDown size={12} aria-hidden />
                  </Button>
                </MenuTrigger>
                <SlideMenuItems index={current} count={count} onOp={reorder} />
              </Menu>
              <Button size="sm" variant="ghost" icon={<Pencil size={14} aria-hidden />} aria-pressed={editMode} onClick={() => (setEditMode((m) => !m), setView("slides"))} disabled={changed > 0 && editMode}>
                {editMode ? "Done editing" : "Edit text"}
              </Button>
              {editMode ? (
                <>
                  <Button size="sm" variant="primary" icon={<Save size={14} aria-hidden />} disabled={!changed || saving} onClick={() => void saveEdits()}>
                    {saving ? "Saving…" : changed ? `Save ${changed} ${changed === 1 ? "change" : "changes"}` : "Saved"}
                  </Button>
                  {changed ? (
                    <Button size="sm" variant="ghost" onClick={() => setEdits({})}>
                      Discard
                    </Button>
                  ) : null}
                </>
              ) : null}
            </>
          ) : null}
        </>
      }
    >
      <div className="flex h-full min-h-0 flex-col">
        {previews.state === "ready" ? (
          <ViewerNotice tone={smartArt || media ? "warn" : "info"}>
            Approximate preview: fonts, animations, embedded audio and video, and some styling can differ from PowerPoint.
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

        {editMode ? (
          <ViewerNotice>Edit the words on each slide and in its speaker notes. Saving changes only that text inside this file; layout, pictures and animations stay as they are. An edited paragraph takes the formatting of its first word.</ViewerNotice>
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
                    {s.hidden ? <span className="rounded-xs bg-sunken px-1.5 py-0.5 text-[11px] font-medium text-ink-2">Hidden</span> : null}
                  </h3>
                  <SlideText slide={s} />
                </li>
              ))}
            </ol>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1">
            <nav ref={setRail} aria-label="Slides" className="hidden w-[184px] shrink-0 overflow-y-auto border-r border-line-subtle bg-app p-2 md:block">
              <ol className="space-y-2">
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
                      className={cx("flex w-full gap-2 rounded-sm p-1 text-left outline-none transition-[background-color,transform] duration-150 hover:translate-x-0.5 focus-visible:shadow-focus", i === current ? "bg-selected" : "hover:bg-hover")}
                    >
                      <span className="w-5 shrink-0 pt-0.5 text-right font-mono text-[11px] text-ink-3">{s.n}</span>
                      <span className={cx("relative", s.hidden && "opacity-50")}>
                        {html ? <LazyThumb html={html[i]} deck={deck} root={rail} /> : <span className="block w-[128px] truncate text-xs text-ink-2">{slideName(s)}</span>}
                        {s.hidden ? <EyeOff size={12} aria-hidden className="absolute right-1 top-1 text-ink-3" /> : null}
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            </nav>
            <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-auto bg-sunken">
              <div
                ref={stageRef}
                tabIndex={0}
                role="region"
                aria-roledescription="slide"
                aria-label={`Slide ${slide.n} of ${count}: ${slideName(slide)}`}
                onKeyDown={onNavKey}
                className="grid min-h-[240px] flex-1 place-items-center p-4 outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent)]"
              >
                {html?.[current] !== undefined ? (
                  <div key={current} className="crate-enter">
                    <SlideFrame html={html[current]!} deck={deck} width={fit(stage.w - 32, stage.h - 32)} className="shadow-2" />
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
              {editMode ? (
                <section aria-label={`Edit text of slide ${slide.n}`} className="max-h-[50%] shrink-0 overflow-auto border-t border-line-subtle bg-surface px-4 py-3 text-sm text-ink">
                  {editSlide ? <SlideEditor slide={editSlide} edits={edits} onEdit={onEdit} /> : <p role="status" className="text-xs text-ink-3">Reading the slide text…</p>}
                </section>
              ) : null}
              <section aria-label="Slide text" className={cx("shrink-0 border-t border-line-subtle bg-surface px-4 py-3 text-sm text-ink", editMode && "hidden")}>
                <p className="mb-1 flex items-center gap-2 text-xs text-ink-2">
                  <span aria-live="polite">
                    Slide {slide.n} of {count}
                  </span>
                  {slide.hidden ? <span className="rounded-xs bg-sunken px-1.5 py-0.5 font-medium">Hidden in slideshows</span> : null}
                </p>
                {html ? (
                  <details>
                    <summary className="cursor-pointer text-xs font-medium text-ink-2">Text and notes</summary>
                    <div className="mt-2">
                      <SlideText slide={slide} />
                    </div>
                  </details>
                ) : null}
              </section>
            </div>
          </div>
        )}
      </div>

      {/* Fullscreen presentation. Kept mounted so requestFullscreen has an element to promote. */}
      <div
        ref={presentRef}
        tabIndex={-1}
        role="region"
        aria-roledescription="slide"
        aria-label={`Presenting slide ${slide.n} of ${count}: ${slideName(slide)}. Arrow keys move, Escape exits.`}
        onKeyDown={onNavKey}
        onClick={() => go(current + 1)}
        className={cx("bg-black outline-none", presenting ? "grid place-items-center" : "hidden")}
      >
        {presenting && html?.[current] !== undefined ? <SlideFrame html={html[current]!} deck={deck} width={fit(window.innerWidth, window.innerHeight)} /> : null}
      </div>
      {asking ? (
        <OpenChoiceDialog
          file={file}
          editable={editable}
          ready={previews.state !== "loading"}
          busy={pdfCopy.busy}
          onEditor={() => setAsking(false)}
          onPdf={() => void pdfCopy.run(deck, html).then(() => setAsking(false))}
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
