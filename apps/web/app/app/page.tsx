"use client";

import { getFormat } from "@crate/file-core";
import { Button, FileTypeIcon } from "@crate/ui";
import { Plus, Upload } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useAccount } from "@/components/account/account-context";
import { JobIcon } from "@/components/ai/job-icon";
import { useJob } from "@/components/ai/use-job";
import { ComingUp } from "@/components/dates/coming-up";
import { BackupBanner } from "@/components/backup/backup-context";
import { CrateAlive } from "@/components/crate-alive";
import { Brief } from "@/components/home/brief";
import { FoundPanel, type FoundKeys } from "@/components/home/found";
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
import { useShell } from "@/components/shell/shell-context";
import { canView } from "@/components/viewers/viewer";
import { readableByAi } from "@/lib/ai/readable";
import { readyFor } from "@/lib/ai/ready";
import { useT } from "@/lib/i18n";
import { glyphExt } from "@/lib/library/glyph";
import { fileActive, folderMap } from "@/lib/library/ops";
import type { Snapshot } from "@/lib/library/store";

const greetingFor = (h: number) => (h < 5 ? "Working late" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening");

interface Finding {
  query: string;
  onFind: (query: string) => void;
  keys: RefObject<FoundKeys | null>;
  clearing: number;
}

/** The top of Home: a greeting and one box that finds the exact line in any file. Without files, the box would have nothing to read. */
function HomeHero({ snapshot, empty, finding }: { snapshot: Snapshot; empty: boolean; finding: Finding }) {
  const t = useT();
  const { profile } = useAccount();
  // The clock is read after hydration, so the static page and first paint agree.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => setNow(Date.now()), []); // eslint-disable-line react-hooks/set-state-in-effect
  const first = profile?.display_name?.trim().split(/\s+/)[0];
  return (
    <section aria-labelledby="home-hello" data-ui="hello" className="mx-auto max-w-[720px] pt-2 text-center md:pt-8">
      {/* Without files, the crate to fill is in the drop zone below. */}
      {empty ? null : (
        <span aria-hidden className="mb-4 inline-block max-md:hidden">
          <CrateAlive size={44} />
        </span>
      )}
      <h2 id="home-hello" data-ui="title" className="text-2xl font-semibold tracking-[-0.03em] text-ink md:text-[30px] md:leading-[1.2]">
        {now === null ? t("Welcome back") : t(greetingFor(new Date(now).getHours()))}
        {first ? `, ${first}` : ""}
      </h2>
      <p className="mt-1.5 text-md text-ink-2">{empty ? t("Drop in any file. Then ask it anything.") : t("Search once, and see the exact line in every file.")}</p>
      {empty ? null : (
        <>
          <OneBox className="mt-6 text-left" onFind={finding.onFind} keys={finding.keys} clearing={finding.clearing} />
          {finding.query ? null : <Starts snapshot={snapshot} />}
        </>
      )}
    </section>
  );
}

/** Under the box: bring in a file, make one, or start a job on the files used last. */
function Starts({ snapshot }: { snapshot: Snapshot }) {
  const t = useT();
  const ui = useLibraryUI();
  const start = useJob();
  const sample = useSample();
  // Not one that was only just made: there's nothing in it to explain yet.
  const last = useMemo(() => {
    const fm = folderMap(snapshot.folders);
    return snapshot.files
      .filter((f) => f.formatId !== "canvas" && (f.origin !== "crate" || f.modifiedAt - f.createdAt > 60_000 || sample.ids.has(f.id)) && fileActive(fm, f) && canView(f) && readableByAi(f))
      .sort((a, b) => (b.openedAt ?? b.createdAt) - (a.openedAt ?? a.createdAt))
      .slice(0, 2);
  }, [snapshot, sample.ids]);
  const pill = "inline-flex h-9 max-w-full items-center gap-2 rounded-full border border-line bg-surface px-3.5 text-sm font-medium text-ink outline-none transition-colors hover:border-line-strong hover:bg-hover focus-visible:shadow-focus";
  return (
    <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
      <button type="button" onClick={() => ui.openAdd()} className={pill}>
        <Upload size={15} aria-hidden className="text-ink-2" />
        {t("Add files")}
      </button>
      <NewMenu
        align="center"
        trigger={
          <button type="button" className={pill}>
            <Plus size={15} aria-hidden className="text-ink-2" />
            {t("New")}
          </button>
        }
      />
      {last.map((f) => {
        const job = readyFor(f)[0]!;
        return (
          <button key={f.id} type="button" title={`${t(job.label)}: ${f.name}`} onClick={() => start(f.id, job)} className={`${pill} max-sm:hidden`}>
            <JobIcon job={job} className="shrink-0 text-ink-2" />
            {t(job.label)}
            <span className="flex min-w-0 items-center gap-1.5 font-normal text-ink-2">
              <FileTypeIcon ext={glyphExt(f.name, f.formatId)} family={getFormat(f.formatId).family} size={15} />
              <span className="max-w-[120px] truncate">{f.name.replace(/\.[^.]+$/, "")}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** The one thing on Home before there are any files. */
function FirstFile() {
  const sample = useSample();
  return (
    <div className="mx-auto mt-7 max-w-[720px]">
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
  const { prefs } = useShell();
  const loading = status.state === "loading";
  const empty = status.state === "ready" && snapshot.files.every((f) => f.trashedAt !== null);
  const on = (id: string) => prefs.extraPlaces?.includes(id);
  const [query, setQuery] = useState("");
  const [clearing, setClearing] = useState(0);
  const keys = useRef<FoundKeys>(null);
  const clear = useCallback(() => setClearing((n) => n + 1), []);

  return (
    <AppPage title="Home" heading={null}>
      <HomeHero snapshot={snapshot} empty={empty} finding={{ query, onFind: setQuery, keys, clearing }} />
      {/* While searching, the found lines take the place of the files; those keep their state for when the box is empty again. */}
      {query && !empty ? <FoundPanel query={query} keys={keys} onClear={clear} className="mx-auto mt-6 max-w-[860px]" /> : null}
      {query ? null : <BackupBanner className="mt-8" />}
      {/* Someone new sees one thing to do; the rest of Home arrives with their first file, and files come first. */}
      {empty ? (
        <FirstFile />
      ) : (
        <div hidden={!!query}>
          <Brief className="mt-8" />
          <HomeFiles snapshot={snapshot} loading={loading} />
          <HomeFolders snapshot={snapshot} loading={loading} />
          <FirstSteps />
          <div className="mt-8 grid items-start gap-x-6 gap-y-8 lg:grid-cols-[repeat(auto-fit,minmax(360px,1fr))]">
            {on("planner") ? <YourDay /> : null}
            {on("money") ? <MonthSoFar /> : null}
            <ComingUp />
          </div>
        </div>
      )}
    </AppPage>
  );
}
