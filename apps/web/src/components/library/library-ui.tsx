"use client";

import { useAccount } from "@/components/account/account-context";
import { formatBytes, MAX_FILES_PER_IMPORT, splitName, validateName, type FileRecord } from "@crate/file-core";
import { Button, cx, Dialog, IconButton, inputClass, TextField, useToast, NameText } from "@crate/ui";
import { useRouter } from "next/navigation";
import { CheckCircle2, CircleAlert, CircleMinus, Folder as FolderIcon, Library, Upload, X } from "lucide-react";
import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useEffectEvent, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { descendantFolderIds, folderHidden, folderMap, folderPath, itemId, itemName, takenNames, type Item } from "@/lib/library/ops";
import { fileHref, hrefParam, markFresh, normalizePath } from "@/lib/places";
import { useShell } from "@/components/shell/shell-context";
import { AddDialog } from "./add-dialog";
import { dropPlaceAt, HeldStack, lightUp } from "./use-item-drag";
import { useLibrary } from "./library-context";
import { listenDesktop, onDesktop, pickFiles as pickNative, placeWords, readSelection, useOnDesktop, type NativeSelection } from "@/lib/desktop/native";
import { useHandheld } from "@/lib/handheld";
import { boardAt } from "@/lib/canvas/open-board";
import { describeError, type ImportOutcome } from "@/lib/library/import";
import { useTextIndex } from "@/components/search/text-index";
import { nameable, suggestName, type NameIdea } from "@/lib/naming/names";

// The PDF tools bring pdf-lib and PDF.js, so they load only when opened.
const PdfToolsDialog = lazy(() => import("@/components/pdf-tools/pdf-tools-dialog"));
import type { PdfToolMode } from "@/components/pdf-tools/pdf-tools-dialog";
const MergeDialog = lazy(() => import("@/components/pdf-tools/merge-dialog"));
const ConvertDialog = lazy(() => import("@/components/convert/convert-dialog"));
const ExtractDialog = lazy(() => import("@/components/ask/extract-dialog"));
const ShareDialog = lazy(() => import("@/components/share/share-dialog"));
const LockDialog = lazy(() => import("./lock-dialog"));
const TagsDialog = lazy(() => import("./tags-dialog"));
const QuickLook = lazy(() => import("./quick-look"));
import type { QuickLookRequest } from "./quick-look";
const LiveDialog = lazy(() => import("@/components/live/live-dialog"));

type DialogState =
  | { kind: "add"; folderId: string | null }
  | { kind: "rename"; item: Item }
  | { kind: "move"; items: Item[] }
  | { kind: "newFolder"; parentId: string | null; then?: (id: string) => void; files?: string[] }
  | { kind: "newFile"; fileKind: NewFileKind; folderId: string | null }
  | { kind: "pdfTools"; file: FileRecord; mode?: PdfToolMode }
  | { kind: "mergePdfs"; files: FileRecord[] }
  | { kind: "convert"; files: FileRecord[] }
  | { kind: "extract"; files: FileRecord[] }
  | { kind: "share"; file: FileRecord }
  | { kind: "live"; file: FileRecord }
  | { kind: "tags"; files: FileRecord[] }
  | { kind: "lock"; files: FileRecord[]; folderId: string | null }
  | { kind: "deleteForever"; items: Item[] }
  | { kind: "emptyTrash" }
  | { kind: "quickLook"; look: QuickLookRequest }
  | null;

interface LibraryUIValue {
  /** The folder new files and folders go into for the current page (null = Library root). */
  currentFolder: string | null;
  /** The Add files sheet: what Crate opens, where files are kept, and ways to bring them in. */
  openAdd: (folderId?: string | null) => void;
  pickFiles: (folderId?: string | null) => void;
  openRename: (item: Item) => void;
  openMove: (items: Item[]) => void;
  /** New folder; `files` are ticked to move into it. */
  openNewFolder: (parentId?: string | null, files?: string[]) => void;
  /** Creates an empty Crate document or spreadsheet in the folder and opens it. */
  /** Asks for a name and a folder, then creates and opens the file. */
  createNew: (kind: NewFileKind, folderId?: string | null) => void;
  /** Rearrange, extract or split a PDF's pages into new files. */
  openPdfTools: (file: FileRecord, mode?: PdfToolMode) => void;
  /** Convert files into new files of another format. */
  openConvert: (files: FileRecord[]) => void;
  /** Join whole PDFs into one new file. */
  openMerge: (files: FileRecord[]) => void;
  /** Read the same fields out of several files into one new spreadsheet. */
  openExtract: (files: FileRecord[]) => void;
  /** Pack a file into a read-only link. */
  openShare: (file: FileRecord) => void;
  openLive: (file: FileRecord) => void;
  openTags: (files: FileRecord[]) => void;
  /** Makes a locked folder, with copies of these files in it if there are any. */
  openLock: (files?: FileRecord[], folderId?: string | null) => void;
  /** A large, read-only look at a file without opening it. */
  openQuickLook: (look: QuickLookRequest) => void;
  confirmDeleteForever: (items: Item[]) => void;
  confirmEmptyTrash: () => void;
}

const added = (done: readonly ImportOutcome[]) => done.flatMap((r) => (r.status === "added" ? [r.record] : []));

const Ctx = createContext<LibraryUIValue | null>(null);

export function useLibraryUI(): LibraryUIValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useLibraryUI must be used inside <LibraryUIProvider>");
  return v;
}

function isTyping(el: Element | null): boolean {
  if (!el) return false;
  return el.tagName === "INPUT" || el.tagName === "TEXTAREA" || (el as HTMLElement).isContentEditable;
}

export function LibraryUIProvider({ children }: { children: ReactNode }) {
  const where = placeWords(useOnDesktop());
  const lib = useLibrary();
  const { href, overlay, prefs } = useShell();
  const router = useRouter();
  const { requireAccount } = useAccount();
  const [dialog, setDialogState] = useState<DialogState>(null);
  // Dialogs opened from the keyboard have no trigger button; return focus to where the user was.
  const returnFocus = useRef<HTMLElement | null>(null);
  const setDialog = useCallback((d: DialogState) => {
    if (d) {
      const el = document.activeElement;
      returnFocus.current = el instanceof HTMLElement && el !== document.body ? el : null;
    }
    setDialogState(d);
    if (!d) {
      const el = returnFocus.current;
      returnFocus.current = null;
      window.setTimeout(() => {
        if (el?.isConnected && (document.activeElement === document.body || document.activeElement === null)) el.focus();
      }, 0);
    }
  }, []);
  const inputRef = useRef<HTMLInputElement>(null);
  const pickTarget = useRef<string | null>(null);

  const currentFolder = useMemo(() => {
    if (normalizePath(href) !== "/app/library/") return null;
    const id = hrefParam(href, "folder");
    const fm = folderMap(lib.snapshot.folders);
    return id && fm.has(id) && !folderHidden(fm, id) ? id : null;
  }, [href, lib.snapshot.folders]);

  const notice = useToast();
  /** Mac app: imports files chosen in the Open dialog or dropped from Finder. */
  const importNative = useCallback(
    async (sel: Promise<NativeSelection> | NativeSelection, folderId: string | null) => {
      try {
        const chosen = await sel;
        if (chosen.skipped.length) {
          const n = chosen.skipped.length;
          notice.show({ message: `${n} ${n === 1 ? "item wasn't" : "items weren't"} added: folders and links can't be imported yet (${chosen.skipped.slice(0, 3).join(", ")}${n > 3 ? "…" : ""}).` });
        }
        if (chosen.files.length) return await lib.importFiles(await readSelection(chosen), folderId);
      } catch (e) {
        notice.show({ message: describeError(e), tone: "danger" });
      }
      return [];
    },
    [lib, notice],
  );

  /** Adds files. Someone's very first file also opens, so they see it rather than a list with one row. */
  const addFiles = useCallback(
    async (files: File[], folderId: string | null) => {
      const first = files.length === 1 && lib.status.state === "ready" && lib.snapshot.files.length === 0;
      const [r] = await lib.importFiles(files, folderId);
      if (first && r?.status === "added") router.push(fileHref(r.record.id));
    },
    [lib, router],
  );

  const pickFiles = useCallback(
    (folderId?: string | null) => {
      const target = folderId === undefined ? currentFolder : folderId;
      if (onDesktop()) {
        void importNative(pickNative(), target);
        return;
      }
      pickTarget.current = target;
      inputRef.current?.click();
    },
    [currentFolder, importNative],
  );

  const openAdd = useCallback(
    (folderId?: string | null) => {
      if (prefs.addDirect) pickFiles(folderId);
      else setDialog({ kind: "add", folderId: folderId === undefined ? currentFolder : folderId });
    },
    [prefs.addDirect, pickFiles, currentFolder, setDialog],
  );
  /** Dropping files answers the Add files sheet, so it closes and the files go where it said. */
  const dropTarget = useCallback(() => {
    if (dialog?.kind !== "add") return currentFolder;
    setDialog(null);
    return dialog.folderId;
  }, [dialog, currentFolder, setDialog]);

  // Drop files anywhere in the workspace.
  const [dragging, setDragging] = useState(false);
  /** The folder being pointed at with files from outside; undefined when it is none in particular. */
  const [onto, setOnto] = useState<string | null | undefined>(undefined);
  const depth = useRef(0);
  useEffect(() => {
    const hasFiles = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes("Files");
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth.current++;
      setDragging(true);
    };
    const over = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
      const over = dropPlaceAt(e.target);
      lightUp(over?.kind === "folder" ? over.el : null);
      setOnto(over?.kind === "folder" ? over.folderId : undefined);
    };
    const leave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (depth.current === 0) {
        setDragging(false);
        lightUp(null);
      }
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth.current = 0;
      setDragging(false);
      lightUp(null);
      const over = dropPlaceAt(e.target);
      const target = dropTarget();
      const files = [...(e.dataTransfer?.files ?? [])].filter((f) => f.size > 0 || f.type !== "");
      const board = over ? undefined : boardAt(e.target);
      if (board) {
        void lib.importFiles(files, target).then((done) => board.take(added(done)));
        return;
      }
      void addFiles(files.length ? files : [...(e.dataTransfer?.files ?? [])], over?.kind === "folder" ? over.folderId : target);
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
    };
  }, [addFiles, dropTarget, lib]);

  // Mac app: Finder drops arrive as native events with the dropped files already granted.
  useEffect(
    () =>
      listenDesktop({
        drag: (over) => setDragging(over),
        drop: (sel) => {
          setDragging(false);
          const board = boardAt(null);
          void importNative(sel, dropTarget()).then((done) => board?.take(added(done)));
        },
      }),
    [importNative, dropTarget],
  );

  // Paste files (e.g. a screenshot or files copied in Finder) when not typing.
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      if (overlay || isTyping(document.activeElement)) return;
      const files = [...(e.clipboardData?.files ?? [])];
      if (!files.length) return;
      e.preventDefault();
      void lib.importFiles(files, currentFolder);
    };
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, [lib, currentFolder, overlay]);

  const createNew = useCallback(
    (kind: NewFileKind, folderId?: string | null) => void (requireAccount("create") && setDialog({ kind: "newFile", fileKind: kind, folderId: folderId === undefined ? currentFolder : folderId })),
    [currentFolder, setDialog, requireAccount],
  );


  const value = useMemo<LibraryUIValue>(
    () => ({
      currentFolder,
      openAdd,
      pickFiles,
      createNew,
      openPdfTools: (file: FileRecord, mode?: PdfToolMode) => requireAccount("pdf") && setDialog({ kind: "pdfTools", file, mode }),
      openMerge: (files: FileRecord[]) => requireAccount("merge") && setDialog({ kind: "mergePdfs", files }),
      openConvert: (files: FileRecord[]) => requireAccount("convert") && setDialog({ kind: "convert", files }),
      openExtract: (files: FileRecord[]) => requireAccount("extract") && setDialog({ kind: "extract", files }),
      openShare: (file: FileRecord) => requireAccount("share") && setDialog({ kind: "share", file }),
      openLive: (file: FileRecord) => requireAccount("live") && setDialog({ kind: "live", file }),
      openTags: (files) => setDialog({ kind: "tags", files }),
      openLock: (files = [], folderId) => void (requireAccount("lock") && setDialog({ kind: "lock", files, folderId: folderId !== undefined ? folderId : files.length ? files[0]!.folderId : currentFolder })),
      openRename: (item) => setDialog({ kind: "rename", item }),
      openMove: (items) => setDialog({ kind: "move", items }),
      openNewFolder: (parentId, files) => void (requireAccount("folders") && setDialog({ kind: "newFolder", parentId: parentId === undefined ? currentFolder : parentId, ...(files ? { files } : {}) })),
      openQuickLook: (look) => setDialog({ kind: "quickLook", look }),
      confirmDeleteForever: (items) => setDialog({ kind: "deleteForever", items }),
      confirmEmptyTrash: () => setDialog({ kind: "emptyTrash" }),
    }),
    [currentFolder, openAdd, pickFiles, setDialog, createNew, requireAccount],
  );

  const close = () => setDialog(null);
  const target = onto === undefined ? currentFolder : onto;
  const targetName = target ? (lib.snapshot.folders.find((f) => f.id === target)?.name ?? "Files") : "Files";

  return (
    <Ctx.Provider value={value}>
      {children}
      <input
        ref={inputRef}
        type="file"
        multiple
        hidden
        data-testid="file-input"
        onChange={(e) => {
          const files = [...(e.currentTarget.files ?? [])];
          e.currentTarget.value = "";
          void addFiles(files, pickTarget.current);
        }}
      />
      {/* The page stays in view, so you can drop straight onto a folder. */}
      {dragging ? (
        <div className="pointer-events-none fixed inset-2 z-[var(--z-overlay)] flex items-end justify-center rounded-xl border-2 border-dashed border-accent pb-8">
          <div className="crate-float flex items-center gap-3 rounded-lg py-3 pl-3 pr-5 shadow-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-md bg-accent text-accent-ink">
              <Upload size={20} aria-hidden />
            </span>
            <div>
              <p className="text-md font-semibold text-ink">Drop to add to {targetName}</p>
              <p className="text-sm text-ink-2">Files stay in {where.place}. Nothing is uploaded.</p>
            </div>
          </div>
        </div>
      ) : null}
      <HeldStack />
      <ImportTray />
      {dialog?.kind === "add" ? (
        <AddDialog
          folderId={dialog.folderId}
          folderName={lib.snapshot.folders.find((f) => f.id === dialog.folderId)?.name ?? "Files"}
          onPick={() => {
            const { folderId } = dialog;
            close();
            pickFiles(folderId);
          }}
          onClose={close}
        />
      ) : null}
      {dialog?.kind === "rename" ? <RenameDialog item={dialog.item} onClose={close} /> : null}
      {dialog?.kind === "move" ? <MoveDialog items={dialog.items} onClose={close} /> : null}
      {dialog?.kind === "newFolder" ? <NewFolderDialog parentId={dialog.parentId} preselected={dialog.files ?? []} onClose={close} /> : null}
      {dialog?.kind === "newFile" ? <NewFileDialog kind={dialog.fileKind} folderId={dialog.folderId} onClose={close} /> : null}
      {dialog?.kind === "pdfTools" || dialog?.kind === "mergePdfs" || dialog?.kind === "convert" || dialog?.kind === "extract" || dialog?.kind === "share" || dialog?.kind === "live" ? (
        <Suspense fallback={null}>
          {dialog.kind === "pdfTools" ? <PdfToolsDialog file={dialog.file} mode={dialog.mode} onClose={close} /> : dialog.kind === "mergePdfs" ? <MergeDialog files={dialog.files} onClose={close} /> : dialog.kind === "extract" ? <ExtractDialog files={dialog.files} onClose={close} /> : dialog.kind === "share" ? <ShareDialog file={dialog.file} onClose={close} /> : dialog.kind === "live" ? <LiveDialog file={dialog.file} onClose={close} /> : <ConvertDialog files={dialog.files} onClose={close} />}
        </Suspense>
      ) : null}
      {dialog?.kind === "quickLook" ? (
        <Suspense fallback={null}>
          <QuickLook {...dialog.look} onClose={close} />
        </Suspense>
      ) : null}
      {dialog?.kind === "tags" || dialog?.kind === "lock" ? (
        <Suspense fallback={null}>{dialog.kind === "tags" ? <TagsDialog files={dialog.files} onClose={close} /> : <LockDialog files={dialog.files} folderId={dialog.folderId} onClose={close} />}</Suspense>
      ) : null}
      {dialog?.kind === "deleteForever" ? (
        <ConfirmDialog
          title={dialog.items.length === 1 ? `Delete “${itemName(dialog.items[0]!)}” forever?` : `Delete ${dialog.items.length} items forever?`}
          body={`This removes ${dialog.items.length === 1 ? "it" : "them"} from ${where.storage}${dialog.items.some((i) => i.type === "folder") ? ", including everything inside the folders" : ""}. It can't be undone.`}
          confirm="Delete forever"
          onConfirm={() => lib.deleteForever(dialog.items)}
          onClose={close}
        />
      ) : null}
      {dialog?.kind === "emptyTrash" ? (
        <ConfirmDialog
          title="Empty Trash?"
          body={`Everything in Trash is removed from ${where.storage}. It can't be undone.`}
          confirm="Empty Trash"
          onConfirm={() => lib.emptyTrash()}
          onClose={close}
        />
      ) : null}
    </Ctx.Provider>
  );
}

function RenameDialog({ item, onClose: close }: { item: Item; onClose: () => void }) {
  const { rename } = useLibrary();
  // Back to the item's row, which may have re-rendered or moved: browsers differ in restoring focus to it.
  const onClose = () => {
    close();
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-item-id="${CSS.escape(itemId(item))}"]`)?.focus());
  };
  const [name, setName] = useState(itemName(item));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const file = item.type === "file" && nameable(item.file.formatId) ? item.file : null;
  const index = useTextIndex();
  const [idea, setIdea] = useState<NameIdea | null | "looking">(file ? "looking" : null);
  const look = useEffectEvent(async () => (file ? index.ensure(file) : null));
  useEffect(() => {
    let gone = false;
    look().then(
      (e) => !gone && setIdea(file && e && !e.error ? suggestName(file, e.pages, e.ocrPages) : null),
      () => !gone && setIdea(null),
    );
    return () => {
      gone = true;
    };
  }, [file]);
  const suggested = file && idea && idea !== "looking" ? (splitName(file.name).ext ? `${idea.base}.${splitName(file.name).ext}` : idea.base) : null;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const err = await rename(item, name);
    setBusy(false);
    if (err) setError(err);
    else onClose();
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={item.type === "folder" ? "Rename folder" : "Rename file"}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="rename-form" disabled={busy}>
            Rename
          </Button>
        </>
      }
    >
      <form id="rename-form" onSubmit={submit}>
        <TextField
          label="Name"
          value={name}
          error={error}
          autoFocus
          onFocus={(e) => {
            // Select the name without its extension, like Finder.
            const dot = item.type === "file" ? e.currentTarget.value.lastIndexOf(".") : -1;
            e.currentTarget.setSelectionRange(0, dot > 0 ? dot : e.currentTarget.value.length);
          }}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
        />
        {file ? (
          <p className="mt-2 flex min-h-7 flex-wrap items-center gap-x-2 text-xs text-ink-2" aria-live="polite">
            {idea === "looking" ? "Reading what's inside…" : suggested ? "From what's inside:" : "Nothing inside suggests a better name."}
            {suggested ? (
              <button
                type="button"
                className="max-w-full truncate rounded-xs font-medium text-accent outline-none hover:underline focus-visible:shadow-focus"
                onClick={() => {
                  setName(suggested);
                  setError(null);
                }}
              >
                {suggested}
              </button>
            ) : null}
          </p>
        ) : null}
      </form>
    </Dialog>
  );
}

function NewFolderDialog({ parentId, preselected, onClose }: { parentId: string | null; preselected: string[]; onClose: () => void }) {
  const { createFolder, move, snapshot } = useLibrary();
  const [name, setName] = useState("New folder");
  const [error, setError] = useState<string | null>(null);
  const [target, setTarget] = useState<string | null>(parentId);
  const [chosen, setChosen] = useState<Set<string>>(() => new Set(preselected));
  const [filter, setFilter] = useState("");
  const [showFiles, setShowFiles] = useState(preselected.length > 0);
  const fm = useMemo(() => folderMap(snapshot.folders), [snapshot.folders]);
  const files = useMemo(() => snapshot.files.filter((f) => f.trashedAt === null && !folderHidden(fm, f.folderId)).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })), [snapshot.files, fm]);
  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return (q ? files.filter((f) => f.name.toLowerCase().includes(q)) : files).slice(0, 300);
  }, [files, filter]);
  const where = (folderId: string | null) => (folderId ? folderPath(fm, folderId).map((f) => f.name).join(" / ") : "Files");
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const r = await createFolder(name, target);
    if ("error" in r) return setError(r.error);
    const items = files.filter((f) => chosen.has(f.id)).map((file) => ({ type: "file" as const, file }));
    if (items.length) {
      const problem = await move(items, r.id);
      if (problem) return setError(`The folder was made, but the files couldn't be moved: ${problem}`);
    }
    onClose();
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="New folder"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="folder-form">
            Create
          </Button>
        </>
      }
    >
      <form id="folder-form" onSubmit={submit} className="flex flex-col">
        <TextField
          label="Folder name"
          value={name}
          error={error}
          autoFocus
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
        />
        <LocationField
          value={target}
          onChange={(id) => {
            setTarget(id);
            setError(null);
          }}
        />
        <label className="mt-3 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={showFiles} onChange={(e) => setShowFiles(e.target.checked)} />
          Put files in it{chosen.size ? ` (${chosen.size} chosen)` : ""}
        </label>
        {showFiles ? (
          <div className="mt-2 flex flex-col gap-2">
            <input type="search" aria-label="Find files to put in the folder" placeholder="Find files…" value={filter} onChange={(e) => setFilter(e.target.value)} className={inputClass} />
            <ul aria-label="Files" className="max-h-56 divide-y divide-line-subtle overflow-auto rounded-sm border border-line-subtle">
              {shown.length ? (
                shown.map((f) => (
                  <li key={f.id}>
                    <label className="flex cursor-pointer items-center gap-2 px-2.5 py-1.5 hover:bg-hover">
                      <input
                        type="checkbox"
                        checked={chosen.has(f.id)}
                        onChange={(e) =>
                          setChosen((c) => {
                            const next = new Set(c);
                            if (e.target.checked) next.add(f.id);
                            else next.delete(f.id);
                            return next;
                          })
                        }
                      />
                      <NameText name={f.name} className="flex-1" />
                      <span className="max-w-[40%] shrink-0 truncate text-xs text-ink-3">{where(f.folderId)}</span>
                    </label>
                  </li>
                ))
              ) : (
                <li className="px-2.5 py-2 text-xs text-ink-3">{files.length ? "No files match." : "There are no files in the library yet."}</li>
              )}
            </ul>
            <p className="text-xs text-ink-3">Chosen files are moved into the new folder, not copied.</p>
          </div>
        ) : null}
      </form>
    </Dialog>
  );
}

function MoveDialog({ items, onClose }: { items: Item[]; onClose: () => void }) {
  const { snapshot, move } = useLibrary();
  const parents = new Set(items.map((i) => (i.type === "file" ? i.file.folderId : i.folder.parentId)));
  const [error, setError] = useState<string | null>(null);

  // Folders that can receive these items: live, and not one of the moving folders or inside them.
  const options = useMemo(() => {
    const fm = folderMap(snapshot.folders);
    const blocked = new Set<string>();
    for (const i of items) if (i.type === "folder") for (const id of descendantFolderIds(snapshot.folders, i.folder.id)) blocked.add(id);
    const live = snapshot.folders.filter((f) => f.trashedAt === null && !folderHidden(fm, f.id) && !blocked.has(f.id));
    const out: { id: string | null; name: string; depth: number }[] = [{ id: null, name: "Files", depth: 0 }];
    const walk = (parent: string | null, depth: number) => {
      for (const f of live.filter((x) => x.parentId === parent).sort((a, b) => a.name.localeCompare(b.name))) {
        out.push({ id: f.id, name: f.name, depth });
        walk(f.id, depth + 1);
      }
    };
    walk(null, 1);
    return out;
  }, [snapshot.folders, items]);
  // Start on the first destination that would actually move something.
  const [target, setTarget] = useState<string | null>(() => options.find((o) => !(parents.size === 1 && parents.has(o.id)))?.id ?? null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const err = await move(items, target);
    if (err) setError(err);
    else onClose();
  };

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={items.length === 1 ? `Move “${itemName(items[0]!)}”` : `Move ${items.length} items`}
      width={480}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="move-form">
            Move here
          </Button>
        </>
      }
    >
      <form id="move-form" onSubmit={submit}>
        <fieldset>
          <legend className="mb-2 text-xs font-medium text-ink-2">Destination</legend>
          <div className="max-h-[300px] overflow-auto rounded-sm border border-line-subtle">
            {options.map((o) => (
              <label
                key={o.id ?? "root"}
                className="flex h-[var(--row-h)] cursor-default items-center gap-2 border-b border-line-subtle px-2 text-sm last:border-b-0 has-[:checked]:bg-selected has-[:focus-visible]:shadow-focus"
                style={{ paddingLeft: 8 + o.depth * 16 }}
              >
                <input type="radio" name="dest" className="sr-only" checked={target === o.id} onChange={() => setTarget(o.id)} />
                {o.id === null ? <Library size={14} aria-hidden className="text-ink-3" /> : <FolderIcon size={14} aria-hidden className="text-ink-3" />}
                <NameText name={o.name} />
              </label>
            ))}
          </div>
        </fieldset>
        {error ? (
          <p role="alert" className="mt-2 text-xs text-danger">
            {error}
          </p>
        ) : null}
      </form>
    </Dialog>
  );
}

function ConfirmDialog({ title, body, confirm, onConfirm, onClose }: { title: string; body: string; confirm: string; onConfirm: () => Promise<void>; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={title}
      description={body}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} autoFocus>
            Cancel
          </Button>
          <Button
            variant="danger"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await onConfirm();
              onClose();
            }}
          >
            {confirm}
          </Button>
        </>
      }
    />
  );
}

/** Progress and per-file results for the current import, bottom right. */
function ImportTray() {
  const { job, dismissJob, cancelImport } = useLibrary();
  const { reading } = useShell();
  // A new file already filling a phone's screen: there's nothing to tell.
  const handheld = useHandheld();
  const plain = reading && handheld && !!job?.results?.every((r) => r.status === "added" && !r.note);
  useEffect(() => {
    if (plain) dismissJob();
  }, [plain, dismissJob]);
  if (!job || plain) return null;
  const { progress, results } = job;
  const running = results === null;
  const added = results?.filter((r) => r.status === "added").length ?? 0;
  const problems = results?.filter((r) => r.status !== "added" || r.note) ?? [];
  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <section
      aria-label="Import"
      className="fixed bottom-[calc(1rem+var(--phone-bar,0px))] right-4 z-[var(--z-toast)] w-[min(380px,calc(100vw-32px))] rounded-md bg-raised text-sm text-ink shadow-3"
    >
      <div className="flex items-center gap-2 px-3 py-2.5">
        <p className="flex-1 font-medium" aria-live="polite">
          {running
            ? `Adding ${progress.done + 1 > progress.total ? progress.total : progress.done + 1} of ${progress.total}…`
            : added === results!.length
              ? `Added ${added} ${added === 1 ? "file" : "files"}`
              : `Added ${added} of ${results!.length} files`}
        </p>
        {running ? (
          <Button size="xs" variant="ghost" onClick={cancelImport}>
            Cancel
          </Button>
        ) : (
          <IconButton label="Dismiss import summary" size="sm" onClick={dismissJob}>
            <X size={14} aria-hidden />
          </IconButton>
        )}
      </div>
      {running ? (
        <div className="px-3 pb-3">
          <div
            role="progressbar"
            aria-label="Import progress"
            aria-valuemin={0}
            aria-valuemax={progress.total}
            aria-valuenow={progress.done}
            className="h-1 overflow-hidden rounded-full bg-sunken"
          >
            <div className="h-full bg-accent transition-[width] duration-[var(--motion-base)]" style={{ width: `${pct}%` }} />
          </div>
          {progress.current ? <p className="mt-1.5 truncate text-xs text-ink-3">{progress.current}</p> : null}
        </div>
      ) : problems.length ? (
        <ul className="max-h-[240px] overflow-auto border-t border-line-subtle px-3 py-2">
          {problems.map((r, i) => (
            <li key={i} className="flex gap-2 py-1">
              {r.status === "added" ? (
                <CheckCircle2 size={15} aria-hidden className="mt-px shrink-0 text-ok" />
              ) : r.status === "failed" ? (
                <CircleAlert size={15} aria-hidden className="mt-px shrink-0 text-danger" />
              ) : (
                <CircleMinus size={15} aria-hidden className="mt-px shrink-0 text-ink-3" />
              )}
              <span className="min-w-0">
                <NameText name={r.name} className="font-medium" />
                <span className={cx("block text-xs", r.status === "failed" ? "text-danger" : "text-ink-2")}>
                  {r.status === "added" ? r.note : r.reason}
                </span>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

export const importLimitsText = `Up to ${MAX_FILES_PER_IMPORT} files at a time. Most formats up to ${formatBytes(1024 * 1024 * 1024)}.`;

/** What "New" can make. Each is a format Crate can open and edit; only the Crate document is Crate's own. */
export const NEW_FILE_KINDS = {
  document: { label: "Document", ext: "cratedoc", base: "Untitled document", note: "A Crate document: Crate's own format. Export it to Word or Markdown to share it." },
  spreadsheet: { label: "Spreadsheet", ext: "xlsx", base: "Untitled spreadsheet", note: "An Excel workbook (.xlsx) that opens in Excel, Numbers and other spreadsheet apps." },
  presentation: { label: "Presentation", ext: "pptx", base: "Untitled presentation", note: "A PowerPoint file (.pptx) with a title slide. Add slides, text, pictures, shapes and tables in Crate, or open it in PowerPoint, Keynote or Google Slides." },
  text: { label: "Text file", ext: "txt", base: "Untitled", note: "Plain text, saved as UTF-8." },
  markdown: { label: "Markdown file", ext: "md", base: "Untitled", note: "Markdown text, shown formatted in View and edited as text." },
  json: { label: "JSON file", ext: "json", base: "data", note: "JSON data, starting as an empty object." },
  organizer: { label: "Organizer", ext: "crateplan", base: "My day", note: "A page to plan your day: a banner and title, boxes of tick lists, a calendar to mark days, and notes. Links to Google Calendar." },
  canvas: { label: "Board", ext: "canvas", base: "Untitled board", note: "Drop files on it and AI turns them into cards, each with its proof. Add your own notes and links too. Saved as JSON Canvas, which Obsidian also opens." },
} as const;
export type NewFileKind = keyof typeof NEW_FILE_KINDS;

async function starter(kind: NewFileKind, base: string): Promise<Blob> {
  // The editors' libraries load on demand; they aren't part of the shell.
  if (kind === "document") return import("@/lib/docs/schema").then((m) => m.serializeDoc(m.emptyDoc().content));
  if (kind === "spreadsheet") return import("@/lib/sheets/book").then((m) => new Blob([m.emptyBook()], { type: m.mimeFor.xlsx }));
  if (kind === "presentation")
    return Promise.all([import("@/lib/slides/blank"), import("@/lib/slides/studio")]).then(async ([b, m]) => {
      const deck = await m.DeckStudio.open(Uint8Array.from(atob(b.BLANK_DECK), (c) => c.charCodeAt(0)));
      const first = (await deck.slides())[0]!.part;
      await deck.setText(first, (await deck.objects(first))[0]!.id, base);
      return new Blob([await deck.save()], { type: m.PPTX_MIME });
    });
  if (kind === "markdown") return new Blob([`# ${base}\n`], { type: "text/markdown" });
  if (kind === "json") return new Blob(["{}\n"], { type: "application/json" });
  if (kind === "organizer") return import("@/lib/plan/model").then((m) => new Blob([m.serializePlan(m.emptyPlan(base))], { type: "application/json" }));
  if (kind === "canvas") return new Blob(['{\n\t"nodes": [],\n\t"edges": []\n}\n'], { type: "application/json" });
  return new Blob([""], { type: "text/plain" });
}

/** Every live folder as "Library / Parent / Child", for choosing where something goes. */
function useFolderChoices(): { id: string | null; label: string }[] {
  const { snapshot } = useLibrary();
  return useMemo(() => {
    const fm = folderMap(snapshot.folders);
    const live = snapshot.folders.filter((f) => !folderHidden(fm, f.id));
    const label = (id: string) => ["Files", ...folderPath(fm, id).map((f) => f.name)].join(" / ");
    return [{ id: null, label: "Files" }, ...live.map((f) => ({ id: f.id, label: label(f.id) })).sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }))];
  }, [snapshot.folders]);
}

export function LocationField({ value, onChange }: { value: string | null; onChange: (id: string | null) => void }) {
  const choices = useFolderChoices();
  return (
    <label className="mt-3 block text-xs font-medium text-ink-2">
      Location
      <select value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} className={cx(inputClass, "mt-1")}>
        {choices.map((c) => (
          <option key={c.id ?? "root"} value={c.id ?? ""}>
            {c.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function NewFileDialog({ kind, folderId, onClose }: { kind: NewFileKind; folderId: string | null; onClose: () => void }) {
  const lib = useLibrary();
  const router = useRouter();
  const meta = NEW_FILE_KINDS[kind];
  const [name, setName] = useState<string>(meta.base);
  const [target, setTarget] = useState<string | null>(folderId);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    // Typing the extension is fine; it isn't added twice.
    const base = name.trim().replace(new RegExp(`\\.${meta.ext}$`, "i"), "");
    const full = `${base}.${meta.ext}`;
    const problem = validateName(base) ?? (takenNames(lib.snapshot, target).some((n) => n.toLowerCase() === full.toLowerCase()) ? `Something named “${full}” is already there.` : null);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    try {
      const file = await lib.createFile(full, target, await starter(kind, base));
      onClose();
      markFresh(file.id);
      router.push(fileHref(file.id));
    } catch (err) {
      setError(`Couldn't create it: ${describeError(err)}`);
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`New ${meta.label.toLowerCase()}`}
      description={meta.note}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="new-file-form" disabled={busy}>
            Create
          </Button>
        </>
      }
    >
      <form id="new-file-form" onSubmit={submit}>
        <div className="flex items-end gap-1.5">
          <div className="min-w-0 flex-1">
            <TextField
              label="Name"
              value={name}
              error={error}
              autoFocus
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
            />
          </div>
          <span className={cx("pb-2 font-mono text-sm text-ink-3", error && "pb-7")}>.{meta.ext}</span>
        </div>
        <LocationField
          value={target}
          onChange={(id) => {
            setTarget(id);
            setError(null);
          }}
        />
      </form>
    </Dialog>
  );
}
