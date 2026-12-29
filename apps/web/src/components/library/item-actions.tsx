"use client";

import { stopGuest } from "@/lib/account/guest";
import { ListTodo, BellRing, Smile } from "lucide-react";
import { openIconPicker } from "./custom-icon";
import { cx, MenuItem, MenuSeparator, MenuSub } from "@crate/ui";
import {
  ArrowRightLeft,
  Columns2,
  Eye,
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
  WandSparkles,
  XCircle,
  FileText,
  Palette,
  Pin,
  PinOff,
  TableProperties,
  FileArchive, FolderCog, Lock, MoreHorizontal, Tag, Link2, Radio, Archive, ArchiveRestore, LayoutTemplate, NotebookPen } from "lucide-react";
import { Brain, ClipboardCheck, GitCompareArrows, Languages, PenLine, Presentation, ScanLine, Sparkles } from "lucide-react";
import { Fragment, type ReactNode } from "react";
import { SCAN_HREF, scannable, sendToScanner } from "@/lib/tools/scan-inbox";
import { fileHref, folderHref } from "@/lib/places";
import { itemId, type Item } from "@/lib/library/ops";
import { useShell } from "@/components/shell/shell-context";
import { readableByAi } from "@/lib/ai/readable";
import { toolHref, type ToolId } from "@/lib/tools/list";
import type { FileRecord } from "@crate/file-core";
import { useLibrary } from "./library-context";
import { useLibraryUI } from "./library-ui";
import { extractable } from "@/lib/search/extract";
import { nameable } from "@/lib/naming/names";
import { NAMES_HREF, sendToNames } from "@/lib/naming/queue";
import { targetsFor } from "@/lib/convert/convert";
import { canView } from "@/components/viewers/viewer";
import { splitHref } from "./split-view";
import { FOLDER_COLOURS, togglePin } from "@/lib/pins";
import { useT } from "@/lib/i18n";
import { liveKind } from "@/components/live/live-kind";
import { notebookable, useNotebookCopy } from "./notebook-copy";

const readable = (f: FileRecord) => f.formatId !== "canvas" && readableByAi(f);

/** Whether the files share at least one conversion (checked by format, so it's cheap). */
function convertible(files: { formatId: string }[]): boolean {
  const ids = new Set(files.map((f) => f.formatId));
  if (ids.size === 1) return targetsFor(files[0]!.formatId).length > 0;
  const [first, ...rest] = [...ids].map((id) => targetsFor(id).map((t) => t.id));
  return first!.some((t) => rest.every((r) => r.includes(t)));
}

export type ListContext = "library" | "search" | "recent" | "starred" | "trash" | "home" | "archive";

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
  /** Shown as a row of colour dots instead of a plain item (folder colour). */
  swatches?: { value: string | null; pick: (id: string | null) => void };
}

/** The actions available for a selection, in menu order. One list drives menus, toolbars and keys. */
export function useItemActions(context: ListContext) {
  const t = useT();
  const notebookCopy = useNotebookCopy();
  const lib = useLibrary();
  const ui = useLibraryUI();
  const { dispatchTabs, navigate, prefs, setPrefs } = useShell();
  const open = useOpenItem();
  /** The page for a job, with the files it's for. */
  const job = (id: ToolId, files: readonly FileRecord[]) => navigate(`${toolHref(id)}&f=${files.map((f) => encodeURIComponent(f.id)).join(",")}`);

  /** `look` is the list's own quick look, whose arrow keys go through the files around this one. */
  return (items: Item[], look?: (item: Item) => void): Action[] => {
    if (items.length === 0) return [];
    const files = items.filter((i) => i.type === "file").map((i) => i.file);
    const single = items.length === 1 ? items[0]! : null;
    const a: Action[] = [];
    const quickLook = (i: Item): Action => ({
      id: "quickLook",
      label: t("Quick look"),
      icon: <Eye size={14} aria-hidden />,
      run: () => (look ? look(i) : ui.openQuickLook({ items: [i], start: itemId(i), canOpen: context !== "trash" })),
    });
    if (context === "trash") {
      if (single) a.push(quickLook(single));
      a.push({ id: "restore", label: t("Restore"), icon: <RotateCcw size={14} aria-hidden />, run: () => void lib.restore(items) });
      a.push({ id: "deleteForever", label: t("Delete forever…"), icon: <XCircle size={14} aria-hidden />, danger: true, separatorBefore: true, run: () => ui.confirmDeleteForever(items) });
      return a;
    }
    if (single) {
      a.push({
        id: "open",
        label: single.type === "folder" ? "Open folder" : "Open",
        icon: single.type === "folder" ? <FolderOpen size={14} aria-hidden /> : <FileText size={14} aria-hidden />,
        run: () => open(single),
      });
      a.push({ id: "openTab", label: t("Open in new tab"), icon: <ExternalLink size={14} aria-hidden />, run: () => dispatchTabs({ type: "open", href: hrefFor(single) }) });
      a.push(quickLook(single));
      if (context !== "library" && single.type === "file") {
        a.push({ id: "reveal", label: t("Show in folder"), icon: <FolderOpen size={14} aria-hidden />, run: () => navigate(folderHref(single.file.folderId)) });
      }
      const id = single.type === "folder" ? single.folder.id : single.file.id;
      const pinned = prefs.pinned.includes(id);
      a.push({ id: "pin", label: pinned ? "Unpin from sidebar" : "Pin to sidebar", icon: pinned ? <PinOff size={14} aria-hidden /> : <Pin size={14} aria-hidden />, separatorBefore: true, run: () => setPrefs({ pinned: togglePin(prefs.pinned, id) }) });
      if (single.type === "folder") {
        const fid = single.folder.id;
        a.push({
          id: "folderColour",
          label: t("Folder colour"),
          icon: <Palette size={14} aria-hidden />,
          run: () => undefined,
          swatches: {
            value: prefs.folderColours[fid] ?? null,
            pick: (c) => {
              const next = { ...prefs.folderColours };
              if (c) next[fid] = c;
              else delete next[fid];
              setPrefs({ folderColours: next });
            },
          },
        });
      }
      a.push({ id: "icon", label: "Change icon…", icon: <Smile size={14} aria-hidden />, run: () => openIconPicker(id, single.type === "folder" ? single.folder.name : single.file.name) });
      a.push({ id: "rename", label: t("Rename…"), icon: <Pencil size={14} aria-hidden />, separatorBefore: true, run: () => ui.openRename(single) });
    }
    const shown = files.filter((f) => canView(f));
    if (!single && shown.length >= 2) a.push({ id: "sideBySide", label: `Open ${Math.min(shown.length, 4)} side by side`, icon: <Columns2 size={14} aria-hidden />, run: () => void (stopGuest("beside") || navigate(splitHref(shown[0]!.id, shown.slice(1).map((f) => f.id)))) });
    if (context === "library" && files.length >= 1 && files.length === items.length && !single) {
      a.push({ id: "newFolderWith", label: `New folder with these ${files.length}…`, icon: <FolderPlus size={14} aria-hidden />, separatorBefore: true, run: () => ui.openNewFolder(undefined, files.map((f) => f.id)) });
    }
    if (!single && files.length === items.length && files.length <= 200 && files.every((f) => nameable(f.formatId) && extractable(f))) {
      a.push({ id: "names", label: t("Name by what's inside…"), icon: <WandSparkles size={14} aria-hidden />, run: () => (sendToNames(files.map((f) => f.id)), navigate(NAMES_HREF)) });
    }
    a.push({ id: "move", label: t("Move to…"), icon: <FolderInput size={14} aria-hidden />, separatorBefore: !single, run: () => ui.openMove(items) });
    if (files.length && files.length === items.length && files.length <= 50 && convertible(files)) {
      a.push({ id: "convert", label: t("Convert…"), icon: <ArrowRightLeft size={14} aria-hidden />, run: () => ui.openConvert(files) });
    }
    if (files.length && files.length === items.length && files.length <= 50 && files.every(scannable)) {
      a.push({ id: "scan", label: t("Scan to PDF…"), icon: <ScanLine size={14} aria-hidden />, run: () => (sendToScanner(files), navigate(SCAN_HREF)) });
    }
    if (files.length && files.length === items.length && files.length <= 100 && files.every((f) => extractable(f))) {
      a.push({ id: "extract", label: t("Put into Excel…"), icon: <TableProperties size={14} aria-hidden />, run: () => job("bills", files) });
    }
    if (single?.type === "file" && readable(single.file)) {
      a.push({ id: "check", label: t("Check before you send"), icon: <ClipboardCheck size={14} aria-hidden />, run: () => job("check", files) });
      a.push({ id: "translate", label: t("Translate…"), icon: <Languages size={14} aria-hidden />, run: () => job("translate", files) });
      a.push({ id: "slides", label: t("Make slides from it…"), icon: <Presentation size={14} aria-hidden />, run: () => job("slides", files) });
      a.push({ id: "study", label: t("Study from it…"), icon: <Brain size={14} aria-hidden />, run: () => job("study", files) });
      if (["md", "txt", "docx", "cratedoc", "pdf"].includes(single.file.formatId)) a.push({ id: "meeting", label: t("Find the tasks in it…"), icon: <ListTodo size={14} aria-hidden />, run: () => job("meeting", files) });
      if (["pdf", "docx", "png", "jpeg", "heic", "webp"].includes(single.file.formatId)) a.push({ id: "renewals", label: t("Warn me before it ends…"), icon: <BellRing size={14} aria-hidden />, run: () => job("renewals", files) });
      if (single.file.formatId === "pdf") a.push({ id: "fill", label: t("Fill this form…"), icon: <PenLine size={14} aria-hidden />, run: () => job("fill", files) });
    }
    if (files.length === items.length && (files.length === 1 || files.length === 2) && files.every(readable)) {
      // The newer one first.
      a.push({ id: "compare", label: files.length === 2 ? t("What changed between them?") : t("What changed?"), icon: <GitCompareArrows size={14} aria-hidden />, run: () => job("compare", [...files].sort((x, y) => y.modifiedAt - x.modifiedAt)) });
    }
    if (single?.type === "file" && single.file.formatId === "pdf") {
      a.push({ id: "pdfTools", label: t("PDF tools…"), icon: <Layers size={14} aria-hidden />, run: () => ui.openPdfTools(single.file) });
    }
    if (files.length >= 2 && files.length === items.length && files.every((f) => f.formatId === "pdf")) {
      a.push({ id: "mergePdfs", label: `Merge ${files.length} PDFs…`, icon: <Combine size={14} aria-hidden />, run: () => ui.openMerge(files) });
    }
    if (single?.type === "file") {
      a.push({ id: "share", label: t("Share link…"), icon: <Link2 size={14} aria-hidden />, run: () => ui.openShare(single.file) });
      if (liveKind(single.file)) a.push({ id: "live", label: t("Collaborate live…"), icon: <Radio size={14} aria-hidden />, run: () => ui.openLive(single.file) });
      a.push({ id: "duplicate", label: t("Duplicate"), icon: <Copy size={14} aria-hidden />, run: () => void lib.duplicate(single.file) });
      if (notebookable(single.file)) a.push({ id: "notebook", label: t("Make a notebook copy"), icon: <NotebookPen size={14} aria-hidden />, run: () => void notebookCopy(single.file) });
      a.push({
        id: "template",
        label: single.file.template ? t("Remove from templates") : t("Save as template"),
        icon: <LayoutTemplate size={14} aria-hidden />,
        run: () => void lib.setTemplate(single.file, !single.file.template),
      });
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
    if (files.length && files.length === items.length) a.push({ id: "tags", label: t("Tags…"), icon: <Tag size={14} aria-hidden />, run: () => ui.openTags(files) });
    if (!single || single.type === "folder" || single.file.formatId !== "zip") a.push({ id: "zip", label: t("Make a ZIP"), icon: <FileArchive size={14} aria-hidden />, run: () => void lib.zipItems(items) });
    if (files.length && files.length === items.length && files.every((f) => f.formatId !== "cratelock")) a.push({ id: "lock", label: t("Lock with a password…"), icon: <Lock size={14} aria-hidden />, run: () => ui.openLock(files) });
    if (single?.type === "file") {
      a.push({ id: "download", label: t("Download"), icon: <Download size={14} aria-hidden />, run: () => void lib.download(single.file) });
    }
    const allArchived = items.every((i) => (i.type === "file" ? i.file.archivedAt : i.folder.archivedAt) != null);
    a.push(
      allArchived
        ? { id: "unarchive", label: t("Restore from Archived"), icon: <ArchiveRestore size={14} aria-hidden />, separatorBefore: true, run: () => void lib.unarchive(items) }
        : { id: "archive", label: t("Archive"), icon: <Archive size={14} aria-hidden />, separatorBefore: true, run: () => void lib.archive(items) },
    );
    a.push({ id: "trash", label: t("Move to Trash"), icon: <Trash2 size={14} aria-hidden />, danger: true, run: () => void lib.trash(items) });
    return a;
  };
}

/** What people use most, in this order. Everything else waits in the groups below. */
const TOP = ["open", "quickLook", "sideBySide", "rename", "share", "star", "move", "restore"];
const GROUPS: { id: string; label: string; icon: ReactNode; ids: string[] }[] = [
  { id: "organise", label: "Organise", icon: <FolderCog size={14} aria-hidden />, ids: ["newFolderWith", "names", "tags", "pin", "icon", "folderColour", "template", "archive", "unarchive"] },
  { id: "jobs", label: "Work on it", icon: <Sparkles size={14} aria-hidden />, ids: ["check", "extract", "compare", "fill", "translate", "slides", "study", "meeting", "renewals"] },
  { id: "convert", label: "Convert and combine", icon: <ArrowRightLeft size={14} aria-hidden />, ids: ["convert", "scan", "pdfTools", "mergePdfs", "notebook", "zip"] },
  { id: "more", label: "More", icon: <MoreHorizontal size={14} aria-hidden />, ids: ["openTab", "reveal", "live", "duplicate", "download", "lock"] },
];
const LAST = ["trash", "deleteForever"];

/** A selection's actions as menu lines: the usual ones, then groups that open beside them. `flat` lists them all. */
export function ActionMenuItems({ actions, flat = false }: { actions: Action[]; flat?: boolean }) {
  const t = useT();
  if (flat) return <Lines actions={actions} separators />;
  const pick = (ids: string[]) => ids.flatMap((id) => actions.find((a) => a.id === id) ?? []);
  const top = pick(TOP);
  const last = pick(LAST);
  const known = new Set([...TOP, ...LAST, ...GROUPS.flatMap((g) => g.ids)]);
  const others = actions.filter((a) => !known.has(a.id));
  const groups = GROUPS.map((g) => ({ ...g, actions: [...pick(g.ids), ...(g.id === "more" ? others : [])] })).filter((g) => g.actions.length);
  return (
    <>
      <Lines actions={top} />
      {groups.length ? <MenuSeparator /> : null}
      {groups.map((g) =>
        // One thing isn't worth a second menu.
        g.actions.length === 1 ? (
          <Lines key={g.id} actions={g.actions} />
        ) : (
          <MenuSub key={g.id} label={t(g.label)} icon={g.icon}>
            <Lines actions={g.actions} />
          </MenuSub>
        ),
      )}
      {last.length ? <MenuSeparator /> : null}
      <Lines actions={last} />
    </>
  );
}

function Lines({ actions, separators = false }: { actions: Action[]; separators?: boolean }) {
  return (
    <>
      {actions.map((a, i) => (
        <Fragment key={a.id}>
          {separators && a.separatorBefore && i > 0 ? <MenuSeparator /> : null}
          {a.swatches ? (
            <div role="group" aria-label={a.label} className="flex items-center gap-1 px-2 py-1.5">
              <span className="mr-1 text-ink-3">{a.icon}</span>
              {FOLDER_COLOURS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  aria-label={`${c.name} folder`}
                  aria-pressed={a.swatches!.value === c.id}
                  onClick={() => a.swatches!.pick(c.id)}
                  className={cx("size-4 rounded-full outline-none transition-transform focus-visible:shadow-focus", a.swatches!.value === c.id && "ring-2 ring-ink ring-offset-1 ring-offset-raised")}
                  style={{ background: c.hex }}
                />
              ))}
              <button type="button" onClick={() => a.swatches!.pick(null)} className="ml-1 rounded-xs px-1 text-xs text-ink-3 hover:text-ink focus-visible:shadow-focus focus-visible:outline-none">
                None
              </button>
            </div>
          ) : (
            <MenuItem onSelect={a.run} icon={a.icon} {...(a.danger ? { danger: true } : {})}>
              {a.label}
            </MenuItem>
          )}
        </Fragment>
      ))}
    </>
  );
}
