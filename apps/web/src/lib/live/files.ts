import type { Annotation, FileRecord } from "@crate/file-core";
import { encodeStateVector, type Doc as YDoc } from "yjs";
import { flushFile, isOpen } from "@/lib/editing/bus";
import type { Meta } from "./keys";
import { EDIT_LINK_ENDED } from "./edit-socket";
import type { LiveProvider } from "./provider";
import { acquire, FIELD, inviteOf, release, type LiveFile } from "./rooms";

/** A file on its way into a shared document, and back out of one. For live editing and Edit links alike. */

/** Reads a file and returns what fills an empty shared document with it. `marks` are the PDF's own, as stored. */
export async function seedFrom(file: FileRecord, kind: Meta["kind"], blob: Blob, marks: () => Promise<unknown>, maxPdf: number): Promise<(doc: YDoc) => void> {
  if (kind === "doc" || kind === "word") {
    const [{ parseDoc, docExtensions }, { getSchema, generateJSON }, { prosemirrorJSONToYXmlFragment }] = await Promise.all([import("@/lib/docs/schema"), import("@tiptap/core"), import("@tiptap/y-tiptap")]);
    let content;
    if (kind === "word") {
      const { importDocx } = await import("@/lib/docs/word");
      content = generateJSON((await importDocx(new Uint8Array(await blob.arrayBuffer()))).html, docExtensions());
    } else {
      const parsed = parseDoc(await blob.text());
      if (!parsed.ok) throw new Error(parsed.message);
      content = parsed.doc.content;
    }
    const schema = getSchema(docExtensions());
    return (doc) => void prosemirrorJSONToYXmlFragment(schema, content, doc.getXmlFragment(FIELD.doc));
  }
  if (kind === "sheet") {
    const [{ readBook, SHEET_FORMATS }, { seedBook }] = await Promise.all([import("@/lib/sheets/book"), import("./content")]);
    const loaded = await readBook(new Uint8Array(await blob.arrayBuffer()), SHEET_FORMATS[file.formatId] ?? "csv");
    return (doc) => seedBook(doc, loaded.model);
  }
  if (kind === "pdf") {
    const [{ seedPdf }, { parseAnnotationSet }] = await Promise.all([import("./content"), import("@crate/file-core")]);
    if (blob.size > maxPdf) throw new Error(`This PDF is over ${Math.round(maxPdf / 1024 / 1024)} MB. Make it smaller first (PDF tools → Make smaller).`);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const list = parseAnnotationSet(await marks()).set?.annotations ?? [];
    return (doc) => seedPdf(doc, bytes, list);
  }
  const text = await blob.text();
  return (doc) => doc.getText(FIELD.text).insert(0, text);
}

const EXT = { doc: ".cratedoc", word: ".docx", md: ".md", txt: ".txt", sheet: ".xlsx", pdf: ".pdf" } as const;

/** This person's own copy of a shared document, as a file. Given the file they had, a Word or Excel file keeps what the shared copy doesn't carry. */
export async function fileFrom(doc: YDoc, meta: Meta, had?: Blob): Promise<{ name: string; blob: Blob }> {
  let blob: Blob;
  let ext: string = EXT[meta.kind];
  // Nobody in between chooses anything here: the name comes from the encrypted details, kept to a safe file name.
  const base = [...meta.name].filter((ch) => ch >= " " && !'\\/:*?"<>|'.includes(ch)).join("").trim() || "Shared file";
  if (meta.kind === "doc" || meta.kind === "word") {
    const [{ yXmlFragmentToProsemirrorJSON }, { serializeDoc }] = await Promise.all([import("@tiptap/y-tiptap"), import("@/lib/docs/schema")]);
    const content = yXmlFragmentToProsemirrorJSON(doc.getXmlFragment(FIELD.doc));
    const into = meta.kind === "word" && had ? await import("@/lib/docs/word-keep").then(async (m) => m.saveDocxKeeping((await m.openDocxForEditing(new Uint8Array(await had.arrayBuffer()))).base, content)).catch(() => null) : null;
    blob = into ?? (meta.kind === "word" ? (await (await import("@/lib/docs/word")).exportDocx(content, base.replace(/\.docx$/i, ""))).blob : serializeDoc(content));
  } else if (meta.kind === "sheet") {
    const [{ bookFromDoc }, { writeBook, readBook, mimeFor }] = await Promise.all([import("./content"), import("@/lib/sheets/book")]);
    const book = bookFromDoc(doc);
    if (!book) throw new Error("The spreadsheet hasn't arrived yet. Wait a moment and try again.");
    ext = book.source === "csv" ? ".csv" : book.source === "tsv" ? ".tsv" : ".xlsx";
    blob = new Blob([writeBook(book, had ? readBook(new Uint8Array(await had.arrayBuffer()), book.source).base : null)], { type: mimeFor[book.source] });
  } else if (meta.kind === "pdf") {
    const bytes = (await import("./content")).pdfFromDoc(doc);
    if (!bytes) throw new Error("The PDF is still arriving. Wait a moment and try again.");
    blob = new Blob([bytes], { type: "application/pdf" });
  } else {
    blob = new Blob([doc.getText(FIELD.text).toString()], { type: meta.kind === "md" ? "text/markdown" : "text/plain" });
    // Text and code keep their own extension (.json, .sql, .yaml…).
    if (meta.kind === "txt" && /\.[a-z0-9]{1,8}$/i.test(base)) ext = "";
  }
  return { name: !ext || base.toLowerCase().endsWith(ext) ? base : `${base}${ext}`, blob };
}

/** Waits until the shared copy has arrived. Rejects with the reason, in words, when it won't. */
export function arrived(p: LiveProvider, ms = 30_000): Promise<void> {
  return new Promise((resolve, reject) => {
    const end = (error?: string) => {
      clearTimeout(t);
      off();
      if (error) reject(new Error(error));
      else resolve();
    };
    const look = () => {
      if (p.status === "live") end();
      else if (p.status === "gone") end(p.link ? EDIT_LINK_ENDED : (p.error ?? "It has ended."));
      else if (p.status === "denied" || p.status === "closed") end(p.error ?? "It couldn't be opened.");
    };
    const t = setTimeout(() => end(p.error ?? "It's taking too long. Check the connection and try again."), ms);
    const off = p.subscribe(look);
    look();
  });
}

/** What of the library is needed to write into a file. */
interface Keeps {
  getBytes: (file: FileRecord) => Promise<Blob | null>;
  saveContent: (file: FileRecord, data: Blob, baseModifiedAt: number) => Promise<unknown>;
  annotations: { put: (set: { fileId: string; sha256: string | null; annotations: Annotation[]; updatedAt: number }) => Promise<unknown> };
}

/**
 * Puts everyone's changes into this person's own file, before the link to it is let go of. While it's
 * open its editor does that; otherwise the changes may have come in without the file being opened since.
 * Returns the file's new contents when it wrote them.
 */
export async function bringIn(rec: LiveFile, file: FileRecord, lib: Keeps): Promise<Blob | null> {
  if (isOpen(file.id)) return flushFile(file.id).then(() => null);
  const p = acquire(inviteOf(rec));
  try {
    // Offline or ended, what had come in before is still there.
    await arrived(p, 10_000).catch(() => undefined);
    if (encodeStateVector(p.doc).length <= 1) return null;
    if (rec.kind === "pdf") {
      const { marksFromDoc } = await import("./content");
      await lib.annotations.put({ fileId: file.id, sha256: file.sha256 ?? null, annotations: marksFromDoc<Annotation>(p.doc), updatedAt: Date.now() });
      return null;
    }
    const had = await lib.getBytes(file);
    if (!had) return null;
    const { blob } = await fileFrom(p.doc, { name: file.name, kind: rec.kind }, had);
    if (blob.size === had.size && (await blob.text()) === (await had.text())) return null;
    await lib.saveContent(file, blob, file.modifiedAt);
    return blob;
  } finally {
    release(rec.room);
  }
}
