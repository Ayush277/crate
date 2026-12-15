"use client";

import { formatBytes, getFormat, type FileRecord } from "@crate/file-core";
import { cx, FormatGlyph } from "@crate/ui";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { docText, parseDoc } from "@/lib/docs/schema";
import { useLibrary } from "./library-context";

/**
 * A small picture of what's inside a file, for library cards: the photo itself, the first lines of a
 * document, note or code, or the top of a table. Read on this device from the first few kilobytes,
 * only once a card scrolls into view. Kinds that need a full parser (Word, Excel, PDF, slides) keep
 * their format glyph.
 */

type Line = { text: string; strong?: boolean };
type Preview = { kind: "image"; url: string } | { kind: "lines"; lines: Line[]; mono: boolean } | { kind: "table"; rows: string[][] } | null;

const IMAGE_IDS = new Set(["png", "jpeg", "gif", "webp"]);
const MONO_IDS = new Set(["json", "yaml", "xml", "sql", "source", "log", "txt"]);
const TABLE_IDS = new Set(["csv", "tsv"]);
const IMAGE_MAX = 12 * 1024 * 1024;
const HEAD_BYTES = 6000;
const CACHE_MAX = 240;

/** Keyed by id and last change, so an edited file gets a fresh preview. */
const cache = new Map<string, Promise<Preview>>();
const urls = new Map<string, string>();

function remember(key: string, p: Promise<Preview>) {
  cache.set(key, p);
  if (cache.size <= CACHE_MAX) return;
  const oldest = cache.keys().next().value as string;
  cache.delete(oldest);
  const url = urls.get(oldest);
  if (url) URL.revokeObjectURL(url);
  urls.delete(oldest);
}

export function canPreview(file: FileRecord): boolean {
  const id = file.formatId;
  if (IMAGE_IDS.has(id)) return file.size <= IMAGE_MAX;
  return file.size > 0 && (MONO_IDS.has(id) || TABLE_IDS.has(id) || id === "md" || id === "cratedoc");
}

function linesOf(text: string, markdown: boolean): Line[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim() !== "")
    .slice(0, 9)
    .map((l) => (markdown && /^#{1,6}\s/.test(l) ? { text: l.replace(/^#{1,6}\s+/, ""), strong: true } : { text: markdown ? l.replace(/^\s*[-*]\s+\[[ xX]\]\s*|^\s*[-*+]\s+/, "• ") : l }));
}

function tableOf(text: string, tab: boolean): string[][] {
  const sep = tab ? "\t" : text.split("\n", 1)[0]!.includes(";") && !text.split("\n", 1)[0]!.includes(",") ? ";" : ",";
  return text
    .split(/\r?\n/)
    .filter((l) => l.trim() !== "")
    .slice(0, 6)
    .map((l) => l.split(sep).slice(0, 4).map((c) => c.replace(/^"|"$/g, "").trim()));
}

async function build(file: FileRecord, read: (f: FileRecord) => Promise<Blob | null>, key: string): Promise<Preview> {
  const blob = await read(file);
  if (!blob) return null;
  const id = file.formatId;
  if (IMAGE_IDS.has(id)) {
    const url = URL.createObjectURL(blob);
    urls.set(key, url);
    return { kind: "image", url };
  }
  if (id === "cratedoc") {
    // A document is one JSON value, so it has to be read whole; skip very large ones.
    if (blob.size > 2 * 1024 * 1024) return null;
    const parsed = parseDoc(await blob.text());
    if (!parsed.ok) return null;
    const lines: Line[] = [];
    for (const node of parsed.doc.content.content ?? []) {
      const text = docText(node).trim();
      if (text) lines.push({ text, strong: node.type === "heading" });
      if (lines.length >= 9) break;
    }
    return lines.length ? { kind: "lines", lines, mono: false } : null;
  }
  const head = await blob.slice(0, HEAD_BYTES).text();
  if (TABLE_IDS.has(id)) {
    const rows = tableOf(head, id === "tsv");
    return rows.length ? { kind: "table", rows } : null;
  }
  const lines = linesOf(head, id === "md");
  return lines.length ? { kind: "lines", lines, mono: MONO_IDS.has(id) } : null;
}

function usePreview(file: FileRecord, visible: boolean): Preview | undefined {
  const { getBytes } = useLibrary();
  const key = `${file.id}:${file.modifiedAt}`;
  const [state, setState] = useState<{ key: string; preview: Preview } | null>(null);
  useEffect(() => {
    if (!visible || !canPreview(file)) return;
    let live = true;
    let p = cache.get(key);
    if (!p) {
      p = build(file, getBytes, key).catch(() => null);
      remember(key, p);
    }
    void p.then((preview) => {
      if (live) setState({ key, preview });
    });
    return () => {
      live = false;
    };
  }, [file, getBytes, key, visible]);
  return state?.key === key ? state.preview : undefined;
}

/**
 * Fills its box with the file's preview, or shows `fallback` (the format glyph) when there's none.
 * `size` sets the type scale: "sm" for grid cards, "md" for gallery cards and Home.
 */
export function FilePreview({ file, fallback, size = "md", className }: { file: FileRecord; fallback: ReactNode; size?: "sm" | "md"; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el || visible) return;
    const io = new IntersectionObserver(([e]) => e?.isIntersecting && setVisible(true), { rootMargin: "200px" });
    io.observe(el);
    return () => io.disconnect();
  }, [visible]);
  const preview = usePreview(file, visible);
  const family = getFormat(file.formatId).family;
  const text = size === "sm" ? "text-[8.5px] leading-[1.35]" : "text-[10px] leading-[1.4]";

  return (
    <div ref={box} className={cx("relative h-full w-full overflow-hidden", className)}>
      {preview?.kind === "image" ? (
        <img src={preview.url} alt="" draggable={false} className="crate-preview-fade h-full w-full object-cover" />
      ) : preview?.kind === "lines" ? (
        <div className="crate-preview-fade absolute inset-x-3 top-2.5 bottom-0 overflow-hidden rounded-t-[6px] border border-b-0 border-line-subtle bg-surface px-2.5 pt-2 shadow-1 [mask-image:linear-gradient(#000_60%,transparent)]">
          {preview.lines.map((l, i) => (
            <p key={i} className={cx("truncate", text, preview.mono ? "font-mono text-ink-2" : l.strong ? "font-semibold text-ink" : "text-ink-2", l.strong && i > 0 && "mt-1")}>
              {l.text}
            </p>
          ))}
        </div>
      ) : preview?.kind === "table" ? (
        <div className="crate-preview-fade absolute inset-x-3 top-2.5 bottom-0 overflow-hidden rounded-t-[6px] border border-b-0 border-line-subtle bg-surface shadow-1 [mask-image:linear-gradient(#000_60%,transparent)]">
          <table className={cx("w-full table-fixed border-collapse", text)}>
            <tbody>
              {preview.rows.map((r, i) => (
                <tr key={i} className={cx("border-b border-line-subtle", i === 0 && (family === "sheet" ? "bg-[#1f9d55]/10 font-semibold text-ink" : "font-semibold text-ink"))}>
                  {r.map((c, j) => (
                    <td key={j} className="truncate border-r border-line-subtle px-1.5 py-0.5 text-ink-2 last:border-r-0">
                      {c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid h-full w-full place-items-center">{fallback}</div>
      )}
    </div>
  );
}

const longDate = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

/** The command palette's side panel for a highlighted file. */
export function PaletteFilePreview({ file, where }: { file: FileRecord; where: string }) {
  const fmt = getFormat(file.formatId);
  const ext = file.name.includes(".") ? file.name.slice(file.name.lastIndexOf(".") + 1).slice(0, 5) : file.formatId;
  return (
    <div className="flex h-full flex-col p-3">
      <div className="h-36 overflow-hidden rounded-md border border-line-subtle bg-sunken">
        <FilePreview key={file.id} file={file} fallback={<FormatGlyph family={fmt.family} ext={ext} size="lg" />} />
      </div>
      <p className="mt-3 line-clamp-2 text-sm font-semibold text-ink">{file.name}</p>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
        <dt className="text-ink-3">Kind</dt>
        <dd className="truncate text-ink-2">{fmt.kind}</dd>
        <dt className="text-ink-3">Size</dt>
        <dd className="text-ink-2">{formatBytes(file.size)}</dd>
        <dt className="text-ink-3">Where</dt>
        <dd className="truncate text-ink-2">{where}</dd>
        <dt className="text-ink-3">Changed</dt>
        <dd className="text-ink-2">{longDate.format(file.modifiedAt)}</dd>
      </dl>
    </div>
  );
}
