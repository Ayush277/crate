"use client";

import { useSync } from "@/components/sync/sync-context";
import { formatBytes } from "@crate/file-core";
import { Button, Dialog, IconChip, useToast } from "@crate/ui";
import { CheckCircle2, CircleAlert, DatabaseBackup, Loader2 } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLibrary } from "@/components/library/library-context";
import { useSample } from "@/components/onboarding/sample";
import { useShell } from "@/components/shell/shell-context";
import { onDesktop, saveFile } from "@/lib/desktop/native";
import { downloadBlob } from "@/lib/download";
import { BACKUP_SETTINGS, backupHealth, backupName, makeBackup, restoreBackup, type BackupHealth, type LastBackup, type RestoreResult } from "@/lib/library/backup";
import { logActivity } from "@/lib/library/audit";
import { describeError } from "@/lib/library/import";
import { onPersistence, persistence, type Persistence } from "@/lib/library/persist";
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

  const backUp = useCallback(async () => {
    if (!start("backup")) return;
    try {
      const settings: Record<string, string> = {};
      for (const k of BACKUP_SETTINGS) {
        const v = localStorage.getItem(k);
        if (v !== null) settings[k] = v;
      }
      const planner = { tasks: await plannerStore.allTasks(), templates: await plannerStore.allTemplates(), doodles: await plannerStore.allDoodles() };
      const at = Date.now();
      const made = await withBackend((store) => makeBackup(store, { planner, settings }, { now: at, onProgress: (done, total) => setBusy({ what: "backup", done, total }) }));
      const name = backupName(at);
      if (onDesktop()) {
        if (!(await saveFile(name, made.blob))) return;
      } else downloadBlob(name, made.blob);
      const next = { at, files: made.files, bytes: made.bytes };
      setLast(next);
      setNow(Date.now());
      remember(LAST_KEY, JSON.stringify(next));
      void logActivity("backup", name, `full backup, ${made.files} file${made.files === 1 ? "" : "s"}`);
      toast.show({
        message: made.missing.length
          ? `Backed up ${made.files} files. ${made.missing.length} couldn't be read and ${made.missing.length === 1 ? "isn't" : "aren't"} in it: ${made.missing.slice(0, 3).join(", ")}.`
          : `${onDesktop() ? "Saved" : "Downloaded"} a backup of ${made.files} ${made.files === 1 ? "file" : "files"} (${formatBytes(made.blob.size)}). Keep a copy off this device, such as on a USB stick or in Google Drive.`,
        tone: made.missing.length ? "danger" : "neutral",
      });
    } catch (e) {
      toast.show({ message: `The backup couldn't be made. ${describeError(e)}`, tone: "danger" });
    } finally {
      stop();
    }
  }, [start, stop, toast, withBackend]);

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
    () => ({ health: now ? backupHealth(snapshot, last, now) : { state: "empty" }, last, kept, busy, later: laterUntil > now, remindLater, backUp, pickRestore: () => input.current?.click() }),
    [snapshot, last, now, kept, busy, laterUntil, remindLater, backUp],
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

/** Shown above Home and the Library until the first backup, and again once enough has changed. */
export function BackupBanner({ className = "" }: { className?: string }) {
  const { health, later, kept, busy, remindLater, backUp, last } = useBackup();
  const { own } = useSample();
  // With Drive sync working there is already a second copy, so "only in this browser" would be wrong.
  const sync = useSync();
  if (sync.driveOn && sync.lastSyncedAt && sync.state !== "reconnect" && sync.state !== "error") return null;
  if (!own || later || (health.state !== "never" && health.state !== "stale")) return null;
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
              ? "If this Mac is lost, so are they. A backup is one ZIP with everything in it."
              : `Clearing this site's data deletes them.${kept === "refused" ? " The browser may also clear them if the disk runs low." : ""} A backup is one ZIP with everything in it.`}
        </p>
      </div>
      <div className="flex gap-2">
        <Button size="sm" variant="ghost" onClick={remindLater}>
          Tomorrow
        </Button>
        <Button size="sm" disabled={!!busy} onClick={() => void backUp()}>
          Back up now
        </Button>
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
