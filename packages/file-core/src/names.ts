/** File-name rules shared by import, rename and duplicate. */

export const MAX_NAME_LENGTH = 200;

export function splitName(name: string): { base: string; ext: string } {
  const i = name.lastIndexOf(".");
  if (i <= 0 || i === name.length - 1) return { base: name, ext: "" };
  return { base: name.slice(0, i), ext: name.slice(i + 1).toLowerCase() };
}

/**
 * Makes a name safe to display and store: no path separators or control characters, no leading
 * dots-only names, collapsed whitespace, bounded length (extension preserved).
 */
export function sanitizeName(raw: string): string {
  // eslint-disable-next-line no-control-regex
  let n = raw.normalize("NFC").replace(/[\u0000-\u001f\u007f]/g, "").replace(/[/\\:]/g, "-");
  n = n.replace(/\s+/g, " ").trim();
  if (n === "" || /^\.+$/.test(n)) n = "Untitled";
  if (n.length > MAX_NAME_LENGTH) {
    const { base, ext } = splitName(n);
    const keep = ext ? MAX_NAME_LENGTH - ext.length - 1 : MAX_NAME_LENGTH;
    n = ext ? `${base.slice(0, keep).trimEnd()}.${ext}` : base.slice(0, keep).trimEnd();
  }
  return n;
}

/** Explains why a typed name cannot be used, or returns null when it is fine. */
export function validateName(name: string): string | null {
  const t = name.trim();
  if (t === "") return "Enter a name.";
  if (/[/\\:]/.test(t)) return "Names can't contain / \\ or :";
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(t)) return "Names can't contain control characters.";
  if (/^\.+$/.test(t)) return "Choose a name that isn't only dots.";
  if (t.length > MAX_NAME_LENGTH) return `Names can be at most ${MAX_NAME_LENGTH} characters.`;
  return null;
}

/** Returns `name`, or "name (2).ext", "name (3).ext"… so it is unique (case-insensitive) among `taken`. */
export function uniqueName(name: string, taken: Iterable<string>): string {
  const lower = new Set([...taken].map((t) => t.toLowerCase()));
  if (!lower.has(name.toLowerCase())) return name;
  const { base, ext } = splitName(name);
  const stem = base.replace(/ \(\d+\)$/, "");
  for (let i = 2; ; i++) {
    const candidate = ext ? `${stem} (${i}).${ext}` : `${stem} (${i})`;
    if (!lower.has(candidate.toLowerCase())) return candidate;
  }
}

/** Name for a duplicate: "Report copy.pdf", then "Report copy (2).pdf". */
export function copyName(name: string, taken: Iterable<string>): string {
  const { base, ext } = splitName(name);
  return uniqueName(ext ? `${base} copy.${ext}` : `${base} copy`, taken);
}
