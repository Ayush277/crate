"use client";

import { getFormat, type FileRecord } from "@crate/file-core";
import { Button, cx, Dialog } from "@crate/ui";
import { useEffect, useState } from "react";
import { useLibrary } from "@/components/library/library-context";
import { diffBooks, diffRows, summarize, type CellChange, type Row } from "@/lib/library/diff";
import { getVersion, type VersionInfo } from "@/lib/library/versions";

const BOOKS = new Set(["xlsx", "xls", "ods", "csv", "tsv"]);

/** Whether Crate can show what changed between two versions of this kind of file. */
export function canCompare(file: FileRecord): boolean {
  return file.formatId === "cratedoc" || file.formatId === "docx" || BOOKS.has(file.formatId) || getFormat(file.formatId).signatures.includes("text");
}

type Result = { kind: "text"; rows: Row[] } | { kind: "book"; changes: CellChange[]; total: number; sheetsAdded: string[]; sheetsRemoved: string[] } | { kind: "error"; message: string };

/** Paragraphs (documents) or lines (text) of one version, for comparing. */
async function paragraphs(file: FileRecord, data: Blob): Promise<string[]> {
  if (file.formatId === "cratedoc") {
    const { parseDoc, docText } = await import("@/lib/docs/schema");
    const r = parseDoc(await data.text());
    if (!r.ok) throw new Error(r.message);
    return docText(r.doc.content).split(/\n+/).map((s) => s.trim()).filter(Boolean);
  }
  if (file.formatId === "docx") {
    const { importDocx } = await import("@/lib/docs/word");
    const { html } = await importDocx(new Uint8Array(await data.arrayBuffer()));
    const el = new DOMParser().parseFromString(html, "text/html").body;
    return [...el.querySelectorAll("p,h1,h2,h3,h4,h5,h6,li,td,th,pre")].map((n) => (n.textContent ?? "").trim()).filter(Boolean);
  }
  return (await data.text()).split(/\r?\n/);
}

async function compare(file: FileRecord, before: Blob, after: Blob): Promise<Result> {
  if (BOOKS.has(file.formatId)) {
    const { readBook } = await import("@/lib/sheets/book");
    const src = file.formatId as "csv" | "tsv" | "xlsx" | "xls" | "ods";
    const a = readBook(new Uint8Array(await before.arrayBuffer()), src).model;
    const b = readBook(new Uint8Array(await after.arrayBuffer()), src).model;
    return { kind: "book", ...diffBooks(a, b, 500) };
  }
  return { kind: "text", rows: diffRows(await paragraphs(file, before), await paragraphs(file, after)) };
}

/** Shows what changed from an earlier version to the file as it is now. Nothing is changed by looking. */
export function CompareDialog({ file, version, onClose }: { file: FileRecord; version: VersionInfo; onClose: () => void }) {
  const { getBytes } = useLibrary();
  const [result, setResult] = useState<Result | null>(null);
  const [all, setAll] = useState(false);

  useEffect(() => {
    let live = true;
    (async () => {
      const [old, now] = await Promise.all([getVersion(version.id), getBytes(file)]);
      if (!old || !now) return { kind: "error", message: "Crate couldn't read one of the two versions." } as Result;
      return compare(file, old.data, now);
    })()
      .catch((e: unknown): Result => ({ kind: "error", message: e instanceof Error ? e.message : String(e) }))
      .then((r) => live && setResult(r));
    return () => {
      live = false;
    };
  }, [file, version.id, getBytes]);

  const when = new Date(version.contentAt).toLocaleString();
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Compare with now"
      description={`From the version of ${when}${version.note ? ` (${version.note})` : ""} to the file as it is now.`}
      width={760}
      footer={<Button onClick={onClose}>Done</Button>}
    >
      {!result ? (
        <p className="text-sm text-ink-3">Comparing…</p>
      ) : result.kind === "error" ? (
        <p className="text-sm text-[#c2410c]">{result.message}</p>
      ) : result.kind === "book" ? (
        <BookChanges r={result} />
      ) : (
        <TextChanges rows={result.rows} all={all} onAll={() => setAll(true)} />
      )}
    </Dialog>
  );
}

function BookChanges({ r }: { r: Extract<Result, { kind: "book" }> }) {
  if (!r.total && !r.sheetsAdded.length && !r.sheetsRemoved.length) return <p className="text-sm text-ink-2">No differences in cell values or formulas.</p>;
  return (
    <div className="flex flex-col gap-2 text-sm">
      <p className="text-ink-2">
        {r.total} cell{r.total === 1 ? "" : "s"} changed
        {r.sheetsAdded.length ? ` · sheets added: ${r.sheetsAdded.join(", ")}` : ""}
        {r.sheetsRemoved.length ? ` · sheets removed: ${r.sheetsRemoved.join(", ")}` : ""}
        {r.total > r.changes.length ? ` · the first ${r.changes.length} are listed` : ""}. Formatting isn&apos;t compared.
      </p>
      {r.changes.length ? (
        <div className="max-h-[55vh] overflow-auto rounded-md border border-line-subtle">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-sunken text-left text-ink-2">
              <tr>
                <th className="px-2 py-1 font-medium">Cell</th>
                <th className="px-2 py-1 font-medium">Before</th>
                <th className="px-2 py-1 font-medium">Now</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-subtle">
              {r.changes.map((c) => (
                <tr key={`${c.sheet}!${c.ref}`}>
                  <td className="whitespace-nowrap px-2 py-1 font-mono text-ink-2">
                    {c.sheet}!{c.ref}
                  </td>
                  <td className="px-2 py-1 text-[#b91c1c] line-through decoration-1">{c.before || <span className="text-ink-3 no-underline">empty</span>}</td>
                  <td className="px-2 py-1 text-[#15803d]">{c.after || <span className="text-ink-3">empty</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}

const del = "rounded-sm bg-[#fee2e2] text-[#991b1b] line-through decoration-1 dark:bg-[#7f1d1d]/40 dark:text-[#fecaca]";
const add = "rounded-sm bg-[#dcfce7] text-[#166534] dark:bg-[#14532d]/40 dark:text-[#bbf7d0]";

function TextChanges({ rows, all, onAll }: { rows: Row[]; all: boolean; onAll: () => void }) {
  const s = summarize(rows);
  if (!s.added && !s.removed && !s.changed) return <p className="text-sm text-ink-2">No differences in the text. Formatting and images aren&apos;t compared.</p>;
  // Unchanged stretches are folded to two lines of context either side.
  const keep = rows.map((r, i) => r.t !== "same" || rows.slice(Math.max(0, i - 2), i + 3).some((x) => x.t !== "same"));
  const LIMIT = 400;
  const shown = all ? rows : rows.slice(0, LIMIT);
  return (
    <div className="flex flex-col gap-2 text-sm">
      <p className="text-ink-2">
        {s.changed} changed, {s.added} added, {s.removed} removed. Only text is compared, not formatting or images.
      </p>
      <ol className="max-h-[55vh] overflow-auto rounded-md border border-line-subtle bg-surface p-2 font-[inherit] text-[13px] leading-6">
        {shown.map((r, i) =>
          !keep[i] ? (
            keep[i - 1] ? (
              <li key={i} aria-hidden className="select-none text-center text-xs text-ink-3">
                ⋯
              </li>
            ) : null
          ) : r.t === "same" ? (
            <li key={i} className="whitespace-pre-wrap px-1 text-ink-2">
              {r.text || " "}
            </li>
          ) : r.t === "add" ? (
            <li key={i} className="whitespace-pre-wrap px-1">
              <span className="sr-only">Added: </span>
              <span className={add}>{r.text || " "}</span>
            </li>
          ) : r.t === "del" ? (
            <li key={i} className="whitespace-pre-wrap px-1">
              <span className="sr-only">Removed: </span>
              <span className={del}>{r.text || " "}</span>
            </li>
          ) : (
            <li key={i} className="whitespace-pre-wrap px-1">
              <span className="sr-only">Changed: </span>
              {r.words.map((w, k) => (
                <span key={k} className={cx(w.t === "add" && add, w.t === "del" && del)}>
                  {w.text}
                </span>
              ))}
            </li>
          ),
        )}
      </ol>
      {!all && rows.length > LIMIT ? (
        <Button size="sm" variant="ghost" className="self-start" onClick={onAll}>
          Show all {rows.length} lines
        </Button>
      ) : null}
    </div>
  );
}
