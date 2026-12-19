"use client";

import { formatBytes, getFormat, type FileRecord } from "@crate/file-core";
import { cx, FormatGlyph } from "@crate/ui";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { docText, parseDoc } from "@/lib/docs/schema";
import { useShell } from "@/components/shell/shell-context";
import { useLibrary } from "./library-context";
import type JSZip from "jszip";

/**
 * A small picture of what's inside a file, for library cards: the photo itself, the first lines of a
 * document, note or code, or the top of a table. Read on this device from the first few kilobytes,
 * only once a card scrolls into view. PDFs show their first page, workbooks the top of the first sheet,
 * decks their first slide and Word files their opening lines; these are parsed a couple at a time.
 */

type Line = { text: string; strong?: boolean };
type Preview =
  | { kind: "image"; url: string }
  | { kind: "page"; url: string }
  | { kind: "lines"; lines: Line[]; mono: boolean }
  | { kind: "table"; rows: string[][]; grid?: boolean }
  | { kind: "slide"; title: string; points: string[]; url?: string }
  | { kind: "empty" }
  | null;

const IMAGE_IDS = new Set(["png", "jpeg", "gif", "webp"]);
const MONO_IDS = new Set(["json", "yaml", "xml", "sql", "source", "log"]);
const TABLE_IDS = new Set(["csv", "tsv"]);
const IMAGE_MAX = 12 * 1024 * 1024;
const SHEET_IDS = new Set(["xlsx", "xls", "ods"]);
const RICH_MAX: Record<string, number> = { pdf: 60 * 1024 * 1024, xlsx: 25 * 1024 * 1024, xls: 25 * 1024 * 1024, ods: 25 * 1024 * 1024, pptx: 60 * 1024 * 1024, docx: 30 * 1024 * 1024 };
const TEXTISH = new Set(["json", "yaml", "xml", "sql", "source", "log", "txt", "csv", "tsv", "md", "cratedoc", "plan"]);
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
  if (id in RICH_MAX) return file.size > 0 && file.size <= RICH_MAX[id]!;
  return TEXTISH.has(id);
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

/** Parsing Office files and PDFs is heavy: only two at a time, so a full Home doesn't stall. */
let running = 0;
const waiting: (() => void)[] = [];
async function slot<T>(work: () => Promise<T>): Promise<T> {
  if (running >= 2) await new Promise<void>((go) => waiting.push(go));
  running++;
  try {
    return await work();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

async function pdfPage(blob: Blob, key: string): Promise<Preview> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/vendor/pdfjs/pdf.worker.min.mjs";
  const task = pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), cMapUrl: "/vendor/pdfjs/cmaps/", standardFontDataUrl: "/vendor/pdfjs/standard_fonts/", wasmUrl: "/vendor/pdfjs/wasm/", enableXfa: false });
  try {
    const page = await (await task.promise).getPage(1);
    const base = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: 420 / base.width });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(vp.width);
    canvas.height = Math.ceil(vp.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;
    const out = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/webp", 0.82));
    if (!out) return null;
    const url = URL.createObjectURL(out);
    urls.set(key, url);
    return { kind: "page", url };
  } finally {
    await task.destroy();
  }
}

/** True for a picture that's one flat colour: some apps save an empty thumbnail. */
async function blank(img: Blob): Promise<boolean> {
  try {
    const bmp = await createImageBitmap(img);
    const c = document.createElement("canvas");
    c.width = 32;
    c.height = 24;
    const ctx = c.getContext("2d");
    if (!ctx) return false;
    ctx.drawImage(bmp, 0, 0, 32, 24);
    bmp.close();
    const d = ctx.getImageData(0, 0, 32, 24).data;
    let min = 255;
    let max = 0;
    for (let i = 0; i < d.length; i += 4) {
      const l = (d[i]! + d[i + 1]! + d[i + 2]!) / 3;
      min = Math.min(min, l);
      max = Math.max(max, l);
    }
    return max - min < 12;
  } catch {
    return true;
  }
}

/** Office files often carry a small picture of themselves, saved by the app that last wrote them. */
async function officeThumb(zip: JSZip, key: string): Promise<string | null> {
  const entry = zip.file(/^docProps\/thumbnail\.(jpe?g|png)$/i)[0];
  if (!entry) return null;
  const bytes = await entry.async("uint8array");
  if (bytes.length < 600) return null;
  const blob = new Blob([bytes as BlobPart], { type: entry.name.toLowerCase().endsWith("png") ? "image/png" : "image/jpeg" });
  if (await blank(blob)) return null;
  const url = URL.createObjectURL(blob);
  urls.set(key, url);
  return url;
}

async function sheetTable(blob: Blob): Promise<Preview> {
  const XLSX = await import("xlsx");
  const wb = XLSX.read(new Uint8Array(await blob.arrayBuffer()), { type: "array", sheetRows: 9, cellStyles: false, cellFormula: false, bookVBA: false });
  const first = wb.SheetNames[0];
  const ws = first ? wb.Sheets[first] : undefined;
  if (!ws) return null;
  const raw = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, blankrows: false, defval: "", raw: false });
  const rows = raw
    .slice(0, 8)
    .map((r) => (r as unknown[]).slice(0, 5).map((c) => String(c ?? "").trim()))
    .filter((r) => r.some(Boolean));
  if (!rows.length) return { kind: "empty" };
  const width = Math.max(...rows.map((r) => r.length), 3);
  return { kind: "table", grid: true, rows: rows.map((r) => [...r, ...Array<string>(width - r.length).fill("")]) };
}

async function slidePreview(blob: Blob, key: string): Promise<Preview> {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  const thumb = await officeThumb(zip, key);
  const { readDeck } = await import("@/lib/slides/outline");
  const deck = await readDeck(await blob.arrayBuffer()).catch(() => null);
  const s = deck?.slides.find((x) => !x.hidden) ?? deck?.slides[0];
  const points = (s?.blocks ?? []).flatMap((b) => (b.kind === "para" && b.text.trim() ? [b.text.trim()] : [])).slice(0, 4);
  if (thumb) return { kind: "slide", title: s?.title ?? "", points, url: thumb };
  if (!s) return null;
  return { kind: "slide", title: s.title || points.shift() || "", points };
}

async function wordLines(blob: Blob, key: string): Promise<Preview> {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  const thumb = await officeThumb(zip, key);
  if (thumb) return { kind: "page", url: thumb };
  const xml = await zip.file("word/document.xml")?.async("string");
  if (!xml) return null;
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const lines: Line[] = [];
  for (const p of Array.from(doc.getElementsByTagNameNS(W, "p"))) {
    const text = Array.from(p.getElementsByTagNameNS(W, "t"))
      .map((t) => t.textContent ?? "")
      .join("")
      .trim();
    if (!text) continue;
    const style = p.getElementsByTagNameNS(W, "pStyle")[0]?.getAttributeNS(W, "val") ?? "";
    lines.push({ text, strong: /^(Title|Heading|Subtitle)/i.test(style) });
    if (lines.length >= 9) break;
  }
  return lines.length ? { kind: "lines", lines, mono: false } : { kind: "empty" };
}

async function build(file: FileRecord, read: (f: FileRecord) => Promise<Blob | null>, key: string): Promise<Preview> {
  if (file.size === 0) return { kind: "empty" };
  const id = file.formatId;
  if (id in RICH_MAX) {
    return slot(async () => {
      const blob = await read(file);
      if (!blob) return null;
      if (id === "pdf") return pdfPage(blob, key);
      if (SHEET_IDS.has(id)) return sheetTable(blob);
      if (id === "pptx") return slidePreview(blob, key);
      return wordLines(blob, key);
    });
  }
  const blob = await read(file);
  if (!blob) return null;
  if (IMAGE_IDS.has(id)) {
    const url = URL.createObjectURL(blob);
    urls.set(key, url);
    return { kind: "image", url };
  }
  if (id === "plan") {
    if (blob.size > 2 * 1024 * 1024) return null;
    const { parsePlan } = await import("@/lib/plan/model");
    const parsed = parsePlan(await blob.text());
    if (!parsed.ok) return null;
    const lines: Line[] = [{ text: `${parsed.doc.icon ?? ""} ${parsed.doc.title || "Organizer"}`.trim(), strong: true }];
    for (const b of parsed.doc.boxes) {
      const items = b.items.filter((i) => i.text.trim());
      lines.push({ text: `${b.title || "List"}  ${items.filter((i) => i.done).length}/${items.length}`, strong: true });
      for (const i of items.slice(0, 2)) lines.push({ text: `${i.done ? "☑" : "☐"} ${i.text}` });
      if (lines.length >= 9) break;
    }
    return { kind: "lines", lines: lines.slice(0, 9), mono: false };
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
    return lines.length ? { kind: "lines", lines, mono: false } : { kind: "empty" };
  }
  const head = await blob.slice(0, HEAD_BYTES).text();
  if (TABLE_IDS.has(id)) {
    const rows = tableOf(head, id === "tsv");
    return rows.length ? { kind: "table", rows } : null;
  }
  const lines = linesOf(head, id === "md");
  // A plain-text note reads like a page: its first line is the title.
  if (id === "txt" && lines[0]) lines[0] = { ...lines[0], strong: true };
  return lines.length ? { kind: "lines", lines, mono: MONO_IDS.has(id) } : { kind: "empty" };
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
  const sheet = "crate-preview-fade absolute inset-x-3 top-2.5 bottom-0 overflow-hidden rounded-t-[6px] border border-b-0 border-line-subtle shadow-1 [mask-image:linear-gradient(#000_60%,transparent)]";

  const { prefs } = useShell();
  // Only a drawn preview is blurred; the type icon behind it says nothing about the contents.
  const blur = prefs.blurPreviews && !!preview && preview.kind !== "empty";

  return (
    <div ref={box} className={cx("relative h-full w-full overflow-hidden", blur && "crate-blur", className)}>
      {preview?.kind === "image" ? (
        <img src={preview.url} alt="" draggable={false} className="crate-preview-fade h-full w-full object-cover" />
      ) : preview?.kind === "page" ? (
        <div className={cx(sheet, "bg-white")}>
          <img src={preview.url} alt="" draggable={false} className="w-full object-cover object-top" />
        </div>
      ) : preview?.kind === "slide" ? (
        <div className="crate-preview-fade absolute inset-0 grid place-items-center p-3">
          <div className="relative aspect-video w-full max-h-full overflow-hidden rounded-[5px] bg-white shadow-1 ring-1 ring-black/5">
            {preview.url ? (
              <img src={preview.url} alt="" draggable={false} className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full flex-col justify-center gap-1 px-[9%] text-[#1d1d1f]">
                <span className="absolute inset-x-0 top-0 h-[5%] bg-[color:var(--ff-slide)]" />
                <p className={cx("line-clamp-2 font-semibold", size === "sm" ? "text-[9px]" : "text-[11.5px]")}>{preview.title || "Untitled slide"}</p>
                {preview.points.map((p, i) => (
                  <p key={i} className={cx("truncate text-[#55555c]", size === "sm" ? "text-[7px]" : "text-[8.5px]")}>
                    • {p}
                  </p>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : preview?.kind === "empty" ? (
        <div className={cx(sheet, "grid place-items-center bg-surface")}>
          <span className="text-2xs text-ink-3">Empty</span>
        </div>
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
            {preview.grid ? (
              <thead>
                <tr className="bg-sunken text-ink-3">
                  {preview.rows[0]!.map((_, j) => (
                    <th key={j} className="border-r border-b border-line-subtle px-1.5 py-px text-center font-normal last:border-r-0">
                      {String.fromCharCode(65 + j)}
                    </th>
                  ))}
                </tr>
              </thead>
            ) : null}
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
