import { formatForExtension, formats, getFormat, unknownFormat, type FormatDescriptor, type Signature } from "./formats.ts";
import { splitName } from "./names.ts";

/** How many leading bytes detection needs. */
export const SNIFF_BYTES = 4096;

const startsWith = (b: Uint8Array, sig: readonly number[], offset = 0) => sig.every((v, i) => b[offset + i] === v);
const ascii = (b: Uint8Array, s: string, offset = 0) => startsWith(b, [...s].map((c) => c.charCodeAt(0)), offset);

/** Identifies a file's content type from its first bytes. Returns null for empty input. */
export function sniff(b: Uint8Array): Signature | null {
  if (b.length === 0) return null;
  if (ascii(b, "%PDF-")) return "pdf";
  if (startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  if (startsWith(b, [0xff, 0xd8, 0xff])) return "jpeg";
  if (ascii(b, "GIF87a") || ascii(b, "GIF89a")) return "gif";
  if (ascii(b, "RIFF") && ascii(b, "WEBP", 8)) return "webp";
  if (ascii(b, "RIFF") && ascii(b, "WAVE", 8)) return "wav";
  if (ascii(b, "SQLite format 3\0")) return "sqlite";
  if (ascii(b, "CRATELOCK")) return "cratelock";
  if (startsWith(b, [0x50, 0x4b, 0x03, 0x04]) && ascii(b, "mimetypeapplication/epub+zip", 30)) return "epub";
  if (startsWith(b, [0x50, 0x4b, 0x03, 0x04]) || startsWith(b, [0x50, 0x4b, 0x05, 0x06])) return "zip";
  if (startsWith(b, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) return "ole2";
  if (ascii(b, "ID3") || (b[0] === 0xff && b.length > 1 && (b[1]! & 0xe0) === 0xe0)) return "mp3";
  if (ascii(b, "OggS")) return "ogg";
  if (ascii(b, "ftyp", 4)) return ["heic", "heix", "hevc", "hevx", "heim", "heis", "mif1", "msf1"].some((x) => ascii(b, x, 8)) ? "heic" : "mp4";
  if (startsWith(b, [0x1a, 0x45, 0xdf, 0xa3])) return "webm";
  return looksLikeText(b) ? "text" : "binary";
}

/**
 * Text if it has no NUL bytes and is UTF-8 (a multi-byte character cut off at the end is allowed),
 * UTF-16 with a BOM, or legacy 8-bit text: only bytes Windows-1252 defines and almost no control characters.
 */
export function looksLikeText(b: Uint8Array): boolean {
  if ((b[0] === 0xff && b[1] === 0xfe) || (b[0] === 0xfe && b[1] === 0xff)) return true;
  if (b.includes(0)) return false;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(b, { stream: true });
    return true;
  } catch {
    let control = 0;
    for (const x of b) {
      if (x === 0x81 || x === 0x8d || x === 0x8f || x === 0x90 || x === 0x9d) return false;
      if (x < 0x20 && x !== 0x09 && x !== 0x0a && x !== 0x0d && x !== 0x0c && x !== 0x1b) control++;
    }
    return control <= b.length / 100;
  }
}

/** OpenDocument packages start with an uncompressed "mimetype" entry naming the type. */
function odfType(b: Uint8Array): string | null {
  if (!ascii(b, "mimetype", 30)) return null;
  const text = new TextDecoder("latin1").decode(b.subarray(38, 38 + 80));
  const m = /application\/vnd\.oasis\.opendocument\.(text|spreadsheet|presentation)/.exec(text);
  return m ? ({ text: "odt", spreadsheet: "ods", presentation: "odp" } as const)[m[1] as "text" | "spreadsheet" | "presentation"] : null;
}

function firstNonSpace(b: Uint8Array): string {
  const s = new TextDecoder().decode(b.subarray(0, 256)).replace(/^\uFEFF/, "").trimStart();
  return s.slice(0, 5);
}

export type Confidence = "confirmed" | "extension" | "content" | "empty";

export interface Detection {
  format: FormatDescriptor;
  confidence: Confidence;
  /** Set when the name and the contents disagree. Shown to the user. */
  warning?: string;
}

const uniqueBySignature = (sig: Signature): FormatDescriptor | undefined => {
  const hits = formats.filter((f) => f.signatures.length === 1 && f.signatures[0] === sig);
  return hits.length === 1 ? hits[0] : undefined;
};

/**
 * Detects a file's format from its name and first bytes (see SNIFF_BYTES). The browser-supplied
 * MIME type is not trusted: it is derived from the extension on most platforms.
 */
export function detectFormat(name: string, head: Uint8Array): Detection {
  const { ext } = splitName(name);
  const byExt = ext ? formatForExtension(ext) : undefined;
  const sig = sniff(head);

  if (sig === null) return { format: byExt ?? unknownFormat, confidence: "empty" };

  if (sig === "zip") {
    const odf = odfType(head);
    if (odf) {
      const f = getFormat(odf);
      if (byExt && byExt.id !== odf && byExt.signatures.includes("zip") && byExt.family !== f.family) {
        return { format: f, confidence: "content", warning: `Named .${ext} but contains an ${f.kind}.` };
      }
      return { format: f, confidence: byExt?.id === odf ? "confirmed" : "content" };
    }
  }

  if (byExt) {
    if (byExt.signatures.includes(sig)) return { format: byExt, confidence: "confirmed" };
    const actual = sig === "text" ? textFormat(head) : uniqueBySignature(sig);
    if (actual) return { format: actual, confidence: "content", warning: `Named .${ext} but contains ${article(actual.kind)}.` };
    return { format: unknownFormat, confidence: "content", warning: `Named .${ext} but the contents are not ${article(byExt.kind)}.` };
  }

  if (sig === "text") return { format: textFormat(head), confidence: "content" };
  const f = uniqueBySignature(sig) ?? (sig === "zip" ? getFormat("zip") : sig === "ole2" ? getFormat("xls") : undefined);
  return f ? { format: f, confidence: "content" } : { format: unknownFormat, confidence: "content" };
}

function textFormat(head: Uint8Array): FormatDescriptor {
  const start = firstNonSpace(head);
  if (start.startsWith("{") || start.startsWith("[")) return getFormat("json");
  if (start.startsWith("<?xml")) return getFormat("xml");
  if (start.startsWith("<svg")) return getFormat("svg");
  return getFormat("txt");
}

function article(kind: string): string {
  const k = kind.charAt(0).toLowerCase() + kind.slice(1);
  if (/text$/i.test(kind)) return k; // "plain text", not "a plain text"
  const keepCase = /^[A-Z]{2,}/.test(kind) ? kind : k;
  return /^[aeiouAEIOU]/.test(keepCase) ? `an ${keepCase}` : `a ${keepCase}`;
}
