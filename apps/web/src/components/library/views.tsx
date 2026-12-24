"use client";

import { formatBytes } from "@crate/file-core";
import { Button, EmptyState } from "@crate/ui";
import { Archive, Clock, FolderX, Star, Trash2 } from "lucide-react";
import { useCallback, useMemo } from "react";
import { archiveItems, children as childItems, fileActive, fileLive, folderMap, folderPath, recentFiles, search, starredFiles, trashItems, type Item } from "@/lib/library/ops";
import { folderHref, hrefParam } from "@/lib/places";
import { LinkButton } from "@/components/link-button";
import { useShell } from "@/components/shell/shell-context";
import { AddButtons, Browser, DropZone } from "./browser";
import { useLibrary } from "./library-context";
import { useLibraryUI } from "./library-ui";
import { useTextIndex } from "@/components/search/text-index";
import { placeWords, useOnDesktop } from "@/lib/desktop/native";
import { useT } from "@/lib/i18n";

const asFiles = (files: ReturnType<typeof recentFiles>): Item[] => files.map((file) => ({ type: "file", file }));

export function LibraryView() {
  const t = useT();
  const where = placeWords(useOnDesktop());
  const { snapshot, status } = useLibrary();
  const { currentFolder } = useLibraryUI();
  const { href } = useShell();
  const requested = hrefParam(href, "folder");
  const fm = useMemo(() => folderMap(snapshot.folders), [snapshot.folders]);
  const items = useMemo(() => childItems(snapshot, currentFolder), [snapshot, currentFolder]);
  const index = useTextIndex();
  // Name matches first, then files with the words inside them.
  const searchFn = useCallback(
    (q: string) => {
      const named = search(snapshot, q);
      const seen = new Set(named.map((i) => (i.type === "file" ? i.file.id : i.folder.id)));
      const byId = new Map(snapshot.files.map((f) => [f.id, f]));
      const found = index.search(q, 200).filter((h) => {
        const f = byId.get(h.fileId);
        return !!f && fileActive(fm, f);
      });
      const inside = found.filter((h) => !seen.has(h.fileId)).map((h): Item => ({ type: "file", file: byId.get(h.fileId)! }));
      return { items: [...named, ...inside], hits: new Map(found.map((h) => [h.fileId, h])) };
    },
    [snapshot, index, fm],
  );

  if (requested && !currentFolder && status.state === "ready") {
    return (
      <div className="mx-auto max-w-[1080px] px-4 py-8 md:px-8">
        <EmptyState
          icon={<FolderX size={18} aria-hidden />}
          title={t("This folder isn't available")}
          actions={
            <LinkButton href="/app/library/">Go to Library</LinkButton>
          }
        >
          It may have been moved to Trash or deleted.
        </EmptyState>
      </div>
    );
  }

  const path = folderPath(fm, currentFolder);
  const crumbs = currentFolder ? [{ label: t("Library"), href: "/app/library/" }, ...path.slice(0, -1).map((f) => ({ label: f.name, href: folderHref(f.id) }))] : [];
  const title = path.at(-1)?.name ?? "Library";
  const live = snapshot.files.filter((f) => fileActive(fm, f));
  const archived = snapshot.files.filter((f) => fileLive(fm, f) && !fileActive(fm, f)).length;

  return (
    <Browser
      key={currentFolder ?? "root"}
      title={title}
      crumbs={crumbs}
      description={
        currentFolder
          ? undefined
          : live.length || archived
            ? `${live.length} ${live.length === 1 ? "file" : "files"} · ${formatBytes(live.reduce((n, f) => n + f.size, 0))}, stored in ${where.place}.${archived ? ` ${archived} more in Archived.` : ""}`
            : undefined
      }
      items={items}
      context="library"
      sortable
      searchable
      searchFn={searchFn}
      headerActions={<AddButtons folderId={currentFolder} />}
      empty={currentFolder ? <DropZone folderId={currentFolder} title={t("This folder is empty")} /> : <DropZone folderId={null} title={t("Add your first files")} />}
    />
  );
}

export function RecentView() {
  const t = useT();
  const { snapshot } = useLibrary();
  const items = useMemo(() => asFiles(recentFiles(snapshot)), [snapshot]);
  return (
    <Browser
      title={t("Recent")}
      description="Files you've opened, newest first."
      items={items}
      context="recent"
      empty={
        <EmptyState icon={<Clock size={18} aria-hidden />} title={t("Nothing opened yet")} actions={<LinkButton href="/app/library/">{t("Go to Library")}</LinkButton>}>
          Files you open will appear here.
        </EmptyState>
      }
    />
  );
}

export function StarredView() {
  const t = useT();
  const { snapshot } = useLibrary();
  const items = useMemo(() => asFiles(starredFiles(snapshot)), [snapshot]);
  return (
    <Browser
      title={t("Starred")}
      description="Files you've starred, from any folder."
      items={items}
      context="starred"
      empty={
        <EmptyState icon={<Star size={18} aria-hidden />} title={t("No starred files")} actions={<LinkButton href="/app/library/">{t("Go to Library")}</LinkButton>}>
          Star a file from its actions menu or details panel to keep it here.
        </EmptyState>
      }
    />
  );
}

export function ArchiveView() {
  const t = useT();
  const { snapshot } = useLibrary();
  const items = useMemo(() => archiveItems(snapshot), [snapshot]);
  return (
    <Browser
      title={t("Archived")}
      description="Archived files and folders are kept as they are, but left out of Home, Library, Recent, Starred and search. Restore them any time."
      items={items}
      context="archive"
      empty={
        <EmptyState icon={<Archive size={18} aria-hidden />} title={t("Nothing archived")} actions={<LinkButton href="/app/library/">{t("Go to Library")}</LinkButton>}>
          Archive old files from their actions menu to tidy your Library without deleting anything.
        </EmptyState>
      }
    />
  );
}

export function TrashView() {
  const t = useT();
  const { snapshot } = useLibrary();
  const ui = useLibraryUI();
  const items = useMemo(() => trashItems(snapshot), [snapshot]);
  return (
    <Browser
      title={t("Trash")}
      description="Each item shows the day it was deleted. Nothing is removed on its own: items stay, and can be restored, until you delete them forever or empty the Trash."
      items={items}
      context="trash"
      headerActions={
        items.length ? (
          <Button size="sm" variant="ghost" className="text-danger hover:text-danger" icon={<Trash2 size={14} aria-hidden />} onClick={ui.confirmEmptyTrash}>
            Empty Trash
          </Button>
        ) : null
      }
      empty={
        <EmptyState icon={<Trash2 size={18} aria-hidden />} title={t("Trash is empty")} actions={<LinkButton href="/app/library/">{t("Go to Library")}</LinkButton>}>
          Files and folders you delete go here first, so you can restore them.
        </EmptyState>
      }
    />
  );
}
