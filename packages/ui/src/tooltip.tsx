"use client";

import * as RT from "@radix-ui/react-tooltip";
import type { ReactNode } from "react";
import { Kbd } from "./kbd.tsx";

export const TooltipProvider = RT.Provider;

export interface TooltipProps {
  content: ReactNode;
  shortcut?: readonly string[] | undefined;
  side?: "top" | "right" | "bottom" | "left";
  children: ReactNode;
}

export function Tooltip({ content, shortcut, side = "bottom", children }: TooltipProps) {
  return (
    <RT.Root>
      {/* data-tip tells the app-wide hover names (apps/web hover-names.tsx) this control already has a tooltip. */}
      <RT.Trigger asChild data-tip="">
        {children}
      </RT.Trigger>
      <RT.Portal>
        <RT.Content
          side={side}
          sideOffset={6}
          className="z-[var(--z-toast)] flex items-center gap-2 crate-float rounded-sm px-2.5 py-1.5 text-xs text-ink shadow-2 data-[state=delayed-open]:animate-[crate-fade_var(--motion-fast)_var(--ease-out)]"
        >
          {content}
          {shortcut ? <Kbd keys={shortcut} /> : null}
        </RT.Content>
      </RT.Portal>
    </RT.Root>
  );
}
