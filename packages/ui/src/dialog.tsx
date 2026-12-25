"use client";

import * as RD from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { IconButton } from "./button.tsx";
import { cx } from "./cx.ts";

export interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children?: ReactNode;
  footer?: ReactNode;
  width?: number;
  /** Hides the page behind completely, for pop-ups that should be the only thing on screen. */
  solid?: boolean;
  /** For dialogs with a lot in them: starts near the top of the window. */
  tall?: boolean;
  /** For long text without buttons or links: lets the keyboard reach the scrolling part. */
  readable?: boolean;
}

/** Modal dialog with a title, optional description, body and footer. Esc and the close button dismiss it. */
export function Dialog({ open, onOpenChange, title, description, children, footer, width = 440, solid = false, tall = false, readable = false }: DialogProps) {
  return (
    <RD.Root open={open} onOpenChange={onOpenChange}>
      <RD.Portal>
        <RD.Overlay className={cx("crate-scrim fixed inset-0 z-[var(--z-overlay)] data-[state=open]:animate-[crate-fade_var(--motion-base)_var(--ease-out)] data-[state=closed]:animate-[crate-fade-out_130ms_ease-in_forwards]", solid && "crate-scrim-solid")} />
        <RD.Content
          onOpenAutoFocus={(e) => {
            // Opened from a menu, the menu takes the focus back from the field that asked for it; give it again.
            const field = (e.currentTarget as HTMLElement).querySelector<HTMLElement>("[data-autofocus]");
            if (!field) return;
            e.preventDefault();
            field.focus();
          }}
          style={{ maxWidth: width }}
          data-ui="dialog"
          className={cx(
            "fixed left-1/2 z-[var(--z-dialog)] flex w-[calc(100vw-32px)] -translate-x-1/2 flex-col crate-float rounded-xl text-ink shadow-3",
            // Never taller than the window: the middle scrolls, the title and buttons stay in reach.
            tall ? "top-[max(16px,6%)] max-h-[calc(94dvh-16px)]" : "top-[max(16px,18%)] max-h-[calc(82dvh-16px)]",
            "focus:outline-none data-[state=open]:animate-[crate-pop_240ms_cubic-bezier(.2,.8,.2,1)] data-[state=closed]:animate-[crate-pop-out_130ms_ease-in_forwards]",
          )}
        >
          <div data-ui="dialog-head" className="flex items-start justify-between gap-4 px-6 pt-5">
            <div>
              <RD.Title className="text-lg font-semibold leading-6 tracking-[-0.015em]">{title}</RD.Title>
              {description ? <RD.Description className="mt-1 text-sm text-ink-2">{description}</RD.Description> : null}
            </div>
            <RD.Close asChild>
              <IconButton label="Close" size="sm" className="-mr-2 -mt-1">
                <X size={16} aria-hidden />
              </IconButton>
            </RD.Close>
          </div>
          {children ? <div {...(readable ? { tabIndex: 0, role: "region", "aria-label": title } : {})} className="min-h-0 overflow-y-auto overscroll-contain px-6 py-4 text-sm">{children}</div> : <div className="h-4" />}
          {footer ? <div className="flex justify-end gap-2 px-6 pb-5 pt-2">{footer}</div> : null}
        </RD.Content>
      </RD.Portal>
    </RD.Root>
  );
}
