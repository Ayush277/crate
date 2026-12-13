"use client";

import { cx } from "@crate/ui";
import { Check, Copy } from "lucide-react";
import { useState } from "react";

/**
 * A small copy button for a value. It shows on hover or keyboard focus of the surrounding
 * `group/copy` element, and always on touch screens, where there is no hover.
 */
export function CopyButton({ value, label, className }: { value: string; label: string; className?: string }) {
  const [done, setDone] = useState(false);
  const copy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(value);
      setDone(true);
      setTimeout(() => setDone(false), 1500);
    } catch {
      /* Clipboard blocked: the value is still selectable. */
    }
  };
  return (
    <button
      type="button"
      onClick={(e) => void copy(e)}
      aria-label={done ? `Copied ${label}` : `Copy ${label}`}
      title={done ? "Copied" : `Copy ${label}`}
      className={cx(
        "inline-grid size-5 shrink-0 place-items-center rounded-xs align-middle text-ink-3 opacity-0 outline-none transition-opacity hover:bg-sunken hover:text-ink focus-visible:opacity-100 focus-visible:shadow-focus group-focus-within/copy:opacity-100 group-hover/copy:opacity-100 [@media(hover:none)]:opacity-100",
        done && "text-[#2a9d6f] opacity-100",
        className,
      )}
    >
      {done ? <Check size={12} aria-hidden /> : <Copy size={12} aria-hidden />}
      <span aria-live="polite" className="sr-only">
        {done ? "Copied" : ""}
      </span>
    </button>
  );
}
