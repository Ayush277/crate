"use client";

import { parseAnnotationSet } from "@crate/file-core";
import { Button, cx, EmptyState, inputClass, NameText, Segmented, useToast } from "@crate/ui";
import { BookOpen, Highlighter, LayoutDashboard, Loader2, NotebookPen, Plug, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { useLibrary } from "@/components/library/library-context";
import { useShell } from "@/components/shell/shell-context";
import { describeError } from "@/lib/library/import";
import { fileHref } from "@/lib/places";
import { markedText, type MarkedText } from "@/lib/pdf/marked-text";
import { clock, type SavedFile } from "@/lib/saved/model";
import { askSpot } from "@/lib/spot";
import { cardText, newId, serializeCanvas, type CanvasNode } from "@/lib/canvas/model";
import { APPS } from "@/lib/saved/outside";
import { OutsideDialog, useFreshOutside, useOutside } from "./outside-apps";

interface Card {
  id: string;
  text: string;
  note: string;
  from: string;
  where: string;
  open: (() => void) | null;
  url?: string;
}
/** More cards than this and a board is hard to read. */
const BOARD = 60;
/** Shown at first; the rest come when asked. */
const STEP = 150;
/** Read once per file and set of marks: going through long PDFs takes a moment. */
const known = new Map<string, MarkedText[]>();

/** Everything a person highlighted, wherever it is: PDFs, saved pages and moments of videos. Each opens its exact place. */
export function MarksView({ saved }: { saved: SavedFile }) {
  const { snapshot, status, getBytes, annotations, createFile } = useLibrary();
  const { navigate } = useShell();
  const toast = useToast();
  const [pdfs, setPdfs] = useState<{ file: { id: string; name: string }; marks: MarkedText[] }[] | null>(null);
  const outside = useOutside();
  useFreshOutside(outside);
  const [connecting, setConnecting] = useState(false);
  const [show, setShow] = useState<"marks" | "papers">("marks");
  const [find, setFind] = useState("");
  const [more, setMore] = useState(STEP);
  const files = snapshot.files;
  useEffect(() => {
    if (status.state !== "ready") return;
    let gone = false;
    void (async () => {
      const out: { file: { id: string; name: string }; marks: MarkedText[] }[] = [];
      for (const f of files.filter((x) => x.formatId === "pdf" && x.trashedAt === null)) {
        if (gone) return;
        const { set } = parseAnnotationSet(await annotations.get(f.id).catch(() => null));
        if (!set?.annotations.length) continue;
        const key = `${f.id}:${f.modifiedAt}:${set.annotations.map((a) => a.id).join()}`;
        const marks = known.get(key) ?? (await getBytes(f).then((b) => (b ? markedText(b, set.annotations) : [])).catch(() => []));
        known.set(key, marks);
        if (marks.length) out.push({ file: f, marks });
      }
      if (!gone) setPdfs(out);
    })();
    return () => {
      gone = true;
    };
  }, [files, status.state, annotations, getBytes]);

  const web = (url: string) => (url ? () => void window.open(url, "_blank", "noopener,noreferrer") : null);
  const all: Card[] = [
    ...(pdfs ?? []).flatMap(({ file, marks }) => marks.map((m) => ({ id: m.id, text: m.text, note: "", from: file.name, where: `Page ${m.page}`, open: () => (askSpot(file.id, { page: m.page, ...(m.note ? {} : { text: m.text }) }), navigate(fileHref(file.id))) }))),
    ...saved.items.flatMap((it) => it.lines.map((l) => ({ id: l.id, text: l.text, note: l.note, from: it.title, where: "", open: () => navigate(`/app/saved/?id=${it.id}`) }))),
    ...saved.items.flatMap((it) => it.marks.filter((m) => m.text).map((m) => ({ id: m.id, text: m.text, note: "", from: it.title, where: clock(m.at), open: () => navigate(`/app/saved/?id=${it.id}&at=${m.at}`) }))),
    ...(outside.value?.sources ?? []).flatMap((o) => o.lines.map((l) => ({ id: l.id, text: l.text, note: l.note, from: o.title, where: l.where || APPS[o.app].name, open: web(o.url), url: o.url }))),
  ];
  const has = (...t: string[]) => find.trim().toLowerCase().split(/\s+/).every((w) => t.join(" ").toLowerCase().includes(w));
  const cards = all.filter((c) => has(c.text, c.note, c.from));
  const papers = (outside.value?.sources ?? []).filter((o) => o.paper);
  const listed = papers.filter((o) => has(o.title, o.by, o.about));
  const board = async () => {
    const nodes = cards.slice(0, BOARD).map((c, i): CanvasNode => ({ id: newId(), type: "text", text: cardText(c.from, [c.text, c.note, [c.where, c.url].filter(Boolean).join(" · ")].filter(Boolean).join("\n\n")), x: (i % 4) * 320, y: Math.floor(i / 4) * 260, width: 290, height: 230 }));
    try {
      const rec = await createFile("Highlights.canvas", null, new Blob([serializeCanvas({ nodes, edges: [] })], { type: "application/json" }));
      if (cards.length > BOARD) toast.show({ message: `The first ${BOARD} are on the board. Search first to choose which.` });
      navigate(fileHref(rec.id));
    } catch (e) {
      toast.show({ message: describeError(e), tone: "danger" });
    }
  };
  const keep = async () => {
    const by = new Map<string, Card[]>();
    for (const c of cards) by.set(c.from, [...(by.get(c.from) ?? []), c]);
    const md = `# Highlights\n${[...by].map(([from, list]) => `\n## ${from}\n\n${list.map((c) => `> ${c.text}\n>\n> ${c.where || "Saved page"}${c.note ? `\n\n${c.note}` : ""}\n`).join("\n")}`).join("")}`;
    try {
      const rec = await createFile("Highlights.md", null, new Blob([md], { type: "text/markdown" }));
      toast.show({ message: `Saved as ${rec.name}.`, action: { label: "Open", onClick: () => navigate(fileHref(rec.id)) } });
    } catch (e) {
      toast.show({ message: describeError(e), tone: "danger" });
    }
  };
  const dialog = connecting ? <OutsideDialog kept={outside} onClose={() => setConnecting(false)} /> : null;
  const connect = (
    <Button size="sm" variant="ghost" disabled={!outside.value} icon={<Plug size={13} aria-hidden />} onClick={() => setConnecting(true)}>
      Readwise and Zotero
    </Button>
  );
  if (!all.length && !papers.length)
    return (
      <>
        {pdfs === null ? (
          <p role="status" className="flex items-center gap-2 py-10 text-sm text-ink-2">
            <Loader2 size={14} aria-hidden className="animate-spin motion-reduce:animate-none" /> Looking through your PDFs…
          </p>
        ) : (
          <EmptyState icon={<Highlighter size={20} aria-hidden />} title="No highlights yet" actions={connect}>
            Highlight words in a PDF or a saved page, or write a note while a video plays. They all come here, and each opens its exact place.
          </EmptyState>
        )}
        {dialog}
      </>
    );
  const onPapers = show === "papers" && papers.length > 0;
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm text-ink-2">
        {papers.length ? (
          <Segmented
            label="Highlights or papers"
            value={onPapers ? "papers" : "marks"}
            onValueChange={setShow}
            options={[
              { value: "marks", label: `Highlights ${all.length}` },
              { value: "papers", label: `Papers ${papers.length}` },
            ]}
          />
        ) : (
          <span>{pdfs === null ? "Looking through your PDFs…" : `${cards.length} ${cards.length === 1 ? "highlight" : "highlights"}`}</span>
        )}
        <div className="relative w-[150px]">
          <Search size={13} aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-3" />
          <input aria-label="Search them" placeholder="Search" value={find} onChange={(e) => (setFind(e.target.value), setMore(STEP))} className={cx(inputClass, "h-8 pl-7 text-sm")} />
        </div>
        <span className="flex-1" />
        {onPapers ? null : (
          <>
            <Button size="sm" variant="ghost" disabled={!cards.length} icon={<LayoutDashboard size={13} aria-hidden />} onClick={() => void board()}>
              Put on a board
            </Button>
            <Button size="sm" variant="ghost" disabled={!cards.length} icon={<NotebookPen size={13} aria-hidden />} onClick={() => void keep()}>
              Save as a note
            </Button>
          </>
        )}
        {connect}
      </div>
      {onPapers ? (
        <ul className="divide-y divide-line-subtle rounded-xl bg-surface shadow-1">
          {listed.slice(0, more).map((o) => (
            <li key={o.id} className="px-4 py-3">
              <div className="flex items-start gap-3">
                <BookOpen size={15} aria-hidden className="mt-0.5 shrink-0 text-ink-3" />
                <div className="min-w-0 flex-1">
                  {o.url ? (
                    <a href={o.url} target="_blank" rel="noreferrer noopener" className="rounded-xs text-sm font-medium text-ink outline-none hover:text-accent focus-visible:shadow-focus">
                      {o.title}
                    </a>
                  ) : (
                    <span className="text-sm font-medium text-ink">{o.title}</span>
                  )}
                  <p className="text-xs text-ink-2">{[o.by, o.lines.length ? `${o.lines.length} ${o.lines.length === 1 ? "highlight" : "highlights"}` : ""].filter(Boolean).join(" · ")}</p>
                  {o.about ? (
                    <details className="mt-1 text-sm text-ink-2">
                      <summary className="w-fit cursor-pointer rounded-xs text-xs text-accent outline-none focus-visible:shadow-focus">What it says</summary>
                      <p className="mt-1 max-w-[70ch]">{o.about}</p>
                    </details>
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="columns-1 gap-3 sm:columns-2 lg:columns-3">
          {cards.slice(0, more).map((c) => (
            <li key={c.id} className="mb-3 break-inside-avoid">
              <Mark card={c} />
            </li>
          ))}
        </ul>
      )}
      {(onPapers ? listed : cards).length > more ? (
        <Button className="mx-auto mt-3" onClick={() => setMore(more + STEP)}>
          Show more
        </Button>
      ) : null}
      {(onPapers ? listed : cards).length ? null : <p className="py-8 text-center text-sm text-ink-2">Nothing matches “{find.trim()}”.</p>}
      {dialog}
    </>
  );
}

function Mark({ card: c }: { card: Card }) {
  const inside = (
    <>
      <span className="block border-l-2 border-[#e2b400] pl-2.5 text-sm text-ink">
        <span className="line-clamp-[8] whitespace-pre-line">{c.text}</span>
      </span>
      {c.note ? <span className="mt-2 block text-sm text-ink-2">{c.note}</span> : null}
      <span className="mt-2.5 flex items-center gap-1.5 text-xs text-ink-2">
        <NameText name={c.from} className="min-w-0" />
        {c.where ? <span className="shrink-0 rounded-xs bg-accent/10 px-1.5 font-medium tabular-nums text-accent">{c.where}</span> : null}
      </span>
    </>
  );
  const look = "w-full rounded-xl bg-surface p-3.5 text-left shadow-1";
  return c.open ? (
    <button type="button" onClick={c.open} className={cx(look, "outline-none transition-shadow hover:shadow-2 focus-visible:shadow-focus")}>
      {inside}
    </button>
  ) : (
    <div className={look}>{inside}</div>
  );
}
