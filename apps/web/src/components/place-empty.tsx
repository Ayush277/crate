"use client";

import { EmptyState } from "@crate/ui";
import Link from "next/link";
import type { ReactNode } from "react";
import { AppPage, ComingLater } from "./shell/page";

/** Empty place page used until file import exists (Phase 2). */
export function PlaceEmpty({ title, icon, heading, children }: { title: string; icon: ReactNode; heading: string; children: ReactNode }) {
  return (
    <AppPage title={title}>
      <EmptyState
        icon={icon}
        title={heading}
        actions={
          <>
            <ComingLater phase={2} />
            <Link href="/formats/" className="text-xs font-medium text-accent underline-offset-2 hover:underline">
              Format plan
            </Link>
          </>
        }
      >
        {children}
      </EmptyState>
    </AppPage>
  );
}
