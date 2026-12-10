"use client";

import { getFormat, isAvailable, type FileRecord } from "@crate/file-core";
import { Button, cx, EmptyState } from "@crate/ui";
import { canToggleEdit, canView, FileViewer } from "@/components/viewers/viewer";
import { Check, ChevronRight, Download, Eye, FileQuestion, Loader2, Pencil, RotateCcw, Star } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { fileLive, folderMap, folderPath } from "@/lib/library/ops";
import { folderHref, hrefParam } from "@/lib/places";
import { useShell } from "@/components/shell/shell-context";
import { ComingLater } from "@/components/shell/page";
import { Inspector } from "./inspector";
import { useLibrary } from "./library-context";
import { placeWords, useOnDesktop } from "@/lib/desktop/native";
import { ItemGlyph } from "./file-list";

/** A file's own page: the viewer for formats that have one, otherwise an honest placeholder, plus details. */
export function FileView() {
  const { href } = useShell();
  const { snapshot, status, download, setStarred, restore, markOpened } = useLibrary();
  const id = hrefParam(href, "id");
  const file = snapshot.files.find((f) => f.id === id);
  const fm = useMemo(() => folderMap(snapshot.folders), [snapshot.folders]);
  // Edit mode belongs to one file; opening another file starts in view mode.
  const [editingId, setEditingId] = useState<string | null>(null);

  // Opening the page counts as opening the file (once per visit).
  const marked = useRef<string | null>(null);
  useEffect(() => {
    if (file && marked.current !== file.id && file.trashedAt === null) {
      marked.current = file.id;
      if (!file.openedAt || Date.now() - file.openedAt > 2000) void markOpened(file);
    }
  }, [file, markOpened]);

  if (status.state === "loading") {
    return (
      <p className="flex items-center gap-2 p-8 text-sm text-ink-3" role="status">
        <Loader2 size={16} aria-hidden className="animate-spin motion-reduce:animate-none" />
        Opening…
      </p>
    );
  }

  if (!file) {
    return (
      <div className="mx-auto max-w-[1080px] px-4 py-8 md:px-8">
        <EmptyState
          icon={<FileQuestion size={18} aria-hidden />}
          title="This file isn't in your library"
          actions={
            <Link href="/app/library/" className="text-sm font-medium text-accent hover:underline">
              Go to Library
            </Link>
          }
        >
          It may have been deleted forever, or it was added in another browser. Crate keeps files on the device where you added them.
        </EmptyState>
      </div>
    );
  }

  const live = fileLive(fm, file);
  const path = folderPath(fm, file.folderId);
  const item = { type: "file" as const, file };
  const viewable = canView(file);

  return (
    <div className="flex h-full min-h-0">
      <div className="flex min-w-0 flex-1 flex-col overflow-auto">
        <div className={cx("w-full px-4 pt-6 md:px-8", viewable ? "pb-4" : "mx-auto max-w-[1080px] pb-6")}>
          <nav aria-label="File location" className="mb-1">
            <ol className="flex flex-wrap items-center gap-1 text-xs text-ink-3">
              {[{ label: "Library", href: "/app/library/" }, ...path.map((f) => ({ label: f.name, href: folderHref(f.id) }))].map((c) => (
                <li key={c.href} className="flex items-center gap-1">
                  <Link href={c.href} className="rounded-xs hover:text-ink hover:underline focus-visible:shadow-focus focus-visible:outline-none">
                    {c.label}
                  </Link>
                  <ChevronRight size={12} aria-hidden />
                </li>
              ))}
            </ol>
          </nav>
          <div className={cx("flex flex-wrap items-start justify-between gap-3", !viewable && "mb-6")}>
            <div className="flex min-w-0 items-center gap-3">
              <ItemGlyph item={item} />
              <h2 className="min-w-0 break-words text-xl font-semibold tracking-[-0.02em]">{file.name}</h2>
            </div>
            <div className="flex flex-wrap gap-2">
              {live ? (
                <>
                  {canToggleEdit(file) ? (
                    editingId === file.id ? (
                      <Button size="sm" variant="primary" icon={<Check size={14} aria-hidden />} onClick={() => setEditingId(null)}>
                        Done
                      </Button>
                    ) : (
                      <Button size="sm" icon={<Pencil size={14} aria-hidden />} onClick={() => setEditingId(file.id)}>
                        Edit
                      </Button>
                    )
                  ) : null}
                  <Button size="sm" variant="ghost" aria-pressed={file.starred} icon={<Star size={14} aria-hidden className={file.starred ? "fill-current text-warn" : undefined} />} onClick={() => void setStarred([file], !file.starred)}>
                    {file.starred ? "Starred" : "Star"}
                  </Button>
                  <Button size="sm" icon={<Download size={14} aria-hidden />} onClick={() => void download(file)}>
                    Download
                  </Button>
                </>
              ) : (
                <Button size="sm" icon={<RotateCcw size={14} aria-hidden />} onClick={() => void restore([item])}>
                  Restore from Trash
                </Button>
              )}
            </div>
          </div>
          {!live ? (
            <p role="note" className={cx("rounded-sm border border-line bg-sunken px-3 py-2 text-sm text-ink-2", viewable ? "mt-3" : "mb-4")}>
              This file is in the Trash.
            </p>
          ) : null}
          {viewable ? null : <PreviewPlaceholder file={file} />}
        </div>
        {viewable ? (
          <section aria-label="Preview" className="mx-4 mb-4 flex min-h-[420px] flex-1 flex-col overflow-hidden rounded-lg border border-line-subtle bg-surface md:mx-8">
            <FileViewer key={`${file.id}:${file.storage}`} file={file} editing={editingId === file.id} live={live} />
          </section>
        ) : null}
      </div>
      <div className="w-[300px] shrink-0 overflow-auto border-l border-line-subtle bg-app max-lg:hidden">
        <Inspector items={[item]} context={live ? "other" : "trash"} />
      </div>
    </div>
  );
}

/** Honest preview area: says which phase brings a viewer, or that the format is unsupported. */
function PreviewPlaceholder({ file }: { file: FileRecord }) {
  const format = getFormat(file.formatId);
  const view = format.support.view;
  const { download } = useLibrary();
  const where = placeWords(useOnDesktop());
  return (
    <section aria-label="Preview" className="flex min-h-[320px] flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-line-strong bg-app p-8 text-center">
      <div className="grid size-10 place-items-center rounded-md bg-sunken text-ink-2">
        <Eye size={18} aria-hidden />
      </div>
      {view === "unsupported" ? (
        <>
          <h3 className="text-md font-semibold">Crate can't show this kind of file</h3>
          <p className="max-w-[52ch] text-sm text-ink-2">It&apos;s stored safely in {where.place}. Download it to open it in another app.</p>
        </>
      ) : isAvailable(view) ? null : (
        <>
          <h3 className="flex flex-wrap items-center justify-center gap-2 text-md font-semibold">
            Previewing {format.kind} files <ComingLater phase={view.phase} />
          </h3>
          <p className="max-w-[52ch] text-sm text-ink-2">
            The file is stored and its details are on the right. Until the viewer ships you can download it to open it in another app.
          </p>
        </>
      )}
      <Button size="sm" icon={<Download size={14} aria-hidden />} onClick={() => void download(file)}>
        Download {file.name.length > 40 ? "file" : file.name}
      </Button>
    </section>
  );
}
