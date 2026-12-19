"use client";

import { formats, isAvailable, type FormatDescriptor } from "@crate/file-core";
import { Button, cx, Dialog, FormatGlyph } from "@crate/ui";
import { ChevronDown, FolderUp, HardDriveUpload, ShieldCheck, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { useShell } from "@/components/shell/shell-context";
import { placeWords, useOnDesktop } from "@/lib/desktop/native";
import { describeError } from "@/lib/library/import";
import { useImportTree, useUnpack } from "./use-unpack";

/** What Crate can do with each kind, read from the format registry so it can't drift from the truth. */
const common = new Set(["pdf", "docx", "xlsx", "pptx", "csv", "md", "txt", "json", "source", "png", "jpeg", "mp4", "mp3", "zip"]);
const can = (f: FormatDescriptor, c: "view" | "edit") => isAvailable(f.support[c]);
const EDIT = formats.filter((f) => common.has(f.id) && can(f, "edit"));
const VIEW = formats.filter((f) => common.has(f.id) && can(f, "view") && !can(f, "edit"));

export function AddDialog({ folderId, folderName, onPick, onClose }: { folderId: string | null; folderName: string; onPick: () => void; onClose: () => void }) {
  const desktop = useOnDesktop();
  const where = placeWords(desktop);
  const { prefs, setPrefs } = useShell();
  const importTree = useImportTree();
  const unpack = useUnpack();
  const folderInput = useRef<HTMLInputElement>(null);
  const zipInput = useRef<HTMLInputElement>(null);
  const [drive, setDrive] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (label: string, work: () => Promise<unknown>) => {
    setBusy(label);
    setError(null);
    try {
      await work();
      onClose();
    } catch (e) {
      setError(describeError(e));
      setBusy(null);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={`Add files to ${folderName}`} width={560} tall>
      <div className="flex flex-col gap-4">
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-line-strong bg-app px-5 py-7 text-center">
          <span className="grid size-11 place-items-center rounded-full bg-accent/12 text-accent">
            <Upload size={20} aria-hidden />
          </span>
          <p className="text-sm text-ink-2">Drop files here, or anywhere in Crate.</p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button variant="primary" autoFocus disabled={!!busy} onClick={onPick}>
              Choose files
            </Button>
            {desktop ? null : (
              <Button disabled={!!busy} icon={<FolderUp size={14} aria-hidden />} onClick={() => folderInput.current?.click()}>
                Choose a folder
              </Button>
            )}
          </div>
          <p className="flex items-center gap-1.5 text-xs text-ink-2">
            <ShieldCheck size={14} aria-hidden className="shrink-0 text-ok" />
            Files stay in {where.place}. Nothing is uploaded.
          </p>
        </div>

        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <Kinds title="Open and edit" items={EDIT} note="PDFs: mark up and sign. PowerPoint: edit the words." />
          <Kinds title="Open to view" items={VIEW} note="Anything else is stored safely and can be downloaded again." />
        </dl>

        <div className="overflow-hidden rounded-lg border border-line-subtle">
          <button type="button" aria-expanded={drive} onClick={() => setDrive(!drive)} className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-sm font-medium text-ink outline-none hover:bg-hover focus-visible:shadow-focus">
            <HardDriveUpload size={16} aria-hidden className="text-ink-2" />
            Bring files from Google Drive
            <ChevronDown size={14} aria-hidden className={cx("ml-auto text-ink-3 transition-transform", drive && "rotate-180")} />
          </button>
          {drive ? (
            <div className="border-t border-line-subtle px-3 py-3 text-sm text-ink-2">
              <ol className="flex list-decimal flex-col gap-1 pl-5">
                <li>In Google Drive, select the files or folders and choose Download.</li>
                <li>Drive makes a ZIP. Docs, Sheets and Slides come as Word, Excel and PowerPoint files.</li>
                <li>Choose that ZIP here. Crate unpacks it with its folders.</li>
              </ol>
              <p className="mt-2 text-xs text-ink-3">Up to 500 files and 500 MB at a time. Crate doesn&apos;t sign in to your Drive, and nothing there changes.</p>
              <Button size="sm" className="mt-3" disabled={!!busy} onClick={() => zipInput.current?.click()}>
                Choose the ZIP
              </Button>
            </div>
          ) : null}
        </div>

        {busy ? (
          <p role="status" className="text-sm text-ink-2">
            {busy}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}

        <label className="flex items-center gap-2 text-xs text-ink-2">
          <input type="checkbox" checked={prefs.addDirect} onChange={(e) => setPrefs({ addDirect: e.target.checked })} />
          Skip this next time and go straight to my files
        </label>
      </div>
      <input
        ref={(el) => {
          folderInput.current = el;
          // React has no prop for choosing a folder.
          el?.setAttribute("webkitdirectory", "");
        }}
        type="file"
        multiple
        hidden
        data-testid="folder-input"
        onChange={(e) => {
          // Finder's own hidden files aren't anyone's documents.
          const files = [...(e.currentTarget.files ?? [])].filter((f) => !f.name.startsWith("."));
          e.currentTarget.value = "";
          if (files.length) void run(`Adding ${files.length} files…`, () => importTree(files, files.map((f) => f.webkitRelativePath.split("/").slice(0, -1)), "New folder", folderId));
        }}
      />
      <input
        ref={zipInput}
        type="file"
        accept=".zip,application/zip"
        hidden
        data-testid="drive-input"
        onChange={(e) => {
          const f = e.currentTarget.files?.[0];
          e.currentTarget.value = "";
          if (f) void run("Unpacking…", () => unpack(f, f.name, folderId, { onProgress: (p) => setBusy(`Unpacking ${p.done} of ${p.total}…`) }));
        }}
      />
    </Dialog>
  );
}

function Kinds({ title, items, note }: { title: string; items: readonly FormatDescriptor[]; note: string }) {
  return (
    <div className="rounded-lg bg-sunken/60 p-3">
      <dt className="text-xs font-semibold text-ink">{title}</dt>
      <dd className="mt-2">
        <span className="flex flex-wrap gap-1.5">
          {items.map((f) => (
            <FormatGlyph key={f.id} family={f.family} ext={f.extensions[0]!} />
          ))}
        </span>
        <span className="mt-2 block text-xs text-ink-2">{note}</span>
      </dd>
    </div>
  );
}
