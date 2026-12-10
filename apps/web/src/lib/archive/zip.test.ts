import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { extractEntry, extractPlan, listZip, safeSegments, ZipError } from "./zip";

const toBlob = (b: Uint8Array) => new Blob([b as BlobPart]);

async function make(build: (z: JSZip) => void, platform: "DOS" | "UNIX" = "DOS"): Promise<Uint8Array> {
  const z = new JSZip();
  build(z);
  return z.generateAsync({ type: "uint8array", compression: "DEFLATE", platform });
}

/** Finds the central directory header for `name` and lets a test corrupt its fields. */
function patchCentral(bytes: Uint8Array, name: string, patch: (v: DataView, at: number) => void): Uint8Array {
  const out = bytes.slice();
  const v = new DataView(out.buffer);
  const enc = new TextEncoder().encode(name);
  for (let i = 0; i + 46 < out.length; i++) {
    if (v.getUint32(i, true) !== 0x02014b50) continue;
    const len = v.getUint16(i + 28, true);
    if (len === enc.length && enc.every((c, k) => out[i + 46 + k] === c)) {
      patch(v, i);
      return out;
    }
  }
  throw new Error(`no entry ${name}`);
}

describe("ZIP archives", () => {
  it("lists folders and files with sizes, dates and UTF-8 names", async () => {
    const zip = await make((z) => {
      z.file("docs/readme.txt", "hello world", { date: new Date(2026, 5, 1, 12, 30, 0) });
      z.file("docs/notes/ünïcode.md", "# hi");
      z.file("data.csv", "a,b\n1,2\n");
    });
    const list = await listZip(toBlob(zip));
    const paths = list.entries.map((e) => e.path).sort();
    expect(paths).toEqual(["data.csv", "docs/", "docs/notes/", "docs/notes/ünïcode.md", "docs/readme.txt"]);
    const readme = list.entries.find((e) => e.path === "docs/readme.txt")!;
    expect(readme).toMatchObject({ size: 11, dir: false, issue: null, segments: ["docs", "readme.txt"] });
    expect(readme.modified?.getFullYear()).toBe(2026);
    expect(list.entries.find((e) => e.path === "docs/")!.dir).toBe(true);
    expect(list.totalSize).toBe(11 + 4 + 8);
    expect(await (await extractEntry(toBlob(zip), readme)).text()).toBe("hello world");
  });

  it("never extracts paths that escape the folder", async () => {
    for (const bad of ["../evil.txt", "a/../../evil.txt", "/etc/passwd", "C:/Windows/x.dll", "a\\..\\..\\b", "bad\u0000name"]) expect(safeSegments(bad), bad).toBeNull();
    expect(safeSegments("./a//b/./c.txt")).toEqual(["a", "b", "c.txt"]);

    const zip = await make((z) => z.file("x/../../evil.txt", "boom"));
    const list = await listZip(toBlob(zip));
    const evil = list.entries.find((e) => e.path.endsWith("evil.txt"))!;
    expect(evil.issue).toBe("unsafe-path");
    await expect(extractEntry(toBlob(zip), evil)).rejects.toBeInstanceOf(ZipError);
    expect(extractPlan(list).files.map((e) => e.path)).not.toContain(evil.path);
  });

  it("skips symbolic links and encrypted or unknown-method entries", async () => {
    const zip = await make((z) => {
      z.file("link", "/etc/passwd", { unixPermissions: 0o120777 });
      z.file("locked.txt", "secret");
      z.file("odd.txt", "odd");
    }, "UNIX");
    let patched = patchCentral(zip, "locked.txt", (v, at) => v.setUint16(at + 8, v.getUint16(at + 8, true) | 1, true));
    patched = patchCentral(patched, "odd.txt", (v, at) => v.setUint16(at + 10, 12, true));
    const list = await listZip(toBlob(patched));
    const issue = (p: string) => list.entries.find((e) => e.path === p)!.issue;
    expect(issue("link")).toBe("link");
    expect(issue("locked.txt")).toBe("encrypted");
    expect(issue("odd.txt")).toBe("method");
    expect(extractPlan(list).skipped).toHaveLength(3);
  });

  it("stops inflating when an entry expands past its declared size", async () => {
    const zip = await make((z) => z.file("zeros.bin", new Uint8Array(1_000_000)));
    const lying = patchCentral(zip, "zeros.bin", (v, at) => v.setUint32(at + 24, 1000, true));
    const entry = (await listZip(toBlob(lying))).entries[0]!;
    await expect(extractEntry(toBlob(lying), entry)).rejects.toThrow(/expands to more than it declares/);
  });

  it("flags likely zip bombs from their declared sizes", async () => {
    const zip = await make((z) => z.file("bomb.bin", "tiny"));
    const bomb = patchCentral(zip, "bomb.bin", (v, at) => v.setUint32(at + 24, 150 * 1024 * 1024, true));
    expect((await listZip(toBlob(bomb))).entries[0]!.issue).toBe("bomb");
    const huge = patchCentral(zip, "bomb.bin", (v, at) => v.setUint32(at + 24, 300 * 1024 * 1024, true));
    expect((await listZip(toBlob(huge))).entries[0]!.issue).toBe("too-large");
  });

  it("rejects damaged data and damaged archives", async () => {
    const zip = await make((z) => z.file("a.txt", "some text here"));
    const badCrc = patchCentral(zip, "a.txt", (v, at) => v.setUint32(at + 16, 12345, true));
    const entry = (await listZip(toBlob(badCrc))).entries[0]!;
    await expect(extractEntry(toBlob(badCrc), entry)).rejects.toThrow(/checksum/);
    await expect(listZip(toBlob(zip.subarray(0, zip.length - 30)))).rejects.toMatchObject({ title: "This archive couldn't be read" });
    await expect(listZip(new Blob(["not a zip at all, just some text that is long enough"]))).rejects.toBeInstanceOf(ZipError);
  });

  it("limits Extract all", async () => {
    const zip = await make((z) => {
      for (let i = 0; i < 501; i++) z.file(`f${i}.txt`, "x");
    });
    expect(extractPlan(await listZip(toBlob(zip))).refuse).toMatch(/up to 500/);
  });
});
