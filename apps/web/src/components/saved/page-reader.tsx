"use client";

import type { FileRecord } from "@crate/file-core";
import { Button, IconButton, useToast } from "@crate/ui";
import { BookOpen, FileText, Highlighter, Loader2, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { PickFiles } from "@/components/library/pick-files";
import { useLibrary } from "@/components/library/library-context";
import { previewBase } from "@/components/viewers/text-viewer";
import { domMatches, revealRange, showLines } from "@/lib/find";
import { describeError } from "@/lib/library/import";
import { changeItem, type SavedItem } from "@/lib/saved/model";
import { pageText, READER } from "@/lib/saved/page-text";
import { spotPatterns } from "@/lib/spot";
import type { Change } from "./saved-parts";

const FOLDER = "Saved pages";

/** A web page as clean words, kept in Crate: it reads offline, and sentences can be highlighted. */
export function PageReader({ item, change }: { item: SavedItem; change: Change }) {
  const { snapshot, getBytes, createFile, createFolder } = useLibrary();
  const toast = useToast();
  const file = snapshot.files.find((f) => f.id === item.fileId && f.trashedAt === null) ?? null;
  const [state, setState] = useState<{ busy: boolean; problem: string }>({ busy: false, problem: "" });
  const [picking, setPicking] = useState(false);
  const [read, setRead] = useState<{ of: string; text: string } | null>(null);
  const [picked, setPicked] = useState<{ text: string; x: number; y: number } | null>(null);
  const body = useRef<HTMLElement>(null);
  const of = file ? `${file.id}:${file.modifiedAt}` : "";
  useEffect(() => {
    if (!file) return;
    let gone = false;
    void getBytes(file).then(async (b) => {
      const text = (await b?.text()) ?? "";
      if (!gone) setRead({ of, text });
    });
    return () => {
      gone = true;
    };
    // `of` stands for the file and its contents.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [of, getBytes]);
  const text = read && read.of === of ? read.text : null;

  const rangeOf = (words: string) => (body.current ? spotPatterns(words).map((p) => domMatches(body.current!, new RegExp(p.source, "giu"), { joinBlocks: true })[0]).find(Boolean) : undefined);
  useEffect(() => {
    if (text === null) return;
    const t = window.setTimeout(() => showLines(item.lines.flatMap((l) => rangeOf(l.text) ?? [])), 60);
    return () => {
      window.clearTimeout(t);
      showLines([]);
    };
  }, [text, item.lines]);

  const fetchIt = async () => {
    setState({ busy: true, problem: "" });
    try {
      const got = await pageText(item.url);
      const title = got.title || item.title;
      const had = snapshot.folders.find((f) => f.name === FOLDER && f.parentId === null && !f.trashedAt);
      const made = had ?? (await createFolder(FOLDER, null));
      const words = `# ${title.replace(/[\\`*_[\]<>#]/g, "\\$&")}\n\nSaved from <${item.url}> on ${new Date().toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}.\n\n${got.text.replace(/^# .+\n+/, "")}\n`;
      const rec = await createFile(`${title.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 100) || "Web page"}.md`, "error" in made ? null : made.id, new Blob([words], { type: "text/markdown" }));
      await change((s) => changeItem(s, item.id, { fileId: rec.id, title }));
      setState({ busy: false, problem: "" });
    } catch (e) {
      setState({ busy: false, problem: describeError(e) });
    }
  };
  const use = (f: FileRecord) => void change((s) => changeItem(s, item.id, { fileId: f.id }));
  const keep = () => {
    if (!picked) return;
    const line = { id: crypto.randomUUID(), text: picked.text, note: "" };
    setPicked(null);
    window.getSelection()?.removeAllRanges();
    void change((s) => changeItem(s, item.id, { lines: [...(s.items.find((x) => x.id === item.id)?.lines ?? []), line] })).catch((e: unknown) => toast.show({ message: describeError(e), tone: "danger" }));
  };

  if (!file)
    return (
      <div className="rounded-xl bg-surface p-6 shadow-1">
        <h3 className="text-md font-semibold text-ink">Read it here, without the clutter</h3>
        <p className="mt-1 max-w-[60ch] text-sm text-ink-2">
          Crate keeps the words of the page as a note in {FOLDER}, so it opens without internet and you can highlight it. To fetch it, the page&apos;s address goes to {READER}. Don&apos;t use it for private pages.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="primary" disabled={state.busy} icon={state.busy ? <Loader2 size={14} aria-hidden className="animate-spin motion-reduce:animate-none" /> : <BookOpen size={14} aria-hidden />} onClick={() => void fetchIt()}>
            {state.busy ? "Fetching the page…" : "Get the page"}
          </Button>
          <Button icon={<FileText size={14} aria-hidden />} onClick={() => setPicking(true)}>
            Use a page I saved
          </Button>
        </div>
        {state.problem ? <p role="alert" className="mt-3 max-w-[60ch] text-sm text-danger">{state.problem}</p> : null}
        {picking ? <PickFiles title="Choose the saved page" accept={(f) => f.formatId === "md" || f.formatId === "txt"} action="Use it" onPick={([f]) => f && use(f)} onClose={() => setPicking(false)} /> : null}
      </div>
    );
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_260px]">
      <article
        ref={body}
        className="crate-md relative rounded-xl bg-surface px-6 py-8 shadow-1 md:px-10"
        onPointerUp={() => {
          // After the browser has settled what's selected.
          window.setTimeout(() => {
            const s = window.getSelection();
            const words = s?.toString().replace(/\s+/g, " ").trim() ?? "";
            const box = body.current?.getBoundingClientRect();
            if (!s || s.isCollapsed || words.length < 3 || !box || !body.current?.contains(s.anchorNode)) return setPicked(null);
            const r = s.getRangeAt(0).getBoundingClientRect();
            setPicked({ text: words.slice(0, 2000), x: Math.min(Math.max(r.left + r.width / 2 - box.left, 60), box.width - 60), y: r.top - box.top });
          });
        }}
      >
        {picked ? (
          <span className="absolute z-10 -translate-x-1/2 -translate-y-full pb-1.5" style={{ left: picked.x, top: picked.y }} onPointerUp={(e) => e.stopPropagation()}>
            <Button size="sm" variant="primary" icon={<Highlighter size={13} aria-hidden />} onPointerDown={(e) => e.preventDefault()} onClick={keep}>
              Highlight
            </Button>
          </span>
        ) : null}
        {text === null ? <p className="text-sm text-ink-2">Opening…</p> : <ReactMarkdown remarkPlugins={[remarkGfm]} components={previewBase} skipHtml>{text}</ReactMarkdown>}
      </article>
      <aside aria-label="Highlights" className="lg:sticky lg:top-3">
        <h3 className="text-sm font-semibold text-ink">Highlights</h3>
        {item.lines.length ? (
          <ul className="mt-2 space-y-2">
            {item.lines.map((l) => (
              <li key={l.id} className="group rounded-lg bg-surface p-3 shadow-1">
                <button type="button" className="line-clamp-5 w-full border-l-2 border-[#e2b400] pl-2.5 text-left text-sm text-ink outline-none focus-visible:shadow-focus" onClick={() => ((r) => r && revealRange(r))(rangeOf(l.text))}>
                  {l.text}
                </button>
                <span className="mt-1.5 flex items-center gap-1">
                  <input
                    aria-label="Your note"
                    placeholder="Add a note"
                    defaultValue={l.note}
                    onBlur={(e) => e.target.value !== l.note && void change((s) => ({ ...s, items: s.items.map((x) => (x.id === item.id ? { ...x, lines: x.lines.map((y) => (y.id === l.id ? { ...y, note: e.target.value } : y)) } : x)) }))}
                    className="h-6 min-w-0 flex-1 rounded-sm bg-transparent px-1 text-xs text-ink-2 outline-none placeholder:text-ink-3 focus:bg-sunken"
                  />
                  <IconButton label="Remove this highlight" size="xs" onClick={() => void change((s) => ({ ...s, items: s.items.map((x) => (x.id === item.id ? { ...x, lines: x.lines.filter((y) => y.id !== l.id) } : x)) }))}>
                    <Trash2 size={12} aria-hidden />
                  </IconButton>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-sm text-ink-2">Select a sentence and press Highlight. It&apos;s kept here with the page.</p>
        )}
      </aside>
    </div>
  );
}
