import { getFormat, splitName } from "@crate/file-core";

/** The extension label reflects what the contents are, not just what the name claims. */
export function glyphExt(name: string, formatId: string): string {
  if (formatId === "plan") return "plan";
  const f = getFormat(formatId);
  const ext = splitName(name).ext;
  if (f.extensions.length === 0) return (ext || "file").slice(0, 5);
  return (f.extensions.includes(ext) ? ext : f.extensions[0]!).slice(0, 5);
}
