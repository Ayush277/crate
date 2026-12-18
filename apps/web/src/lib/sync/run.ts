import { fileRecordSchema, folderSchema, type FileRecord } from "@crate/file-core";
import type { LibraryBackend } from "@/lib/library/store";
import { download, DriveAuthError, ensureFolder, findByName, rename, trash, upload } from "./drive";
import { emptyBase, emptyManifest, fileFingerprint, folderFingerprint, librarySignature, planSync, syncedFile, type Base, type Manifest } from "./plan";

const MANIFEST_NAME = "crate-library.json";

/** What this computer remembers between syncs, per Crate account. */
export interface SyncMemory {
  base: Base;
  lastSyncedAt: number | null;
}

export interface SyncResult {
  sent: number;
  received: number;
  removed: number;
  failed: { name: string; reason: string }[];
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
 * (planSync), sends and fetches files, then saves the updated list. A file that fails is reported and
 * left for next time; losing Drive access stops the sync.
 */
export async function runSync(
  withBackend: <T>(fn: (store: LibraryBackend) => Promise<T>) => Promise<T>,
  memory: SyncMemory,
  onProgress?: (p: SyncProgress) => void,
): Promise<{ result: SyncResult; memory: SyncMemory; signature: string }> {
  const folderId = await ensureFolder();
  const manifestFile = await findByName(folderId, MANIFEST_NAME);
  const remote = manifestFile ? parseManifest(JSON.parse(await (await download(manifestFile.id)).text())) : emptyManifest();
  const result: SyncResult = { sent: 0, received: 0, removed: 0, failed: [] };
  let changedRemote = !manifestFile;

  const { base, signature } = await withBackend(async (store) => {
    const local = await store.snapshot();
    const plan = planSync(local, remote, memory.base);
    const hereFiles = new Map(local.files.map((f) => [f.id, f]));
    const hereFolders = new Map(local.folders.map((f) => [f.id, f]));
    const total = plan.files.length + plan.folders.length;
    let done = 0;
    const tick = () => onProgress?.({ done: ++done, total });
    onProgress?.({ done, total });

    // Folders first, so files arriving here have somewhere to go.
    for (const a of plan.folders.filter((x) => x.kind !== "delete-here")) {
      if (a.kind === "upload") {
        remote.folders[a.id] = hereFolders.get(a.id)!;
        delete remote.deleted[a.id];
        changedRemote = true;
      } else if (a.kind === "download") {
        const f = folderSchema.safeParse(remote.folders[a.id]);
        if (f.success) {
          await store.putFolders([f.data]);
          result.received++;
        }
      } else {
        delete remote.folders[a.id];
        remote.deleted[a.id] = Date.now();
        changedRemote = true;
      }
      tick();
    }

    for (const a of plan.files) {
      const here = hereFiles.get(a.id);
      const there = remote.files[a.id];
      const name = here?.name ?? there?.meta.name ?? "A file";
      try {
        if (a.kind === "upload" && here) {
          let driveId = there?.driveId;
          const props = { crateId: here.id };
          if (a.content || !driveId) {
            const bytes = await store.getBytes(here);
            if (!bytes) throw new Error("Its contents are missing on this computer.");
            driveId = await upload(bytes, { ...(driveId ? { id: driveId } : {}), name: here.name, mime: here.mime, folderId, appProperties: props });
          } else if (there && there.meta.name !== here.name) await rename(driveId, here.name);
          remote.files[a.id] = { meta: syncedFile(here), driveId };
          delete remote.deleted[a.id];
          changedRemote = true;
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
        } else if (a.kind === "delete-here" && here) {
          await store.deleteForever([here], []);
          result.removed++;
        } else if (a.kind === "delete-there" && there) {
          await trash(there.driveId);
          delete remote.files[a.id];
          remote.deleted[a.id] = Date.now();
          changedRemote = true;
          result.removed++;
        }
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

  if (changedRemote) {
    remote.updatedAt = Date.now();
    await upload(new Blob([JSON.stringify(remote)], { type: "application/json" }), { ...(manifestFile ? { id: manifestFile.id } : {}), name: MANIFEST_NAME, mime: "application/json", folderId });
  }
  return { result, memory: { base, lastSyncedAt: Date.now() }, signature };
}
