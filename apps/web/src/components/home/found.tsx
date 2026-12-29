"use client";

import { getFormat, type FileRecord } from "@crate/file-core";
import { Button, cx, FileTypeIcon, NameText } from "@crate/ui";
import { ChevronDown, FileText, Loader2, Sparkles, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import { useLibrary } from "@/components/library/library-context";
import { useTextIndex } from "@/components/search/text-index";
import { useShell } from "@/components/shell/shell-context";
import { useT } from "@/lib/i18n";
import { glyphExt } from "@/lib/library/glyph";
import { fileActive, folderMap } from "@/lib/library/ops";
import { updateChecklist } from "@/lib/onboarding";
import { fileHref } from "@/lib/places";
import type { IndexedText } from "@/lib/search/index-db";
import { around, marksIn, spotWords, type DocFound, type FoundLine, type Passage } from "@/lib/search/passages";
import { paintStrip } from "@/lib/search/page-strip";
import { askSpot, columnName, type Spot } from "@/lib/spot";

/** What the box on Home can do with the results: the arrow keys and Enter. */
export interface FoundKeys {
  move: (dir: 1 | -1) => boolean;
  /** Opens the chosen place, or chooses the first one. */
  enter: () => boolean;
}

const FILES = 8;
const PLACES = 3;
const STRIP = 148;
const SLIDES = new Set(["pptx", "ppt", "odp"]);
const SHEETS = new Set(["xlsx", "xls", "ods"]);

/** Words with the found ones marked. */
function Marked({ text, marks }: { text: string; marks: readonly [number, number][] }) {
  const out: ReactNode[] = [];
  let at = 0;
  marks.forEach(([s, e]) => {
    if (s > at) out.push(text.slice(at, s));
    out.push(
      <mark key={s} className="crate-found">
        {text.slice(s, e)}
      </mark>,
    );
    at = e;
  });
  out.push(text.slice(at));
  return <>{out}</>;
}

/** A line of a Markdown file without its signs, so it reads the way the file looks. */
const withoutSigns = (s: string) =>
  s
    .replace(/^\s*(?:#{1,6}\s+|>\s?|[-*+]\s+(?:\[[ xX]\]\s+)?)/, "")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__|`|~~)(.+?)\1/g, "$2")
    .replace(/(^|\W)[*_]([^*_]+)[*_](?=\W|$)/g, "$1$2");

function cellsOf(text: string, formatId: string): string[] {
  if (formatId === "md") return text.trim().replace(/^\||\|$/g, "").split("|").map((c) => withoutSigns(c.trim()));
  if (text.includes("\t") || (formatId !== "csv" && formatId !== "tsv")) return text.split("\t");
  const by = (text.match(/;/g)?.length ?? 0) > (text.match(/,/g)?.length ?? 0) ? ";" : ",";
  const cells: string[] = [];
  let cell = "";
  let quoted = false;
  for (const c of text) {
    if (c === '"') quoted = !quoted;
    else if (c === by && !quoted) {
      cells.push(cell);
      cell = "";
    } else cell += c;
  }
  return [...cells, cell].map((c) => c.trim());
}

/** Which cell of a sheet or table was found, and which columns to show around it. */
function rowOf(file: FileRecord, line: FoundLine, head: string | undefined, patterns: readonly RegExp[]) {
  const cells = cellsOf(line.text, file.formatId).map((text) => ({ text, marks: marksIn(text, patterns).marks }));
  const heads = head === undefined ? [] : cellsOf(head, file.formatId);
  const hit = Math.max(0, cells.findIndex((c) => c.marks.length));
  const from = hit < 5 ? 0 : hit - 3;
  const shown = [...(from ? [0] : []), ...Array.from({ length: Math.min(cells.length, from + 6) - from }, (_, i) => from + i)].filter((c) => cells[c]!.text.trim() || heads[c]?.trim());
  return { cells, heads, hit, shown };
}

/** Where a place opens: a cell, a page or slide, and the words to mark there. */
function spotOf(file: FileRecord, entry: IndexedText | undefined, p: Passage, patterns: readonly RegExp[]): Spot {
  const line = p.lines[p.best]!;
  const sheet = SHEETS.has(file.formatId);
  if (sheet || file.formatId === "csv" || file.formatId === "tsv") {
    if (sheet && ((entry?.v ?? 1) < 2 || line.at === 0)) return {};
    const { hit } = rowOf(file, line, undefined, patterns);
    const name = entry?.pages[p.index]?.split("\n", 1)[0];
    return { cell: `${columnName(hit)}${sheet ? line.at : line.at + 1}`, ...(sheet && name ? { sheet: name } : {}) };
  }
  const scan = entry?.boxes?.[p.index];
  if (scan) {
    const near = new Set(p.lines.map((l) => l.at));
    const boxes = scan.filter(([at, word]) => near.has(at) && marksIn(word, patterns).words).map(([, , x, y, w, h]): [number, number, number, number] => [x, y, w, h]);
    return { ...(file.formatId === "pdf" ? { page: p.index + 1 } : {}), boxes };
  }
  const words = spotWords(file.formatId === "md" ? { ...line, text: withoutSigns(line.text), marks: marksIn(withoutSigns(line.text), patterns).marks } : line);
  return { ...(p.page ? { page: p.page } : file.formatId === "pdf" ? { page: 1 } : {}), text: words };
}

function whereOf(file: FileRecord, entry: IndexedText | undefined, p: Passage): string {
  const line = p.lines[p.best]!.at;
  if (SHEETS.has(file.formatId)) return (entry?.v ?? 1) < 2 || !line ? "" : `Row ${line}`;
  if (file.formatId === "csv" || file.formatId === "tsv") return `Row ${line + 1}`;
  if (SLIDES.has(file.formatId)) return `Slide ${p.index + 1}`;
  if (file.formatId === "pdf") return `Page ${p.index + 1}`;
  if (p.page) return file.formatId === "epub" ? `Part ${p.page}` : `Page ${p.page}`;
  return "";
}

/** The found lines, set the way they look in their file. */
function Lines({ file, entry, passage, patterns }: { file: FileRecord; entry: IndexedText | undefined; passage: Passage; patterns: readonly RegExp[] }) {
  const page = entry?.pages[passage.index]?.split("\n") ?? [];
  const row = passage.lines.find((l) => l.look === "r");
  if (row && passage.lines.length === 1) {
    const grid = SHEETS.has(file.formatId) || file.formatId === "csv" || file.formatId === "tsv";
    const top = SHEETS.has(file.formatId) ? 1 : 0;
    const { cells, heads, hit, shown } = rowOf(file, row, grid && row.at > top ? page[top] : undefined, patterns);
    return (
      <div className="overflow-hidden rounded-md border border-line">
        <table className="w-full table-fixed border-collapse text-sm">
          <colgroup>
            {shown.map((c) => (
              <col key={c} className={cx(c === hit && shown.length > 2 && "w-[44%] sm:w-[34%]", c !== hit && shown.indexOf(c) > 1 && "max-sm:hidden")} />
            ))}
          </colgroup>
          {heads.length ? (
            <thead>
              <tr className="bg-sunken text-left text-xs text-ink-2">
                {shown.map((c) => (
                  <th key={c} scope="col" className={cx("truncate border-r border-line-subtle px-2.5 py-1.5 font-medium last:border-r-0", c !== hit && shown.indexOf(c) > 1 && "max-sm:hidden")}>
                    {heads[c]}
                  </th>
                ))}
              </tr>
            </thead>
          ) : null}
          <tbody>
            <tr>
              {shown.map((c) => (
                <td key={c} className={cx("break-words border-r border-line-subtle px-2.5 py-2 align-top last:border-r-0", c !== hit && shown.indexOf(c) > 1 && "max-sm:hidden")}>
                  <span className="line-clamp-2">
                    <Marked {...around({ at: 0, look: "p", text: cells[c]!.text, marks: cells[c]!.marks }, 90, 12)} />
                  </span>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    );
  }
  return (
    <>
      {passage.lines.map((l) => {
        const clean = file.formatId === "md" && l.look !== "r" ? withoutSigns(l.text) : null;
        const line = around(clean === null ? l : { ...l, text: clean, marks: marksIn(clean, patterns).marks });
        const list = l.look === "l";
        return (
          <p key={l.at} className={cx("break-words", l.look === "h" ? "text-md font-semibold tracking-[-0.01em] text-ink" : "text-sm leading-6", l.look !== "h" && (l.marks.length ? "text-ink" : "text-ink-2"), list && "relative pl-4")}>
            {list ? <span aria-hidden className="absolute left-0.5 top-[0.6em] size-1 rounded-full bg-ink-3" /> : null}
            <Marked text={line.text} marks={line.marks} />
          </p>
        );
      })}
    </>
  );
}

/** The real page, scan or photo around the found words. Its text is there first, in the same space, until the page is drawn. */
function Strip({ file, entry, passage, patterns, children }: { file: FileRecord; entry: IndexedText | undefined; passage: Passage; patterns: readonly RegExp[]; children: ReactNode }) {
  const { getBytes } = useLibrary();
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [drawn, setDrawn] = useState(false);
  const boxes = entry?.boxes?.[passage.index] ?? null;
  const line = passage.lines[passage.best]!.at;
  const words = patterns.map((p) => p.source).join("|");

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const stop = new AbortController();
    let wait = 0;
    let width = 0;
    const paint = () => {
      if (!canvas.current || el.clientWidth < 40 || el.clientWidth === width) return;
      width = el.clientWidth;
      void paintStrip(canvas.current, { file, page: passage.index + 1, line, patterns, boxes, width, height: STRIP }, getBytes, stop.signal)
        .catch(() => false)
        .then((ok) => !stop.signal.aborted && setDrawn(ok));
    };
    // Only what is on screen is drawn, a moment after the typing stops.
    let seen = false;
    const look = new IntersectionObserver(
      ([e]) => {
        if (!e?.isIntersecting || seen) return;
        seen = true;
        wait = window.setTimeout(paint, 180);
      },
      { rootMargin: "200px" },
    );
    look.observe(el);
    const size = new ResizeObserver(() => {
      if (!seen) return;
      window.clearTimeout(wait);
      wait = window.setTimeout(paint, 180);
    });
    size.observe(el);
    return () => {
      stop.abort();
      window.clearTimeout(wait);
      look.disconnect();
      size.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `words` stands for the patterns, which are made again on every search
  }, [file, passage.index, line, words, boxes, getBytes]);

  return (
    <div ref={box} className="relative overflow-hidden rounded-md border border-line bg-surface" style={{ height: STRIP }}>
      <div className={cx("p-3 transition-opacity duration-200", drawn && "opacity-0")}>{children}</div>
      <canvas ref={canvas} aria-hidden data-paper={file.formatId === "pdf" || undefined} className={cx("crate-strip absolute inset-0 size-full transition-opacity duration-200", drawn ? "opacity-100" : "opacity-0")} />
    </div>
  );
}

/**
 * What the box on Home finds: the exact lines in every file, marked and looking like the file they are
 * in. Plain matching over text already on this device (scans too); no AI is asked.
 */
export function FoundPanel({ query, keys, onClear, className }: { query: string; keys?: Ref<FoundKeys>; onClear: () => void; className?: string }) {
  const t = useT();
  const index = useTextIndex();
  const { snapshot } = useLibrary();
  const { navigate, prefs } = useShell();
  const [more, setMore] = useState<{ of: string; files: number; open: ReadonlySet<string> }>({ of: query, files: FILES, open: new Set() });
  const [chosen, setChosen] = useState<{ of: string; at: number }>({ of: query, at: -1 });
  const root = useRef<HTMLElement>(null);
  const shown = more.of === query ? more : { of: query, files: FILES, open: new Set<string>() };
  const at = chosen.of === query ? chosen.at : -1;

  const byId = useMemo(() => {
    const fm = folderMap(snapshot.folders);
    return new Map(snapshot.files.filter((f) => fileActive(fm, f)).map((f) => [f.id, f]));
  }, [snapshot]);
  const found = useMemo(() => index.find(query), [index, query]);
  const docs = found.docs.filter((d) => byId.has(d.fileId));
  const places = docs.reduce((n, d) => n + d.passages.length, 0);
  const named = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return [...byId.values()].filter((f) => words.every((w) => f.name.toLowerCase().includes(w))).slice(0, 4);
  }, [byId, query]);
  const list = docs.slice(0, shown.files).map((d) => ({ doc: d, passages: shown.open.has(d.fileId) ? d.passages : d.passages.slice(0, PLACES) }));
  const flat = list.flatMap(({ doc, passages }) => passages.map((p) => ({ doc, p })));

  useEffect(() => {
    if (places) updateChecklist({ searched: true });
  }, [places]);

  const open = useCallback(
    (d: DocFound, p: Passage) => {
      const file = byId.get(d.fileId);
      if (!file) return;
      const spot = spotOf(file, index.entries.get(file.id), p, found.patterns);
      if (Object.keys(spot).length) askSpot(file.id, spot);
      navigate(fileHref(file.id));
    },
    [byId, index.entries, found.patterns, navigate],
  );
  const choose = (n: number) => {
    setChosen({ of: query, at: n });
    requestAnimationFrame(() => root.current?.querySelector(`[data-place="${n}"]`)?.scrollIntoView({ block: "nearest" }));
  };
  useImperativeHandle(keys, () => ({
    move: (dir) => {
      if (!flat.length) return false;
      choose(Math.max(0, Math.min(flat.length - 1, at + dir)));
      return true;
    },
    enter: () => {
      const now = flat[at];
      if (now) open(now.doc, now.p);
      else if (flat.length) choose(0);
      return flat.length > 0;
    },
  }));

  const reading = prefs.readText && index.status.ready < index.status.total;
  const quoted = `“${query}”`;
  let n = -1;
  return (
    <section ref={root} aria-label={t("Found in your files")} className={cx("text-left", className)}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <h3 role="status" className="text-md font-semibold text-ink">
          {places ? t(places === 1 ? "1 place in {files}" : "{places} places in {files}", { places, files: docs.length === 1 ? t("1 file") : t("{n} files", { n: docs.length }) }) : t("No file has {words} in it", { words: quoted })}
        </h3>
        {reading ? (
          <span className="flex items-center gap-1.5 text-xs text-ink-2">
            <Loader2 size={12} aria-hidden className="animate-spin motion-reduce:animate-none" />
            {t("Still reading: {ready} of {total} files", { ready: index.status.ready, total: index.status.total })}
          </span>
        ) : (
          <span className="text-xs text-ink-3">{t("Matched word for word, without AI")}</span>
        )}
        <span className="ml-auto flex items-center gap-1">
          <Button size="sm" variant="ghost" icon={<Sparkles size={14} aria-hidden />} onClick={() => navigate(`/app/ask/?q=${encodeURIComponent(query)}`)}>
            {t("Ask AI")}
          </Button>
          <Button size="sm" variant="ghost" icon={<X size={14} aria-hidden />} onClick={onClear}>
            {t("Clear search")}
          </Button>
        </span>
      </div>
      {found.match === "most" && places ? <p className="mt-1 text-sm text-ink-2">{t("No file has all of those words. These come closest.")}</p> : null}
      {!prefs.readText ? (
        <p className="mt-1 text-sm text-ink-2">
          {t("Reading the text inside files is turned off.")}{" "}
          <Link href="/app/settings/ai/" className="font-medium text-ink underline underline-offset-2">
            {t("Turn it on")}
          </Link>
        </p>
      ) : null}
      {named.length ? (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs text-ink-3">{t("In the name")}</span>
          {named.map((f) => (
            <Link key={f.id} href={fileHref(f.id)} className="flex h-8 max-w-full items-center gap-2 rounded-full border border-line bg-surface px-3 text-sm outline-none transition-colors hover:bg-hover focus-visible:shadow-focus">
              <FileTypeIcon ext={glyphExt(f.name, f.formatId)} family={getFormat(f.formatId).family} size={15} />
              <NameText name={f.name} className="min-w-0 max-w-[240px]" />
            </Link>
          ))}
        </div>
      ) : null}
      {!places && !named.length ? (
        <div className="mt-6 grid place-items-center gap-2 rounded-xl border border-dashed border-line py-10 text-center text-sm text-ink-2">
          <FileText size={20} aria-hidden className="text-ink-3" />
          {t("Try fewer words, or part of a word.")}
        </div>
      ) : null}

      <div className="mt-4 grid gap-4">
        {list.map(({ doc, passages }) => {
          const file = byId.get(doc.fileId)!;
          const entry = index.entries.get(file.id);
          const rest = doc.passages.length - passages.length;
          return (
            <article key={file.id} className="overflow-hidden rounded-xl bg-surface shadow-1">
              <header className="flex items-center gap-2.5 border-b border-line-subtle px-3.5 py-2.5">
                <FileTypeIcon ext={glyphExt(file.name, file.formatId)} family={getFormat(file.formatId).family} size={18} />
                <Link href={fileHref(file.id)} className="min-w-0 rounded-sm text-sm font-semibold text-ink outline-none hover:underline focus-visible:shadow-focus">
                  <NameText name={file.name} />
                </Link>
                <span className="ml-auto shrink-0 text-xs text-ink-3">{doc.passages.length === 1 ? t("1 place") : t("{n} places", { n: doc.passages.length })}</span>
              </header>
              <ul>
                {passages.map((p) => {
                  const me = ++n;
                  const where = whereOf(file, entry, p);
                  const lines = <Lines file={file} entry={entry} passage={p} patterns={found.patterns} />;
                  const picture = file.formatId === "pdf" || !!entry?.boxes?.[p.index];
                  return (
                    <li key={`${p.index}:${p.lines[p.best]!.at}`} className="border-b border-line-subtle last:border-b-0">
                      <button
                        type="button"
                        data-place={me}
                        aria-current={me === at || undefined}
                        onClick={() => open(doc, p)}
                        className={cx("grid w-full gap-x-3 gap-y-1.5 px-3.5 py-3 text-left outline-none transition-colors hover:bg-hover focus-visible:bg-hover", where && "sm:grid-cols-[56px_minmax(0,1fr)]", me === at && "bg-[var(--bg-selected)]")}
                      >
                        {where ? <span className="pt-1 text-xs tabular-nums text-ink-3 max-sm:pt-0">{where}</span> : null}
                        <span className="block min-w-0">
                          {picture ? (
                            <Strip file={file} entry={entry} passage={p} patterns={found.patterns}>
                              {lines}
                            </Strip>
                          ) : (
                            lines
                          )}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {rest > 0 ? (
                <button type="button" onClick={() => setMore({ ...shown, open: new Set([...shown.open, file.id]) })} className="flex w-full items-center justify-center gap-1.5 border-t border-line-subtle py-2 text-xs font-medium text-ink-2 outline-none hover:bg-hover hover:text-ink focus-visible:bg-hover">
                  {t("{n} more in this file", { n: rest })}
                  <ChevronDown size={13} aria-hidden />
                </button>
              ) : null}
            </article>
          );
        })}
      </div>
      {docs.length > shown.files ? (
        <div className="mt-4 text-center">
          <Button onClick={() => setMore({ ...shown, files: shown.files + 12 })}>{t("Show more files")}</Button>
        </div>
      ) : null}
    </section>
  );
}
