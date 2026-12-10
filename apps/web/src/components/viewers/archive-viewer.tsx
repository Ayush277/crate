"use client";

import { formatBytes, sanitizeName, splitName, uniqueName } from "@crate/file-core";
import { Button, cx, inputClass, useToast } from "@crate/ui";
import { useVirtualizer } from "@tanstack/react-virtual";
import { AlertTriangle, FileIcon, Folder, FolderInput, Lock, Plus, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLibrary } from "@/components/library/library-context";
import { extractEntry, extractPlan, issueText, listZip, ZipError, type ZipEntry, type ZipListing } from "@/lib/archive/zip";
import { takenNames } from "@/lib/library/ops";
import { Meta, Sep, ViewerError, ViewerFrame, ViewerNotice, type ViewerProps } from "./frame";

type Load = { state: "loading" } | { state: "error"; title: string; detail: string } | { state: "ready"; listing: ZipListing };
const ROW = 32;
const dateFmt = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

const message = (e: unknown) => (e instanceof ZipError ? `${e.title}. ${e.message}` : e instanceof Error ? e.message : String(e));

export default function ArchiveViewer({ file, blob }: ViewerProps) {
  const lib = useLibrary();
  const toast = useToast();
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const cancel = useRef<AbortController | null>(null);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    listZip(blob).then(
      (listing) => !cancelled && setLoad({ state: "ready", listing }),
      (e) => !cancelled && setLoad({ state: "error", title: e instanceof ZipError ? e.title : "This archive couldn't be read", detail: e instanceof Error ? e.message : String(e) }),
    );
    return () => {
      cancelled = true;
      cancel.current?.abort();
    };
  }, [blob]);

  const rows = useMemo(() => {
    if (load.state !== "ready") return [];
    // Many archivers store no folder entries; add the implied ones so the tree reads correctly.
    const entries = [...load.listing.entries];
    const dirs = new Set(entries.filter((e) => e.dir && e.segments).map((e) => e.segments!.join("/")));
    for (const e of load.listing.entries) {
      for (let d = 1; e.segments && d < e.segments.length; d++) {
        const key = e.segments.slice(0, d).join("/");
        if (dirs.has(key)) continue;
        dirs.add(key);
        entries.push({ index: -dirs.size, path: `${key}/`, segments: e.segments.slice(0, d), dir: true, size: 0, packed: 0, method: 0, modified: null, crc: 0, offset: 0, issue: null });
      }
    }
    const key = (e: ZipEntry) => (e.segments ? e.segments.join("/") + (e.dir ? "/" : "") : e.path);
    const q = query.trim().toLowerCase();
    return entries.filter((e) => !q || e.path.toLowerCase().includes(q)).sort((a, b) => key(a).localeCompare(key(b)));
  }, [load, query]);

  // eslint-disable-next-line react-hooks/incompatible-library -- the virtualizer is read during render by design.
  const rv = useVirtualizer({ count: rows.length, getScrollElement: () => scroller.current, estimateSize: () => ROW, overscan: 12 });

  if (load.state === "loading") return <p className="p-6 text-sm text-ink-3" role="status">Reading archive…</p>;
  if (load.state === "error") return <ViewerError file={file} title={load.title}>{load.detail}</ViewerError>;
  const { listing } = load;
  const plan = extractPlan(listing);
  const fileCount = listing.entries.filter((e) => !e.dir).length;

  const addOne = async (entry: ZipEntry) => {
    setBusy(entry.path);
    try {
      const data = await extractEntry(blob, entry);
      const name = entry.segments!.at(-1)!;
      await lib.importFiles([new File([data], name, { lastModified: entry.modified?.getTime() ?? Date.now() })], file.folderId);
    } catch (e) {
      toast.show({ message: message(e), tone: "danger" });
    } finally {
      setBusy(null);
    }
  };

  const extractAll = async () => {
    const ac = new AbortController();
    cancel.current = ac;
    setProgress({ done: 0, total: plan.files.length });
    try {
      const files: File[] = [];
      const paths: string[][] = [];
      for (const [i, entry] of plan.files.entries()) {
        if (ac.signal.aborted) return;
        const data = await extractEntry(blob, entry, ac.signal);
        files.push(new File([data], entry.segments!.at(-1)!, { lastModified: entry.modified?.getTime() ?? Date.now() }));
        paths.push(entry.segments!.slice(0, -1));
        setProgress({ done: i + 1, total: plan.files.length });
      }
      // A new folder next to the archive, with the archive's folders inside. When everything already
      // sits in one top folder (the usual case), that folder becomes the root instead of nesting twice.
      const tops = new Set(paths.map((p) => p[0] ?? ""));
      const single = tops.size === 1 && !tops.has("") ? [...tops][0]! : null;
      if (single) paths.forEach((p) => p.shift());
      const rootName = uniqueName(sanitizeName(single ?? (splitName(file.name).base || "Archive")), takenNames(lib.snapshot, file.folderId));
      const root = await lib.createFolder(rootName, file.folderId);
      if ("error" in root) throw new Error(root.error);
      const made = new Map<string, string>([["", root.id]]);
      const folderOf = async (segs: string[]): Promise<string> => {
        let key = "";
        let parent = root.id;
        for (const seg of segs) {
          const name = sanitizeName(seg);
          key += `/${name.toLowerCase()}`;
          const existing = made.get(key);
          if (existing) {
            parent = existing;
            continue;
          }
          const f = await lib.createFolder(name, parent);
          if ("error" in f) throw new Error(f.error);
          made.set(key, f.id);
          parent = f.id;
        }
        return parent;
      };
      const targets: string[] = [];
      for (const segs of paths) targets.push(await folderOf(segs));
      await lib.importFiles(files, root.id, (i) => targets[i] ?? root.id);
    } catch (e) {
      if (!ac.signal.aborted) toast.show({ message: message(e), tone: "danger" });
    } finally {
      cancel.current = null;
      setProgress(null);
    }
  };

  return (
    <ViewerFrame
      toolbar={
        <>
          <Meta>
            {fileCount.toLocaleString()} {fileCount === 1 ? "file" : "files"} · {formatBytes(listing.totalSize)} unpacked ({formatBytes(listing.totalPacked)} packed)
          </Meta>
          <Sep />
          <label className="relative flex items-center">
            <span className="sr-only">Filter entries</span>
            <Search size={13} aria-hidden className="pointer-events-none absolute left-2 text-ink-3" />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter" className={cx(inputClass, "h-7 w-44 pl-7 text-xs")} />
          </label>
          <span className="flex-1" />
          {progress ? (
            <>
              <span role="status" className="text-ink-2">
                Extracting {progress.done} of {progress.total}…
              </span>
              <Button size="sm" variant="ghost" onClick={() => cancel.current?.abort()}>
                Cancel
              </Button>
            </>
          ) : (
            <Button size="sm" icon={<FolderInput size={14} aria-hidden />} disabled={Boolean(plan.refuse) || plan.files.length === 0 || busy !== null} title={plan.refuse ?? undefined} onClick={() => void extractAll()}>
              Extract all
            </Button>
          )}
        </>
      }
    >
      <div className="flex h-full min-h-0 flex-col">
        <ViewerNotice>Extracted files are added to your library next to this archive. Nothing inside it is opened or run automatically.</ViewerNotice>
        {plan.refuse ? <ViewerNotice tone="warn">Extract all is off: {plan.refuse} You can still add files one at a time.</ViewerNotice> : null}
        {plan.skipped.length ? (
          <ViewerNotice tone="warn">
            {plan.skipped.length} {plan.skipped.length === 1 ? "entry is" : "entries are"} skipped for safety or because Crate can&apos;t read {plan.skipped.length === 1 ? "it" : "them"}; each is marked below.
          </ViewerNotice>
        ) : null}
        {listing.truncated ? <ViewerNotice tone="warn">Showing the first {listing.entries.length.toLocaleString()} entries; {listing.truncated.toLocaleString()} more aren&apos;t listed.</ViewerNotice> : null}

        <div ref={scroller} role="table" aria-label={`Contents of ${file.name}`} aria-rowcount={rows.length + 1} className="min-h-0 flex-1 overflow-auto bg-surface text-xs">
          <div role="rowgroup" className="sticky top-0 z-10">
            <div role="row" aria-rowindex={1} className="grid grid-cols-[minmax(0,1fr)_80px_80px_180px_150px] border-b border-line bg-app font-medium text-ink-2" style={{ height: ROW }}>
              {["Name", "Size", "Packed", "Modified", ""].map((h, i) => (
                <span key={i} role="columnheader" className={cx("flex items-center px-3", i > 0 && i < 3 && "justify-end")}>
                  {h || <span className="sr-only">Actions</span>}
                </span>
              ))}
            </div>
          </div>
          <div role="rowgroup" style={{ height: rv.getTotalSize(), position: "relative" }}>
            {rows.length === 0 ? <p className="p-4 text-ink-3">{query ? "No entries match." : "This archive is empty."}</p> : null}
            {rv.getVirtualItems().map((vr) => {
              const e = rows[vr.index]!;
              const depth = Math.max(0, (e.segments?.length ?? 1) - 1);
              const label = e.segments?.at(-1) ?? e.path;
              return (
                <div
                  key={e.index}
                  role="row"
                  aria-rowindex={vr.index + 2}
                  className="absolute left-0 grid w-full grid-cols-[minmax(0,1fr)_80px_80px_180px_150px] items-center border-b border-line-subtle hover:bg-hover"
                  style={{ top: vr.start, height: ROW }}
                >
                  <span role="cell" className="flex min-w-0 items-center gap-2 px-3" style={{ paddingLeft: 12 + depth * 16 }} title={e.path}>
                    {e.dir ? <Folder size={14} aria-hidden className="shrink-0 text-ink-3" /> : e.issue === "encrypted" ? <Lock size={14} aria-hidden className="shrink-0 text-ink-3" /> : <FileIcon size={14} aria-hidden className="shrink-0 text-ink-3" />}
                    <span className={cx("truncate", e.issue && "text-ink-2")}>{e.issue === "unsafe-path" ? e.path : label}</span>
                    {e.dir ? <span className="sr-only">(folder)</span> : null}
                  </span>
                  <span role="cell" className="px-3 text-right font-mono text-ink-2">{e.dir ? "" : formatBytes(e.size)}</span>
                  <span role="cell" className="px-3 text-right font-mono text-ink-3">{e.dir ? "" : formatBytes(e.packed)}</span>
                  <span role="cell" className="truncate px-3 text-ink-2">{e.modified ? dateFmt.format(e.modified) : ""}</span>
                  <span role="cell" className="flex justify-end px-2">
                    {e.issue ? (
                      <span className="flex items-center gap-1 text-warn" title={issueText[e.issue]}>
                        <AlertTriangle size={13} aria-hidden />
                        <span className="text-ink-2">{{ "unsafe-path": "Unsafe path", link: "Link", encrypted: "Locked", method: "Unreadable", "too-large": "Too large", bomb: "Suspicious" }[e.issue]}</span>
                        <span className="sr-only">: {issueText[e.issue]}</span>
                      </span>
                    ) : e.dir ? null : (
                      <Button size="sm" variant="ghost" icon={<Plus size={13} aria-hidden />} aria-label={`Add to library: ${label}`} disabled={busy !== null || progress !== null} onClick={() => void addOne(e)}>
                        {busy === e.path ? "Adding…" : "Add to library"}
                      </Button>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </ViewerFrame>
  );
}
