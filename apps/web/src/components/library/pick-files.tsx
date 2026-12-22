"use client";

import type { FileRecord } from "@crate/file-core";
import { Button, cx, Dialog, inputClass } from "@crate/ui";
import { useMemo, useState } from "react";
import { fileActive, folderMap, folderPath } from "@/lib/library/ops";
import { useLibrary } from "./library-context";

/** Choosing one or several files that are already in the library. */
export function PickFiles({ title, accept, many = false, action = "Choose", onPick, onClose }: { title: string; accept?: (f: FileRecord) => boolean; many?: boolean; action?: string; onPick: (files: FileRecord[]) => void; onClose: () => void }) {
  const { snapshot } = useLibrary();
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
              <span className="min-w-0 flex-1 truncate">{f.name}</span>
              <span className="max-w-[40%] shrink-0 truncate text-xs text-ink-3">{folderPath(fm, f.folderId).map((x) => x.name).join(" / ") || "Library"}</span>
            </label>
          </li>
        ))}
        {shown.length ? null : <li className="px-2.5 py-2 text-xs text-ink-3">{files.length ? "No files match." : "There are no files of this kind in the library yet."}</li>}
      </ul>
    </Dialog>
  );
}
