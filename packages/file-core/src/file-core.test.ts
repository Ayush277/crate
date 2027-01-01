import { describe, expect, it } from "vitest";
import {
  copyName,
  detectFormat,
  formatBytes,
  formatForExtension,
  formatGroups,
  formats,
  getFormat,
  sanitizeName,
  sha256Hex,
  sniff,
  splitName,
  statusLabel,
  uniqueName,
  unknownFormat,
  validateName,
} from "./index.ts";

const bytes = (...v: number[]) => new Uint8Array(v);
const text = (s: string) => new TextEncoder().encode(s);
const zipHead = bytes(0x50, 0x4b, 0x03, 0x04, 0x14, 0x00);
function odfHead(kind: string) {
  const b = new Uint8Array(120);
  b.set([0x50, 0x4b, 0x03, 0x04]);
  b.set(text("mimetype"), 30);
  b.set(text(`application/vnd.oasis.opendocument.${kind}`), 38);
  return b;
}

describe("format registry", () => {
  it("has unique ids and extensions", () => {
    const ids = formats.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
    const exts = formats.flatMap((f) => f.extensions);
    expect(new Set(exts).size).toBe(exts.length);
  });

  it("claims exactly the capabilities this build has tested", () => {
    const viewable = ["pdf", "png", "jpeg", "gif", "webp", "svg", "heic", "plan", "canvas", "doc", "ppt", "epub", "cratelock", "odt", "odp", "sqlite", "m4a", "weba", "txt", "log", "md", "json", "yaml", "xml", "sql", "source", "csv", "tsv", "xlsx", "xls", "ods", "docx", "cratedoc", "pptx", "zip", "mp3", "wav", "ogg", "mp4", "webm"];
    const editable = ["pdf", "plan", "canvas", "cratelock", "txt", "log", "md", "json", "yaml", "xml", "sql", "source", "csv", "tsv", "xlsx", "xls", "ods", "docx", "cratedoc", "pptx"];
    const exportable = ["sqlite", "csv", "tsv", "xlsx", "xls", "ods", "docx", "cratedoc"];
    for (const f of [...formats, unknownFormat]) {
      expect(statusLabel(f.support.import)).toBe("Available");
      expect(statusLabel(f.support.view) === "Available", `${f.id} view`).toBe(viewable.includes(f.id));
      expect(statusLabel(f.support.edit) === "Available", `${f.id} edit`).toBe(editable.includes(f.id));
      expect(statusLabel(f.support.export) === "Available", `${f.id} export`).toBe(exportable.includes(f.id));
      expect(f.processing).toBe("local");
    }
  });

  it("looks up by extension case-insensitively and falls back to unknown", () => {
    expect(formatForExtension("XLSX")?.id).toBe("xlsx");
    expect(formatForExtension("nope")).toBeUndefined();
    expect(getFormat("missing")).toBe(unknownFormat);
  });

  it("groups formats for the public plan", () => {
    const g = formatGroups();
    expect(g.find((x) => x.name === "Images")?.extensions).toEqual(["png", "jpg", "jpeg", "gif", "webp"]);
    expect(g.at(-1)?.name).toBe("Other files");
  });
});

describe("sniff", () => {
  it.each([
    ["pdf", text("%PDF-1.7\n")],
    ["png", bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)],
    ["jpeg", bytes(0xff, 0xd8, 0xff, 0xe0)],
    ["gif", text("GIF89a")],
    ["webp", text("RIFF\0\0\0\0WEBP")],
    ["wav", text("RIFF\0\0\0\0WAVE")],
    ["zip", zipHead],
    ["ole2", bytes(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1)],
    ["mp3", text("ID3\x04")],
    ["ogg", text("OggS")],
    ["mp4", text("\0\0\0\x18ftypmp42")],
    ["webm", bytes(0x1a, 0x45, 0xdf, 0xa3)],
    ["text", text("héllo, wörld")],
    ["binary", bytes(0x00, 0x01, 0x02, 0xfe)],
  ] as const)("recognises %s", (sig, head) => {
    expect(sniff(head)).toBe(sig);
  });

  it("returns null for empty input and accepts a cut-off UTF-8 character", () => {
    expect(sniff(new Uint8Array())).toBeNull();
    const cut = text("abc €").slice(0, -1);
    expect(sniff(cut)).toBe("text");
  });
});

describe("detectFormat", () => {
  it("confirms when name and contents agree", () => {
    expect(detectFormat("report.pdf", text("%PDF-1.4"))).toEqual({ format: getFormat("pdf"), confidence: "confirmed" });
    expect(detectFormat("data.CSV", text("a,b\n1,2"))).toMatchObject({ format: { id: "csv" }, confidence: "confirmed" });
    expect(detectFormat("book.xlsx", zipHead)).toMatchObject({ format: { id: "xlsx" }, confidence: "confirmed" });
  });

  it("warns when the extension lies", () => {
    const d = detectFormat("invoice.pdf", bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a));
    expect(d.format.id).toBe("png");
    expect(d.warning).toBe("Named .pdf but contains a PNG image.");
    const t = detectFormat("photo.jpg", text("just some notes"));
    expect(t.format.id).toBe("txt");
    expect(t.warning).toMatch(/Named \.jpg but contains plain text/);
  });

  it("does not guess between zip-based office formats", () => {
    const d = detectFormat("deck.docx", zipHead);
    expect(d).toMatchObject({ format: { id: "docx" }, confidence: "confirmed" });
    expect(detectFormat("archive", zipHead).format.id).toBe("zip");
  });

  it("reads OpenDocument mimetype entries", () => {
    expect(detectFormat("sheet.ods", odfHead("spreadsheet"))).toMatchObject({ format: { id: "ods" }, confidence: "confirmed" });
    expect(detectFormat("noext", odfHead("text")).format.id).toBe("odt");
    expect(detectFormat("sheet.ods", odfHead("text")).warning).toMatch(/Named \.ods but contains an OpenDocument text/);
  });

  it("classifies extensionless text by content", () => {
    expect(detectFormat("payload", text('  {"a":1}')).format.id).toBe("json");
    expect(detectFormat("feed", text("<?xml version='1.0'?>")).format.id).toBe("xml");
    expect(detectFormat("README", text("hello")).format.id).toBe("txt");
  });

  it("treats unknown binaries and empty files honestly", () => {
    expect(detectFormat("blob.bin", bytes(0, 1, 2, 3))).toEqual({ format: unknownFormat, confidence: "content" });
    expect(detectFormat("empty.json", new Uint8Array())).toEqual({ format: getFormat("json"), confidence: "empty" });
    const fake = detectFormat("notes.txt", bytes(0, 1, 2, 3));
    expect(fake.format).toBe(unknownFormat);
    expect(fake.warning).toBe("Named .txt but the contents are not plain text.");
  });
});

describe("names", () => {
  it("splits names", () => {
    expect(splitName("a.tar.GZ")).toEqual({ base: "a.tar", ext: "gz" });
    expect(splitName(".env")).toEqual({ base: ".env", ext: "" });
    expect(splitName("trailing.")).toEqual({ base: "trailing.", ext: "" });
  });

  it("sanitises unsafe names", () => {
    expect(sanitizeName("../../etc/passwd")).toBe("..-..-etc-passwd");
    expect(sanitizeName("a\u0000b\nc.txt")).toBe("abc.txt");
    expect(sanitizeName("  lots   of   space .md ")).toBe("lots of space .md");
    expect(sanitizeName("...")).toBe("Untitled");
    const long = sanitizeName(`${"x".repeat(300)}.pdf`);
    expect(long).toHaveLength(200);
    expect(long.endsWith(".pdf")).toBe(true);
  });

  it("validates typed names", () => {
    expect(validateName(" ")).toBe("Enter a name.");
    expect(validateName("a/b")).toMatch(/can't contain/);
    expect(validateName("..")).toMatch(/only dots/);
    expect(validateName("fine.txt")).toBeNull();
  });

  it("makes unique and copy names", () => {
    expect(uniqueName("a.txt", ["b.txt"])).toBe("a.txt");
    expect(uniqueName("a.txt", ["A.TXT", "a (2).txt"])).toBe("a (3).txt");
    expect(uniqueName("a (2).txt", ["a (2).txt"])).toBe("a (3).txt");
    expect(uniqueName("Folder", ["folder"])).toBe("Folder (2)");
    expect(copyName("r.pdf", ["r.pdf"])).toBe("r copy.pdf");
    expect(copyName("r.pdf", ["r.pdf", "r copy.pdf"])).toBe("r copy (2).pdf");
  });
});

describe("bytes", () => {
  it("formats sizes in decimal units", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(999)).toBe("999 B");
    expect(formatBytes(248_000)).toBe("248 KB");
    expect(formatBytes(1_800_000)).toBe("1.8 MB");
    expect(formatBytes(42_700_000)).toBe("43 MB");
  });

  it("hashes with SHA-256", async () => {
    expect(await sha256Hex(text("abc"))).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});

import { countLines, decodeText, lineColAt } from "./index.ts";

describe("text decoding", () => {
  it("decodes UTF-8, strips BOMs and honours UTF-16", () => {
    expect(decodeText(text("héllo"))).toMatchObject({ text: "héllo", encoding: "utf-8", fallback: false, truncated: false });
    expect(decodeText(new Uint8Array([0xef, 0xbb, 0xbf, 0x61]))).toMatchObject({ text: "a", encoding: "utf-8" });
    expect(decodeText(new Uint8Array([0xff, 0xfe, 0x61, 0x00, 0x62, 0x00]))).toMatchObject({ text: "ab", encoding: "utf-16le" });
    expect(decodeText(new Uint8Array([0xfe, 0xff, 0x00, 0x61]))).toMatchObject({ text: "a", encoding: "utf-16be" });
  });

  it("falls back to Windows-1252 instead of replacing bytes", () => {
    expect(decodeText(new Uint8Array([0x63, 0x61, 0x66, 0xe9]))).toMatchObject({ text: "café", encoding: "windows-1252", fallback: true });
  });

  it("truncates at the limit without breaking on a cut character", () => {
    const d = decodeText(text("ab€"), 3);
    expect(d).toMatchObject({ text: "ab", truncated: true, encoding: "utf-8" });
  });

  it("finds line and column, and counts lines", () => {
    expect(lineColAt("ab\ncd", 4)).toEqual({ line: 2, column: 2 });
    expect(lineColAt("x", 0)).toEqual({ line: 1, column: 1 });
    expect(countLines("")).toBe(0);
    expect(countLines("a\nb\n")).toBe(2);
    expect(countLines("a\nb")).toBe(2);
  });
});

describe("legacy text detection", () => {
  it("treats Windows-1252 text as text and control-heavy bytes as binary", () => {
    expect(sniff(new Uint8Array([0x63, 0x61, 0x66, 0xe9, 0x0a]))).toBe("text");
    expect(sniff(new Uint8Array([0x01, 0x02, 0x03, 0xe9, 0x41]))).toBe("binary");
    expect(sniff(new Uint8Array([0x41, 0x81, 0x42]))).toBe("binary");
    expect(detectFormat("legacy.txt", new Uint8Array([0x63, 0x61, 0x66, 0xe9])).format.id).toBe("txt");
    expect(detectFormat("x.txt", new Uint8Array([0x7f, 0x45, 0x4c, 0x46, 0, 1, 2, 3])).warning).toBe("Named .txt but the contents are not plain text.");
  });
});
