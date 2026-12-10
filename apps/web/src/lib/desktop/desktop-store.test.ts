import type { FileRecord } from "@crate/file-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { importFiles } from "@/lib/library/import";
import { ConflictError } from "@/lib/library/store";
import { DesktopStore } from "./desktop-store";
import { onDesktop, saveFile } from "./native";

/**
 * A stand-in for the Rust side (apps/desktop/src-tauri/src/lib.rs and store.rs). It checks the
 * argument names Tauri derives from the Rust parameters (snake_case → camelCase) and returns
 * errors in the same `{ kind, … }` shape, so a mismatch fails here.
 */
function fakeDesktop() {
  const files = new Map<string, string>();
  const folders = new Map<string, string>();
  const drafts = new Map<string, string>();
  const annotations = new Map<string, string>();
  const bytes = new Map<string, Uint8Array>();
  const staged = new Map<string, Uint8Array>();
  const saved = new Map<string, Uint8Array>();
  const fail = { putFiles: false };
  const keys = (args: unknown, expected: string[]) => {
    expect(Object.keys((args ?? {}) as object).sort()).toEqual([...expected].sort());
    return args as Record<string, unknown>;
  };
  const raw = (args: unknown, options: { headers?: Record<string, string> } | undefined, header: string) => {
    expect(args).toBeInstanceOf(Uint8Array);
    const value = options?.headers?.[header];
    expect(value).toBeTruthy();
    return { data: args as Uint8Array, value: value! };
  };
  const invoke = async (cmd: string, args: unknown, options?: { headers?: Record<string, string> }): Promise<unknown> => {
    switch (cmd) {
      case "lib_snapshot":
        return { files: [...files.values()].map((s) => JSON.parse(s)), folders: [...folders.values()].map((s) => JSON.parse(s)) };
      case "lib_put_files": {
        if (fail.putFiles) throw { kind: "failed", message: "The library database failed: disk full" };
        for (const r of keys(args, ["records"]).records as FileRecord[]) files.set(r.id, JSON.stringify(r));
        return null;
      }
      case "lib_put_folders":
        for (const r of keys(args, ["records"]).records as { id: string }[]) folders.set(r.id, JSON.stringify(r));
        return null;
      case "lib_put_bytes": {
        const { data, value } = raw(args, options, "x-crate-id");
        bytes.set(value, data);
        return null;
      }
      case "lib_stage_bytes": {
        const { data, value } = raw(args, options, "x-crate-id");
        staged.set(value, data);
        return null;
      }
      case "lib_commit_content": {
        const a = keys(args, ["id", "baseModifiedAt", "size", "sha256", "now"]);
        const current = JSON.parse(files.get(a.id as string)!) as FileRecord;
        if (current.modifiedAt !== a.baseModifiedAt) throw { kind: "conflict", current };
        bytes.set(a.id as string, staged.get(a.id as string)!);
        const next = { ...current, size: a.size, sha256: a.sha256, modifiedAt: Math.max(a.now as number, current.modifiedAt + 1) };
        files.set(current.id, JSON.stringify(next));
        return next;
      }
      case "lib_get_bytes": {
        const b = bytes.get(keys(args, ["id"]).id as string);
        if (!b) throw { kind: "notFound" };
        return b.slice().buffer;
      }
      case "lib_delete_bytes":
        bytes.delete(keys(args, ["id"]).id as string);
        return null;
      case "lib_get_draft": {
        const d = drafts.get(keys(args, ["fileId"]).fileId as string);
        return d ? JSON.parse(d) : null;
      }
      case "lib_put_draft": {
        const d = keys(args, ["draft"]).draft as { fileId: string };
        drafts.set(d.fileId, JSON.stringify(d));
        return null;
      }
      case "lib_delete_draft":
        drafts.delete(keys(args, ["fileId"]).fileId as string);
        return null;
      case "lib_get_annotations": {
        const d = annotations.get(keys(args, ["fileId"]).fileId as string);
        return d ? JSON.parse(d) : null;
      }
      case "lib_put_annotations": {
        const d = keys(args, ["set"]).set as { fileId: string };
        annotations.set(d.fileId, JSON.stringify(d));
        return null;
      }
      case "lib_delete_forever": {
        const a = keys(args, ["fileIds", "folderIds"]);
        for (const id of a.fileIds as string[]) {
          files.delete(id);
          drafts.delete(id);
          bytes.delete(id);
        }
        for (const id of a.folderIds as string[]) folders.delete(id);
        return null;
      }
      case "lib_erase_all":
        for (const m of [files, folders, drafts, bytes]) m.clear();
        return null;
      case "save_dialog":
        return keys(args, ["name"]).name === "cancel.txt" ? null : "g1";
      case "write_granted": {
        const { data, value } = raw(args, options, "x-crate-token");
        saved.set(value, data);
        return null;
      }
      default:
        throw new Error(`unexpected command ${cmd}`);
    }
  };
  return { invoke, files, bytes, saved, fail };
}

let fake: ReturnType<typeof fakeDesktop>;

beforeEach(() => {
  fake = fakeDesktop();
  Object.assign(globalThis, { isTauri: true, __TAURI_INTERNALS__: { invoke: (cmd: string, args: unknown, options: never) => fake.invoke(cmd, args, options), transformCallback: () => 0 } });
});
afterEach(() => {
  delete (globalThis as Record<string, unknown>).isTauri;
  delete (globalThis as Record<string, unknown>).__TAURI_INTERNALS__;
});

const text = async (b: Blob | null) => (b ? new TextDecoder().decode(await b.arrayBuffer()) : null);

describe("the Mac app's library", () => {
  it("is used only inside the Mac app", () => {
    expect(onDesktop()).toBe(true);
    delete (globalThis as Record<string, unknown>).isTauri;
    expect(onDesktop()).toBe(false);
  });

  it("imports through the shared import code and reads contents back", async () => {
    const store = await DesktopStore.open();
    const out = await importFiles(store, { files: [], folders: [] }, [new File(["hello"], "notes.txt", { type: "text/plain" })], { folderId: null });
    expect(out[0]).toMatchObject({ status: "added" });
    const snap = await store.snapshot();
    expect(snap.files).toHaveLength(1);
    expect(snap.files[0]).toMatchObject({ name: "notes.txt", storage: "disk", size: 5 });
    expect(await text(await store.getBytes(snap.files[0]!))).toBe("hello");
  });

  it("counts invalid records instead of hiding or fixing them", async () => {
    fake.files.set("bad", JSON.stringify({ id: "bad", name: "" }));
    const store = await DesktopStore.open();
    expect((await store.snapshot()).invalid).toBe(1);
  });

  it("removes written contents when the record can't be saved", async () => {
    const store = await DesktopStore.open();
    fake.fail.putFiles = true;
    const r = { id: "a", name: "a.txt", formatId: "txt", mime: "", size: 1, sha256: null, folderId: null, createdAt: 1, modifiedAt: 1, originalModifiedAt: null, openedAt: null, starred: false, trashedAt: null, storage: "disk" } satisfies FileRecord;
    await expect(store.addFile(r, new Blob(["x"]))).rejects.toThrow("disk full");
    expect(fake.bytes.has("a")).toBe(false);
  });

  it("saves in place and refuses to overwrite a newer save", async () => {
    const store = await DesktopStore.open();
    await importFiles(store, { files: [], folders: [] }, [new File(["v1"], "a.txt")], { folderId: null });
    const [rec] = (await store.snapshot()).files;
    const next = await store.writeContent(rec!, new Blob(["v2"]), rec!.modifiedAt, null);
    expect(next.modifiedAt).toBeGreaterThan(rec!.modifiedAt);
    expect(await text(await store.getBytes(next))).toBe("v2");
    await expect(store.writeContent(rec!, new Blob(["stale"]), rec!.modifiedAt, null)).rejects.toBeInstanceOf(ConflictError);
    expect(await text(await store.getBytes(next))).toBe("v2");
  });

  it("returns null for missing contents and handles drafts and deletes", async () => {
    const store = await DesktopStore.open();
    await importFiles(store, { files: [], folders: [] }, [new File(["x"], "a.txt")], { folderId: null });
    const [rec] = (await store.snapshot()).files;
    await store.putDraft({ fileId: rec!.id, kind: "text", data: "d", baseModifiedAt: 1, updatedAt: 2 });
    expect(await store.getDraft(rec!.id)).toMatchObject({ data: "d" });
    fake.bytes.clear();
    expect(await store.getBytes(rec!)).toBeNull();
    await store.deleteForever([rec!], []);
    expect((await store.snapshot()).files).toEqual([]);
    expect(await store.getDraft(rec!.id)).toBeNull();
  });

  it("stores PDF annotations through their own commands", async () => {
    const store = await DesktopStore.open();
    const set = { fileId: "f1", sha256: "ab", updatedAt: 1, annotations: [] };
    expect(await store.getAnnotations("f1")).toBeNull();
    await store.putAnnotations(set);
    expect(await store.getAnnotations("f1")).toEqual(set);
  });

  it("saves exports through the Save dialog", async () => {
    expect(await saveFile("report.md", new Blob(["# hi"]))).toBe(true);
    expect(new TextDecoder().decode(fake.saved.get("g1"))).toBe("# hi");
    expect(await saveFile("cancel.txt", new Blob(["x"]))).toBe(false);
  });

  it("turns command errors into readable Errors", async () => {
    const store = await DesktopStore.open();
    fake.fail.putFiles = true;
    const err = await store.putFiles([]).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toMatch(/disk full/);
    vi.restoreAllMocks();
  });
});
