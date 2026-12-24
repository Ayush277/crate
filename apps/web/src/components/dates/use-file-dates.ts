"use client";

import { splitName, type FileRecord } from "@crate/file-core";
import { useEffect, useState } from "react";
import { useLibrary } from "@/components/library/library-context";
import { useTextIndex } from "@/components/search/text-index";
import { useShell } from "@/components/shell/shell-context";
import { findDates, type FoundDate } from "@/lib/dates/find";
import { DATES_CHANGED, readKept } from "@/lib/dates/kept";
import { fileActive, folderMap } from "@/lib/library/ops";
import { addDays, dayKey, parseDay } from "@/lib/planner/model";
import { stampOf, type IndexedText } from "@/lib/search/index-db";

export interface FileDate extends FoundDate {
  key: string;
  file: FileRecord;
  hidden: boolean;
  /** Whole days from today. */
  left: number;
}

/** Papers and pictures of them. In a sheet a date is one of many rows, and a book's are part of the story. */
const READS = new Set(["pdf", "docx", "doc", "odt", "cratedoc", "txt", "md", "pptx", "ppt", "odp", "png", "jpeg", "webp", "heic"]);
/** What was found in a text already gone through; read again, a file has a new text. */
const known = new WeakMap<IndexedText, FoundDate[]>();
/** Further off than this it's more likely misread than useful. */
const YEARS = 10;

const pause = () => new Promise<void>((r) => setTimeout(r, 0));

/** Dates still to come in your files, soonest first. Null until they've been looked for. */
export function useFileDates(): FileDate[] | null {
  const { snapshot, status } = useLibrary();
  const { entries } = useTextIndex();
  const { prefs } = useShell();
  const [list, setList] = useState<FileDate[] | null>(null);
  const [again, setAgain] = useState(0);
  const on = prefs.fileDates && prefs.readText;

  // The day may have changed while the window was away, or a date been hidden elsewhere.
  useEffect(() => {
    const look = () => setAgain((n) => n + 1);
    window.addEventListener("focus", look);
    window.addEventListener("storage", look);
    window.addEventListener(DATES_CHANGED, look);
    return () => {
      window.removeEventListener("focus", look);
      window.removeEventListener("storage", look);
      window.removeEventListener(DATES_CHANGED, look);
    };
  }, []);

  useEffect(() => {
    if (status.state !== "ready") return;
    let gone = false;
    void (async () => {
      const out: FileDate[] = [];
      if (on) {
        const today = dayKey(new Date());
        const last = addDays(today, YEARS * 366);
        const hidden = new Set(readKept().hidden);
        const fm = folderMap(snapshot.folders);
        let work = 0;
        for (const file of snapshot.files) {
          const e = READS.has(file.formatId) ? entries.get(file.id) : undefined;
          if (!e || e.error || e.stamp !== stampOf(file) || !fileActive(fm, file)) continue;
          let found = known.get(e);
          if (!found) {
            known.set(e, (found = findDates(e.pages)));
            // A large library is gone through a little at a time.
            if (++work % 20 === 0) await pause();
            if (gone) return;
          }
          for (const f of found) {
            if (f.day < today || f.day > last) continue;
            const key = `${file.id}|${f.day}`;
            out.push({ ...f, key, file, hidden: hidden.has(key), left: Math.round((parseDay(f.day).getTime() - parseDay(today).getTime()) / 86_400_000) });
          }
        }
        out.sort((a, b) => a.day.localeCompare(b.day) || a.file.name.localeCompare(b.file.name));
      }
      if (!gone) setList(out);
    })();
    return () => {
      gone = true;
    };
  }, [snapshot, status.state, entries, on, again]);

  return list;
}

export const inDays = (n: number) => (n === 0 ? "Today" : n === 1 ? "Tomorrow" : n < 60 ? `In ${n} days` : n < 730 ? `In ${Math.round(n / 30.4)} months` : `In ${Math.round(n / 365)} years`);
export const dateTitle = (d: Pick<FileDate, "what" | "file">) => `${d.what}: ${splitName(d.file.name).base}`;
