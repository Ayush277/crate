"use client";

import { splitName, uniqueName, type FileRecord } from "@crate/file-core";
import { Button, cx, Dialog, inputClass, Segmented, useToast } from "@crate/ui";
import type { JSONContent } from "@tiptap/core";
import type { Editor } from "@tiptap/react";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { useMemo, useState } from "react";
import { useLibrary } from "@/components/library/library-context";
import { fieldsIn, joinDocs, mergeRow, readPeople, type People } from "@/lib/docs/merge";
import { docText } from "@/lib/docs/schema";
import { takenNames } from "@/lib/library/ops";
import { readBook, SHEET_FORMATS } from "@/lib/sheets/book";

const LIMIT = 500;

/** One letter for each row of a spreadsheet. */
export function MailMergeDialog({ editor, file, toWord, onClose }: { editor: Editor; file: FileRecord; toWord: (doc: JSONContent) => Promise<Blob>; onClose: () => void }) {
  const { snapshot, getBytes, createFile, createFolder } = useLibrary();
  const toast = useToast();
  const [source, setSource] = useState("");
  const [people, setPeople] = useState<People | null>(null);
  const [n, setN] = useState(0);
  const [how, setHow] = useState<"one" | "each">("one");
  const [kind, setKind] = useState<"docx" | "pdf">("docx");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [doc, setDoc] = useState(() => editor.getJSON());
  const sheets = useMemo(() => snapshot.files.filter((f) => SHEET_FORMATS[f.formatId] && !f.trashedAt).sort((a, b) => b.modifiedAt - a.modifiedAt), [snapshot]);
  const wanted = useMemo(() => fieldsIn(doc), [doc]);
  const same = (a: string, b: string) => a.trim().toLowerCase().replace(/[\s_]+/g, " ") === b.trim().toLowerCase().replace(/[\s_]+/g, " ");
  const unknown = people ? wanted.filter((w) => !people.fields.some((f) => same(f, w))) : [];
  const total = people?.rows.length ?? 0;

  const load = async (name: string, blob: Blob | null) => {
    setError(null);
    setPeople(null);
    setN(0);
    try {
      if (!blob) throw new Error("It isn't stored in this browser.");
      const format = SHEET_FORMATS[name.split(".").pop()!.toLowerCase()];
      if (!format) throw new Error("Choose an Excel, CSV or OpenDocument sheet.");
      const book = readBook(new Uint8Array(await blob.arrayBuffer()), format).model;
      const got = readPeople(book.sheets[0]?.rows ?? []);
      if (!got.rows.length) throw new Error("The first sheet needs a row of column names and at least one row under it.");
      setPeople(got);
    } catch (e) {
      setError(`That spreadsheet can't be used. ${e instanceof Error ? e.message : ""}`);
    }
  };
  const insert = (f: string) => {
    editor.chain().insertContent(`{{${f}}}`).run();
    setDoc(editor.getJSON());
  };
  const run = async () => {
    if (!people) return;
    setError(null);
    try {
      const { base } = splitName(file.name);
      const docs = people.rows.slice(0, LIMIT).map((r) => mergeRow(doc, r));
      const make = async (d: JSONContent, name: string) => {
        if (kind === "docx") return toWord(d);
        const [{ htmlToPdf, A4, mm }, { docHtml }, { readPage, pageDims }] = await Promise.all([import("@/lib/pdf/from-html"), import("@/lib/docs/markdown"), import("@/lib/docs/page")]);
        const setup = readPage(d.attrs?.page);
        const size = setup && pageDims(setup);
        const r = await htmlToPdf(docHtml(d), name, { paper: setup && size ? { width: mm(size.w), height: mm(size.h), margin: mm(size.m), header: setup.header, footer: setup.footer, numbers: setup.numbers } : A4 });
        return new Blob([r.pdf], { type: "application/pdf" });
      };
      if (how === "one") {
        setBusy("Making the file…");
        const name = uniqueName(`${base} (merged).${kind}`, takenNames(snapshot, file.folderId));
        await createFile(name, file.folderId, await make(joinDocs(docs), name));
        toast.show({ message: `Saved “${name}” with ${docs.length} ${docs.length === 1 ? "letter" : "letters"}.` });
      } else {
        const folder = await createFolder(`${base} (merged ${new Date().toLocaleString([], { dateStyle: "medium", timeStyle: "short" }).replace(/[:/\\]/g, ".")})`, file.folderId);
        if ("error" in folder) throw new Error(folder.error);
        const first = people.fields[0]?.toLowerCase().replace(/[\s_]+/g, " ") ?? "";
        const taken = new Set<string>();
        for (const [i, d] of docs.entries()) {
          setBusy(`${i + 1} of ${docs.length}…`);
          const who = (people.rows[i]!.get(first) ?? "").replace(/[/\\:*?"<>|]/g, " ").trim().slice(0, 60) || `Row ${i + 1}`;
          const name = uniqueName(`${base} - ${who}.${kind}`, taken);
          taken.add(name.toLowerCase());
          await createFile(name, folder.id, await make(d, name));
        }
        toast.show({ message: `Saved ${docs.length} files in “${folder.name}”.` });
      }
      onClose();
    } catch (e) {
      setError(`Couldn't finish. ${e instanceof Error ? e.message : ""}`);
      setBusy(null);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && !busy && onClose()}
      title="Mail merge"
      description="Write one letter, and Crate makes a copy for each row of a spreadsheet. This document isn't changed."
      width={640}
      footer={
        <>
          <Button variant="ghost" disabled={!!busy} onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!!busy || !people || !wanted.length} icon={busy ? <Loader2 size={14} aria-hidden className="animate-spin" /> : undefined} onClick={() => void run()}>
            {busy ?? (people ? `Make ${Math.min(total, LIMIT)} ${total === 1 ? "letter" : "letters"}` : "Make letters")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4 text-sm">
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex min-w-0 flex-1 flex-col gap-1.5 text-xs font-medium text-ink-2">
            Spreadsheet with the names
            <select
              className={cx(inputClass, "w-full")}
              value={source}
              onChange={(e) => {
                setSource(e.target.value);
                const f = sheets.find((s) => s.id === e.target.value);
                if (f) void getBytes(f).then((b) => load(`x.${f.formatId}`, b));
              }}
            >
              <option value="">Choose from your library…</option>
              {sheets.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="cursor-pointer rounded-sm border border-line px-3 py-2 text-xs font-medium hover:bg-hover">
            From this computer
            <input
              type="file"
              className="sr-only"
              accept=".xlsx,.xls,.csv,.tsv,.ods"
              onChange={(e) => {
                const f = e.target.files?.[0];
                setSource("");
                if (f) void load(f.name, f);
              }}
            />
          </label>
        </div>
        {people ? (
          <>
            <div>
              <p className="mb-1.5 text-xs text-ink-2">Click a column to put it where the cursor is in the document, or type it, like {"{{"}Name{"}}"}.</p>
              <div className="flex flex-wrap gap-1.5">
                {people.fields.map((f) => (
                  <Button key={f} size="xs" onMouseDown={(e) => e.preventDefault()} onClick={() => insert(f)}>
                    {f}
                  </Button>
                ))}
              </div>
            </div>
            {wanted.length ? (
              <div className="rounded-md border border-line-subtle">
                <div className="flex items-center gap-1 border-b border-line-subtle px-2 py-1 text-xs text-ink-2">
                  <span className="flex-1">
                    Letter {n + 1} of {total}
                  </span>
                  <Button size="xs" variant="ghost" aria-label="Previous letter" disabled={n === 0} onClick={() => setN(n - 1)} icon={<ChevronLeft size={14} aria-hidden />} />
                  <Button size="xs" variant="ghost" aria-label="Next letter" disabled={n >= total - 1} onClick={() => setN(n + 1)} icon={<ChevronRight size={14} aria-hidden />} />
                </div>
                <p className="max-h-48 overflow-auto whitespace-pre-wrap p-3 text-xs">{docText(mergeRow(doc, people.rows[n]!)).slice(0, 3000)}</p>
              </div>
            ) : (
              <p className="text-ink-2">The document has no fields yet.</p>
            )}
            {unknown.length ? <p className="text-xs text-warning">No column for {unknown.map((u) => `“${u}”`).join(", ")}, so {unknown.length === 1 ? "it stays" : "they stay"} as written.</p> : null}
            {total > LIMIT ? <p className="text-xs text-warning">Only the first {LIMIT} rows are used at a time.</p> : null}
            <div className="flex flex-wrap gap-3">
              <Segmented<"one" | "each"> label="Files" value={how} onValueChange={setHow} options={[{ value: "one", label: "All in one file" }, { value: "each", label: "A file for each row" }]} />
              <Segmented<"docx" | "pdf"> label="Format" value={kind} onValueChange={setKind} options={[{ value: "docx", label: "Word" }, { value: "pdf", label: "PDF" }]} />
            </div>
          </>
        ) : null}
        {error ? (
          <p role="alert" className="text-danger">
            {error}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}
