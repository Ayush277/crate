"use client";

import { guestNow, stopGuest, uploadsLeft } from "@/lib/account/guest";
import { copyName, detectFormat, formatBytes, splitName, HASH_LIMIT_BYTES, sha256Hex, SNIFF_BYTES, uniqueName, validateName, sanitizeName, type AnnotationSet, type FileRecord, type Folder } from "@crate/file-core";
import { useToast } from "@crate/ui";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { describeError, importFiles, type ImportOutcome, type ImportProgress } from "@/lib/library/import";
import {
  itemName,
  nameTaken,
  planDeleteForever,
  planEmptyTrash,
  planArchive,
  planMove,
  planRestore,
  planTrash,
  planUnarchive,
  takenNames,
  type Item,
  type Plan,
} from "@/lib/library/ops";
import { deleteVersions, eraseVersions, getVersion, keepVersion } from "@/lib/library/versions";
import { logActivity } from "@/lib/library/audit";
import { say } from "@/lib/notices";
import { keepStorage } from "@/lib/library/persist";
import { FIRST_NAMES, keepFirstNames, queueTidy } from "@/lib/naming/queue";

/** Up to five names for the activity log. */
const listNames = (items: Item[]) => items.slice(0, 5).map(itemName).join(", ") + (items.length > 5 ? ` and ${items.length - 5} more` : "");
import { SORT_CHOICES } from "@/lib/sorting/sort";
import { FILE_DATES } from "@/lib/dates/kept";
import { DB_NAME, LibraryStore, type Draft, type LibraryBackend, type Snapshot } from "@/lib/library/store";
import { DesktopStore } from "@/lib/desktop/desktop-store";
import { isSuggestion } from "@/lib/ai/suggestion-name";
import { onDesktop, placeWords, saveFile } from "@/lib/desktop/native";

type Status = { state: "loading" } | { state: "ready"; invalid: number } | { state: "error"; message: string };

export interface ImportJob {
  progress: ImportProgress;
  results: ImportOutcome[] | null;
  folderId: string | null;
}

/** What happened to one file: its name and folder before and after. */
export interface Tidied {
  id: string;
  from: string;
  to: string;
  fromFolder: string | null;
  toFolder: string | null;
}

interface LibraryValue {
  status: Status;
  snapshot: Snapshot;
  storageKind: FileRecord["storage"] | null;
  job: ImportJob | null;
  dismissJob: () => void;
  cancelImport: () => void;
  /** folderFor, when given, picks each file's folder (archive extraction keeps its folders). */
  importFiles: (files: File[], folderId: string | null, folderFor?: (index: number) => string | null) => Promise<ImportOutcome[]>;
  /** Runs `fn` on the store itself (sync), then reloads the library and tells other tabs. */
  withBackend: <T>(fn: (store: LibraryBackend) => Promise<T>) => Promise<T>;
  createFolder: (name: string, parentId: string | null) => Promise<Folder | { error: string }>;
  /** The archived folder where Crate keeps its own notes (limits, playlists, team lists), made when it's first needed. They sync and back up like any file. */
  dataFolder: () => Promise<string>;
  rename: (item: Item, name: string) => Promise<string | null>;
  /** Gives several files new names, new folders or both at once, adding “(2)” where a name is taken. Their "changed" date stays. Returns what changed. */
  tidyMany: (list: { id: string; name?: string; folderId?: string | null }[]) => Promise<Tidied[]>;
  /** tidyMany for names alone. */
  renameMany: (list: { id: string; name: string }[]) => Promise<Tidied[]>;
  /** Takes away folders Crate made that turned out empty. Any with something in it, even in Trash, stays. */
  dropEmptyFolders: (ids: string[]) => Promise<void>;
  move: (items: Item[], target: string | null) => Promise<string | null>;
  duplicate: (file: FileRecord) => Promise<void>;
  setStarred: (files: FileRecord[], starred: boolean) => Promise<void>;
  /** Replaces the tags on each file given. Doesn't change the files' contents. */
  setTags: (list: { file: FileRecord; tags: string[] }[]) => Promise<void>;
  /** Packs files and folders into one new ZIP beside them. */
  zipItems: (items: Item[]) => Promise<void>;
  /** Adds the file to, or removes it from, Your templates in the Template Studio. */
  setTemplate: (file: FileRecord, on: boolean) => Promise<void>;
  /** Stores a spreadsheet's dashboard on its file record (null removes it). Doesn't change the file's contents. */
  setDashboard: (file: FileRecord, dashboard: unknown) => Promise<boolean>;
  trash: (items: Item[]) => Promise<void>;
  restore: (items: Item[]) => Promise<void>;
  /** Hides items from the usual views without deleting anything. */
  archive: (items: Item[]) => Promise<void>;
  unarchive: (items: Item[]) => Promise<void>;
  deleteForever: (items: Item[]) => Promise<void>;
  emptyTrash: () => Promise<void>;
  markOpened: (file: FileRecord) => Promise<void>;
  getBytes: (file: FileRecord) => Promise<Blob | null>;
  download: (file: FileRecord) => Promise<void>;
  eraseAll: () => Promise<void>;
  /** Adds a file Crate made (new document, edited copy, conversion). Throws on failure. */
  createFile: (name: string, folderId: string | null, data: Blob) => Promise<FileRecord>;
  /** Replaces a file's contents. Throws ConflictError if it changed since `baseModifiedAt`. */
  saveContent: (file: FileRecord, data: Blob, baseModifiedAt: number) => Promise<FileRecord>;
  /** Keeps `data` (the editor's current contents) as a restore point now, with a note, before Crate changes the file itself (an AI skill). */
  checkpoint: (file: FileRecord, data: Blob, note: string, by: "person" | "ai") => Promise<boolean>;
  /** Puts an earlier version back. The current contents become a version first, so this can be undone. */
  restoreVersion: (file: FileRecord, versionId: string) => Promise<void>;
  drafts: {
    get: (fileId: string) => Promise<Draft | null>;
    put: (draft: Draft) => Promise<void>;
    remove: (fileId: string) => Promise<void>;
  };
  /** PDF annotations, kept beside the file. `get` returns raw data for the caller to validate. */
  annotations: {
    get: (fileId: string) => Promise<unknown>;
    put: (set: AnnotationSet) => Promise<void>;
  };
}

const LibraryContext = createContext<LibraryValue | null>(null);

export function useLibrary(): LibraryValue {
  const v = useContext(LibraryContext);
  if (!v) throw new Error("useLibrary must be used inside <LibraryProvider>");
  return v;
}

const CHANNEL = "crate.library";
export const DATA_FOLDER = "Crate data";
const emptySnapshot: Snapshot = { files: [], folders: [] };

function merge(s: Snapshot, plan: Pick<Plan, "files" | "folders">): Snapshot {
  const fm = new Map(plan.files.map((f) => [f.id, f]));
  const dm = new Map(plan.folders.map((f) => [f.id, f]));
  const files = s.files.map((f) => fm.get(f.id) ?? f);
  for (const f of plan.files) if (!s.files.some((x) => x.id === f.id)) files.push(f);
  const folders = s.folders.map((f) => dm.get(f.id) ?? f);
  for (const f of plan.folders) if (!s.folders.some((x) => x.id === f.id)) folders.push(f);
  return { files, folders };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function LibraryProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const [status, setStatus] = useState<Status>({ state: "loading" });
  const [snapshot, setSnapshot] = useState<Snapshot>(emptySnapshot);
  const [job, setJob] = useState<ImportJob | null>(null);
  const [storageKind, setStorageKind] = useState<FileRecord["storage"] | null>(null);
  const storeRef = useRef<LibraryBackend | null>(null);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const snapRef = useRef(snapshot);
  const abortRef = useRef<AbortController | null>(null);

  const commit = useCallback((next: Snapshot) => {
    snapRef.current = next;
    setSnapshot(next);
  }, []);

  const reload = useCallback(async () => {
    const store = storeRef.current;
    if (!store) return;
    const { files, folders, invalid } = await store.snapshot();
    commit({ files, folders });
    setStatus({ state: "ready", invalid });
  }, [commit]);

  useEffect(() => {
    let cancelled = false;
    // The Mac app keeps the library on disk; a browser keeps it in its own storage.
    const opening: Promise<LibraryBackend> = onDesktop() ? DesktopStore.open() : LibraryStore.open();
    opening
      .then(async (store) => {
        if (cancelled) return store.close();
        storeRef.current = store;
        setStorageKind(store.bytes.kind);
        await reload();
      })
      .catch((e: unknown) => {
        if (!cancelled) setStatus({ state: "error", message: describeError(e) });
      });
    // Other tabs of Crate tell us when they change the library.
    if (typeof BroadcastChannel !== "undefined") {
      const ch = new BroadcastChannel(CHANNEL);
      ch.onmessage = () => void reload();
      channelRef.current = ch;
    }
    return () => {
      cancelled = true;
      channelRef.current?.close();
      storeRef.current?.close();
      storeRef.current = null;
    };
  }, [reload]);

  // On a Mac, Claude Code or Codex may have left a suggestion while Crate was behind another window.
  useEffect(() => {
    if (!onDesktop()) return;
    const look = () =>
      void storeRef.current
        ?.snapshot()
        .then(({ files }) => {
          const known = new Set(snapRef.current.files.map((f) => f.id));
          if (files.some((f) => isSuggestion(f) && !known.has(f.id))) return reload();
        })
        .catch(() => undefined);
    window.addEventListener("focus", look);
    return () => window.removeEventListener("focus", look);
  }, [reload]);

  const announce = useCallback(() => channelRef.current?.postMessage("changed"), []);

  const withBackend = useCallback(
    async <T,>(fn: (store: LibraryBackend) => Promise<T>): Promise<T> => {
      const store = storeRef.current;
      if (!store) throw new Error("Crate's storage isn't ready yet.");
      try {
        return await fn(store);
      } finally {
        await reload().catch(() => {});
        announce();
      }
    },
    [reload, announce],
  );

  // Messages from code without a toast of its own, such as native saves in the Mac app.
  useEffect(() => {
    const onNotice = (e: Event) => {
      const d = (e as CustomEvent<{ message: string; tone: "neutral" | "danger" }>).detail;
      toast.show({ message: d.message, tone: d.tone });
    };
    window.addEventListener("crate:notice", onNotice);
    return () => window.removeEventListener("crate:notice", onNotice);
  }, [toast]);

  const need = useCallback((): LibraryBackend => {
    const s = storeRef.current;
    if (!s) throw new Error("Crate's storage isn't ready yet.");
    return s;
  }, []);

  /** Persists a plan, updates state, tells other tabs. Shows a toast on failure. */
  const apply = useCallback(
    async (plan: Pick<Plan, "files" | "folders">): Promise<boolean> => {
      try {
        const store = need();
        if (plan.folders.length) await store.putFolders(plan.folders);
        if (plan.files.length) await store.putFiles(plan.files);
        commit(merge(snapRef.current, plan));
        announce();
        return true;
      } catch (e) {
        toast.show({ message: `Couldn't save the change. ${describeError(e)}`, tone: "danger" });
        await reload().catch(() => {});
        return false;
      }
    },
    [need, commit, announce, toast, reload],
  );

  const doImport = useCallback(
    async (chosen: File[], folderId: string | null, folderFor?: (index: number) => string | null): Promise<ImportOutcome[]> => {
      // Someone without an account keeps three files of their own: the first that fit come in.
      const files = guestNow() ? chosen.slice(0, uploadsLeft(snapRef.current.files)) : chosen;
      if (files.length < chosen.length) stopGuest("uploads");
      if (files.length === 0) return [];
      if (abortRef.current) {
        toast.show({ message: "Wait for the current import to finish." });
        return [];
      }
      const store = storeRef.current;
      if (!store) {
        toast.show({ message: "Crate's storage isn't ready yet. Try again in a moment.", tone: "danger" });
        return [];
      }
      const ac = new AbortController();
      abortRef.current = ac;
      setJob({ progress: { done: 0, total: files.length, current: null }, results: null, folderId });
      // New files reach the UI in batches: re-rendering the whole library for every file made
      // imports into a large library quadratic (500 files into 2,000 took about 50 s).
      let pending: FileRecord[] = [];
      let latest: ImportProgress | null = null;
      let timer: ReturnType<typeof setTimeout> | null = null;
      const flush = () => {
        if (timer) clearTimeout(timer);
        timer = null;
        if (latest) {
          const progress = latest;
          setJob((j) => (j ? { ...j, progress } : j));
          latest = null;
        }
        if (!pending.length) return;
        commit({ ...snapRef.current, files: [...snapRef.current.files, ...pending] });
        pending = [];
      };
      try {
        const results = await importFiles(store, snapRef.current, files, {
          folderId,
          ...(folderFor ? { folderFor } : {}),
          signal: ac.signal,
          // Throttled too: every job update re-renders everything that reads the library.
          onProgress: (progress) => {
            latest = progress;
            timer ??= setTimeout(flush, 250);
          },
          onAdded: (r) => {
            pending.push(r);
            timer ??= setTimeout(flush, 250);
          },
        });
        flush();
        setJob({ progress: { done: files.length, total: files.length, current: null }, results, folderId });
        const added = results.filter((r) => r.status === "added").length;
        const lost = results.flatMap((r) => (r.status === "failed" ? [r] : []));
        if (lost[0]) say({ id: `lost:${lost[0].name}`, tone: "bad", about: "files", title: lost.length === 1 ? `“${lost[0].name}” couldn't be added` : `${lost.length} files couldn't be added`, note: lost.length === 1 ? lost[0].reason : `“${lost[0].name}”: ${lost[0].reason}`, quiet: true });
        if (added) {
          announce();
          // A folder's own files keep their names and places: other files in it may point at them.
          if (!folderFor) queueTidy(results.flatMap((r) => (r.status === "added" ? [r.record] : [])));
          void logActivity("import", results.filter((r) => r.status === "added").slice(0, 5).map((r) => r.name).join(", "), `${added} file${added === 1 ? "" : "s"}`);
        }
        // Ask for durable storage so the browser doesn't evict files under pressure.
        if (added) void keepStorage();
        return results;
      } finally {
        flush();
        abortRef.current = null;
      }
    },
    [commit, announce, toast],
  );

  const createFolder = useCallback(
    async (raw: string, parentId: string | null): Promise<Folder | { error: string }> => {
      if (stopGuest("folders")) return { error: "New folders need a free account." };
      const invalid = validateName(raw);
      if (invalid) return { error: invalid };
      const name = sanitizeName(raw);
      if (nameTaken(snapRef.current, parentId, name)) return { error: `Something named “${name}” is already here.` };
      const folder: Folder = { id: crypto.randomUUID(), name, parentId, createdAt: Date.now(), trashedAt: null };
      return (await apply({ files: [], folders: [folder] })) ? folder : { error: "Couldn't create the folder." };
    },
    [apply],
  );

  const makingData = useRef<Promise<string> | null>(null);
  const dataFolder = useCallback((): Promise<string> => {
    const find = () => snapRef.current.folders.find((f) => f.parentId === null && f.trashedAt === null && !!f.archivedAt && f.name.startsWith(DATA_FOLDER))?.id;
    const there = find();
    if (there) return Promise.resolve(there);
    return (makingData.current ??= (async () => {
      if (stopGuest("folders")) throw new Error("This needs a free account.");
      const now = Date.now();
      const folder: Folder = { id: crypto.randomUUID(), name: uniqueName(DATA_FOLDER, takenNames(snapRef.current, null)), parentId: null, createdAt: now, trashedAt: null, archivedAt: now };
      if (!(await apply({ files: [], folders: [folder] }))) throw new Error("Crate couldn't make a place for this.");
      return folder.id;
    })().finally(() => {
      makingData.current = null;
    }));
  }, [apply]);

  const rename = useCallback(
    async (item: Item, raw: string): Promise<string | null> => {
      const invalid = validateName(raw);
      if (invalid) return invalid;
      const name = sanitizeName(raw);
      if (name === itemName(item)) return null;
      const parent = item.type === "file" ? item.file.folderId : item.folder.parentId;
      const id = item.type === "file" ? item.file.id : item.folder.id;
      if (nameTaken(snapRef.current, parent, name, id)) return `Something named “${name}” is already here.`;
      const ok =
        item.type === "file"
          ? await apply({ files: [{ ...item.file, name, modifiedAt: Date.now() }], folders: [] })
          : await apply({ files: [], folders: [{ ...item.folder, name }] });
      if (ok) void logActivity("rename", itemName(item), `to “${name}”`);
      return ok ? null : "Couldn't rename.";
    },
    [apply],
  );

  const tidyMany = useCallback(
    async (wanted: { id: string; name?: string; folderId?: string | null }[]) => {
      const byId = new Map(snapRef.current.files.map((f) => [f.id, f]));
      const folders = new Set(snapRef.current.folders.filter((f) => f.trashedAt === null).map((f) => f.id));
      const list = wanted.filter((w) => byId.has(w.id) && (w.name === undefined || !validateName(w.name)) && (!w.folderId || folders.has(w.folderId)));
      const going = new Set(list.map((l) => l.id));
      const staying = { ...snapRef.current, files: snapRef.current.files.filter((f) => !going.has(f.id)) };
      const taken = new Map<string | null, string[]>();
      const files: FileRecord[] = [];
      const done: Tidied[] = [];
      for (const w of list) {
        const file = byId.get(w.id)!;
        const folderId = w.folderId === undefined ? file.folderId : w.folderId;
        let used = taken.get(folderId);
        if (!used) taken.set(folderId, (used = takenNames(staying, folderId)));
        const name = uniqueName(w.name === undefined ? file.name : sanitizeName(w.name), used);
        used.push(name);
        if (name === file.name && folderId === file.folderId) continue;
        // The contents didn't change, so neither does the date: a file open in an editor can still save.
        files.push({ ...file, name, folderId });
        done.push({ id: file.id, from: file.name, to: name, fromFolder: file.folderId, toFolder: folderId });
      }
      if (!files.length || !(await apply({ files, folders: [] }))) return [];
      keepFirstNames(done.filter((d) => d.from !== d.to));
      void (async () => {
        const called = (id: string | null) => (id ? (snapRef.current.folders.find((f) => f.id === id)?.name ?? "folder") : "Files");
        for (const d of done) {
          if (d.from !== d.to) await logActivity("rename", d.from, `to “${d.to}”`);
          if (d.fromFolder !== d.toFolder) await logActivity("move", d.to, `to ${called(d.toFolder)}`);
        }
      })();
      return done;
    },
    [apply],
  );
  const renameMany = useCallback((list: { id: string; name: string }[]) => tidyMany(list), [tidyMany]);

  const dropEmptyFolders = useCallback(
    async (ids: string[]) => {
      const { files, folders } = snapRef.current;
      const empty = ids.filter((id) => folders.some((f) => f.id === id) && !files.some((f) => f.folderId === id) && !folders.some((f) => f.parentId === id));
      if (!empty.length) return;
      await need().deleteForever([], empty);
      commit({ files: snapRef.current.files, folders: snapRef.current.folders.filter((f) => !empty.includes(f.id)) });
      announce();
    },
    [need, commit, announce],
  );

  const move = useCallback(
    async (items: Item[], target: string | null): Promise<string | null> => {
      const plan = planMove(snapRef.current, items, target, Date.now());
      if ("error" in plan) return plan.error;
      if (!(await apply(plan))) return "Couldn't move.";
      const dest = target ? (snapRef.current.folders.find((f) => f.id === target)?.name ?? "folder") : "Files";
      void logActivity("move", listNames(items), `to ${dest}`);
      toast.show({ message: [`Moved ${plural(items.length, "item")} to ${dest}.`, ...plan.notes].join(" ") });
      return null;
    },
    [apply, toast],
  );

  const duplicate = useCallback(
    async (file: FileRecord) => {
      if (stopGuest("create")) return;
      try {
        const store = need();
        const bytes = await store.getBytes(file);
        if (!bytes) throw new Error("The original's contents are missing.");
        const t = Date.now();
        const copy: FileRecord = {
          ...file,
          id: crypto.randomUUID(),
          name: copyName(file.name, takenNames(snapRef.current, file.folderId)),
          createdAt: t,
          modifiedAt: t,
          openedAt: null,
          starred: false,
          template: false,
          archivedAt: null,
          storage: store.bytes.kind,
        };
        await store.addFile(copy, bytes);
        commit({ ...snapRef.current, files: [...snapRef.current.files, copy] });
        announce();
        toast.show({ message: `Created “${copy.name}”.` });
      } catch (e) {
        toast.show({ message: `Couldn't duplicate. ${describeError(e)}`, tone: "danger" });
      }
    },
    [need, commit, announce, toast],
  );

  const setStarred = useCallback(
    async (files: FileRecord[], starred: boolean) => {
      await apply({ files: files.map((f) => ({ ...f, starred })), folders: [] });
    },
    [apply],
  );

  const setTags = useCallback(
    async (list: { file: FileRecord; tags: string[] }[]) => {
      const now = new Map(snapRef.current.files.map((f) => [f.id, f]));
      await apply({ files: list.map(({ file, tags }) => ({ ...(now.get(file.id) ?? file), tags })), folders: [] });
    },
    [apply],
  );

  const setTemplate = useCallback(
    async (file: FileRecord, on: boolean) => {
      await apply({ files: [{ ...file, template: on }], folders: [] });
      toast.show({ message: on ? `Saved “${file.name}” as a template. Find it in Templates.` : `Removed “${file.name}” from your templates. The file itself is unchanged.` });
    },
    [apply, toast],
  );

  const setDashboard = useCallback(
    async (file: FileRecord, dashboard: unknown) => {
      const current = snapRef.current.files.find((f) => f.id === file.id) ?? file;
      const { dashboard: _old, ...rest } = current;
      return apply({ files: [dashboard === null ? rest : { ...rest, dashboard }], folders: [] });
    },
    [apply],
  );

  const restore = useCallback(
    async (items: Item[]) => {
      // Restore from the latest state so undo after other changes stays correct.
      const fresh = items.map((i): Item => {
        if (i.type === "file") return { type: "file", file: snapRef.current.files.find((f) => f.id === i.file.id) ?? i.file };
        return { type: "folder", folder: snapRef.current.folders.find((f) => f.id === i.folder.id) ?? i.folder };
      });
      const back = fresh.filter((i) => i.type === "file" && i.file.origin !== "crate" && i.file.trashedAt !== null).length;
      if (guestNow() && back > uploadsLeft(snapRef.current.files)) return void stopGuest("uploads");
      const plan = planRestore(snapRef.current, fresh);
      if (await apply(plan)) {
        void logActivity("restore", listNames(items));
        toast.show({ message: [`Restored ${plural(items.length, "item")}.`, ...plan.notes].join(" ") });
      }
    },
    [apply, toast],
  );

  const trash = useCallback(
    async (items: Item[]) => {
      if (items.length === 0) return;
      const plan = planTrash(items, Date.now());
      if (!(await apply(plan))) return;
      void logActivity("trash", listNames(items));
      const trashed: Item[] = [...plan.files.map((file) => ({ type: "file" as const, file })), ...plan.folders.map((folder) => ({ type: "folder" as const, folder }))];
      toast.show({
        message: items.length === 1 ? `Moved “${itemName(items[0]!)}” to Trash.` : `Moved ${items.length} items to Trash.`,
        action: { label: "Undo", onClick: () => void restore(trashed) },
      });
    },
    [apply, toast, restore],
  );

  const unarchive = useCallback(
    async (items: Item[]) => {
      if (items.length === 0) return;
      const fresh = items.map((i): Item => {
        if (i.type === "file") return { type: "file", file: snapRef.current.files.find((f) => f.id === i.file.id) ?? i.file };
        return { type: "folder", folder: snapRef.current.folders.find((f) => f.id === i.folder.id) ?? i.folder };
      });
      if (await apply(planUnarchive(fresh))) {
        toast.show({ message: items.length === 1 ? `Restored “${itemName(items[0]!)}” from Archived.` : `Restored ${plural(items.length, "item")} from Archived.` });
      }
    },
    [apply, toast],
  );

  const archive = useCallback(
    async (items: Item[]) => {
      if (items.length === 0) return;
      const plan = planArchive(items, Date.now());
      if (!(await apply(plan))) return;
      void logActivity("archive", listNames(items));
      const archived: Item[] = [...plan.files.map((file) => ({ type: "file" as const, file })), ...plan.folders.map((folder) => ({ type: "folder" as const, folder }))];
      toast.show({
        message: items.length === 1 ? `Archived “${itemName(items[0]!)}”. Find it under Archived.` : `Archived ${items.length} items. Find them under Archived.`,
        action: { label: "Undo", onClick: () => void unarchive(archived) },
      });
    },
    [apply, toast, unarchive],
  );

  const removeForever = useCallback(
    async (p: { files: FileRecord[]; folderIds: string[] }, message: string) => {
      try {
        await need().deleteForever(p.files, p.folderIds);
        await deleteVersions(p.files.map((f) => f.id));
        if (message) void logActivity(message === "Trash emptied." ? "empty-trash" : "delete-forever", p.files.slice(0, 5).map((f) => f.name).join(", ") + (p.files.length > 5 ? ` and ${p.files.length - 5} more` : ""), `${p.files.length} file${p.files.length === 1 ? "" : "s"}, ${p.folderIds.length} folder${p.folderIds.length === 1 ? "" : "s"}`);
        const fileIds = new Set(p.files.map((f) => f.id));
        const folderIds = new Set(p.folderIds);
        commit({
          files: snapRef.current.files.filter((f) => !fileIds.has(f.id)),
          folders: snapRef.current.folders.filter((f) => !folderIds.has(f.id)),
        });
        announce();
        if (message) toast.show({ message });
      } catch (e) {
        toast.show({ message: `Couldn't delete. ${describeError(e)}`, tone: "danger" });
        await reload().catch(() => {});
      }
    },
    [need, commit, announce, toast, reload],
  );

  const deleteForever = useCallback(
    // A suggestion that's been answered isn't a file the person knows about.
    async (items: Item[]) => removeForever(planDeleteForever(snapRef.current, items), items.every((i) => i.type === "file" && isSuggestion(i.file)) ? "" : items.length === 1 ? `Deleted “${itemName(items[0]!)}” forever.` : `Deleted ${items.length} items forever.`),
    [removeForever],
  );

  const emptyTrash = useCallback(async () => removeForever(planEmptyTrash(snapRef.current), "Trash emptied."), [removeForever]);

  const markOpened = useCallback(
    async (file: FileRecord) => {
      await apply({ files: [{ ...file, openedAt: Date.now() }], folders: [] });
    },
    [apply],
  );

  const getBytes = useCallback(async (file: FileRecord) => (await storeRef.current?.getBytes(file)) ?? null, []);

  const download = useCallback(
    async (file: FileRecord) => {
      const blob = await getBytes(file);
      if (!blob) {
        toast.show({ message: `The contents of “${file.name}” are missing from ${placeWords(onDesktop()).storage}.`, tone: "danger" });
        return;
      }
      if (onDesktop()) {
        try {
          if (await saveFile(file.name, blob)) toast.show({ message: `Saved “${file.name}”.` });
        } catch (e) {
          toast.show({ message: describeError(e), tone: "danger" });
        }
        return;
      }
      // Served as an opaque download, never rendered: imported files are untrusted.
      const url = URL.createObjectURL(new Blob([blob], { type: "application/octet-stream" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = file.name;
      a.rel = "noopener";
      document.body.append(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    },
    [getBytes, toast],
  );

  const eraseAll = useCallback(async () => {
    const store = storeRef.current;
    if (store) await store.eraseAll();
    else await new Promise<void>((resolve) => {
      const r = indexedDB.deleteDatabase(DB_NAME);
      r.onsuccess = r.onerror = r.onblocked = () => resolve();
    });
    await eraseVersions();
    await import("@/lib/planner/store").then((m) => m.plannerStore.erase()).catch(() => undefined);
    // What was kept beside the files: focus times, exam plans, links for collecting files, the desktop's note.
    for (const key of ["crate.focus", "crate.exams", "crate.widget-note", FIRST_NAMES, SORT_CHOICES, FILE_DATES]) localStorage.removeItem(key);
    await import("@/lib/send/hosts").then((m) => m.endAllLinks()).catch(() => undefined);
    commit(emptySnapshot);
    announce();
  }, [commit, announce]);

  const hashOf = async (data: Blob) => (data.size <= HASH_LIMIT_BYTES ? sha256Hex(new Uint8Array(await data.arrayBuffer())) : null);

  const createFile = useCallback(
    async (requested: string, folderId: string | null, data: Blob): Promise<FileRecord> => {
      if (stopGuest("create")) throw new Error("New files need a free account.");
      const store = need();
      const name = uniqueName(sanitizeName(requested), takenNames(snapRef.current, folderId));
      const head = new Uint8Array(await data.slice(0, SNIFF_BYTES).arrayBuffer());
      const t = Date.now();
      const record: FileRecord = {
        id: crypto.randomUUID(),
        name,
        formatId: detectFormat(name, head).format.id,
        mime: data.type,
        size: data.size,
        sha256: await hashOf(data),
        folderId,
        createdAt: t,
        modifiedAt: t,
        originalModifiedAt: null,
        openedAt: null,
        starred: false,
        trashedAt: null,
        storage: store.bytes.kind,
        origin: "crate",
      };
      await store.addFile(record, data);
      commit({ ...snapRef.current, files: [...snapRef.current.files, record] });
      announce();
      void keepStorage();
      return record;
    },
    [need, commit, announce],
  );

  const zipItems = useCallback(
    async (items: Item[]) => {
      if (!items.length || stopGuest("create")) return;
      toast.show({ message: "Making the ZIP…" });
      try {
        const { makeZip, zipPaths } = await import("@/lib/library/zip");
        const entries = zipPaths(snapRef.current, items);
        const data = await makeZip(entries, getBytes);
        const first = items[0]!;
        const folderId = first.type === "file" ? first.file.folderId : first.folder.parentId;
        const base = items.length > 1 ? "Files" : first.type === "folder" ? first.folder.name : splitName(first.file.name).base;
        const made = await createFile(`${base}.zip`, folderId, data);
        const n = entries.filter((e) => e.file).length;
        toast.show({ message: `Made “${made.name}” with ${n} ${n === 1 ? "file" : "files"}, ${formatBytes(made.size)}.`, action: { label: "Download", onClick: () => void download(made) } });
      } catch (e) {
        toast.show({ message: `The ZIP couldn't be made. ${describeError(e)}`, tone: "danger", duration: 8000 });
      }
    },
    [createFile, download, getBytes, toast],
  );

  const saveContent = useCallback(
    async (file: FileRecord, data: Blob, baseModifiedAt: number): Promise<FileRecord> => {
      const store = need();
      // Keep what's about to be replaced as a restore point (at most one every few minutes).
      if (file.modifiedAt === baseModifiedAt) {
        const before = await store.getBytes(file).catch(() => null);
        if (before) await keepVersion({ fileId: file.id, name: file.name, size: before.size, savedAt: Date.now(), contentAt: file.modifiedAt, data: before });
      }
      const next = await store.writeContent(file, data, baseModifiedAt, await hashOf(data));
      commit({ ...snapRef.current, files: snapRef.current.files.map((f) => (f.id === next.id ? next : f)) });
      announce();
      return next;
    },
    [need, commit, announce],
  );

  const checkpoint = useCallback(
    async (file: FileRecord, data: Blob, note: string, by: "person" | "ai") => {
      if (by === "ai") void logActivity("ai-edit", file.name, note.replace(/^Before AI: /, "Skill: "));
      return keepVersion({ fileId: file.id, name: file.name, size: data.size, savedAt: Date.now(), contentAt: Date.now(), data, note, by }, Number.MAX_SAFE_INTEGER);
    },
    [],
  );

  const restoreVersion = useCallback(
    async (file: FileRecord, versionId: string) => {
      if (stopGuest("edit")) return;
      try {
        const v = await getVersion(versionId);
        if (!v || v.fileId !== file.id) throw new Error("That version is no longer kept.");
        const current = snapRef.current.files.find((f) => f.id === file.id) ?? file;
        const store = need();
        const before = await store.getBytes(current);
        // Always keep the current contents, even inside the usual gap, so restoring can be undone.
        if (before) await keepVersion({ fileId: current.id, name: current.name, size: before.size, savedAt: Date.now(), contentAt: current.modifiedAt, data: before }, Number.MAX_SAFE_INTEGER);
        const next = await store.writeContent(current, v.data, current.modifiedAt, await hashOf(v.data));
        commit({ ...snapRef.current, files: snapRef.current.files.map((f) => (f.id === next.id ? next : f)) });
        announce();
        void logActivity("restore-version", current.name, `from ${new Date(v.contentAt).toLocaleString()}`);
        toast.show({ message: `Restored the version from ${new Date(v.contentAt).toLocaleString()}. The one it replaced is in the history.` });
      } catch (e) {
        toast.show({ message: `Couldn't restore that version. ${describeError(e)}`, tone: "danger" });
      }
    },
    [need, commit, announce, toast],
  );

  const drafts = useMemo(
    () => ({
      // Async so a call before storage is ready rejects (callers handle that) instead of throwing.
      get: async (id: string) => need().getDraft(id),
      put: async (d: Draft) => need().putDraft(d),
      remove: async (id: string) => need().deleteDraft(id),
    }),
    [need],
  );

  const annotations = useMemo(
    () => ({
      get: (id: string) => need().getAnnotations(id),
      put: (set: AnnotationSet) => need().putAnnotations(set),
    }),
    [need],
  );

  const value = useMemo<LibraryValue>(
    () => ({
      status,
      snapshot,
      storageKind,
      job,
      dismissJob: () => setJob((j) => (j?.results ? null : j)),
      cancelImport: () => abortRef.current?.abort(),
      importFiles: doImport,
      withBackend,
      createFolder,
      dataFolder,
      rename,
      renameMany,
      tidyMany,
      dropEmptyFolders,
      move,
      duplicate,
      setStarred,
      setTags,
      zipItems,
      setTemplate,
      setDashboard,
      trash,
      restore,
      archive,
      unarchive,
      deleteForever,
      emptyTrash,
      markOpened,
      getBytes,
      download,
      eraseAll,
      createFile,
      saveContent,
      restoreVersion,
      checkpoint,
      drafts,
      annotations,
    }),
    [status, snapshot, storageKind, job, doImport, withBackend, createFolder, dataFolder, rename, renameMany, tidyMany, dropEmptyFolders, move, duplicate, setStarred, setTags, zipItems, setTemplate, setDashboard, trash, restore, archive, unarchive, deleteForever, emptyTrash, markOpened, getBytes, download, eraseAll, createFile, saveContent, restoreVersion, checkpoint, drafts, annotations],
  );

  return <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>;
}
