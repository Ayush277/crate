"use client";

import type { FileRecord } from "@crate/file-core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { z } from "zod";
import { useLibrary } from "./library-context";

const KEYS = "crate:tool-files";
const remembered = (): Record<string, string> => {
  try {
    return JSON.parse(localStorage.getItem(KEYS) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
};

/** One line of changes for each kept file, whoever asks for them, so two parts of a page never write over each other. */
const lines = new Map<string, { queue: Promise<unknown>; saved: FileRecord | null }>();
const lineOf = (key: string) => {
  let l = lines.get(key);
  if (!l) lines.set(key, (l = { queue: Promise.resolve(), saved: null }));
  return l;
};

/**
 * A library file Crate keeps something in. It's an ordinary file: it can be renamed, moved, edited or
 * put in Trash (a new one starts then). `update` always works on what's in the file right now.
 * With `hidden` it lives in the archived “Crate data” folder instead of among the person's own files.
 */
export function useKeptFile(key: string, name: string, type: string, hidden = false) {
  const { status, snapshot, getBytes, createFile, saveContent, dataFolder } = useLibrary();
  const file = (() => {
    if (status.state !== "ready") return null;
    const id = remembered()[key];
    const live = snapshot.files.filter((f) => f.trashedAt === null);
    const named = live.filter((f) => f.name.toLowerCase() === name.toLowerCase());
    return live.find((f) => f.id === id) ?? (hidden ? named.find((f) => f.origin === "crate" && snapshot.folders.some((d) => d.id === f.folderId && d.archivedAt)) : named[0]) ?? null;
  })();
  const [text, setText] = useState<{ of: string; value: string } | null>(null);
  const of = file ? `${file.id}:${file.modifiedAt}` : "none";
  useEffect(() => {
    if (status.state !== "ready") return;
    let gone = false;
    const read = async () => ((file ? await (await getBytes(file))?.text() : "") ?? "");
    void read().then((value) => !gone && setText({ of, value }));
    return () => {
      gone = true;
    };
    // The key holds everything about the file that matters here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [of, status.state, getBytes]);

  const latest = useRef(file);
  useEffect(() => {
    latest.current = file;
  });
  const update = useCallback(
    (change: (text: string) => string): Promise<void> => {
      const line = lineOf(key);
      const work = async () => {
        const seen = latest.current;
        // Another part of the page may have saved since this one was drawn.
        const now = line.saved && seen && line.saved.id === seen.id && line.saved.modifiedAt > seen.modifiedAt ? line.saved : (seen ?? line.saved);
        const old = now ? await getBytes(now) : null;
        if (now && !old) throw new Error(`The contents of “${now.name}” are missing.`);
        const next = change(old ? await old.text() : "");
        const data = new Blob([next], { type });
        const saved = now ? await saveContent(now, data, now.modifiedAt) : await createFile(name, hidden ? await dataFolder() : null, data);
        line.saved = saved;
        latest.current = saved;
        localStorage.setItem(KEYS, JSON.stringify({ ...remembered(), [key]: saved.id }));
        setText({ of: `${saved.id}:${saved.modifiedAt}`, value: next });
      };
      const run = line.queue.then(work, work);
      line.queue = run.catch(() => undefined);
      return run;
    },
    [createFile, dataFolder, getBytes, hidden, key, name, saveContent, type],
  );
  return { file, text: text?.value ?? null, update };
}

/** The same for something with a shape: JSON in the “Crate data” folder, checked as it's read. Null while it loads. */
export function useDataFile<S extends z.ZodType>(key: string, name: string, schema: S) {
  const { file, text, update } = useKeptFile(`data:${key}`, name, "application/json", true);
  const read = useCallback(
    (t: string): z.infer<S> => {
      let raw: unknown;
      try {
        raw = t.trim() ? JSON.parse(t) : {};
      } catch {
        throw new Error(`“${name}” in Archived, Crate data can't be read. Restore an earlier version of it from its details.`);
      }
      return schema.parse(raw);
    },
    [name, schema],
  );
  const [value, problem] = useMemo((): [z.infer<S> | null, string | null] => {
    if (text === null) return [null, null];
    try {
      return [read(text), null];
    } catch (e) {
      return [null, e instanceof Error ? e.message : String(e)];
    }
  }, [text, read]);
  const change = useCallback((fn: (now: z.infer<S>) => z.infer<S>) => update((t) => `${JSON.stringify(fn(read(t)), null, 1)}\n`), [update, read]);
  return { file, value, problem, change };
}
