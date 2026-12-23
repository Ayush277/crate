import type { ReactNode } from "react";
import { cx } from "./cx.ts";

/** An icon in a small pane of glass: two-tone, and filled with the accent colour while it's the current one. */
export function IconChip({ children, active = false, tone = "plain", size = "sm", className }: { children: ReactNode; active?: boolean; tone?: "plain" | "accent" | "warn"; size?: "sm" | "md" | "lg"; className?: string }) {
  return (
    <span aria-hidden data-active={active || undefined} data-tone={tone} className={cx("crate-chip", size === "sm" ? "size-6 rounded-[8px]" : size === "md" ? "size-8 rounded-[10px]" : "size-10 rounded-[13px]", className)}>
      {children}
    </span>
  );
}
