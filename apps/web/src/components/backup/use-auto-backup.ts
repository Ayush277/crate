"use client";

import { useToast } from "@crate/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLibrary } from "@/components/library/library-context";
import { sampleFileIds } from "@/lib/account/guest";
import { allowPlace, AUTO_KEY, autoBackupName, checkPlace, choosePlace, clearOld, isDue, NeedsClick, NO_AUTO, PERIOD, placeKind, putBackup, readAuto, writeAuto, type AutoBackup, type Every, type PlaceKind } from "@/lib/library/auto-backup";
import { logActivity } from "@/lib/library/audit";
import type { BackupResult } from "@/lib/library/backup";
import { describeError } from "@/lib/library/import";
import { librarySignature, shortHash } from "@/lib/sync/plan";

export interface AutoBackupValue {
  auto: AutoBackup;
  kind: PlaceKind | null;
  /** From a click: turning it on asks for a folder first, where there is one to ask for. */
  setEvery: (every: Every) => Promise<void>;
  changePlace: () => Promise<void>;
  /** From a click: lets Crate write to the folder again, then makes the backup that was waiting. */
  allowAgain: () => Promise<void>;
  /** The folder is there but the browser wants a click first. */
  needsClick: boolean;
}

interface Tools {
  /** False when another backup or restore is running. */
  begin: () => boolean;
  end: () => void;
  make: (at: number) => Promise<BackupResult>;
  done: (last: { at: number; files: number; bytes: number }) => void;
  /** The Planner's contents, so a change there counts too. */
  planner: () => Promise<unknown>;
}

/** Makes full backups by itself, quietly: it only speaks up when it can't. */
export function useAutoBackup({ begin, end, make, done, planner }: Tools): AutoBackupValue {
  const toast = useToast();
  const { snapshot, status } = useLibrary();
  const [auto, setAuto] = useState<AutoBackup>(NO_AUTO);
  const [kind, setKind] = useState<PlaceKind | null>(null);
  const [needsClick, setNeedsClick] = useState(false);
  const allowRef = useRef<() => Promise<void>>(async () => {});
  const live = useRef(snapshot);
  useEffect(() => {
    live.current = snapshot;
  });

  const keep = useCallback((next: AutoBackup) => {
    writeAuto(next);
    setAuto(next);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- saved in this browser, so only readable after hydration
    setAuto(readAuto());
    void placeKind().then(setKind);
    const onStorage = (e: StorageEvent) => e.key === AUTO_KEY && setAuto(readAuto());
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  /** `asked`: from a click, so it runs now and says how it went. */
  const run = useCallback(
    async (asked: boolean) => {
      const where = await placeKind();
      const job = async () => {
        const now = Date.now();
        const was = readAuto();
        if (was.every === "off" || where === "none" || (!asked && !isDue(was, now))) return;
        // A download needs the page in front; it waits for the next look.
        if (!asked && where === "downloads" && document.visibilityState !== "visible") return;
        const samples = new Set(sampleFileIds());
        if (!live.current.files.some((f) => f.trashedAt === null && !samples.has(f.id))) return;
        if (!begin()) return;
        try {
          const mark = `${librarySignature(live.current)}.${shortHash(JSON.stringify(await planner()))}`;
          if (!asked && was.mark === mark && !was.problem) return keep({ ...was, looked: now });
          await checkPlace(where);
          const made = await make(now);
          const name = autoBackupName(now);
          await putBackup(where, name, made.blob);
          const names = await clearOld(where, [...was.names.filter((n) => n !== name), name]);
          // Read again: the person may have changed the setting while it was being made.
          const lost = made.missing.length;
          keep({ ...readAuto(), at: now, looked: now, mark, names, said: null, problem: lost ? `${lost} ${lost === 1 ? "file" : "files"} couldn't be read and ${lost === 1 ? "isn't" : "aren't"} in the last backup: ${made.missing.slice(0, 3).join(", ")}.` : null });
          setNeedsClick(false);
          done({ at: now, files: made.files, bytes: made.bytes });
          void logActivity("backup", name, `automatic backup, ${made.files} file${made.files === 1 ? "" : "s"}`);
          if (asked) toast.show({ message: where === "downloads" ? "Your first automatic backup is in your downloads." : `Backed up to “${was.place}”. From now on this happens by itself.` });
        } catch (e) {
          const click = e instanceof NeedsClick;
          setNeedsClick(click);
          const quiet = !asked && was.said !== null && now - was.said < PERIOD.day;
          keep({ ...readAuto(), problem: click ? e.message : describeError(e), said: quiet ? was.said : now });
          if (quiet) return;
          toast.show(
            click
              ? { message: "It's time for your automatic backup. Your browser needs your OK first.", action: { label: "Allow", onClick: () => void allowRef.current() }, duration: 15000 }
              : { message: `The automatic backup couldn't be made. ${describeError(e)}`, tone: "danger", duration: 10000 },
          );
        } finally {
          end();
        }
      };
      // Two tabs must not both make one.
      if (navigator.locks) await navigator.locks.request("crate.backup.auto", { ifAvailable: true }, (lock) => (lock ? job() : undefined));
      else await job();
    },
    [begin, end, make, done, planner, keep, toast],
  );

  // A little after opening, so it never slows the start, and then every hour while Crate stays open.
  const ready = status.state === "ready";
  useEffect(() => {
    if (!ready || auto.every === "off") return;
    const first = window.setTimeout(() => void run(false), 12_000);
    const hourly = window.setInterval(() => void run(false), 60 * 60 * 1000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(hourly);
    };
  }, [ready, auto.every, run]);

  const pick = useCallback(async (): Promise<string | null> => {
    try {
      return await choosePlace(await placeKind());
    } catch (e) {
      toast.show({ message: describeError(e), tone: "danger" });
      return null;
    }
  }, [toast]);

  const setEvery = useCallback(
    async (every: Every) => {
      const was = readAuto();
      if (every === was.every) return;
      if (every === "off") {
        setNeedsClick(false);
        return keep({ ...was, every, problem: null });
      }
      const place = kind === "downloads" ? null : (was.place ?? (await pick()));
      if (kind !== "downloads" && !place) return;
      keep({ ...readAuto(), every, place, problem: null });
      if (was.every === "off") await run(true);
    },
    [kind, keep, pick, run],
  );

  const changePlace = useCallback(async () => {
    const place = await pick();
    if (!place) return;
    // The backups in the old folder stay there; they're the person's to keep or remove.
    keep({ ...readAuto(), place, names: [], problem: null });
    await run(true);
  }, [keep, pick, run]);

  const allowAgain = useCallback(async () => {
    if (await allowPlace().catch(() => false)) await run(true);
  }, [run]);
  useEffect(() => {
    allowRef.current = allowAgain;
  }, [allowAgain]);

  return useMemo(() => ({ auto, kind, setEvery, changePlace, allowAgain, needsClick }), [auto, kind, setEvery, changePlace, allowAgain, needsClick]);
}
