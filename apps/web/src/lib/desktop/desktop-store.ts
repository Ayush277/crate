import type { AnnotationSet, FileRecord, Folder } from "@crate/file-core";
import { ConflictError, validateRecords, type Draft, type LibraryBackend, type Snapshot } from "@/lib/library/store";
import { bytesOf, call, commandError } from "./native";
import { invoke } from "@tauri-apps/api/core";

/**
 * The Mac app's library: records in SQLite and contents as files in
 * ~/Library/Application Support/<app>/library, through Crate's own Rust commands.
 * Behaves like the browser's LibraryStore, including conflict checks on save.
 */
export class DesktopStore implements LibraryBackend {
  readonly bytes = { kind: "disk" as const };

  static async open(): Promise<DesktopStore> {
    const store = new DesktopStore();
    await store.snapshot();
    return store;
  }

  close() {}

  async snapshot(): Promise<Snapshot & { invalid: number }> {
    const raw = await call<{ files: unknown[]; folders: unknown[] }>("lib_snapshot");
    return validateRecords(raw.files, raw.folders);
  }

  /** Writes contents first, then the record, so a record never points at missing contents. */
  async addFile(record: FileRecord, data: Blob): Promise<void> {
    await call("lib_put_bytes", await bytesOf(data), { headers: { "x-crate-id": record.id } });
    try {
      await this.putFiles([record]);
    } catch (e) {
      await call("lib_delete_bytes", { id: record.id }).catch(() => {});
      throw e;
    }
  }

  async writeContent(record: FileRecord, data: Blob, baseModifiedAt: number, sha256: string | null): Promise<FileRecord> {
    await call("lib_stage_bytes", await bytesOf(data), { headers: { "x-crate-id": record.id } });
    try {
      const next = await invoke<unknown>("lib_commit_content", { id: record.id, baseModifiedAt, size: data.size, sha256, now: Date.now() });
      const { files } = validateRecords([next], []);
      if (!files[0]) throw new Error("The saved record isn't valid.");
      return files[0];
    } catch (e) {
      if (e && typeof e === "object" && "kind" in e && e.kind === "conflict" && "current" in e) {
        const { files } = validateRecords([e.current], []);
        if (files[0]) throw new ConflictError(files[0]);
      }
      throw commandError(e);
    }
  }

  async getDraft(fileId: string): Promise<Draft | null> {
    return call<Draft | null>("lib_get_draft", { fileId });
  }

  async putDraft(draft: Draft): Promise<void> {
    await call("lib_put_draft", { draft });
  }

  async deleteDraft(fileId: string): Promise<void> {
    await call("lib_delete_draft", { fileId });
  }

  async getAnnotations(fileId: string): Promise<unknown> {
    return call<unknown>("lib_get_annotations", { fileId });
  }

  async putAnnotations(set: AnnotationSet): Promise<void> {
    await call("lib_put_annotations", { set });
  }

  async deleteAnnotations(fileId: string): Promise<void> {
    await call("lib_delete_annotations", { fileId });
  }

  async putFiles(records: FileRecord[]): Promise<void> {
    await call("lib_put_files", { records });
  }

  async putFolders(folders: Folder[]): Promise<void> {
    await call("lib_put_folders", { records: folders });
  }

  async getBytes(record: FileRecord): Promise<Blob | null> {
    try {
      return new Blob([await invoke<ArrayBuffer>("lib_get_bytes", { id: record.id })]);
    } catch (e) {
      if (e && typeof e === "object" && "kind" in e && e.kind === "notFound") return null;
      throw commandError(e);
    }
  }

  async deleteForever(files: FileRecord[], folderIds: string[]): Promise<void> {
    await call("lib_delete_forever", { fileIds: files.map((f) => f.id), folderIds });
  }

  async eraseAll(): Promise<void> {
    await call("lib_erase_all");
  }
}
