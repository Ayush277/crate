import { cx } from "./cx.ts";

export interface KbdProps {
  /** Display keys, e.g. ["⌘", "K"]. */
  keys: readonly string[];
  className?: string;
}

/** Keyboard shortcut hint. Screen readers get the keys as plain text. */
export function Kbd({ keys, className }: KbdProps) {
  return (
    <span className={cx("crate-keys inline-flex items-center gap-0.5", className)}>
      {keys.map((k, i) => (
        <kbd
          key={`${k}-${i}`}
          data-ui="kbd"
          className="inline-grid h-[18px] min-w-[18px] place-items-center rounded-xs bg-[color-mix(in_srgb,currentColor_11%,transparent)] px-1 font-sans text-2xs"
        >
          {k}
        </kbd>
      ))}
    </span>
  );
}
