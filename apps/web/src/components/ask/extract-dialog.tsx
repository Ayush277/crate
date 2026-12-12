"use client";

import type { FileRecord } from "@crate/file-core";
import { Button, Dialog, TextField } from "@crate/ui";
import { AlertTriangle, Check, Loader2 } from "lucide-react";
import { useRef, useState } from "react";
import { useLibrary } from "@/components/library/library-context";
import { useShell } from "@/components/shell/shell-context";
import { useTextIndex } from "@/components/search/text-index";
import { aiReady, providerLabel, structured } from "@/lib/ai/ai";
import { EXTRACT_SYSTEM, extractPrompt, foundInText, parseColumns, PRESETS, rowSchema, rowsToBook, type ExtractRow } from "@/lib/ai/extract";
import { fileHref } from "@/lib/places";

type FileState = { state: "waiting" } | { state: "reading" } | { state: "done"; note: string } | { state: "error"; message: string };

export default function ExtractDialog({ files, onClose }: { files: FileRecord[]; onClose: () => void }) {
  const { prefs, navigate } = useShell();
  const lib = useLibrary();
  const index = useTextIndex();
  const [columnsText, setColumnsText] = useState(PRESETS[0]!.columns.join(", "));
  const [status, setStatus] = useState<Record<string, FileState>>({});
  const [phase, setPhase] = useState<"setup" | "working" | "done">("setup");
  const [made, setMade] = useState<FileRecord | null>(null);
  const stop = useRef<AbortController | null>(null);
  const columns = parseColumns(columnsText);
  const ready = aiReady(prefs);

  const run = async () => {
    const ctrl = new AbortController();
    stop.current = ctrl;
    setPhase("working");
    const rows: ExtractRow[] = [];
    const schema = rowSchema(columns);
    for (const file of files) {
      if (ctrl.signal.aborted) break;
      setStatus((s) => ({ ...s, [file.id]: { state: "reading" } }));
      try {
        const entry = await index.ensure(file);
        if (!entry || entry.error) throw new Error(entry?.error ?? "Crate couldn't read this file.");
        if (!entry.pages.some((p) => p.trim())) throw new Error(prefs.ocr ? "No text found in this file." : "No text found. Turn on OCR in Settings → Search & AI for scans.");
        const { prompt, cut } = extractPrompt(file.name, entry.pages, columns);
        const out = await structured(prefs, EXTRACT_SYSTEM, prompt, schema, ctrl.signal);
        const values: Record<string, string | null> = {};
        for (const { column, value } of out.values) values[column] = value;
        const text = entry.pages.join("\n");
        const unsure = columns.filter((c) => values[c] && !foundInText(values[c]!, text));
        const note = [cut ? "Only the first part of this long file was read." : "", unsure.length ? `Check ${unsure.join(", ")}: not found as written in the file.` : ""].filter(Boolean).join(" ");
        rows.push({ fileName: file.name, values, note });
        setStatus((s) => ({ ...s, [file.id]: { state: "done", note } }));
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        rows.push({ fileName: file.name, values: {}, note: `Not read: ${message}` });
        setStatus((s) => ({ ...s, [file.id]: { state: "error", message } }));
      }
    }
    stop.current = null;
    if (!rows.length) {
      setPhase("setup");
      return;
    }
    const { writeBook } = await import("@/lib/sheets/book");
    const bytes = writeBook(rowsToBook(columns, rows), null, "xlsx");
    const stamp = new Date().toISOString().slice(0, 10);
    const record = await lib.createFile(`Extracted ${stamp}.xlsx`, files[0]!.folderId, new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    setMade(record);
    setPhase("done");
  };

  const working = phase === "working";
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && !working && onClose()}
      title={`Extract ${files.length} ${files.length === 1 ? "file" : "files"} to a spreadsheet`}
      description={ready.ok ? `One row per file, read by ${providerLabel(prefs)}. Each file's text is sent to it; the files themselves aren't changed.` : ready.reason}
      width={600}
      footer={
        phase === "done" && made ? (
          <>
            <Button variant="ghost" onClick={onClose}>
              Close
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                onClose();
                navigate(fileHref(made.id));
              }}
            >
              Open {made.name}
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={() => (working ? stop.current?.abort() : onClose())}>
              {working ? "Stop" : "Cancel"}
            </Button>
            {ready.ok ? (
              <Button variant="primary" disabled={working || !columns.length} onClick={() => void run()} icon={working ? <Loader2 size={14} aria-hidden className="animate-spin motion-reduce:animate-none" /> : undefined}>
                {working ? "Extracting…" : "Extract"}
              </Button>
            ) : (
              <Button
                variant="primary"
                onClick={() => {
                  onClose();
                  navigate("/app/settings/ai/");
                }}
              >
                Choose an AI
              </Button>
            )}
          </>
        )
      }
    >
      <div className="flex flex-col gap-4">
        {phase === "setup" ? (
          <>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Column presets">
              {PRESETS.map((p) => (
                <Button key={p.label} size="xs" variant="ghost" aria-pressed={columnsText === p.columns.join(", ")} onClick={() => setColumnsText(p.columns.join(", "))}>
                  {p.label}
                </Button>
              ))}
            </div>
            <TextField label="Columns" hint="Separate with commas. A column the file doesn't mention stays empty." value={columnsText} onChange={(e) => setColumnsText(e.target.value)} />
          </>
        ) : null}
        <ul className="max-h-64 overflow-y-auto rounded-md border border-line-subtle text-sm" aria-label="Files">
          {files.map((f) => {
            const st = status[f.id] ?? { state: "waiting" };
            return (
              <li key={f.id} className="flex items-start gap-2 border-b border-line-subtle px-3 py-2 last:border-b-0">
                <span className="mt-0.5 grid size-4 shrink-0 place-items-center text-ink-3">
                  {st.state === "reading" ? <Loader2 size={13} aria-hidden className="animate-spin motion-reduce:animate-none" /> : st.state === "done" ? st.note ? <AlertTriangle size={13} aria-hidden className="text-warn" /> : <Check size={13} aria-hidden className="text-ok" /> : st.state === "error" ? <AlertTriangle size={13} aria-hidden className="text-danger" /> : null}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-ink">{f.name}</span>
                  {st.state === "done" && st.note ? <span className="block text-xs text-ink-2">{st.note}</span> : null}
                  {st.state === "error" ? <span className="block text-xs text-danger">{st.message}</span> : null}
                </span>
              </li>
            );
          })}
        </ul>
        {phase === "done" && made ? (
          <p className="text-sm text-ink-2" role="status">
            Saved {made.name} beside the files. Rows marked in the Check column need a look: their figures weren&apos;t found as written in the file.
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}
