"use client";

import type { FileRecord } from "@crate/file-core";
import { Button, cx, Dialog, inputClass, NameText } from "@crate/ui";
import { FolderOpen } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { fileActive, folderMap, folderPath } from "@/lib/library/ops";
import { useLibrary } from "./library-context";

/** Choosing one or several files from the library, or adding new ones from the computer. */
export function PickFiles({ title, accept, many = false, action = "Choose", into, onPick, onClose }: { title: string; accept?: (f: FileRecord) => boolean; many?: boolean; action?: string; /** Where files from this device go. Files, if nothing is said. */ into?: () => Promise<string | null>; onPick: (files: FileRecord[]) => void; onClose: () => void }) {
  const { snapshot, importFiles } = useLibrary();
  const computer = useRef<HTMLInputElement>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const fm = useMemo(() => folderMap(snapshot.folders), [snapshot.folders]);
  const files = useMemo(() => snapshot.files.filter((f) => fileActive(fm, f) && (!accept || accept(f))).sort((a, b) => b.modifiedAt - a.modifiedAt), [snapshot.files, fm, accept]);
  const q = query.trim().toLowerCase();
  const shown = (q ? files.filter((f) => f.name.toLowerCase().includes(q)) : files).slice(0, 300);
  const pick = (ids: ReadonlySet<string>) => {
    onPick(files.filter((f) => ids.has(f.id)));
    onClose();
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={title}
      width={520}
      footer={
        <>
          <Button variant="ghost" className="mr-auto" disabled={adding === ""} icon={<FolderOpen size={14} aria-hidden />} onClick={() => computer.current?.click()}>
            {adding === "" ? "Adding…" : "From this device"}
          </Button>
          <input
            ref={computer}
            type="file"
            hidden
            multiple={many}
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              e.target.value = "";
              if (!files.length) return;
              setAdding("");
              void Promise.resolve(into?.() ?? null).then((at) => importFiles(files, at)).then((done) => {
                const got = done.flatMap((r) => (r.status === "added" ? [r.record] : []));
                const good = got.filter((f) => !accept || accept(f));
                if (!good.length) return setAdding(got.length ? "Added to Files, but this kind can't be used here." : "Couldn't add that file.");
                onPick(good);
                onClose();
              });
            }}
          />
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!chosen.size} onClick={() => pick(chosen)}>
            {many && chosen.size ? `${action} (${chosen.size})` : action}
          </Button>
        </>
      }
    >
      <input type="search" autoFocus aria-label="Find files" placeholder="Find files…" value={query} onChange={(e) => setQuery(e.target.value)} className={inputClass} />
      <ul aria-label="Files" className="mt-2 max-h-72 divide-y divide-line-subtle overflow-auto rounded-sm border border-line-subtle">
        {shown.map((f) => (
          <li key={f.id}>
            <label className={cx("flex cursor-pointer items-center gap-2 px-2.5 py-1.5 hover:bg-hover", chosen.has(f.id) && "bg-selected")} onDoubleClick={() => !many && pick(new Set([f.id]))}>
              <input
                type={many ? "checkbox" : "radio"}
                name="pick-file"
                checked={chosen.has(f.id)}
                onChange={() => {
                  const next = new Set(many ? chosen : []);
                  if (many && chosen.has(f.id)) next.delete(f.id);
                  else next.add(f.id);
                  setChosen(next);
                }}
              />
              <NameText name={f.name} className="flex-1" />
              <span className="max-w-[40%] shrink-0 truncate text-xs text-ink-3">{folderPath(fm, f.folderId).map((x) => x.name).join(" / ") || "Files"}</span>
            </label>
          </li>
        ))}
        {shown.length ? null : <li className="px-2.5 py-2 text-xs text-ink-3">{files.length ? "No files match." : "There are no files of this kind in the library yet."}</li>}
      </ul>
      {adding ? <p role="alert" className="mt-2 text-xs text-warn">{adding}</p> : null}
    </Dialog>
  );
}
