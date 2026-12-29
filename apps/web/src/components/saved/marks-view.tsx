"use client";

import { parseAnnotationSet } from "@crate/file-core";
import { Button, EmptyState, NameText, useToast } from "@crate/ui";
import { Highlighter, Loader2, NotebookPen } from "lucide-react";
import { useEffect, useState } from "react";
import { useLibrary } from "@/components/library/library-context";
import { useShell } from "@/components/shell/shell-context";
import { describeError } from "@/lib/library/import";
import { fileHref } from "@/lib/places";
import { markedText, type MarkedText } from "@/lib/pdf/marked-text";
import { clock, type SavedFile } from "@/lib/saved/model";
import { askSpot } from "@/lib/spot";

interface Card {
  id: string;
  text: string;
  note: string;
  from: string;
  where: string;
  open: () => void;
}
/** Read once per file and set of marks: going through long PDFs takes a moment. */
const known = new Map<string, MarkedText[]>();

/** Everything a person highlighted, wherever it is: PDFs, saved pages and moments of videos. Each opens its exact place. */
export function MarksView({ saved }: { saved: SavedFile }) {
  const { snapshot, status, getBytes, annotations, createFile } = useLibrary();
  const { navigate } = useShell();
  const toast = useToast();
  const [pdfs, setPdfs] = useState<{ file: { id: string; name: string }; marks: MarkedText[] }[] | null>(null);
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

  const cards: Card[] = [
    ...(pdfs ?? []).flatMap(({ file, marks }) => marks.map((m) => ({ id: m.id, text: m.text, note: "", from: file.name, where: `Page ${m.page}`, open: () => (askSpot(file.id, { page: m.page, ...(m.note ? {} : { text: m.text }) }), navigate(fileHref(file.id))) }))),
    ...saved.items.flatMap((it) => it.lines.map((l) => ({ id: l.id, text: l.text, note: l.note, from: it.title, where: "", open: () => navigate(`/app/saved/?id=${it.id}`) }))),
    ...saved.items.flatMap((it) => it.marks.filter((m) => m.text).map((m) => ({ id: m.id, text: m.text, note: "", from: it.title, where: clock(m.at), open: () => navigate(`/app/saved/?id=${it.id}&at=${m.at}`) }))),
  ];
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
  if (!cards.length)
    return pdfs === null ? (
      <p role="status" className="flex items-center gap-2 py-10 text-sm text-ink-2">
        <Loader2 size={14} aria-hidden className="animate-spin motion-reduce:animate-none" /> Looking through your PDFs…
      </p>
    ) : (
      <EmptyState icon={<Highlighter size={20} aria-hidden />} title="No highlights yet">
        Highlight words in a PDF or a saved page, or write a note while a video plays. They all come here, and each opens its exact place.
      </EmptyState>
    );
  return (
    <>
      <div className="mb-3 flex items-center justify-between text-sm text-ink-2">
        <span>{pdfs === null ? "Looking through your PDFs…" : `${cards.length} ${cards.length === 1 ? "highlight" : "highlights"}`}</span>
        <Button size="sm" variant="ghost" icon={<NotebookPen size={13} aria-hidden />} onClick={() => void keep()}>
          Save them as a note
        </Button>
      </div>
      <ul className="columns-1 gap-3 sm:columns-2 lg:columns-3">
        {cards.map((c) => (
          <li key={c.id} className="mb-3 break-inside-avoid">
            <button type="button" onClick={c.open} className="w-full rounded-xl bg-surface p-3.5 text-left shadow-1 outline-none transition-shadow hover:shadow-2 focus-visible:shadow-focus">
              <span className="block border-l-2 border-[#e2b400] pl-2.5 text-sm text-ink">
                <span className="line-clamp-[8]">{c.text}</span>
              </span>
              {c.note ? <span className="mt-2 block text-sm text-ink-2">{c.note}</span> : null}
              <span className="mt-2.5 flex items-center gap-1.5 text-xs text-ink-2">
                <NameText name={c.from} className="min-w-0" />
                {c.where ? <span className="shrink-0 rounded-xs bg-accent/10 px-1.5 font-medium tabular-nums text-accent">{c.where}</span> : null}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
