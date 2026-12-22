"use client";

import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Sep } from "@/components/viewers/frame";

/** The place beside the file's name where its save state goes. Null where no name shows, as on a phone. */
export const SaveSlot = createContext<HTMLElement | null>(null);

/**
 * Shows a save state beside the file's name. In the toolbar its changing words could wrap the
 * buttons onto another line and push the file down, so it only stays there when there's no name to
 * sit by, always as wide as `widest`.
 */
export function SaveSpot({ children, widest, sep = false }: { children: ReactNode; /** The longest usual wording, which the space is kept for. */ widest: string; /** A divider after it, in a toolbar. */ sep?: boolean }) {
  const slot = useContext(SaveSlot);
  const body = (
    <span className="inline-grid items-center text-xs">
      <span aria-hidden className="invisible whitespace-nowrap pl-[17px] [grid-area:1/1]">
        {widest}
      </span>
      <span className="[grid-area:1/1]">{children}</span>
    </span>
  );
  if (slot) return createPortal(body, slot);
  return (
    <>
      {body}
      {sep ? <Sep /> : null}
    </>
  );
}
