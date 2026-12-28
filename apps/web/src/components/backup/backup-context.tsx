"use client";

import { stopGuest } from "@/lib/account/guest";
import { useSync } from "@/components/sync/sync-context";
import Link from "next/link";
import { formatBytes } from "@crate/file-core";
import { Button, Dialog, IconChip, Segmented, useToast } from "@crate/ui";
import { CheckCircle2, CircleAlert, DatabaseBackup, Loader2 } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLibrary } from "@/components/library/library-context";
import { useAutoBackup, type AutoBackupValue } from "./use-auto-backup";
import { useSample } from "@/components/onboarding/sample";
import { useShell } from "@/components/shell/shell-context";
import { macBackups, onDesktop, saveFile } from "@/lib/desktop/native";
import { downloadBlob, notify } from "@/lib/download";
import { KEEP_BACKUPS, type Every, type PlaceKind } from "@/lib/library/auto-backup";
import { BACKUP_SETTINGS, backupHealth, backupName, makeBackup, restoreBackup, type BackupHealth, type LastBackup, type RestoreResult } from "@/lib/library/backup";
import { logActivity } from "@/lib/library/audit";
import { describeError } from "@/lib/library/import";
import { onPersistence, persistence, type Persistence } from "@/lib/library/persist";
import { say } from "@/lib/notices";
import { plannerStore } from "@/lib/planner/store";
import { parsePrefs, PREFS_KEY } from "@/lib/prefs";

const LAST_KEY = "crate.backup.last.v1";
const LATER_KEY = "crate.backup.later.v1";
const LATER_MS = 24 * 60 * 60 * 1000;

type Busy = { what: "backup" | "restore"; done: number; total: number } | null;

interface BackupValue {
  health: BackupHealth;
  last: LastBackup | null;
  kept: Persistence;
  busy: Busy;
  /** The banner is put away until this time. */
  later: boolean;
  remindLater: () => void;
  backUp: () => Promise<void>;
  /** Opens the file picker, then restores. */
  pickRestore: () => void;
  /** Backups that make themselves. */
  automatic: AutoBackupValue;
}

const Ctx = createContext<BackupValue | null>(null);
export function useBackup(): BackupValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useBackup must be used inside <BackupProvider>");
  return v;
}

function readLast(): LastBackup | null {
  try {
    const v = JSON.parse(localStorage.getItem(LAST_KEY) ?? "null") as Partial<LastBackup> | null;
    return v && typeof v.at === "number" && typeof v.files === "number" && typeof v.bytes === "number" ? { at: v.at, files: v.files, bytes: v.bytes } : null;
  } catch {
    return null;
  }
}
const remember = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage blocked: asked again next time */
  }
};

const allPlans = async () => ({ tasks: await plannerStore.allTasks(), templates: await plannerStore.allTemplates(), doodles: await plannerStore.allDoodles() });

export function BackupProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const { snapshot, withBackend } = useLibrary();
  const { setPrefs } = useShell();
  const [last, setLast] = useState<LastBackup | null>(null);
  const [kept, setKept] = useState<Persistence>("unknown");
  const [busy, setBusy] = useState<Busy>(null);
  const [now, setNow] = useState(0);
  const [laterUntil, setLaterUntil] = useState(0);
  const [result, setResult] = useState<RestoreResult | null>(null);
  const working = useRef(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect -- saved in this browser, so only readable after hydration */
    setLast(readLast());
    setNow(Date.now());
    try {
      setLaterUntil(Number(localStorage.getItem(LATER_KEY)) || 0);
    } catch {
      /* storage blocked */
    }
    /* eslint-enable react-hooks/set-state-in-effect */
    const check = () => void persistence().then(setKept);
    check();
    const t = window.setInterval(() => setNow(Date.now()), 60 * 60 * 1000);
    // Another tab made the backup.
    const onStorage = (e: StorageEvent) => e.key === LAST_KEY && setLast(readLast());
    window.addEventListener("storage", onStorage);
    const off = onPersistence(check);
    return () => {
      window.clearInterval(t);
      window.removeEventListener("storage", onStorage);
      off();
    };
  }, []);

  const start = useCallback(
    (what: "backup" | "restore") => {
      if (working.current) {
        toast.show({ message: "Wait for the current backup or restore to finish." });
        return false;
      }
      working.current = true;
      setBusy({ what, done: 0, total: 0 });
      return true;
    },
    [toast],
  );
  const stop = useCallback(() => {
    working.current = false;
    setBusy(null);
  }, []);

  const make = useCallback(
    async (at: number, onProgress?: (done: number, total: number) => void) => {
      const settings: Record<string, string> = {};
      for (const k of BACKUP_SETTINGS) {
        const v = localStorage.getItem(k);
        if (v !== null) settings[k] = v;
      }
      const planner = await allPlans();
      return withBackend((store) => makeBackup(store, { planner, settings }, { now: at, ...(onProgress ? { onProgress } : {}) }));
    },
    [withBackend],
  );
  const made = useCallback((next: LastBackup) => {
    setLast(next);
    setNow(Date.now());
    remember(LAST_KEY, JSON.stringify(next));
    say({ id: "backup", tone: "good", about: "backup", title: "Backup saved", note: `${next.files} ${next.files === 1 ? "file" : "files"}, ${formatBytes(next.bytes)}`, href: "/app/settings/storage/", quiet: true });
  }, []);

  // Automatic ones work behind the scenes: they hold the same turn, but show no progress bar.
  const begin = useCallback(() => (working.current ? false : (working.current = true)), []);
  const automatic = useAutoBackup({ begin, end: stop, make, done: made, planner: allPlans });

  const backUp = useCallback(async () => {
    if (!start("backup")) return;
    try {
      const at = Date.now();
      const zip = await make(at, (done, total) => setBusy({ what: "backup", done, total }));
      const name = backupName(at);
      if (onDesktop()) {
        if (!(await saveFile(name, zip.blob))) return;
      } else downloadBlob(name, zip.blob);
      made({ at, files: zip.files, bytes: zip.bytes });
      void logActivity("backup", name, `full backup, ${zip.files} file${zip.files === 1 ? "" : "s"}`);
      toast.show({
        message: zip.missing.length
          ? `Backed up ${zip.files} files. ${zip.missing.length} couldn't be read and ${zip.missing.length === 1 ? "isn't" : "aren't"} in it: ${zip.missing.slice(0, 3).join(", ")}.`
          : `${onDesktop() ? "Saved" : "Downloaded"} a backup of ${zip.files} ${zip.files === 1 ? "file" : "files"} (${formatBytes(zip.blob.size)}). Keep a copy off this device, such as on a USB stick or in Google Drive.`,
        tone: zip.missing.length ? "danger" : "neutral",
      });
    } catch (e) {
      toast.show({ message: `The backup couldn't be made. ${describeError(e)}`, tone: "danger" });
    } finally {
      stop();
    }
  }, [start, stop, toast, make, made]);

  const restore = useCallback(
    async (zip: File) => {
      if (!start("restore")) return;
      try {
        const r = await withBackend((store) => restoreBackup(store, zip, { onProgress: (done, total) => setBusy({ what: "restore", done, total }) }));
        const [tasks, templates] = [await plannerStore.allTasks(), await plannerStore.allTemplates()];
        await plannerStore.putTasks(r.planner.tasks.filter((t) => !tasks.some((x) => x.id === t.id)));
        for (const t of r.planner.templates) if (!templates.some((x) => x.id === t.id)) await plannerStore.putTemplate(t);
        for (const d of r.planner.doodles) if (!(await plannerStore.getDoodle(d.day))) await plannerStore.putDoodle(d);
        for (const [k, v] of Object.entries(r.settings)) remember(k, v);
        if (r.settings[PREFS_KEY]) setPrefs(parsePrefs(r.settings[PREFS_KEY]));
        void logActivity("import", zip.name, `restored ${r.added + r.copies} files`);
        setResult(r);
      } catch (e) {
        toast.show({ message: describeError(e), tone: "danger" });
      } finally {
        stop();
      }
    },
    [start, stop, toast, withBackend, setPrefs],
  );

  const remindLater = useCallback(() => {
    const until = Date.now() + LATER_MS;
    setLaterUntil(until);
    remember(LATER_KEY, String(until));
  }, []);

  const value = useMemo<BackupValue>(
    () => ({ health: now ? backupHealth(snapshot, last, now) : { state: "empty" }, last, kept, busy, later: laterUntil > now, remindLater, backUp, pickRestore: () => void (stopGuest("restore") || input.current?.click()), automatic }),
    [snapshot, last, now, kept, busy, laterUntil, remindLater, backUp, automatic],
  );

  return (
    <Ctx.Provider value={value}>
      {children}
      <input
        ref={input}
        type="file"
        accept=".zip,application/zip"
        hidden
        data-testid="restore-input"
        onChange={(e) => {
          const f = e.currentTarget.files?.[0];
          e.currentTarget.value = "";
          if (f) void restore(f);
        }}
      />
      {busy ? (
        <div role="status" className="fixed bottom-[calc(1rem+var(--phone-bar,0px))] left-1/2 z-[var(--z-toast)] flex w-[min(360px,calc(100vw-2rem))] -translate-x-1/2 items-center gap-3 rounded-lg bg-raised px-4 py-3 text-sm shadow-3">
          <Loader2 size={16} aria-hidden className="shrink-0 animate-spin text-accent motion-reduce:animate-none" />
          <span className="min-w-0 flex-1">
            <span className="block text-ink">{busy.what === "backup" ? "Backing up" : "Restoring"}{busy.total ? ` ${busy.done} of ${busy.total}` : "…"}</span>
            <span aria-hidden className="mt-1.5 block h-1 overflow-hidden rounded-full bg-sunken">
              <span className="block h-full rounded-full bg-accent transition-[width] duration-200" style={{ width: `${busy.total ? (busy.done / busy.total) * 100 : 4}%` }} />
            </span>
          </span>
        </div>
      ) : null}
      {result ? <RestoreSummary result={result} onClose={() => setResult(null)} /> : null}
    </Ctx.Provider>
  );
}

function RestoreSummary({ result: r, onClose }: { result: RestoreResult; onClose: () => void }) {
  const line = (n: number, one: string, many: string) => (n ? <li>{n === 1 ? one : many.replace("#", String(n))}</li> : null);
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={r.added + r.copies ? "Backup restored" : "Nothing new to restore"}
      description={`Backup from ${new Date(r.backedUpAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}.`}
      footer={
        <Button variant="primary" onClick={onClose}>
          Done
        </Button>
      }
    >
      <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-ink-2">
        {line(r.added, "1 file was added back.", "# files were added back.")}
        {line(r.same, "1 file was already here and left alone.", "# files were already here and left alone.")}
        {line(r.copies, "1 file here had changed since, so the backup's version was added beside it as a copy.", "# files here had changed since, so the backup's versions were added beside them as copies.")}
        {Object.keys(r.settings).length ? <li>Your look-and-feel settings came back too. Reload Crate to see all of them.</li> : null}
      </ul>
      {r.failed.length ? (
        <p role="alert" className="mt-3 text-sm text-danger">
          {r.failed.length === 1 ? "1 file" : `${r.failed.length} files`} couldn&apos;t be restored: {r.failed.slice(0, 5).join(", ")}
          {r.failed.length > 5 ? "…" : ""}
        </p>
      ) : null}
    </Dialog>
  );
}

/** Files with no other copy, or changed since the last one. Null when all is well, or it was put off until tomorrow. */
export function useBackupNeed(): Extract<BackupHealth, { state: "never" | "stale" }> | null {
  const { health, later, automatic } = useBackup();
  const { own } = useSample();
  // With Drive sync working there is already a second copy, so "only in this browser" would be wrong.
  const sync = useSync();
  if (sync.driveOn && sync.lastSyncedAt && sync.state !== "reconnect" && sync.state !== "error") return null;
  // Automatic backups that work need no reminding either.
  if (automatic.auto.every !== "off" && automatic.auto.at && !automatic.auto.problem) return null;
  if (!own || later || (health.state !== "never" && health.state !== "stale")) return null;
  return health;
}

/** Shown above Home and the Library until the first backup, and again once enough has changed. */
export function BackupBanner({ className = "" }: { className?: string }) {
  const { kept, busy, remindLater, backUp, last } = useBackup();
  const sync = useSync();
  const health = useBackupNeed();
  if (!health) return null;
  const n = health.files;
  const files = `${n} ${n === 1 ? "file" : "files"}`;
  const place = onDesktop() ? "this Mac" : "this browser";
  return (
    <section role="region" aria-label="Backup" className={`flex flex-wrap items-center gap-x-3.5 gap-y-3 rounded-xl bg-surface px-4 shadow-1 py-3 ${className}`}>
      <IconChip size="lg" tone="warn" className="max-sm:hidden">
        <DatabaseBackup size={18} />
      </IconChip>
      <div className="min-w-[200px] flex-1">
        <p className="text-sm font-medium text-ink">{health.state === "never" ? `${n === 1 ? "Your file lives" : `Your ${files} live`} only in ${place}` : `${files} changed since your last backup`}</p>
        <p className="mt-0.5 text-pretty text-xs text-ink-2">
          {health.state === "stale"
            ? `That was ${last ? new Date(last.at).toLocaleDateString(undefined, { dateStyle: "medium" }) : "a while ago"}.`
            : onDesktop()
              ? "If this Mac is lost, so are they. Turn on Google Drive and there's always a copy there, or save one ZIP with everything in it."
              : `Clearing this site's data deletes them.${kept === "refused" ? " The browser may also clear them if the disk runs low." : ""} Turn on Google Drive and there's always a copy there, or download one ZIP with everything in it.`}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="ghost" onClick={remindLater}>
          Tomorrow
        </Button>
        <Button size="sm" disabled={!!busy} onClick={() => void backUp()}>
          {onDesktop() ? "Save a backup" : "Download a backup"}
        </Button>
        {sync.driveSetUp && !sync.driveOn ? (
          <Link href="/app/account/#sync-title" data-ui="button" data-variant="primary" className="inline-flex h-7 items-center whitespace-nowrap rounded-sm bg-accent px-2.5 text-xs font-medium text-accent-ink outline-none hover:bg-accent-hover focus-visible:shadow-focus">
            Use Google Drive
          </Link>
        ) : null}
      </div>
    </section>
  );
}

/** One line on where the library stands, for Settings. */
export function BackupStatus() {
  const { health, last } = useBackup();
  const good = health.state === "good";
  const when = last ? new Date(last.at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : null;
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-ink-2" data-testid="backup-status">
      {good ? <CheckCircle2 size={14} aria-hidden className="text-ok" /> : health.state === "empty" ? null : <CircleAlert size={14} aria-hidden className="text-warn" />}
      {health.state === "empty" ? "Nothing to back up yet" : when ? `${when}${good && !health.changed ? ", up to date" : ""}${"changed" in health && health.changed ? `, ${health.changed} changed since` : ""}${health.state === "stale" ? `, ${health.files} changed since` : ""}` : "Never backed up"}
    </span>
  );
}

const EVERY: { value: Every; label: string }[] = [
  { value: "off", label: "Off" },
  { value: "day", label: "Daily" },
  { value: "week", label: "Weekly" },
];

/** Settings → Storage: where the second copy lives. Crate is free and has no storage of its own, so it's the person's Google Drive. */
export function DriveCopy() {
  const sync = useSync();
  const working = sync.driveOn && !!sync.lastSyncedAt && sync.state !== "reconnect" && sync.state !== "error";
  return (
    <span className="flex flex-wrap items-center justify-end gap-2">
      <span className="inline-flex items-center gap-1.5 text-xs text-ink-2">
        {working ? <CheckCircle2 size={14} aria-hidden className="text-ok" /> : <CircleAlert size={14} aria-hidden className="text-warn" />}
        {working ? `Last saved there ${new Date(sync.lastSyncedAt!).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}` : sync.driveOn ? "Needs a look" : "Off"}
      </span>
      <Link href="/app/account/#sync-title" className="inline-flex h-7 items-center rounded-md border border-line px-3 text-sm text-ink outline-none hover:bg-hover focus-visible:shadow-focus">
        {sync.driveOn ? "Open sync" : "Turn on"}
      </Link>
    </span>
  );
}

/** What saving copies to a folder does, in one plain line. */
export function autoBackupHint(kind: PlaceKind | null): string {
  if (kind === "none") return onDesktop() ? "Your copy of the Mac app is older than this. The newest Crate for Mac has it." : "This browser can't save to a folder by itself. Download a backup above instead.";
  return `Off unless you turn it on. A full backup by itself, into a folder you choose, when something has changed. Crate keeps the newest ${KEEP_BACKUPS} and removes its own older ones. Crate has to be open.`;
}

/** Settings → Storage: how often, where, and how the last one went. */
export function AutoBackupControls() {
  const { automatic, busy } = useBackup();
  const { auto, kind, setEvery, changePlace, allowAgain, needsClick } = automatic;
  if (kind === "none") return <span className="text-xs text-ink-3">{onDesktop() ? "Needs a newer app" : "Not in this browser"}</span>;
  const when = auto.at ? new Date(auto.at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : null;
  return (
    <div className="flex max-w-[300px] flex-col gap-2 sm:items-end sm:text-right">
      <Segmented<Every> label="Copies in a folder" value={auto.every} onValueChange={(v) => void setEvery(v)} options={EVERY} />
      {auto.every !== "off" ? (
        <>
          {auto.problem ? (
            <p role="alert" className="text-xs text-danger">
              {auto.problem}
            </p>
          ) : when ? (
            <p className="text-xs text-ink-2">Last one: {when}</p>
          ) : null}
            <div className="flex min-w-0 flex-wrap items-center gap-2 sm:justify-end">
              <span className="max-w-[180px] truncate text-xs text-ink-2" title={auto.place ?? undefined}>
                {auto.place}
              </span>
              {needsClick ? (
                <Button size="sm" variant="primary" onClick={() => void allowAgain()}>
                  Allow
                </Button>
              ) : null}
              {kind === "mac" ? (
                <Button size="sm" variant="ghost" onClick={() => void macBackups.reveal().catch((e: unknown) => notify(describeError(e), "danger"))}>
                  Show
                </Button>
              ) : null}
              <Button size="sm" disabled={!!busy} onClick={() => void changePlace()}>
                Change folder…
              </Button>
            </div>
        </>
      ) : null}
    </div>
  );
}
