"use client";

import { formatBytes, getFormat, type FileRecord } from "@crate/file-core";
import { Button, cx, FileTypeIcon, FormatGlyph, IconChip } from "@crate/ui";
import { CalendarCheck, Files, HardDrive, LayoutTemplate, Library, ScanLine, Star, Upload } from "lucide-react";
import Link from "next/link";
import { SCAN_HREF } from "@/lib/tools/scan-inbox";
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { useAccount } from "@/components/account/account-context";
import { ComingUp } from "@/components/dates/coming-up";
import { BackupBanner } from "@/components/backup/backup-context";
import { CrateAlive } from "@/components/crate-alive";
import { YourDay } from "@/components/planner/your-day";
import { FirstSteps } from "@/components/onboarding/checklist";
import { useSample } from "@/components/onboarding/sample";
import { FilePreview } from "@/components/library/file-preview";
import { glyphExt } from "@/lib/library/glyph";
import { fileHref } from "@/lib/places";
import { placeLabel, readPlaces, type Place } from "@/lib/reading";
import { DropZone, SelectionBar, ViewSwitch } from "@/components/library/browser";
import { FileList } from "@/components/library/file-list";
import { useLibrary } from "@/components/library/library-context";
import { useLibraryUI } from "@/components/library/library-ui";
import { NewMenu } from "@/components/shell/new-menu";
import { AppPage } from "@/components/shell/page";
import { useShell } from "@/components/shell/shell-context";
import { fileActive, folderMap, itemId, recentFiles, recentlyAdded, recentlyEdited, type Item } from "@/lib/library/ops";

const asItems = (files: ReturnType<typeof recentFiles>): Item[] => files.map((file) => ({ type: "file", file }));

const sectionTitle = "text-md font-semibold tracking-[-0.01em] text-ink";
const seeAll = "rounded-xs text-xs font-medium text-ink-3 outline-none hover:text-ink focus-visible:shadow-focus";

function Section({ id, title, href, extra, items, context, selected, onSelect }: { id: string; title: string; href: string; extra?: ReactNode; items: Item[]; context: "recent" | "home" | "library"; selected: Set<string>; onSelect: (ids: Set<string>) => void }) {
  const { prefs } = useShell();
  if (!items.length) return null;
  return (
    <section className="mt-10" aria-labelledby={`${id}-heading`}>
      <div className="mb-2 flex min-h-8 items-center gap-2">
        <h3 id={`${id}-heading`} className={sectionTitle}>
          {title}
        </h3>
        <Link href={href} className={cx(seeAll, "ml-2")}>
          See all
        </Link>
        {extra ? <div className="ml-auto flex items-center gap-1">{extra}</div> : null}
      </div>
      <FileList items={items} context={context} view={prefs.libraryView} label={title} selected={selected} onSelect={onSelect} />
    </section>
  );
}

/** Each wears the icon its file will have in the library. */
const STARTERS = [
  { kind: "document", label: "Document", hint: "Write with headings and lists", ext: "docx", family: "doc", colour: "var(--ff-doc)" },
  { kind: "spreadsheet", label: "Spreadsheet", hint: "Formulas, formatting, charts", ext: "xlsx", family: "sheet", colour: "var(--ff-sheet)" },
  { kind: "presentation", label: "Presentation", hint: "PowerPoint slides", ext: "pptx", family: "slide", colour: "var(--ff-slide)" },
  { kind: "organizer", label: "Organizer", hint: "Plan the day: lists, calendar", ext: "plan", family: "other", colour: "#0e9384" },
  { kind: "markdown", label: "Markdown", hint: "Write with a live preview", ext: "md", family: "code", colour: "var(--ff-other)" },
  { kind: "text", label: "Text note", hint: "Checkboxes, banner, tools", ext: "txt", family: "other", colour: "var(--ff-other)" },
] as const;

const tile = "crate-tile crate-arrive flex h-full w-full flex-col items-start gap-3 rounded-xl bg-surface p-3 text-left text-sm font-medium text-ink shadow-1 outline-none";

/** The icon's own pane, tinted with the icon's colour. */
function TileIcon({ colour, children }: { colour: string; children: ReactNode }) {
  return (
    <span aria-hidden className="grid size-11 place-items-center rounded-[13px] shadow-0" style={{ background: `color-mix(in srgb, ${colour} 13%, transparent)` }}>
      {children}
    </span>
  );
}

/** A new, empty file of a common kind in two clicks: pick the kind, then name it. */
function StartNew() {
  const ui = useLibraryUI();
  return (
    <section aria-label="Start something new">
      <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 xl:grid-cols-8">
        {STARTERS.map(({ kind, label, hint, ext, family, colour }, i) => (
          <li key={kind}>
            <button type="button" title={hint} onClick={() => ui.createNew(kind, null)} className={tile} style={{ "--i": i + 1 } as CSSProperties}>
              <TileIcon colour={colour}>{kind === "organizer" ? <CalendarCheck size={24} aria-hidden className="crate-duo text-[#0e9384]" /> : <FileTypeIcon ext={ext} family={family} size={26} />}</TileIcon>
              {label}
            </button>
          </li>
        ))}
        <li>
          <Link href={SCAN_HREF} title="From photos of paper pages" className={tile} style={{ "--i": 7 } as CSSProperties}>
            <TileIcon colour="#d32f2f">
              <ScanLine size={24} aria-hidden className="text-[#d32f2f]" />
            </TileIcon>
            Scan to PDF
          </Link>
        </li>
        <li>
          <Link href="/app/templates/" title="Start from a ready-made file" className={tile} style={{ "--i": 8 } as CSSProperties}>
            <TileIcon colour="var(--accent)">
              <LayoutTemplate size={24} aria-hidden className="crate-duo text-accent" />
            </TileIcon>
            Templates
          </Link>
        </li>
      </ul>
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

/** The top of Home: a greeting beside the crate filling up, what's in the library, and where to start. */
function HomeHero({ files, bytes, starred, empty }: { files: number; bytes: number; starred: number; empty: boolean }) {
  const { navigate } = useShell();
  const { profile } = useAccount();
  const ui = useLibraryUI();
  // The clock is read after hydration, so the static page and first paint agree.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => setNow(Date.now()), []); // eslint-disable-line react-hooks/set-state-in-effect
  const first = profile?.display_name?.trim().split(/\s+/)[0];
  return (
    <section aria-labelledby="home-hello" className="crate-arrive relative isolate overflow-hidden rounded-[24px] bg-surface p-6 shadow-1 md:p-8">
      <span aria-hidden className="absolute right-20 top-1/2 -translate-y-1/2 max-md:hidden">
        <CrateAlive size={112} />
      </span>
      <div className="md:pr-64">
        <p className="text-sm text-ink-3">{now === null ? "\u00a0" : dayFmt.format(now)}</p>
        <h2 id="home-hello" className="mt-1 text-[clamp(26px,3vw,34px)] font-semibold leading-[1.2] tracking-[-0.03em] text-ink">
          {now === null ? "Welcome back" : greetingFor(new Date(now).getHours())}
          {first ? <span className="text-accent">, {first}</span> : null}
        </h2>
        <p className="mt-1.5 max-w-[52ch] text-sm text-ink-2">{empty ? "Open a file to begin. Each one gets its own tab, so you can switch between them." : "Every file you own, in one calm place. Pick up where you left off, or start something new."}</p>
        {files ? (
          <dl className="mt-5 flex flex-wrap gap-2 text-xs">
            {[
              { n: String(files), l: files === 1 ? "file" : "files", Icon: Files },
              { n: formatBytes(bytes), l: "on this device", Icon: HardDrive },
              { n: String(starred), l: "starred", Icon: Star },
            ].map(({ n, l, Icon }) => (
              <div key={l} className="flex items-center gap-1.5 rounded-full bg-surface py-1 pl-1 pr-3 shadow-0 max-sm:px-2.5">
                <IconChip tone="accent" className="!rounded-full max-sm:!hidden">
                  <Icon size={13} />
                </IconChip>
                <dt className="sr-only">{l}</dt>
                <dd className="font-semibold tabular-nums text-ink">{n}</dd>
                <span className="text-ink-2">{l}</span>
              </div>
            ))}
          </dl>
        ) : null}
        <div className="mt-5 flex flex-wrap gap-2">
          <NewMenu />
          {empty ? null : (
            <>
              <Button icon={<Upload size={14} aria-hidden />} onClick={() => ui.openAdd()}>
                Add files
              </Button>
              <Button icon={<Library size={14} aria-hidden />} onClick={() => navigate("/app/library/")}>
                Open Library
              </Button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

/** The one thing on Home before there are any files. */
function FirstFile() {
  const sample = useSample();
  return (
    <div className="mt-6">
      <DropZone
        big
        folderId={null}
        title="Open your first file"
        actions={
          <Button size="lg" disabled={sample.busy} onClick={() => void sample.open()}>
            {sample.busy ? "Making it…" : "Try sample files"}
          </Button>
        }
      />
    </div>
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
      <div className="mb-3 flex items-baseline justify-between">
        <h3 id="continue-heading" className={sectionTitle}>
          Continue where you left off
        </h3>
        <Link href="/app/recent/" className={seeAll}>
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
                className="crate-tile group flex w-full flex-col rounded-xl bg-surface text-left shadow-1 outline-none"
              >
                <span className="relative block h-32 bg-sunken">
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
    <AppPage title="Home" heading={null}>
      <HomeHero {...totals} empty={empty} />
      {empty ? null : (
        <div className="mt-6">
          <StartNew />
        </div>
      )}
      <BackupBanner className="mt-6" />
      {/* Someone new sees one thing to do; the rest of Home arrives with their first file. */}
      {empty ? <FirstFile /> : <FirstSteps />}
      {/* What you were doing, beside what's on for today. */}
      {empty ? null : (
        <div className={cx("mt-10 grid items-start gap-x-8 gap-y-10", continueFiles.length > 0 && "lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]")}>
          <ContinueRow files={continueFiles} />
          <div className="grid min-w-0 gap-8">
            <YourDay />
            <ComingUp />
          </div>
        </div>
      )}
      <div className="mt-6">
        <SelectionBar items={chosen} context="home" onClear={() => setSelected(new Set())} />
      </div>
      <Section id="edited" title="Recently edited" extra={<ViewSwitch />} href="/app/library/" items={edited} context="library" selected={selected} onSelect={setSelected} />
      <Section id="added" title="Recently added" href="/app/library/" items={added} context="home" selected={selected} onSelect={setSelected} />
    </AppPage>
  );
}
