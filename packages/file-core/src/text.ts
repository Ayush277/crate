/** Text decoding shared by every text-based viewer. */

/** Text viewers show at most this many bytes; larger files show the start with a notice. */
export const TEXT_VIEW_LIMIT = 10 * 1024 * 1024;

export type TextEncodingName = "utf-8" | "utf-16le" | "utf-16be" | "windows-1252";

export interface DecodedText {
  text: string;
  encoding: TextEncodingName;
  /** True when only the first `limit` bytes were decoded. */
  truncated: boolean;
  /** True when the bytes weren't valid UTF-8 and were read as Windows-1252 instead. */
  fallback: boolean;
}

export const encodingLabels: Record<TextEncodingName, string> = {
  "utf-8": "UTF-8",
  "utf-16le": "UTF-16 LE",
  "utf-16be": "UTF-16 BE",
  "windows-1252": "Windows-1252",
};

/**
 * Decodes bytes as text. Honours a UTF-8 or UTF-16 byte-order mark; otherwise tries strict UTF-8
 * and falls back to Windows-1252 (which can decode any byte) so nothing is silently replaced.
 */
export function decodeText(bytes: Uint8Array, limit = TEXT_VIEW_LIMIT): DecodedText {
  const truncated = bytes.length > limit;
  const view = truncated ? bytes.subarray(0, limit) : bytes;
  // stream: true lets a multi-byte character cut by the limit be dropped instead of failing.
  const decode = (enc: string, fatal: boolean, skip = 0) =>
    new TextDecoder(enc, { fatal, ignoreBOM: true }).decode(view.subarray(skip), { stream: truncated });

  if (view[0] === 0xef && view[1] === 0xbb && view[2] === 0xbf) return { text: decode("utf-8", false, 3), encoding: "utf-8", truncated, fallback: false };
  if (view[0] === 0xff && view[1] === 0xfe) return { text: decode("utf-16le", false, 2), encoding: "utf-16le", truncated, fallback: false };
  if (view[0] === 0xfe && view[1] === 0xff) return { text: decode("utf-16be", false, 2), encoding: "utf-16be", truncated, fallback: false };
  try {
    return { text: decode("utf-8", true), encoding: "utf-8", truncated, fallback: false };
  } catch {
    return { text: decode("windows-1252", false), encoding: "windows-1252", truncated, fallback: true };
  }
}

/** 1-based line and column of a character offset. */
export function lineColAt(text: string, offset: number): { line: number; column: number } {
  const o = Math.max(0, Math.min(offset, text.length));
  let line = 1;
  let last = -1;
  for (let i = 0; i < o; i++) {
    if (text.charCodeAt(i) === 10) {
      line++;
      last = i;
    }
  }
  return { line, column: o - last };
}

export function countLines(text: string): number {
  if (text === "") return 0;
  let n = 1;
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) n++;
  return text.endsWith("\n") ? n - 1 : n;
}
