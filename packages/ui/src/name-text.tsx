import { cx } from "./cx.ts";

const SHORT = 15;
const LONGEST_END = 10;

/**
 * Where a long name can lose its middle: everything from here on always shows. It starts at the last
 * short word or number, since that is what tells similar names apart ("Interview preparation 3"), or
 * at the extension. 0 when the name is short or has no such place.
 */
export function nameEnd(name: string): number {
  if (name.length < SHORT) return 0;
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 && name.length - dot <= 6 ? dot : name.length;
  for (let i = name.length - LONGEST_END; i < stem; i++) {
    const now = name[i]!;
    const before = name[i - 1]!;
    if (/[\s_(–-]/.test(now) ? !/\s/.test(before) : /\d/.test(now) && !/[\d.,]/.test(before)) return i;
  }
  return stem < name.length ? stem : 0;
}

/**
 * A file's or folder's name on one line. When there's no room the middle goes and the end stays:
 * "Interview prep… 3.docx". Pointing at a name that's cut shows all of it (shell/hover-names.tsx).
 */
export function NameText({ name, className }: { name: string; className?: string }) {
  const end = nameEnd(name);
  if (!end)
    return (
      <span data-full-name={name} className={cx("block min-w-0 truncate", className)}>
        {name}
      </span>
    );
  // Labelled as one name: the two halves are separate boxes, which would be read with a gap between them.
  return (
    <span data-full-name={name} aria-label={name} className={cx("flex min-w-0 overflow-hidden", className)}>
      {/* The start gives way first, but never below a few letters: then the end is cut too. */}
      <span className="min-w-[3.5ch] shrink-[999] overflow-hidden text-ellipsis whitespace-pre">{name.slice(0, end)}</span>
      <span className="min-w-0 shrink overflow-hidden whitespace-pre">{name.slice(end)}</span>
    </span>
  );
}
