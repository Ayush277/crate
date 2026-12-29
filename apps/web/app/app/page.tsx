"use client";

import { formatBytes } from "@crate/file-core";
import { Button, FileTypeIcon } from "@crate/ui";
import { CalendarCheck, LayoutTemplate, ScanLine, Upload } from "lucide-react";
import Link from "next/link";
import { SCAN_HREF } from "@/lib/tools/scan-inbox";
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { useAccount } from "@/components/account/account-context";
import { ComingUp } from "@/components/dates/coming-up";
import { BackupBanner } from "@/components/backup/backup-context";
import { CrateAlive } from "@/components/crate-alive";
import { Brief } from "@/components/home/brief";
import { MonthSoFar } from "@/components/home/month-so-far";
import { OneBox } from "@/components/home/one-box";
import { HomeFiles } from "@/components/home/home-files";
import { HomeFolders } from "@/components/home/home-folders";
import { YourDay } from "@/components/planner/your-day";
import { FirstSteps } from "@/components/onboarding/checklist";
import { useSample } from "@/components/onboarding/sample";
import { DropZone } from "@/components/library/browser";
import { useLibrary } from "@/components/library/library-context";
import { useLibraryUI } from "@/components/library/library-ui";
import { NewMenu } from "@/components/shell/new-menu";
import { AppPage } from "@/components/shell/page";
import { fileActive, folderMap } from "@/lib/library/ops";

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
          {empty ? (
            "Open a file to begin. Each one gets its own tab, so you can switch between them."
          ) : (
            <>
              {now === null ? null : dayFmt.format(now)}
              {files ? (
                <>
                  {now === null ? null : " · "}
                  <Link href="/app/library/" className="rounded-xs outline-none hover:text-ink hover:underline focus-visible:shadow-focus">
                    {files} {files === 1 ? "file" : "files"}, {formatBytes(bytes)}
                  </Link>
                </>
              ) : null}
            </>
          )}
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
      <OneBox className="mt-3" />
      {empty ? null : <Brief className="mt-3" />}
      {empty ? null : (
        <div className="mt-3">
          <StartNew />
        </div>
      )}
      <BackupBanner className="mt-6" />
      {/* Someone new sees one thing to do; the rest of Home arrives with their first file, and files come first. */}
      {empty ? (
        <FirstFile />
      ) : (
        <>
          <HomeFolders snapshot={snapshot} loading={loading} />
          <HomeFiles snapshot={snapshot} loading={loading} />
          <FirstSteps />
          <div className="mt-8 grid items-start gap-x-6 gap-y-8 lg:grid-cols-[repeat(auto-fit,minmax(360px,1fr))]">
            <YourDay />
            <MonthSoFar />
            <ComingUp />
          </div>
        </>
      )}
    </AppPage>
  );
}
