"use client";

import { Button } from "@crate/ui";
import { Braces, FileText, Keyboard, NotebookPen, Palette, Presentation, Sheet } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { AddButtons, DropZone, SelectionBar, ViewSwitch } from "@/components/library/browser";
import { FileList } from "@/components/library/file-list";
import { useLibrary } from "@/components/library/library-context";
import { useLibraryUI } from "@/components/library/library-ui";
import { AppPage } from "@/components/shell/page";
import { useShell } from "@/components/shell/shell-context";
import { itemId, recentFiles, recentlyAdded, recentlyEdited, type Item } from "@/lib/library/ops";

const asItems = (files: ReturnType<typeof recentFiles>): Item[] => files.map((file) => ({ type: "file", file }));

function Section({ id, title, href, items, context, selected, onSelect }: { id: string; title: string; href: string; items: Item[]; context: "recent" | "home" | "library"; selected: Set<string>; onSelect: (ids: Set<string>) => void }) {
  const { prefs } = useShell();
  if (!items.length) return null;
  return (
    <section className="mt-8" aria-labelledby={`${id}-heading`}>
      <div className="mb-2 flex items-baseline justify-between">
        <h3 id={`${id}-heading`} className="text-sm font-semibold text-ink">
          {title}
        </h3>
        <Link href={href} className="text-xs font-medium text-accent hover:underline">
          See all
        </Link>
      </div>
      <FileList items={items} context={context} view={prefs.libraryView} label={title} selected={selected} onSelect={onSelect} />
    </section>
  );
}

const STARTERS = [
  { kind: "spreadsheet", label: "Spreadsheet", hint: "Formulas, formatting, charts", icon: Sheet, tint: "text-[#1f9d55] bg-[#1f9d55]/10" },
  { kind: "document", label: "Document", hint: "Write with headings and lists", icon: FileText, tint: "text-[#2747D9] bg-[#2747D9]/10" },
  { kind: "presentation", label: "Presentation", hint: "PowerPoint slides", icon: Presentation, tint: "text-[#D2602A] bg-[#D2602A]/10" },
  { kind: "markdown", label: "Markdown note", hint: "Write with a live preview", icon: NotebookPen, tint: "text-[#8e4ec6] bg-[#8e4ec6]/10" },
  { kind: "json", label: "JSON file", hint: "Query, format, convert", icon: Braces, tint: "text-[#d97706] bg-[#d97706]/10" },
] as const;

/** A new, empty file of a common kind in two clicks: pick the kind, then name it. */
function StartNew() {
  const ui = useLibraryUI();
  return (
    <section aria-labelledby="start-heading" data-tour="start" className="mt-2">
      <div className="mb-2 flex items-baseline justify-between">
        <h3 id="start-heading" className="text-sm font-semibold text-ink">
          Start something new
        </h3>
        <Link href="/app/templates/" className="text-xs font-medium text-accent hover:underline">
          Browse templates
        </Link>
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        {STARTERS.map(({ kind, label, hint, icon: Icon, tint }) => (
          <button
            key={kind}
            type="button"
            data-spot
            onClick={() => ui.createNew(kind, null)}
            className="group flex items-center gap-3 rounded-lg border border-line-subtle bg-surface p-3 text-left outline-none transition-[box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:shadow-2 focus-visible:shadow-focus motion-reduce:hover:translate-y-0"
          >
            <span className={`grid size-9 shrink-0 place-items-center rounded-md ${tint}`}>
              <Icon size={18} aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-medium text-ink">{label}</span>
              <span className="block truncate text-xs text-ink-3">{hint}</span>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

export default function HomePage() {
  const { setOverlay, navigate } = useShell();
  const { snapshot, status } = useLibrary();
  const recent = useMemo(() => asItems(recentFiles(snapshot, 6)), [snapshot]);
  const added = useMemo(() => asItems(recentlyAdded(snapshot, 6)), [snapshot]);
  const edited = useMemo(() => asItems(recentlyEdited(snapshot, 6)), [snapshot]);
  const empty = status.state === "ready" && snapshot.files.every((f) => f.trashedAt !== null);
  // One selection across both lists (a file can be in both), so several can be deleted or starred at once.
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const chosen = useMemo(() => {
    const seen = new Map<string, Item>();
    for (const i of [...recent, ...edited, ...added]) if (selected.has(itemId(i))) seen.set(itemId(i), i);
    return [...seen.values()];
  }, [recent, edited, added, selected]);

  return (
    <AppPage
      title="Home"
      actions={
        empty ? undefined : (
          <div className="flex items-center gap-2">
            <ViewSwitch />
            <AddButtons folderId={null} showFolder={false} />
          </div>
        )
      }
    >
      {empty ? <DropZone folderId={null} title="Add your first files" /> : null}
      <StartNew />
      <div className="mt-6">
        <SelectionBar items={chosen} context="home" onClear={() => setSelected(new Set())} />
      </div>
      <Section id="recent" title="Recently opened" href="/app/recent/" items={recent} context="recent" selected={selected} onSelect={setSelected} />
      <Section id="edited" title="Recently edited" href="/app/library/" items={edited} context="library" selected={selected} onSelect={setSelected} />
      <Section id="added" title="Recently added" href="/app/library/" items={added} context="home" selected={selected} onSelect={setSelected} />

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
    </AppPage>
  );
}
