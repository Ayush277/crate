"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useShell } from "@/components/shell/shell-context";

/** The one clear button on an empty page, when it goes somewhere. */
export function LinkButton({ href, children }: { href: string; children: ReactNode }) {
  const { navigate } = useShell();
  return (
    <Link
      href={href}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        navigate(href);
      }}
      data-ui="button"
      data-variant="primary"
      className="inline-flex h-8 items-center rounded-sm bg-accent px-3 text-sm font-medium text-accent-ink outline-none hover:bg-accent-hover focus-visible:shadow-focus"
    >
      {children}
    </Link>
  );
}
