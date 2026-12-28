"use client";

import * as RD from "@radix-ui/react-dialog";
import { formatBytes, getFormat, type FileRecord } from "@crate/file-core";
import { Button, cx, IconButton, NameText } from "@crate/ui";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useAccount } from "@/components/account/account-context";
import { useShell } from "@/components/shell/shell-context";
import { fileHref } from "@/lib/places";
import { canView, ReadOnlyViewer } from "@/components/viewers/viewer";
import { ViewerSkeleton } from "@/components/viewers/skeleton";
import { descendantFolderIds, folderHidden, folderMap, itemId, itemName, type Item } from "@/lib/library/ops";
import { canPreview, FilePreview } from "./file-preview";
import { useOpenItem } from "./item-actions";
import { ItemGlyph } from "./file-list";
import { useLibrary } from "./library-context";

export interface QuickLookRequest {
  /** What the arrow keys go through, in the order they were listed. */
  items: Item[];
  start: string;
  /** In Trash and Archived a file is only looked at, not opened from here. */
  canOpen?: boolean;
  onMove?: (id: string) => void;
  /** Gives the keyboard back to the list, on the item looked at last. */
  onClosed?: (id: string) => void;
}

const typing = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || (el instanceof HTMLInputElement && !["checkbox", "radio", "button"].includes(el.type)) || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement);

/** Space on a file: a large, read-only look at it without opening it. Arrow keys go to the next one. */
export default function QuickLook({ items, start, canOpen = true, onMove, onClosed, onClose }: QuickLookRequest & { onClose: () => void }) {
  const [at, setAt] = useState(() => Math.max(0, items.findIndex((i) => itemId(i) === start)));
  const open = useOpenItem();
  const box = useRef<HTMLDivElement>(null);
  /** Once someone clicks inside the file, its own keys (scrolling, moving between cells) work again. */
  const inside = useRef(false);
  const opening = useRef(false);
  const item = items[at]!;
  const many = items.length > 1;

  const go = (by: number) => {
    const to = Math.min(items.length - 1, Math.max(0, at + by));
    inside.current = false;
    box.current?.focus();
    if (to === at) return;
    setAt(to);
    onMove?.(itemId(items[to]!));
  };
  const openIt = () => {
    if (!canOpen) return;
    opening.current = true;
    onClose();
    open(item);
  };

  const keys = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return;
    // A button reached with Tab keeps its own Space and Enter.
    const button = e.target instanceof Element && e.target !== box.current && e.target.closest("button, a, [role=button]");
    const by = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (by ? inside.current : e.key === " " || e.key === "Enter" ? button : true) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (by) go(by);
    else if (e.repeat) return;
    else if (e.key === " ") onClose();
    else openIt();
  };
  const latest = useRef(keys);
  useEffect(() => {
    latest.current = keys;
  });
  // Before anything else sees the key: viewers have keys of their own.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => latest.current(e);
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  return (
    <RD.Root open onOpenChange={(o) => !o && onClose()}>
      <RD.Portal>
        <RD.Overlay className="crate-scrim fixed inset-0 z-[var(--z-overlay)] animate-[crate-fade_var(--motion-base)_var(--ease-out)]" />
        <RD.Content
          ref={box}
          aria-describedby={undefined}
          tabIndex={-1}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            box.current?.focus();
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            if (!opening.current) onClosed?.(itemId(item));
          }}
          className="crate-float fixed left-1/2 top-1/2 z-[var(--z-dialog)] flex h-[min(88dvh,940px)] w-[min(1080px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl text-ink shadow-3 outline-none max-md:h-[92dvh] max-md:w-[calc(100vw-16px)]"
        >
          <header className="flex h-14 shrink-0 items-center gap-3 pl-4 pr-2.5">
            <ItemGlyph item={item} />
            <div className="min-w-0 flex-1">
              <RD.Title className="text-sm font-semibold tracking-[-0.01em]">
                <NameText name={itemName(item)} />
              </RD.Title>
              <p className="truncate text-xs text-ink-2">
                <Details item={item} />
              </p>
            </div>
            {many ? (
              <div className="flex items-center gap-0.5">
                <IconButton label="Previous (left arrow)" size="sm" disabled={at === 0} onClick={() => go(-1)}>
                  <ChevronLeft size={16} aria-hidden />
                </IconButton>
                <span className="min-w-[52px] text-center text-xs tabular-nums text-ink-2 max-sm:hidden" aria-live="polite">
                  {at + 1} of {items.length}
                </span>
                <IconButton label="Next (right arrow)" size="sm" disabled={at === items.length - 1} onClick={() => go(1)}>
                  <ChevronRight size={16} aria-hidden />
                </IconButton>
              </div>
            ) : null}
            {canOpen ? (
              <Button size="sm" variant="primary" onClick={openIt}>
                Open
              </Button>
            ) : null}
            <RD.Close asChild>
              <IconButton label="Close (Space)" size="sm">
                <X size={16} aria-hidden />
              </IconButton>
            </RD.Close>
          </header>
          <div
            onPointerDown={() => {
              inside.current = true;
            }}
            className="crate-solid flex min-h-0 flex-1 flex-col border-t border-line-subtle bg-surface"
          >
            {item.type === "file" ? <Look key={item.file.id} file={item.file} /> : <Closer item={item} />}
          </div>
        </RD.Content>
      </RD.Portal>
    </RD.Root>
  );
}

function Details({ item }: { item: Item }) {
  const { snapshot } = useLibrary();
  if (item.type === "file") {
    return (
      <>
        {getFormat(item.file.formatId).kind} · {formatBytes(item.file.size)} · changed {new Date(item.file.modifiedAt).toLocaleDateString(undefined, { dateStyle: "medium" })}
      </>
    );
  }
  const within = descendantFolderIds(snapshot.folders, item.folder.id).add(item.folder.id);
  const hidden = folderMap(snapshot.folders);
  const files = snapshot.files.filter((f) => f.folderId !== null && within.has(f.folderId) && f.trashedAt === null && (item.folder.trashedAt !== null || !folderHidden(hidden, f.folderId)));
  return (
    <>
      Folder · {files.length} {files.length === 1 ? "file" : "files"} · {formatBytes(files.reduce((n, f) => n + f.size, 0))}
    </>
  );
}

/** A big icon, for folders and for files with nothing to show here. */
function Closer({ item, note }: { item: Item; note?: string }) {
  return (
    <div className="grid flex-1 place-items-center p-8 text-center">
      <div>
        <div className="mx-auto w-fit">
          <ItemGlyph item={item} large />
        </div>
        <p className="mt-4 max-w-[44ch] break-words text-md font-semibold">{itemName(item)}</p>
        {note ? <p className="mt-1 max-w-[44ch] text-sm text-ink-2">{note}</p> : null}
      </div>
    </div>
  );
}

function Look({ file }: { file: FileRecord }) {
  const { getBytes } = useLibrary();
  const { guest } = useAccount();
  const { tabs } = useShell();
  // Someone without an account reads in one of their three tabs; here they see the small picture.
  const small = guest && !tabs.tabs.some((t) => t.href === fileHref(file.id));
  const shows = !small && canView(file) && file.formatId !== "cratelock";
  const [blob, setBlob] = useState<Blob | null | "missing">(null);
  useEffect(() => {
    if (!shows) return;
    let gone = false;
    // A moment's wait, so holding an arrow key down doesn't read every file it passes.
    const t = window.setTimeout(() => void getBytes(file).then((b) => !gone && setBlob(b ?? "missing"), () => !gone && setBlob("missing")), 90);
    return () => {
      gone = true;
      window.clearTimeout(t);
    };
    // One look at the file as it is now: it isn't being edited behind this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file.id, shows, getBytes]);

  const item: Item = { type: "file", file };
  if (file.formatId === "cratelock") return <Closer item={item} note="This is locked. Open it to enter its password." />;
  if (small && canPreview(file)) {
    return (
      <div className="grid flex-1 place-items-center p-6">
        <div className="aspect-[4/3] w-full max-w-[560px] overflow-hidden rounded-lg border border-line-subtle">
          <FilePreview file={file} fallback={<Closer item={item} />} />
        </div>
      </div>
    );
  }
  if (!shows) return <Closer item={item} note={small ? "Open it to see what's inside." : "Crate can't show what's inside this kind of file."} />;
  if (blob === "missing") return <Closer item={item} note="Its contents are missing. The browser may have cleared this site's storage." />;
  return (
    <div data-glance className={cx("crate-viewer relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-surface")}>
      {blob ? <ReadOnlyViewer file={file} blob={blob} /> : <ViewerSkeleton label={`Opening ${file.name}…`} />}
    </div>
  );
}
