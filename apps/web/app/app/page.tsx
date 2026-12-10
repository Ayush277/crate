"use client";

import { Button } from "@crate/ui";
import { FileStack, Keyboard, Palette } from "lucide-react";
import Link from "next/link";
import { AppPage, ComingLater } from "@/components/shell/page";
import { useShell } from "@/components/shell/shell-context";
import { CURRENT_PHASE } from "@/lib/format-plan";

export default function HomePage() {
  const { setOverlay, navigate } = useShell();
  return (
    <AppPage title="Home" description="Your recent work will show here once files can be imported.">
      <section
        aria-labelledby="import-heading"
        className="flex flex-col items-start gap-3 rounded-lg border border-dashed border-line-strong bg-app/60 p-6 md:flex-row md:items-center md:justify-between"
      >
        <div className="flex items-start gap-3">
          <div className="grid size-10 shrink-0 place-items-center rounded-lg bg-sunken text-ink-2">
            <FileStack size={18} aria-hidden />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 id="import-heading" className="text-md font-semibold text-ink">
                Bring in files
              </h3>
              <ComingLater phase={2} />
            </div>
            <p className="mt-1 max-w-[58ch] text-sm text-ink-2">
              Importing, organising and opening files arrives in the next milestone. Files will stay in this browser; nothing is
              uploaded.
            </p>
          </div>
        </div>
        <Link href="/formats/" className="text-sm font-medium text-accent underline-offset-2 hover:underline">
          See the format plan
        </Link>
      </section>

      <h3 className="mb-2 mt-8 text-2xs font-medium text-ink-3">Set up while you wait</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg bg-surface p-4 shadow-1">
          <Palette size={16} aria-hidden className="text-ink-2" />
          <h4 className="mt-2 text-sm font-semibold">Theme and density</h4>
          <p className="mt-1 text-sm text-ink-2">Light, dark or match your system; compact to comfortable rows.</p>
          <Button size="sm" className="mt-3" onClick={() => navigate("/app/settings/appearance/")}>
            Open appearance settings
          </Button>
        </div>
        <div className="rounded-lg bg-surface p-4 shadow-1">
          <Keyboard size={16} aria-hidden className="text-ink-2" />
          <h4 className="mt-2 text-sm font-semibold">Keyboard first</h4>
          <p className="mt-1 text-sm text-ink-2">Everything in Crate is reachable from the command palette.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" variant="primary" onClick={() => setOverlay("palette")}>
              Open command palette
            </Button>
            <Button size="sm" onClick={() => setOverlay("shortcuts")}>
              View shortcuts
            </Button>
          </div>
        </div>
      </div>
      <p className="mt-8 text-xs text-ink-3">Build: Phase {CURRENT_PHASE} of 8 · Application foundation</p>
    </AppPage>
  );
}
