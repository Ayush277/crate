import { fileRecordSchema, folderSchema, type FileRecord, type Folder } from "@crate/file-core";
import type { LibraryBackend } from "@/lib/library/store";
import { download, DriveAuthError, driveAccount, ensureFolder, listFolder, rename, trash, upload } from "./drive";
import { emptyBase, emptyManifest, fileFingerprint, folderFingerprint, librarySignature, planSync, syncedFile, type Base, type Manifest, type RemoteFile } from "./plan";

const MANIFEST_NAME = "crate-library.json";
/** While files are being sent, the list in Drive is brought up to date this often. */
const SAVE_EVERY = 5000;

/** What this computer remembers between syncs, per Crate account. */
export interface SyncMemory {
  base: Base;
  lastSyncedAt: number | null;
  /** How many files Google Drive held after the last sync, and whose Drive it is. */
  cloud?: { files: number; account: string | null };
}

export interface SyncResult {
  sent: number;
  received: number;
  removed: number;
  failed: { name: string; reason: string }[];
  /** The files that came in or changed here. */
  got: { id: string; name: string }[];
}

export interface SyncProgress {
  done: number;
  total: number;
}

function parseManifest(raw: unknown): Manifest {
  const m = raw as Partial<Manifest> | null;
  if (!m || m.v !== 1 || typeof m.files !== "object" || typeof m.folders !== "object") return emptyManifest();
  return { v: 1, updatedAt: Number(m.updatedAt) || 0, files: m.files ?? {}, folders: m.folders ?? {}, deleted: m.deleted ?? {} };
}

/**
 * One sync with Google Drive: reads the library list there, works out what changed on each side
 * (planSync), then sends and fetches files. The list is saved as it goes, so a sync that's cut short
 * still leaves other devices everything sent so far, and the next one carries on. A file that fails is
 * reported and left for next time; losing Drive access stops the sync.
 */
export async function runSync(
  withBackend: <T>(fn: (store: LibraryBackend) => Promise<T>) => Promise<T>,
  memory: SyncMemory,
  onProgress?: (p: SyncProgress) => void,
  /** Each file as it's brought in. */
  onFile?: (id: string) => void,
): Promise<{ result: SyncResult; memory: SyncMemory; signature: string }> {
  const folderId = await ensureFolder();
  const [inDrive, account] = await Promise.all([listFolder(folderId), driveAccount()]);
  let listId = inDrive.find((f) => f.name === MANIFEST_NAME && !f.appProperties?.crateId)?.id;
  const readList = async (id: string) => parseManifest(JSON.parse(await (await download(id)).text()));
  const remote = listId ? await readList(listId) : emptyManifest();
  // Files sent by a sync that never got to list them: used again instead of making a second copy.
  const sentBefore = new Map<string, { id: string; sha?: string | undefined }>();
  for (const f of inDrive) if (f.appProperties?.crateId && !sentBefore.has(f.appProperties.crateId)) sentBefore.set(f.appProperties.crateId, { id: f.id, sha: f.appProperties.sha });
  const result: SyncResult = { sent: 0, received: 0, removed: 0, failed: [], got: [] };

  // What this device changed since the list was last saved; null means deleted.
  const files = new Map<string, RemoteFile | null>();
  const folders = new Map<string, Folder | null>();
  let savedAt = 0;
  let shownAt = 0;
  let total = 0;
  /** Adds this device's changes to the list as it is in Drive now, so another device's aren't lost. */
  const saveList = async () => {
    if (listId && !files.size && !folders.size) return;
    const now = listId ? await readList(listId) : emptyManifest();
    const put = <T,>(into: Record<string, T>, id: string, v: T | null) => {
      if (v) {
        into[id] = v;
        delete now.deleted[id];
      } else {
        delete into[id];
        now.deleted[id] = Date.now();
      }
    };
    for (const [id, v] of files) put(now.files, id, v);
    for (const [id, v] of folders) put(now.folders, id, v);
    now.updatedAt = Date.now();
    listId = await upload(new Blob([JSON.stringify(now)], { type: "application/json" }), { ...(listId ? { id: listId } : {}), name: MANIFEST_NAME, mime: "application/json", folderId });
    files.clear();
    folders.clear();
    savedAt = Date.now();
    total = Object.keys(now.files).length;
  };

  const { base, signature } = await withBackend(async (store) => {
    const local = await store.snapshot();
    const plan = planSync(local, remote, memory.base);
    const hereFiles = new Map(local.files.map((f) => [f.id, f]));
    const hereFolders = new Map(local.folders.map((f) => [f.id, f]));
    const steps = plan.files.length + plan.folders.length;
    let done = 0;
    const tick = () => onProgress?.({ done: ++done, total: steps });
    onProgress?.({ done, total: steps });

    // Folders first, so files arriving here have somewhere to go.
    for (const a of plan.folders.filter((x) => x.kind !== "delete-here")) {
      if (a.kind === "upload") {
        remote.folders[a.id] = hereFolders.get(a.id)!;
        folders.set(a.id, remote.folders[a.id]!);
      } else if (a.kind === "download") {
        const f = folderSchema.safeParse(remote.folders[a.id]);
        if (f.success) {
          await store.putFolders([f.data]);
          result.received++;
        }
      } else {
        delete remote.folders[a.id];
        folders.set(a.id, null);
      }
      tick();
    }

    for (const a of plan.files) {
      const here = hereFiles.get(a.id);
      const there = remote.files[a.id];
      const name = here?.name ?? there?.meta.name ?? "A file";
      try {
        if (a.kind === "upload" && here) {
          const before = there ? undefined : sentBefore.get(here.id);
          let driveId = there?.driveId ?? before?.id;
          const props = { crateId: here.id, ...(here.sha256 ? { sha: here.sha256 } : {}) };
          const alreadyThere = !!before?.sha && before.sha === here.sha256;
          if (!driveId || (a.content && !alreadyThere)) {
            const bytes = await store.getBytes(here);
            if (!bytes) throw new Error("Its contents are missing on this computer.");
            driveId = await upload(bytes, { ...(driveId ? { id: driveId } : {}), name: here.name, mime: here.mime, folderId, appProperties: props });
          } else if (there && there.meta.name !== here.name) await rename(driveId, here.name);
          remote.files[a.id] = { meta: syncedFile(here), driveId };
          files.set(a.id, remote.files[a.id]!);
          result.sent++;
        } else if (a.kind === "download" && there) {
          const parsed = fileRecordSchema.safeParse({ ...there.meta, storage: here?.storage ?? store.bytes.kind, openedAt: here?.openedAt ?? null });
          if (!parsed.success) throw new Error("Its details in Google Drive are damaged.");
          const record: FileRecord = parsed.data;
          if (!here) await store.addFile(record, await download(there.driveId));
          else {
            if (a.content) await store.writeContent(here, await download(there.driveId), here.modifiedAt, record.sha256);
            await store.putFiles([record]);
          }
          result.received++;
          if (!here || a.content) result.got.push({ id: record.id, name: record.name });
          onFile?.(record.id);
          // Files show up as they arrive, not all at the end.
          if (Date.now() - shownAt > SAVE_EVERY) {
            shownAt = Date.now();
            const ch = new BroadcastChannel("crate.library");
            ch.postMessage("changed");
            ch.close();
          }
        } else if (a.kind === "delete-here" && here) {
          await store.deleteForever([here], []);
          result.removed++;
        } else if (a.kind === "delete-there" && there) {
          await trash(there.driveId);
          delete remote.files[a.id];
          files.set(a.id, null);
          result.removed++;
        }
        if (files.size && Date.now() - savedAt > SAVE_EVERY) await saveList();
      } catch (e) {
        if (e instanceof DriveAuthError) throw e;
        result.failed.push({ name, reason: e instanceof Error ? e.message : "Something went wrong." });
      }
      tick();
    }

    for (const a of plan.folders.filter((x) => x.kind === "delete-here")) {
      await store.deleteForever([], [a.id]);
      result.removed++;
      tick();
    }

    // The new base: everything that now matches on both sides. Anything that failed keeps its old
    // entry, so it's tried again next time.
    const after = await store.snapshot();
    const next = emptyBase();
    for (const f of after.files) {
      const fp = fileFingerprint(syncedFile(f));
      const r = remote.files[f.id];
      if (r && fileFingerprint(r.meta) === fp) next.files[f.id] = fp;
      else if (memory.base.files[f.id]) next.files[f.id] = memory.base.files[f.id]!;
    }
    for (const f of after.folders) {
      const fp = folderFingerprint(f);
      const r = remote.folders[f.id];
      if (r && folderFingerprint(r) === fp) next.folders[f.id] = fp;
      else if (memory.base.folders[f.id]) next.folders[f.id] = memory.base.folders[f.id]!;
    }
    return { base: next, signature: librarySignature(after) };
  });

  await saveList();
  return { result, memory: { base, lastSyncedAt: Date.now(), cloud: { files: total || Object.keys(remote.files).length, account } }, signature };
}
