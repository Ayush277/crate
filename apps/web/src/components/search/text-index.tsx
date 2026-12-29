"use client";

import type { FileRecord } from "@crate/file-core";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLibrary } from "@/components/library/library-context";
import { useShell } from "@/components/shell/shell-context";
import { extractable, extractText } from "@/lib/search/extract";
import { clearAll, loadAll, put, READ_VERSION, remove, stampOf, type IndexedText } from "@/lib/search/index-db";
import { findPassages, type Found } from "@/lib/search/passages";
import { searchText, type TextHit } from "@/lib/search/text";
import { fileActive, folderMap } from "@/lib/library/ops";

export interface IndexStatus {
  /** Files with readable text that are indexed and current. */
  ready: number;
  /** Files with readable text in the library. */
  total: number;
  /** The file being read now, if any. */
  current: string | null;
  ocrPages: number;
  failed: number;
}

interface TextIndexValue {
  entries: ReadonlyMap<string, IndexedText>;
  status: IndexStatus;
  search: (query: string, limit?: number) => TextHit[];
  /** The exact lines in every file, for the search on Home. */
  find: (query: string) => Found;
  /** Reads one file now (used before asking about a file that isn't indexed yet). */
  ensure: (file: FileRecord) => Promise<IndexedText | null>;
  rebuild: () => Promise<void>;
}

const Ctx = createContext<TextIndexValue | null>(null);

export function useTextIndex(): TextIndexValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useTextIndex outside TextIndexProvider");
  return v;
}

/** Lets an idle moment pass between files so indexing never makes the app feel slow. */
const idle = () => new Promise<void>((r) => ("requestIdleCallback" in window ? window.requestIdleCallback(() => r(), { timeout: 800 }) : setTimeout(r, 50)));

export function TextIndexProvider({ children }: { children: ReactNode }) {
  const { snapshot, status: libStatus, getBytes } = useLibrary();
  const { prefs } = useShell();
  const [entries, setEntries] = useState<Map<string, IndexedText>>(new Map());
  const [loaded, setLoaded] = useState(false);
  const [current, setCurrent] = useState<string | null>(null);
  const running = useRef(false);
  /** Bumped when a pass ends, so a pass cut short by a library change is picked up again. */
  const [pass, setPass] = useState(0);
  const entriesRef = useRef(entries);
  useEffect(() => {
    entriesRef.current = entries;
  }, [entries]);

  useEffect(() => {
    let live = true;
    loadAll()
      .then((all) => {
        if (live) setEntries(new Map(all.map((e) => [e.fileId, e])));
      })
      .catch(() => {})
      .finally(() => live && setLoaded(true));
    return () => {
      live = false;
    };
  }, []);

  // Archived files are not read for search; their old entries are skipped by the search screens.
  const files = useMemo(() => {
    const fm = folderMap(snapshot.folders);
    return snapshot.files.filter((f) => fileActive(fm, f) && extractable(f));
  }, [snapshot.files, snapshot.folders]);

  const read = useCallback(
    async (file: FileRecord, ocr: boolean): Promise<IndexedText | null> => {
      const kind = extractable(file);
      if (!kind) return null;
      const blob = await getBytes(file);
      if (!blob) return null;
      let entry: IndexedText;
      try {
        const r = await extractText(file, blob, { ocr });
        entry = { fileId: file.id, stamp: stampOf(file), pages: r.pages, ocrPages: r.ocrPages, skippedPages: r.skippedPages, ...(r.looks ? { looks: r.looks } : {}), ...(r.boxes ? { boxes: r.boxes } : {}), v: READ_VERSION, ocr, at: Date.now() };
      } catch (e) {
        entry = { fileId: file.id, stamp: stampOf(file), pages: [], ocrPages: 0, skippedPages: 0, v: READ_VERSION, ocr, error: e instanceof Error ? e.message : String(e), at: Date.now() };
      }
      await put(entry).catch(() => {});
      setEntries((m) => new Map(m).set(file.id, entry));
      return entry;
    },
    [getBytes],
  );

  const stale = useCallback(
    (f: FileRecord, ocr: boolean) => {
      const e = entriesRef.current.get(f.id);
      return !e || e.stamp !== stampOf(f) || (ocr && !e.ocr && (e.skippedPages > 0 || extractable(f) === "ocr"));
    },
    [],
  );

  /** Read before Crate kept how lines look. Still searchable, so it waits for everything new to be done. */
  const older = useCallback((f: FileRecord) => (entriesRef.current.get(f.id)?.v ?? 1) < READ_VERSION, []);

  // Background pass: read every file that is new, changed, or waiting for OCR.
  useEffect(() => {
    if (!loaded || !prefs.readText || libStatus.state !== "ready" || running.current) return;
    const todo = files.filter((f) => stale(f, prefs.ocr) || older(f));
    if (!todo.length) return;
    running.current = true;
    let stop = false;
    void (async () => {
      // Text files first; OCR-only files (pictures) last, as they are the slowest.
      todo.sort((a, b) => Number(!stale(a, prefs.ocr)) - Number(!stale(b, prefs.ocr)) || Number(extractable(a) === "ocr") - Number(extractable(b) === "ocr") || a.size - b.size);
      for (const f of todo) {
        if (stop) break;
        if (!stale(f, prefs.ocr) && !older(f)) continue;
        setCurrent(f.name);
        await read(f, prefs.ocr);
        await idle();
      }
      setCurrent(null);
      running.current = false;
      setPass((n) => n + 1);
    })();
    return () => {
      stop = true;
    };
  }, [loaded, prefs.readText, prefs.ocr, libStatus.state, files, read, stale, older, pass]);

  // Forget text of files deleted forever.
  useEffect(() => {
    if (!loaded || libStatus.state !== "ready") return;
    const ids = new Set(snapshot.files.map((f) => f.id));
    const gone = [...entries.keys()].filter((id) => !ids.has(id));
    if (!gone.length) return;
    void remove(gone)
      .catch(() => {})
      .then(() =>
        setEntries((m) => {
          const n = new Map(m);
          gone.forEach((id) => n.delete(id));
          return n;
        }),
      );
  }, [loaded, libStatus.state, snapshot.files, entries]);

  const value = useMemo<TextIndexValue>(() => {
    const live = new Set(files.map((f) => f.id));
    const current_ = files.filter((f) => {
      const e = entries.get(f.id);
      return e && e.stamp === stampOf(f);
    });
    return {
      entries,
      status: {
        ready: current_.length,
        total: files.length,
        current,
        ocrPages: [...entries.values()].reduce((n, e) => n + e.ocrPages, 0),
        failed: [...entries.values()].filter((e) => e.error && live.has(e.fileId)).length,
      },
      search: (q, limit) => (prefs.readText ? searchText([...entries.values()].filter((e) => live.has(e.fileId) && !e.error), q, limit) : []),
      find: (q) => findPassages(prefs.readText ? [...entries.values()].filter((e) => live.has(e.fileId) && !e.error) : [], q),
      ensure: async (file) => {
        const e = entries.get(file.id);
        if (e && e.stamp === stampOf(file) && !e.error) return e;
        return read(file, prefs.ocr);
      },
      rebuild: async () => {
        await clearAll();
        setEntries(new Map());
      },
    };
  }, [entries, files, current, prefs.readText, prefs.ocr, read]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
