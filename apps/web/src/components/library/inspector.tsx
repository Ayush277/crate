"use client";

import { RelatedFiles } from "./related-files";
import { CopyButton } from "@/components/shell/copy-button";
import { capabilityLabels, formatBytes, getFormat, isAvailable, statusLabel, type Capability } from "@crate/file-core";
import { Button, cx, IconButton } from "@crate/ui";
import { useShell } from "@/components/shell/shell-context";
import { AlertTriangle, Download, FolderInput, FolderOpen, GitCompare, History, Pencil, RotateCcw, Star, Trash2, X } from "lucide-react";
import type { FileRecord } from "@crate/file-core";
import { getVersion, listVersions, MAX_VERSIONS_PER_FILE, type VersionInfo } from "@/lib/library/versions";
import { downloadBlob } from "@/lib/download";
import { lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from "react";
import { revealLibrary, useOnDesktop } from "@/lib/desktop/native";
import { readFacts, type Fact } from "@/lib/library/facts";
import { firstName } from "@/lib/naming/queue";
import { folderMap, folderPath, itemName, type Item } from "@/lib/library/ops";
import { useLibrary } from "./library-context";
import { canCompare } from "@/lib/library/can-compare";
import { useLibraryUI } from "./library-ui";
import { formatDate, ItemGlyph, kindOf } from "./file-list";

// Comparing reads spreadsheets and documents, so its code waits until someone asks.
const CompareDialog = lazy(() => import("./compare-dialog").then((m) => ({ default: m.CompareDialog })));

const fullDate = new Intl.DateTimeFormat(undefined, { dateStyle: "long", timeStyle: "short" });

function Row({ label, children, mono, copy }: { label: string; children: ReactNode; mono?: boolean; copy?: string }) {
  return (
    <div className="group/copy grid grid-cols-[88px_minmax(0,1fr)] gap-2 py-1.5">
      <dt className="text-xs text-ink-3">{label}</dt>
      <dd className={cx("min-w-0 break-words text-xs text-ink", mono && "font-mono")}>
        {children}
        {copy ? <CopyButton value={copy} label={label.toLowerCase()} className="ml-1" /> : null}
      </dd>
    </div>
  );
}

/** Details for the current selection. Every value shown is read from the stored record. */
const STORED_IN = { opfs: "Browser file storage (OPFS)", idb: "Browser database (IndexedDB)", disk: "Library folder on this Mac" } as const;

/** Page count, dimensions or duration, read from the file itself; empty until read or when not applicable. */
function useFacts(item: Item | undefined): Fact[] {
  const { getBytes } = useLibrary();
  const file = item?.type === "file" ? item.file : null;
  const [facts, setFacts] = useState<{ key: string; list: Fact[] } | null>(null);
  const key = file ? `${file.id}:${file.modifiedAt}` : "";
  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    readFacts(file, () => getBytes(file)).then((list) => !cancelled && setFacts({ key: `${file.id}:${file.modifiedAt}`, list }));
    return () => {
      cancelled = true;
    };
  }, [file, getBytes]);
  return facts?.key === key ? facts.list : [];
}

export function Inspector({ items, context }: { items: Item[]; context: "library" | "trash" | "other" }) {
  const { snapshot, download, setStarred, trash } = useLibrary();
  const facts = useFacts(items.length === 1 ? items[0] : undefined);
  const desktop = useOnDesktop();
  const ui = useLibraryUI();
  const fm = useMemo(() => folderMap(snapshot.folders), [snapshot.folders]);

  if (items.length === 0) {
    return (
      <Panel>
        <p className="text-sm text-ink-3">Select a file to see its details.</p>
      </Panel>
    );
  }

  if (items.length > 1) {
    const files = items.filter((i) => i.type === "file");
    const total = files.reduce((n, i) => n + (i.type === "file" ? i.file.size : 0), 0);
    return (
      <Panel>
        <h2 className="text-sm font-semibold">{items.length} items selected</h2>
        <dl className="mt-3">
          <Row label="Files">{files.length}</Row>
          <Row label="Folders">{items.length - files.length}</Row>
          <Row label="Total size">{formatBytes(total)}</Row>
        </dl>
      </Panel>
    );
  }

  const item = items[0]!;
  const location =
    folderPath(fm, item.type === "file" ? item.file.folderId : item.folder.parentId)
      .map((f) => f.name)
      .join(" / ") || "Library";

  if (item.type === "folder") {
    const count = snapshot.files.filter((f) => f.folderId === item.folder.id && f.trashedAt === null).length;
    const sub = snapshot.folders.filter((f) => f.parentId === item.folder.id && f.trashedAt === null).length;
    return (
      <Panel>
        <Header item={item} />
        <dl className="mt-3 divide-y divide-line-subtle">
          <Row label="Kind">Folder</Row>
          <Row label="Contains">
            {count} {count === 1 ? "file" : "files"}, {sub} {sub === 1 ? "folder" : "folders"}
          </Row>
          <Row label="Location" copy={location}>
          {location}
        </Row>
          <Row label="Created">{fullDate.format(item.folder.createdAt)}</Row>
          {item.folder.trashedAt ? <Row label="Deleted">{fullDate.format(item.folder.trashedAt)}</Row> : null}
        </dl>
      </Panel>
    );
  }

  const f = item.file;
  const came = firstName(f.id);
  const format = getFormat(f.formatId);
  return (
    <Panel>
      <Header item={item} />
      {f.detectionWarning ? (
        <p className="mt-3 flex gap-2 rounded-sm border border-warn/40 bg-warn/10 p-2 text-xs text-ink">
          <AlertTriangle size={14} aria-hidden className="mt-px shrink-0 text-warn" />
          {f.detectionWarning}
        </p>
      ) : null}
      {context !== "trash" ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          <Button size="sm" icon={<Download size={14} aria-hidden />} onClick={() => void download(f)}>
            Download
          </Button>
          <Button size="sm" variant="ghost" icon={<Star size={14} aria-hidden className={f.starred ? "fill-current text-warn" : undefined} />} aria-pressed={f.starred} onClick={() => void setStarred([f], !f.starred)}>
            {f.starred ? "Starred" : "Star"}
          </Button>
          <Button size="sm" variant="ghost" icon={<Pencil size={14} aria-hidden />} onClick={() => ui.openRename(item)}>
            Rename
          </Button>
          <Button size="sm" variant="ghost" icon={<FolderInput size={14} aria-hidden />} onClick={() => ui.openMove([item])}>
            Move
          </Button>
        </div>
      ) : null}
      <dl className="mt-3 divide-y divide-line-subtle">
        <Row label="Kind">{format.kind}</Row>
        {facts.map((x) => (
          <Row key={x.label} label={x.label}>
            {x.value}
          </Row>
        ))}
        {context !== "trash" || f.tags?.length ? (
          <Row label="Tags">
            <span className="flex flex-wrap items-center gap-1">
              {f.tags?.map((x) => (
                <span key={x} className="rounded-full bg-selected px-2 py-px font-medium">
                  {x}
                </span>
              ))}
              {context !== "trash" ? (
                <button type="button" className="rounded-xs text-accent outline-none hover:underline focus-visible:shadow-focus" onClick={() => ui.openTags([f])}>
                  {f.tags?.length ? "Change" : "Add tags"}
                </button>
              ) : null}
            </span>
          </Row>
        ) : null}
        <Row label="Size">
          {formatBytes(f.size)} <span className="text-ink-3">({f.size.toLocaleString()} bytes)</span>
        </Row>
        <Row label="Location" copy={location}>
          {location}
        </Row>
        {came && came !== f.name ? (
          <Row label="Came as" copy={came}>
            {came}
          </Row>
        ) : null}
        <Row label="Added" copy={new Date(f.createdAt).toISOString()}>
          {fullDate.format(f.createdAt)}
        </Row>
        <Row label="Modified" copy={new Date(f.modifiedAt).toISOString()}>
          {fullDate.format(f.modifiedAt)}
        </Row>
        {f.originalModifiedAt ? <Row label="Original date">{fullDate.format(f.originalModifiedAt)}</Row> : null}
        {f.openedAt ? <Row label="Opened">{formatDate(f.openedAt)}</Row> : null}
        {f.trashedAt ? <Row label="Deleted">{fullDate.format(f.trashedAt)}</Row> : null}
        <Row label="Stored in">
          {STORED_IN[f.storage]}
          {desktop && f.storage === "disk" ? (
            <Button size="sm" variant="ghost" className="-ml-2 mt-1" icon={<FolderOpen size={14} aria-hidden />} onClick={() => void revealLibrary()}>
              Show library in Finder
            </Button>
          ) : null}
        </Row>
        <Row label="File ID" mono copy={f.id}>
          {f.id}
        </Row>
        <Row label="SHA-256" mono copy={f.sha256 ?? undefined}>
          {f.sha256 ?? <span className="font-sans text-ink-3">Not computed (file over 256 MB)</span>}
        </Row>
      </dl>
      {context !== "trash" ? <RelatedFiles file={f} /> : null}
      {context !== "trash" ? <VersionHistory file={f} /> : null}
      <h3 className="mt-4 text-2xs font-medium text-ink-3">What Crate can do with it</h3>
      <dl className="mt-1 divide-y divide-line-subtle">
        {(["view", "edit", "export"] as Capability[]).map((c) => (
          <Row key={c} label={capabilityLabels[c]}>
            <span className={isAvailable(format.support[c]) ? "text-ok" : "text-ink-2"}>{statusLabel(format.support[c])}</span>
          </Row>
        ))}
      </dl>
      {format.limitations.length ? (
        <ul className="mt-2 list-disc pl-4 text-xs text-ink-2">
          {format.limitations.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      ) : null}
      {context !== "trash" ? (
        <Button size="sm" variant="ghost" className="mt-4 text-danger hover:text-danger" icon={<Trash2 size={14} aria-hidden />} onClick={() => void trash(items)}>
          Move to Trash
        </Button>
      ) : null}
    </Panel>
  );
}

function Header({ item }: { item: Item }) {
  return (
    <div className="flex items-start gap-3 pr-8">
      <div className="grid size-12 shrink-0 place-items-center rounded-md bg-sunken">
        <ItemGlyph item={item} large />
      </div>
      <div className="min-w-0">
        <h2 className="break-words text-sm font-semibold leading-snug">{itemName(item)}</h2>
        <p className="text-xs text-ink-3">{kindOf(item)}</p>
      </div>
    </div>
  );
}

function Panel({ children }: { children: ReactNode }) {
  const { setPrefs } = useShell();
  return (
    <aside aria-label="Details" className="relative w-full p-4">
      <IconButton label="Hide details" size="sm" className="absolute right-2 top-2" onClick={() => setPrefs({ inspector: false })}>
        <X size={14} aria-hidden />
      </IconButton>
      {children}
    </aside>
  );
}

/**
 * Earlier versions of the file, newest first. Crate keeps one restore point every few minutes
 * while you edit, up to MAX_VERSIONS_PER_FILE, on this device only.
 */
function VersionHistory({ file }: { file: FileRecord }) {
  const { restoreVersion } = useLibrary();
  const [versions, setVersions] = useState<VersionInfo[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [comparing, setComparing] = useState<VersionInfo | null>(null);

  useEffect(() => {
    let live = true;
    listVersions(file.id)
      .then((v) => live && setVersions(v))
      .catch(() => live && setVersions([]));
    return () => {
      live = false;
    };
    // modifiedAt: a save or restore may have added a version.
  }, [file.id, file.modifiedAt]);

  const download = async (v: VersionInfo) => {
    const full = await getVersion(v.id);
    if (!full) return;
    const dot = v.name.lastIndexOf(".");
    const stamp = new Date(v.contentAt).toISOString().slice(0, 16).replace(/[:T]/g, "-");
    const name = dot > 0 ? `${v.name.slice(0, dot)} (${stamp})${v.name.slice(dot)}` : `${v.name} (${stamp})`;
    downloadBlob(name, full.data);
  };

  return (
    <section aria-labelledby={`versions-${file.id}`} className="mt-4">
      <h3 id={`versions-${file.id}`} className="flex items-center gap-1.5 text-2xs font-medium text-ink-3">
        <History size={12} aria-hidden />
        Version history
      </h3>
      {versions === null ? (
        <p className="mt-1 text-xs text-ink-3">Loading…</p>
      ) : versions.length === 0 ? (
        <p className="mt-1 text-xs text-ink-3">
          No earlier versions yet. When you edit this file in Crate, a restore point is kept every few minutes (the last {MAX_VERSIONS_PER_FILE}, on this device).
        </p>
      ) : (
        <ol className="mt-1 divide-y divide-line-subtle">
          {versions.map((v) => (
            <li key={v.id} className="flex items-center gap-2 py-1.5 text-xs">
              <span className="min-w-0 flex-1">
                <span className="block text-ink">{fullDate.format(v.contentAt)}</span>
                <span className="block text-ink-3">
                  {formatBytes(v.size)} · {v.note ?? (v.by === "ai" ? "changed by an AI skill" : "your edit")}
                  {v.name !== file.name ? ` · was “${v.name}”` : ""}
                </span>
              </span>
              {canCompare(file) ? (
                <IconButton label={`Compare the version from ${fullDate.format(v.contentAt)} with now`} size="xs" onClick={() => setComparing(v)}>
                  <GitCompare size={13} aria-hidden />
                </IconButton>
              ) : null}
              <IconButton label={`Download the version from ${fullDate.format(v.contentAt)}`} size="xs" onClick={() => void download(v)}>
                <Download size={13} aria-hidden />
              </IconButton>
              <Button
                size="sm"
                variant="ghost"
                icon={<RotateCcw size={13} aria-hidden />}
                disabled={busy !== null}
                onClick={async () => {
                  setBusy(v.id);
                  await restoreVersion(file, v.id);
                  setBusy(null);
                }}
              >
                {busy === v.id ? "Restoring…" : "Restore"}
              </Button>
            </li>
          ))}
        </ol>
      )}
      {comparing ? (
        <Suspense fallback={null}>
          <CompareDialog file={file} version={comparing} onClose={() => setComparing(null)} />
        </Suspense>
      ) : null}
    </section>
  );
}
