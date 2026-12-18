import { describe, expect, it } from "vitest";
import type { FileRecord, Folder } from "@crate/file-core";
import { emptyBase, emptyManifest, fileFingerprint, folderFingerprint, planSync, syncedFile, type Base, type Manifest } from "./plan";

const file = (id: string, over: Partial<FileRecord> = {}): FileRecord => ({
  id,
  name: `${id}.txt`,
  formatId: "txt",
  mime: "text/plain",
  size: 3,
  sha256: "a".repeat(64),
  folderId: null,
  createdAt: 1,
  modifiedAt: 1,
  originalModifiedAt: null,
  openedAt: null,
  starred: false,
  trashedAt: null,
  storage: "idb",
  ...over,
});
const folder = (id: string, over: Partial<Folder> = {}): Folder => ({ id, name: id, parentId: null, createdAt: 1, trashedAt: null, ...over });

function synced(files: FileRecord[], folders: Folder[] = []): { remote: Manifest; base: Base } {
  const remote = emptyManifest();
  const base = emptyBase();
  for (const f of files) {
    remote.files[f.id] = { meta: syncedFile(f), driveId: `d-${f.id}` };
    base.files[f.id] = fileFingerprint(syncedFile(f));
  }
  for (const f of folders) {
    remote.folders[f.id] = f;
    base.folders[f.id] = folderFingerprint(f);
  }
  return { remote, base };
}

describe("planSync", () => {
  it("does nothing when both sides match the last sync", () => {
    const a = file("a");
    const { remote, base } = synced([a], [folder("f")]);
    expect(planSync({ files: [a], folders: [folder("f")] }, remote, base)).toEqual({ files: [], folders: [] });
  });

  it("ignores what only matters on one computer (where bytes live, when opened)", () => {
    const a = file("a");
    const { remote, base } = synced([a]);
    expect(planSync({ files: [{ ...a, storage: "opfs", openedAt: 99 }], folders: [] }, remote, base).files).toEqual([]);
  });

  it("sends new files here and takes new files from elsewhere", () => {
    const { remote, base } = synced([]);
    remote.files.b = { meta: syncedFile(file("b")), driveId: "d-b" };
    expect(planSync({ files: [file("a")], folders: [] }, remote, base).files).toEqual([
      { kind: "upload", id: "a", content: true },
      { kind: "download", id: "b", content: true },
    ]);
  });

  it("sends a rename without the contents", () => {
    const a = file("a");
    const { remote, base } = synced([a]);
    expect(planSync({ files: [{ ...a, name: "new.txt" }], folders: [] }, remote, base).files).toEqual([{ kind: "upload", id: "a", content: false }]);
  });

  it("takes an edit made elsewhere, with its contents", () => {
    const a = file("a");
    const { remote, base } = synced([a]);
    remote.files.a!.meta = { ...remote.files.a!.meta, sha256: "b".repeat(64), modifiedAt: 5 };
    expect(planSync({ files: [a], folders: [] }, remote, base).files).toEqual([{ kind: "download", id: "a", content: true }]);
  });

  it("lets the newer change win when both sides changed", () => {
    const a = file("a");
    const { remote, base } = synced([a]);
    remote.files.a!.meta = { ...remote.files.a!.meta, name: "there.txt", modifiedAt: 9 };
    expect(planSync({ files: [{ ...a, name: "here.txt", modifiedAt: 5 }], folders: [] }, remote, base).files[0]?.kind).toBe("download");
    expect(planSync({ files: [{ ...a, name: "here.txt", modifiedAt: 12 }], folders: [] }, remote, base).files[0]?.kind).toBe("upload");
  });

  it("deletes there what was deleted here, and here what was deleted there", () => {
    const a = file("a");
    const b = file("b");
    const { remote, base } = synced([a, b]);
    delete remote.files.b;
    remote.deleted.b = 7;
    expect(planSync({ files: [b], folders: [] }, remote, base).files).toEqual([
      { kind: "delete-here", id: "b" },
      { kind: "delete-there", id: "a" },
    ]);
  });

  it("keeps a file edited here after it was deleted elsewhere", () => {
    const b = file("b");
    const { remote, base } = synced([b]);
    delete remote.files.b;
    remote.deleted.b = 7;
    expect(planSync({ files: [{ ...b, starred: true }], folders: [] }, remote, base).files).toEqual([{ kind: "upload", id: "b", content: true }]);
  });

  it("treats folders the same way", () => {
    const { remote, base } = synced([], [folder("f"), folder("g")]);
    remote.folders.f = folder("f", { name: "Renamed" });
    expect(planSync({ files: [], folders: [folder("f")] }, remote, base).folders).toEqual([
      { kind: "download", id: "f" },
      { kind: "delete-there", id: "g" },
    ]);
  });
});
