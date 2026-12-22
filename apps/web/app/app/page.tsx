"use client";

import { formatBytes, getFormat, type FileRecord } from "@crate/file-core";
import { Button, cx, FileTypeIcon, FormatGlyph, Kbd } from "@crate/ui";
import { CalendarCheck, FileText, Keyboard, Library, NotebookPen, Palette, Presentation, Search, Sheet, StickyNote, ScanLine } from "lucide-react";
import Link from "next/link";
import { SCAN_HREF } from "@/lib/tools/scan-inbox";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { useAccount } from "@/components/account/account-context";
import { BackupBanner } from "@/components/backup/backup-context";
import { YourDay } from "@/components/planner/your-day";
import { FirstSteps } from "@/components/onboarding/checklist";
import { FilePreview } from "@/components/library/file-preview";
import { glyphExt } from "@/components/library/file-list";
import { CrateScene } from "@/components/crate-scene";
import { fileHref } from "@/lib/places";
import { placeLabel, readPlaces, type Place } from "@/lib/reading";
import { AddButtons, DropZone, SelectionBar, ViewSwitch } from "@/components/library/browser";
import { FileList } from "@/components/library/file-list";
import { useLibrary } from "@/components/library/library-context";
import { useLibraryUI } from "@/components/library/library-ui";
import { AppPage } from "@/components/shell/page";
import { useShell } from "@/components/shell/shell-context";
import { fileActive, folderMap, itemId, recentFiles, recentlyAdded, recentlyEdited, type Item } from "@/lib/library/ops";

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
  { kind: "organizer", label: "Organizer", hint: "Plan the day: lists, calendar", icon: CalendarCheck, tint: "text-[#0e9384] bg-[#0e9384]/10" },
  { kind: "text", label: "Text note", hint: "Checkboxes, banner, tools", icon: StickyNote, tint: "text-[#64748b] bg-[#64748b]/10" },
] as const;

/** A new, empty file of a common kind in two clicks: pick the kind, then name it. */
function StartNew() {
  const ui = useLibraryUI();
  return (
    <section aria-labelledby="start-heading" className="mt-2">
      <div className="mb-2 flex items-baseline justify-between">
        <h3 id="start-heading" className="text-sm font-semibold text-ink">
          Start something new
        </h3>
        <Link href="/app/templates/" className="text-xs font-medium text-accent hover:underline">
          Browse templates
        </Link>
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-7">
        {STARTERS.map(({ kind, label, hint, icon: Icon, tint }) => (
          <button
            key={kind}
            type="button"
            onClick={() => ui.createNew(kind, null)}
            className="group flex items-center gap-3 rounded-lg border border-line-subtle bg-surface p-3 text-left outline-none transition-[box-shadow,transform] duration-200 hover:shadow-2 focus-visible:shadow-focus"
          >
            <span className={`grid size-9 shrink-0 place-items-center rounded-md ${tint}`}>
              <Icon size={18} aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-medium text-ink">{label}</span>
              <span className="block text-xs text-ink-3">{hint}</span>
            </span>
          </button>
        ))}
        <Link href={SCAN_HREF} className="group flex items-center gap-3 rounded-lg border border-line-subtle bg-surface p-3 text-left outline-none transition-[box-shadow,transform] duration-200 hover:shadow-2 focus-visible:shadow-focus">
          <span className="grid size-9 shrink-0 place-items-center rounded-md bg-[#be3455]/10 text-[#be3455]">
            <ScanLine size={18} aria-hidden />
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-medium text-ink">Scan to PDF</span>
            <span className="block text-xs text-ink-3">From photos of paper pages</span>
          </span>
        </Link>
      </div>
    </section>
  );
}


const greetingFor = (h: number) => (h < 5 ? "Working late" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening");
const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long" });
const since = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
function ago(t: number, now: number): string {
  const m = Math.round((t - now) / 60000);
  if (m > -1) return "just now";
  if (m > -60) return since.format(m, "minute");
  const h = Math.round(m / 60);
  if (h > -24) return since.format(h, "hour");
  return since.format(Math.round(h / 24), "day");
}

/** The top of Home: a greeting, today's date and what's in the library, in the accent colour's light. */
function HomeHero({ files, bytes, starred }: { files: number; bytes: number; starred: number }) {
  const { setOverlay, navigate } = useShell();
  const { profile } = useAccount();
  // The clock is read after hydration, so the static page and first paint agree.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => setNow(Date.now()), []); // eslint-disable-line react-hooks/set-state-in-effect
  const first = profile?.display_name?.trim().split(/\s+/)[0];
  return (
    <section aria-labelledby="home-hello" className="relative isolate overflow-hidden rounded-xl border border-line-subtle bg-surface p-6 shadow-1 md:p-8">
      <span aria-hidden className="absolute right-16 top-1/2 -translate-y-1/2 max-md:hidden">
        <CrateScene size={112} />
      </span>
      <p className="text-xs font-medium text-ink-3">{now === null ? "\u00a0" : dayFmt.format(now)}</p>
      <h2 id="home-hello" className="mt-1 text-[clamp(24px,3vw,32px)] font-semibold tracking-[-0.03em] text-ink">
        {now === null ? "Welcome back" : greetingFor(new Date(now).getHours())}
        {first ? <span className="text-accent">, {first}</span> : null}
      </h2>
      <p className="mt-1.5 max-w-[52ch] text-sm text-ink-2">Every file you own, in one calm place. Pick up where you left off, or start something new.</p>
      <dl className="mt-5 flex flex-wrap gap-2 text-xs">
        {[
          [String(files), files === 1 ? "file" : "files"],
          [formatBytes(bytes), "on this device"],
          [String(starred), "starred"],
        ].map(([n, l]) => (
          <div key={l} className="flex items-baseline gap-1.5 rounded-full border border-line-subtle bg-raised/70 px-3 py-1">
            <dt className="sr-only">{l}</dt>
            <dd className="font-semibold tabular-nums text-ink">{n}</dd>
            <span className="text-ink-2">{l}</span>
          </div>
        ))}
      </dl>
      <div className="mt-5 flex flex-wrap gap-2">
        <Button variant="primary" icon={<Library size={14} aria-hidden />} onClick={() => navigate("/app/library/")}>
          Open Library
        </Button>
        <Button icon={<Search size={14} aria-hidden />} onClick={() => setOverlay("palette")}>
          Search <Kbd keys={["⌘", "K"]} className="ml-1" />
        </Button>
      </div>
    </section>
  );
}

/** The few files opened last, as large cards with a preview, so going back is one click. */
function ContinueRow({ files, className }: { files: FileRecord[]; className?: string }) {
  const { navigate } = useShell();
  const [now, setNow] = useState<number | null>(null);
  const [read, setRead] = useState<Record<string, Place>>({});
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect -- the clock and this browser's reading places, read after hydration */
    setNow(Date.now());
    setRead(readPlaces());
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);
  if (!files.length) return null;
  return (
    <section aria-labelledby="continue-heading" className={className}>
      <div className="mb-2 flex items-baseline justify-between">
        <h3 id="continue-heading" className="text-sm font-semibold text-ink">
          Continue where you left off
        </h3>
        <Link href="/app/recent/" className="text-xs font-medium text-accent hover:underline">
          See all
        </Link>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2">
        {files.map((f, i) => {
          const fmt = getFormat(f.formatId);
          const glyph = <FormatGlyph family={fmt.family} ext={glyphExt(f.name, f.formatId)} size="lg" />;
          // Only once there's something to come back to: a file seen whole at a glance has no place in it.
          const place = read[f.id] && (read[f.id]!.p < 1 || read[f.id]!.n > 20 || (read[f.id]!.pages && read[f.id]!.n > 1)) ? read[f.id]! : null;
          return (
            <li key={f.id} style={{ "--i": i } as CSSProperties}>
              <button
                type="button"
                onClick={() => navigate(fileHref(f.id))}
                className="group flex w-full flex-col overflow-hidden rounded-lg border border-line-subtle bg-surface text-left outline-none transition-[box-shadow,transform] duration-200 hover:shadow-2 focus-visible:shadow-focus"
              >
                <span className="relative block h-28 bg-sunken">
                  <FilePreview file={f} fallback={<span className="transition-transform duration-300">{glyph}</span>} />
                  {place ? (
                    <span aria-hidden className="absolute inset-x-0 bottom-0 h-1 bg-ink/10">
                      <span className="block h-full rounded-r-full bg-accent" style={{ width: `${Math.max(3, place.p * 100)}%` }} />
                    </span>
                  ) : null}
                </span>
                <span className="flex min-w-0 items-center gap-2 p-3">
                  <FileTypeIcon ext={glyphExt(f.name, f.formatId)} family={fmt.family} size={16} />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-ink">{f.name}</span>
                    <span className="block truncate text-xs text-ink-3">
                      {place ? placeLabel(place) : fmt.kind}
                      {now !== null && f.openedAt ? ` · opened ${ago(f.openedAt, now)}` : ""}
                    </span>
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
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
  const continueFiles = useMemo(() => recentFiles(snapshot, 4), [snapshot]);
  const totals = useMemo(() => {
    const fm = folderMap(snapshot.folders);
    const live = snapshot.files.filter((f) => fileActive(fm, f));
    return { files: live.length, bytes: live.reduce((n, f) => n + f.size, 0), starred: live.filter((f) => f.starred).length };
  }, [snapshot]);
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
      <BackupBanner className="mb-6" />
      <FirstSteps />
      {empty ? null : <HomeHero {...totals} />}
      {empty ? <DropZone folderId={null} title="Add your first files" /> : null}
      {/* What you were doing, beside what's on for today. */}
      {empty ? null : (
        <div className={cx("mt-8 grid items-start gap-x-6 gap-y-8", continueFiles.length > 0 && "lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]")}>
          <ContinueRow files={continueFiles} />
          <YourDay />
        </div>
      )}
      <div className="mt-8">
        <StartNew />
      </div>
      <div className="mt-6">
        <SelectionBar items={chosen} context="home" onClear={() => setSelected(new Set())} />
      </div>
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
