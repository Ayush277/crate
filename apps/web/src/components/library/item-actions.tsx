"use client";

import { MenuItem, MenuSeparator } from "@crate/ui";
import {
  ArrowRightLeft,
  Combine,
  Copy,
  Download,
  ExternalLink,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Layers,
  Pencil,
  RotateCcw,
  Star,
  StarOff,
  Trash2,
  XCircle,
  FileText,
} from "lucide-react";
import { Fragment, type ReactNode } from "react";
import { fileHref, folderHref } from "@/lib/places";
import type { Item } from "@/lib/library/ops";
import { useShell } from "@/components/shell/shell-context";
import { useLibrary } from "./library-context";
import { useLibraryUI } from "./library-ui";
import { targetsFor } from "@/lib/convert/convert";

/** Whether the files share at least one conversion (checked by format, so it's cheap). */
function convertible(files: { formatId: string }[]): boolean {
  const ids = new Set(files.map((f) => f.formatId));
  if (ids.size === 1) return targetsFor(files[0]!.formatId).length > 0;
  const [first, ...rest] = [...ids].map((id) => targetsFor(id).map((t) => t.id));
  return first!.some((t) => rest.every((r) => r.includes(t)));
}

export type ListContext = "library" | "search" | "recent" | "starred" | "trash" | "home";

export const hrefFor = (i: Item) => (i.type === "file" ? fileHref(i.file.id) : folderHref(i.folder.id));

/** Opening an item: files open their page (which records the open), folders open in the library. */
export function useOpenItem() {
  const { navigate } = useShell();
  return (i: Item) => navigate(hrefFor(i));
}

export interface Action {
  id: string;
  label: string;
  icon: ReactNode;
  run: () => void;
  danger?: boolean;
  separatorBefore?: boolean;
}

/** The actions available for a selection, in menu order. One list drives menus, toolbars and keys. */
export function useItemActions(context: ListContext) {
  const lib = useLibrary();
  const ui = useLibraryUI();
  const { dispatchTabs, navigate } = useShell();
  const open = useOpenItem();

  return (items: Item[]): Action[] => {
    if (items.length === 0) return [];
    const files = items.filter((i) => i.type === "file").map((i) => i.file);
    const single = items.length === 1 ? items[0]! : null;
    const a: Action[] = [];
    if (context === "trash") {
      a.push({ id: "restore", label: "Restore", icon: <RotateCcw size={14} aria-hidden />, run: () => void lib.restore(items) });
      a.push({ id: "deleteForever", label: "Delete forever…", icon: <XCircle size={14} aria-hidden />, danger: true, separatorBefore: true, run: () => ui.confirmDeleteForever(items) });
      return a;
    }
    if (single) {
      a.push({
        id: "open",
        label: single.type === "folder" ? "Open folder" : "Open",
        icon: single.type === "folder" ? <FolderOpen size={14} aria-hidden /> : <FileText size={14} aria-hidden />,
        run: () => open(single),
      });
      a.push({ id: "openTab", label: "Open in new tab", icon: <ExternalLink size={14} aria-hidden />, run: () => dispatchTabs({ type: "open", href: hrefFor(single) }) });
      if (context !== "library" && single.type === "file") {
        a.push({ id: "reveal", label: "Show in folder", icon: <FolderOpen size={14} aria-hidden />, run: () => navigate(folderHref(single.file.folderId)) });
      }
      a.push({ id: "rename", label: "Rename…", icon: <Pencil size={14} aria-hidden />, separatorBefore: true, run: () => ui.openRename(single) });
    }
    if (context === "library" && files.length >= 1 && files.length === items.length && !single) {
      a.push({ id: "newFolderWith", label: `New folder with these ${files.length}…`, icon: <FolderPlus size={14} aria-hidden />, separatorBefore: true, run: () => ui.openNewFolder(undefined, files.map((f) => f.id)) });
    }
    a.push({ id: "move", label: "Move to…", icon: <FolderInput size={14} aria-hidden />, separatorBefore: !single, run: () => ui.openMove(items) });
    if (files.length && files.length === items.length && files.length <= 50 && convertible(files)) {
      a.push({ id: "convert", label: "Convert…", icon: <ArrowRightLeft size={14} aria-hidden />, run: () => ui.openConvert(files) });
    }
    if (single?.type === "file" && single.file.formatId === "pdf") {
      a.push({ id: "pdfTools", label: "PDF tools…", icon: <Layers size={14} aria-hidden />, run: () => ui.openPdfTools(single.file) });
    }
    if (files.length >= 2 && files.length === items.length && files.every((f) => f.formatId === "pdf")) {
      a.push({ id: "mergePdfs", label: `Merge ${files.length} PDFs…`, icon: <Combine size={14} aria-hidden />, run: () => ui.openMerge(files) });
    }
    if (single?.type === "file") {
      a.push({ id: "duplicate", label: "Duplicate", icon: <Copy size={14} aria-hidden />, run: () => void lib.duplicate(single.file) });
    }
    if (files.length) {
      const allStarred = files.every((f) => f.starred);
      a.push({
        id: "star",
        label: allStarred ? "Remove star" : "Star",
        icon: allStarred ? <StarOff size={14} aria-hidden /> : <Star size={14} aria-hidden />,
        run: () => void lib.setStarred(files, !allStarred),
      });
    }
    if (single?.type === "file") {
      a.push({ id: "download", label: "Download", icon: <Download size={14} aria-hidden />, run: () => void lib.download(single.file) });
    }
    a.push({ id: "trash", label: "Move to Trash", icon: <Trash2 size={14} aria-hidden />, danger: true, separatorBefore: true, run: () => void lib.trash(items) });
    return a;
  };
}

export function ActionMenuItems({ actions }: { actions: Action[] }) {
  return (
    <>
      {actions.map((a, i) => (
        <Fragment key={a.id}>
          {a.separatorBefore && i > 0 ? <MenuSeparator /> : null}
          <MenuItem onSelect={a.run} icon={a.icon} {...(a.danger ? { danger: true } : {})}>
            {a.label}
          </MenuItem>
        </Fragment>
      ))}
    </>
  );
}
