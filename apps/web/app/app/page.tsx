"use client";

import { formatBytes, getFormat, type FileRecord } from "@crate/file-core";
import { Button, FileTypeIcon, FormatGlyph, Segmented } from "@crate/ui";
import { CalendarCheck, LayoutTemplate, ScanLine, Upload } from "lucide-react";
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
import { DropZone, ViewSwitch } from "@/components/library/browser";
import { SelectionBar } from "@/components/library/selection-bar";
import { FileList } from "@/components/library/file-list";
import { useLibrary } from "@/components/library/library-context";
import { useLibraryUI } from "@/components/library/library-ui";
import { NewMenu } from "@/components/shell/new-menu";
import { AppPage } from "@/components/shell/page";
import { useShell } from "@/components/shell/shell-context";
import { useT } from "@/lib/i18n";
import { fileActive, folderMap, itemId, recentFiles, recentlyAdded, recentlyEdited, type Item } from "@/lib/library/ops";
import type { Snapshot } from "@/lib/library/store";
import type { Prefs } from "@/lib/prefs";
import { ListSkeleton } from "@/components/library/list-skeleton";

const asItems = (files: ReturnType<typeof recentFiles>): Item[] => files.map((file) => ({ type: "file", file }));

const sectionTitle = "text-md font-semibold tracking-[-0.01em] text-ink";
const seeAll = "rounded-xs text-xs font-medium text-ink-3 outline-none hover:text-ink focus-visible:shadow-focus";

/** Each wears the icon its file will have in the library. */
const STARTERS = [
  { kind: "document", label: "Document", hint: "Write with headings and lists", ext: "docx", family: "doc", colour: "var(--ff-doc)" },
  { kind: "spreadsheet", label: "Spreadsheet", hint: "Formulas, formatting, charts", ext: "xlsx", family: "sheet", colour: "var(--ff-sheet)" },
  { kind: "presentation", label: "Presentation", hint: "PowerPoint slides", ext: "pptx", family: "slide", colour: "var(--ff-slide)" },
  { kind: "organizer", label: "Organizer", hint: "Plan the day: lists, calendar", ext: "plan", family: "other", colour: "#0e9384" },
  { kind: "markdown", label: "Markdown", hint: "Write with a live preview", ext: "md", family: "code", colour: "var(--ff-other)" },
  { kind: "text", label: "Text note", hint: "Checkboxes, banner, tools", ext: "txt", family: "other", colour: "var(--ff-other)" },
] as const;

const tile = "crate-tile crate-arrive flex h-full w-full items-center gap-2.5 rounded-lg bg-surface p-2.5 text-left text-sm font-medium text-ink shadow-1 outline-none";

/** The icon's own pane, tinted with the icon's colour. */
function TileIcon({ colour, children }: { colour: string; children: ReactNode }) {
  return (
    <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-md shadow-0" style={{ background: `color-mix(in srgb, ${colour} 13%, transparent)` }}>
      {children}
    </span>
  );
}

/** A new, empty file of a common kind in two clicks: pick the kind, then name it. */
function StartNew() {
  const ui = useLibraryUI();
  return (
    <section aria-label="Start something new">
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {STARTERS.map(({ kind, label, hint, ext, family, colour }, i) => (
          <li key={kind}>
            <button type="button" title={hint} onClick={() => ui.createNew(kind, null)} className={tile} style={{ "--i": i + 1 } as CSSProperties}>
              <TileIcon colour={colour}>{kind === "organizer" ? <CalendarCheck size={20} aria-hidden className="crate-duo text-[#0e9384]" /> : <FileTypeIcon ext={ext} family={family} size={22} />}</TileIcon>
              <span className="min-w-0 truncate">{label}</span>
            </button>
          </li>
        ))}
        <li>
          <Link href={SCAN_HREF} title="From photos of paper pages" className={tile} style={{ "--i": 7 } as CSSProperties}>
            <TileIcon colour="#d32f2f">
              <ScanLine size={20} aria-hidden className="text-[#d32f2f]" />
            </TileIcon>
            <span className="min-w-0 truncate">Scan to PDF</span>
          </Link>
        </li>
        <li>
          <Link href="/app/templates/" title="Start from a ready-made file" className={tile} style={{ "--i": 8 } as CSSProperties}>
            <TileIcon colour="var(--accent)">
              <LayoutTemplate size={20} aria-hidden className="crate-duo text-accent" />
            </TileIcon>
            <span className="min-w-0 truncate">Templates</span>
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

/** The top of Home: a greeting beside the crate filling up, and the two ways to begin. One low line, so files come first. */
function HomeHero({ files, bytes, empty }: { files: number; bytes: number; empty: boolean }) {
  const { profile } = useAccount();
  const ui = useLibraryUI();
  // The clock is read after hydration, so the static page and first paint agree.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => setNow(Date.now()), []); // eslint-disable-line react-hooks/set-state-in-effect
  const first = profile?.display_name?.trim().split(/\s+/)[0];
  return (
    <section aria-labelledby="home-hello" data-ui="hero" className="crate-arrive relative isolate flex flex-wrap items-center gap-x-5 gap-y-4 overflow-hidden rounded-xl bg-surface p-4 shadow-1 md:px-6">
      <span aria-hidden className="px-4 max-sm:hidden">
        <CrateAlive size={52} />
      </span>
      <div className="min-w-0 flex-1 basis-[240px]">
        <h2 id="home-hello" data-ui="title" className="truncate text-xl font-semibold tracking-[-0.025em] text-ink">
          {now === null ? "Welcome back" : greetingFor(new Date(now).getHours())}
          {first ? <span className="text-accent">, {first}</span> : null}
        </h2>
        <p className="mt-0.5 min-h-[18px] text-sm text-ink-2">
          {empty ? "Open a file to begin. Each one gets its own tab, so you can switch between them." : [now === null ? null : dayFmt.format(now), files ? `${files} ${files === 1 ? "file" : "files"}, ${formatBytes(bytes)}` : null].filter(Boolean).join(" · ")}
        </p>
      </div>
      <div className="flex shrink-0 gap-2">
        {empty ? null : (
          <Button icon={<Upload size={14} aria-hidden />} onClick={() => ui.openAdd()}>
            Add files
          </Button>
        )}
        <NewMenu align="end" />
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
function ContinueCards({ files }: { files: FileRecord[] }) {
  const { navigate } = useShell();
  const [now, setNow] = useState<number | null>(null);
  const [read, setRead] = useState<Record<string, Place>>({});
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect -- the clock and this browser's reading places, read after hydration */
    setNow(Date.now());
    setRead(readPlaces());
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);
  return (
      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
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
                data-grow={f.id}
                className="crate-tile group flex h-full w-full flex-col rounded-xl bg-surface text-left shadow-1 outline-none"
              >
                <span className="relative block h-32 w-full shrink-0 bg-sunken md:h-40">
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
                    <span data-full-name={f.name} className="line-clamp-2 text-sm font-medium text-ink [overflow-wrap:anywhere]">
                      {f.name}
                    </span>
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
  );
}

const TABS = [
  { value: "continue", label: "Continue" },
  { value: "edited", label: "Edited" },
  { value: "added", label: "Added" },
] as const;

/** Your files on Home, once: where you left off, edited last or added last. One place, so a file isn't listed three times. */
function HomeFiles({ snapshot, loading }: { snapshot: Snapshot; loading: boolean }) {
  const t = useT();
  const { prefs, setPrefs } = useShell();
  const opened = useMemo(() => recentFiles(snapshot, 4), [snapshot]);
  const edited = useMemo(() => asItems(recentlyEdited(snapshot, 5)), [snapshot]);
  const added = useMemo(() => asItems(recentlyAdded(snapshot, 5)), [snapshot]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // Nothing opened yet: the files just added are what there is to show.
  const tab = prefs.homeTab === "continue" && !opened.length && !loading ? "added" : prefs.homeTab;
  const items = tab === "edited" ? edited : added;
  const chosen = items.filter((i) => selected.has(itemId(i)));
  return (
    <section aria-labelledby="files-heading" className="mt-8">
      <div className="mb-3 flex min-h-8 flex-wrap items-center gap-x-3 gap-y-2">
        <h3 id="files-heading" className={sectionTitle}>
          {t("Your files")}
        </h3>
        <Segmented<Prefs["homeTab"]>
          label={t("Which files to show")}
          value={tab}
          onValueChange={(homeTab) => {
            setSelected(new Set());
            setPrefs({ homeTab });
          }}
          options={TABS.map((x) => ({ value: x.value, label: t(x.label) }))}
        />
        <div className="ml-auto flex items-center gap-2">
          <Link href={tab === "continue" ? "/app/recent/" : "/app/library/"} className={seeAll}>
            {t("See all")}
          </Link>
          {tab === "continue" ? null : <ViewSwitch />}
        </div>
      </div>
      {/* Every tab keeps the same height, so what's below stays put when you switch. */}
      <div className="md:min-h-[236px]">
        {loading ? (
          tab === "continue" ? <CardsSkeleton /> : <ListSkeleton view={prefs.libraryView} count={5} />
        ) : tab === "continue" ? (
          <ContinueCards files={opened} />
        ) : (
          <>
            <SelectionBar items={chosen} all={items} context={tab === "edited" ? "library" : "home"} onSelect={setSelected} />
            <FileList key={tab} items={items} context={tab === "edited" ? "library" : "home"} view={prefs.libraryView} label={tab === "edited" ? "Recently edited" : "Recently added"} selected={selected} onSelect={setSelected} />
          </>
        )}
      </div>
    </section>
  );
}

function CardsSkeleton() {
  return (
    <div className="crate-skeleton">
      <p role="status" className="sr-only">
        Opening your files…
      </p>
      <div aria-hidden className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="overflow-hidden rounded-xl bg-surface shadow-1">
            <span className="h-32 md:h-40" style={{ "--i": i } as CSSProperties} />
            <div className="p-3">
              <span className="my-2 h-2.5 w-2/3 rounded-full" style={{ "--i": i } as CSSProperties} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function HomePage() {
  const { snapshot, status } = useLibrary();
  const loading = status.state === "loading";
  const empty = status.state === "ready" && snapshot.files.every((f) => f.trashedAt !== null);
  const totals = useMemo(() => {
    const fm = folderMap(snapshot.folders);
    const live = snapshot.files.filter((f) => fileActive(fm, f));
    return { files: live.length, bytes: live.reduce((n, f) => n + f.size, 0) };
  }, [snapshot]);

  return (
    <AppPage title="Home" heading={null}>
      <HomeHero {...totals} empty={empty} />
      {empty ? null : (
        <div className="mt-3">
          <StartNew />
        </div>
      )}
      <BackupBanner className="mt-6" />
      {/* Someone new sees one thing to do; the rest of Home arrives with their first file. */}
      {empty ? <FirstFile /> : <FirstSteps />}
      {empty ? null : (
        <>
          <HomeFiles snapshot={snapshot} loading={loading} />
          <div className="mt-8 grid items-start gap-x-6 gap-y-8 lg:grid-cols-[repeat(auto-fit,minmax(360px,1fr))]">
            <YourDay />
            <ComingUp />
          </div>
        </>
      )}
    </AppPage>
  );
}
