"use client";

import { formatBytes, type FileRecord } from "@crate/file-core";
import { Button, cx, IconButton, Tooltip } from "@crate/ui";
import { CheckCircle2, Eye, Loader2, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { ItemGlyph } from "@/components/library/file-list";
import { useLibrary } from "@/components/library/library-context";
import { useLibraryUI } from "@/components/library/library-ui";
import { bestFirst, findDuplicates, type DuplicateGroup } from "@/lib/library/duplicates";
import { fileActive, folderMap, folderPath } from "@/lib/library/ops";
import { plannerStore } from "@/lib/planner/store";
import { panel } from "./common";

/** Things a copy has that the others don't: they'd be lost with it, so it is never ticked for you. */
async function attached(groups: DuplicateGroup[], marks: (id: string) => Promise<unknown>): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  const add = (id: string, why: string) => out.set(id, [...(out.get(id) ?? []), why]);
  const planned = new Set((await plannerStore.allTasks().catch(() => [])).flatMap((t) => t.fileIds));
  for (const f of groups.flatMap((g) => g.files)) {
    if (f.starred) add(f.id, "Starred");
    if (f.template) add(f.id, "Your template");
    if (f.dashboard) add(f.id, "Has a dashboard");
    if (f.tags?.length) add(f.id, "Tagged");
    if (planned.has(f.id)) add(f.id, "In your Planner");
    if (f.formatId === "pdf") {
      const set = (await marks(f.id).catch(() => null)) as { annotations?: unknown[] } | null;
      if (set?.annotations?.length) add(f.id, "Has your marks");
    }
  }
  return out;
}

export default function DuplicatesTool() {
  const { status, snapshot, getBytes, annotations, trash } = useLibrary();
  const ui = useLibraryUI();
  const [found, setFound] = useState<{ groups: DuplicateGroup[]; why: Map<string, string[]> } | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [failed, setFailed] = useState(false);
  /** Changes made by hand to what's ticked; everything else follows the suggestion. */
  const [picked, setPicked] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [busy, setBusy] = useState(false);

  const fm = useMemo(() => folderMap(snapshot.folders), [snapshot.folders]);
  const files = useMemo(() => snapshot.files.filter((f) => fileActive(fm, f)), [snapshot.files, fm]);
  const ready = status.state === "ready";

  // Looks again whenever the library changes, so Undo brings a group straight back.
  useEffect(() => {
    if (!ready) return;
    const stop = new AbortController();
    const look = async () => {
      const groups = await findDuplicates(files, getBytes, { signal: stop.signal, onProgress: (done, total) => !stop.signal.aborted && setProgress({ done, total }) });
      const why = await attached(groups, annotations.get);
      if (stop.signal.aborted) return;
      setFound({ groups: groups.map((g) => ({ ...g, files: bestFirst(g.files, why) })), why });
      setFailed(false);
      setProgress(null);
    };
    look().catch(() => !stop.signal.aborted && setFailed(true));
    return () => stop.abort();
  }, [ready, files, getBytes, annotations]);

  const going = (g: DuplicateGroup, f: FileRecord) => picked.get(f.id) ?? (f !== g.files[0] && !found?.why.has(f.id));
  const spare = found?.groups.flatMap((g) => g.files.filter((f) => going(g, f))) ?? [];
  const place = (f: FileRecord) => folderPath(fm, f.folderId).map((x) => x.name).join(" / ") || "Library";

  if (failed) {
    return (
      <p role="alert" className="text-sm text-danger">
        Crate couldn&apos;t read some of your files. Reload the page to try again.
      </p>
    );
  }
  if (!found) {
    return (
      <p role="status" className="flex items-center gap-2 text-sm text-ink-2">
        <Loader2 size={16} aria-hidden className="animate-spin text-accent motion-reduce:animate-none" />
        {progress?.total ? `Comparing ${progress.done} of ${progress.total} files…` : "Looking through your files…"}
      </p>
    );
  }
  if (!found.groups.length) {
    return (
      <div className={cx(panel, "flex items-center gap-3")}>
        <CheckCircle2 size={20} aria-hidden className="shrink-0 text-ok" />
        <div>
          <p className="text-sm font-semibold">No duplicates</p>
          <p className="text-xs text-ink-2">Every file in your library is there once. Trash and Archived aren&apos;t counted.</p>
        </div>
      </div>
    );
  }

  const extra = found.groups.reduce((n, g) => n + g.files.length - 1, 0);
  const clear = async () => {
    setBusy(true);
    await trash(spare.map((file) => ({ type: "file" as const, file })));
    setBusy(false);
  };

  return (
    <div className="space-y-4">
      <div className={cx(panel, "sticky top-0 z-10 flex flex-wrap items-center gap-3")}>
        <div className="min-w-[200px] flex-1">
          <p className="text-sm font-semibold" role="status">
            {extra} spare {extra === 1 ? "copy" : "copies"} of {found.groups.length} {found.groups.length === 1 ? "file" : "files"}
          </p>
          <p className="text-xs text-ink-2">Same contents, down to the last byte. Ticked copies go to Trash, where you can get them back.</p>
        </div>
        <Button variant="primary" disabled={busy || !spare.length} icon={<Trash2 size={14} aria-hidden />} onClick={() => void clear()}>
          {spare.length ? `Move ${spare.length} to Trash (${formatBytes(spare.reduce((n, f) => n + f.size, 0))})` : "Nothing ticked"}
        </Button>
      </div>
      <ul className="space-y-3">
        {found.groups.map((g) => {
          const staying = g.files.filter((f) => !going(g, f));
          return (
            <li key={g.key} className={cx(panel, "p-0")}>
              <div className="flex items-center gap-3 border-b border-line-subtle px-4 py-2.5">
                <ItemGlyph item={{ type: "file", file: g.files[0]! }} />
                <p className="min-w-0 flex-1 truncate text-sm font-medium">{g.files[0]!.name}</p>
                <span className="shrink-0 text-xs text-ink-2">
                  {g.files.length} copies, {formatBytes(g.size)} each
                </span>
              </div>
              <ul className="py-1">
                {g.files.map((f) => {
                  const on = going(g, f);
                  const last = !on && staying.length === 1;
                  const why = found.why.get(f.id);
                  return (
                    <li key={f.id} className="flex items-center gap-1 pl-4 pr-2">
                      <label className={cx("flex min-w-0 flex-1 items-center gap-3 py-2", last ? "cursor-default" : "cursor-pointer")}>
                        <input
                          type="checkbox"
                          checked={on}
                          disabled={last}
                          onChange={() => setPicked((p) => new Map(p).set(f.id, !on))}
                          aria-label={`Move ${f.name} in ${place(f)} to Trash`}
                          className="size-4 shrink-0 accent-[var(--accent)]"
                        />
                        <span className="min-w-0 flex-1">
                          <span className={cx("block truncate text-sm", on ? "text-ink-2" : "text-ink")}>{f.name}</span>
                          <span className="block truncate text-xs text-ink-3">
                            {place(f)} · added {new Date(f.createdAt).toLocaleDateString(undefined, { dateStyle: "medium" })}
                            {why ? ` · ${why.join(", ")}` : ""}
                          </span>
                        </span>
                        <span className={cx("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium", on ? "bg-sunken text-ink-2" : "bg-ok/12 text-ok")}>{on ? "To Trash" : "Keep"}</span>
                      </label>
                      <Tooltip content="Quick look">
                        <IconButton label={`Quick look at ${f.name}`} size="sm" onClick={() => ui.openQuickLook({ items: g.files.map((file) => ({ type: "file" as const, file })), start: f.id })}>
                          <Eye size={15} aria-hidden />
                        </IconButton>
                      </Tooltip>
                    </li>
                  );
                })}
              </ul>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
