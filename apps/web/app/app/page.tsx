"use client";

import { Button } from "@crate/ui";
import { Keyboard, Palette } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { AddButtons, DropZone } from "@/components/library/browser";
import { FileList } from "@/components/library/file-list";
import { useLibrary } from "@/components/library/library-context";
import { AppPage } from "@/components/shell/page";
import { useShell } from "@/components/shell/shell-context";
import { CURRENT_PHASE } from "@/lib/format-plan";
import { recentFiles, recentlyAdded, type Item } from "@/lib/library/ops";

const asItems = (files: ReturnType<typeof recentFiles>): Item[] => files.map((file) => ({ type: "file", file }));

function Section({ title, href, items, context }: { title: string; href: string; items: Item[]; context: "recent" | "home" }) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  if (!items.length) return null;
  return (
    <section className="mt-8" aria-labelledby={`${context}-heading`}>
      <div className="mb-2 flex items-baseline justify-between">
        <h3 id={`${context}-heading`} className="text-sm font-semibold text-ink">
          {title}
        </h3>
        <Link href={href} className="text-xs font-medium text-accent hover:underline">
          See all
        </Link>
      </div>
      <FileList items={items} context={context} view="list" label={title} selected={selected} onSelect={setSelected} />
    </section>
  );
}

export default function HomePage() {
  const { setOverlay, navigate } = useShell();
  const { snapshot, status } = useLibrary();
  const recent = useMemo(() => asItems(recentFiles(snapshot, 6)), [snapshot]);
  const added = useMemo(() => asItems(recentlyAdded(snapshot, 6)), [snapshot]);
  const empty = status.state === "ready" && snapshot.files.every((f) => f.trashedAt !== null);

  return (
    <AppPage title="Home" actions={empty ? undefined : <AddButtons folderId={null} showFolder={false} />}>
      {empty ? <DropZone folderId={null} title="Add your first files" /> : null}
      <Section title="Recently opened" href="/app/recent/" items={recent} context="recent" />
      <Section title="Recently added" href="/app/library/" items={added} context="home" />

      {empty ? (
        <>
          <h3 className="mb-2 mt-8 text-2xs font-medium text-ink-3">Make it yours</h3>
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
        </>
      ) : null}
      <p className="mt-8 text-xs text-ink-3">
        Build: Phase {CURRENT_PHASE} of 8 · Local file manager.{" "}
        <Link href="/formats/" className="underline-offset-2 hover:underline">
          What each format can do
        </Link>
      </p>
    </AppPage>
  );
}
