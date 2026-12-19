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
}

/** Modal dialog with a title, optional description, body and footer. Esc and the close button dismiss it. */
export function Dialog({ open, onOpenChange, title, description, children, footer, width = 440, solid = false }: DialogProps) {
  return (
    <RD.Root open={open} onOpenChange={onOpenChange}>
      <RD.Portal>
        <RD.Overlay className={cx("crate-scrim fixed inset-0 z-[var(--z-overlay)] data-[state=open]:animate-[crate-fade_var(--motion-base)_var(--ease-out)] data-[state=closed]:animate-[crate-fade-out_130ms_ease-in_forwards]", solid && "crate-scrim-solid")} />
        <RD.Content
          style={{ maxWidth: width }}
          className={cx(
            "fixed left-1/2 top-[18%] z-[var(--z-dialog)] w-[calc(100vw-32px)] -translate-x-1/2 rounded-lg bg-raised text-ink shadow-3",
            "focus:outline-none data-[state=open]:animate-[crate-pop_240ms_cubic-bezier(.2,.8,.2,1)] data-[state=closed]:animate-[crate-pop-out_130ms_ease-in_forwards]",
          )}
        >
          <div className="flex items-start justify-between gap-4 px-5 pt-4">
            <div>
              <RD.Title className="text-md font-semibold">{title}</RD.Title>
              {description ? <RD.Description className="mt-1 text-sm text-ink-2">{description}</RD.Description> : null}
            </div>
            <RD.Close asChild>
              <IconButton label="Close" size="sm" className="-mr-2 -mt-1">
                <X size={16} aria-hidden />
              </IconButton>
            </RD.Close>
          </div>
          {children ? <div className="px-5 py-4 text-sm">{children}</div> : <div className="h-4" />}
          {footer ? <div className="flex justify-end gap-2 border-t border-line-subtle px-5 py-3">{footer}</div> : null}
        </RD.Content>
      </RD.Portal>
    </RD.Root>
  );
}
