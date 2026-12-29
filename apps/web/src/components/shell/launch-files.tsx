"use client";

import { HASH_LIMIT_BYTES, sha256Hex } from "@crate/file-core";
import { useToast } from "@crate/ui";
import { useCallback, useEffect, useRef } from "react";
import { useLibrary } from "@/components/library/library-context";
import { useLibraryUI } from "@/components/library/library-ui";
import { linkOrigin, listenDesktop, onDesktop, takeOpened, type OpenedFile } from "@/lib/desktop/native";
import { fileHref } from "@/lib/places";
import { readyServiceWorker, takeShared } from "@/lib/share-target";
import { MAX_TABS } from "@/lib/tabs";
import { useShell } from "./shell-context";

interface LaunchParams {
  files?: readonly { kind?: string; getFile?: () => Promise<File> }[];
}
interface LaunchQueue {
  setConsumer: (fn: (p: LaunchParams) => void) => void;
}

/** `token` and `knownId` only come from the Mac app, which also remembers where each file was. */
type Launched = Pick<OpenedFile, "file"> & Partial<OpenedFile>;

/**
 * Files opened with installed Crate (double-click, Open with → Crate) arrive here from the browser or the Mac app.
 * Each one opens in its own tab: a file already in the library with the same contents opens as it is,
 * anything new is added to the library first. Files that arrive before the library has loaded wait.
 */
export function LaunchFiles() {
  const lib = useLibrary();
  const { navigate, tabs, dispatchTabs } = useShell();
  const ui = useLibraryUI();
  const toast = useToast();
  const live = useRef({ lib, navigate, tabs, dispatchTabs, toast, ui });
  const waiting = useRef<Launched[]>([]);
  const running = useRef(false);

  useEffect(() => {
    live.current = { lib, navigate, tabs, dispatchTabs, toast, ui };
  });

  const drain = useCallback(async () => {
    if (running.current || live.current.lib.status.state !== "ready") return;
    running.current = true;
    try {
      while (waiting.current.length) {
        const batch = waiting.current.splice(0);
        const { lib, navigate, toast } = live.current;
        const here = lib.snapshot.files.filter((f) => f.trashedAt === null);
        const known = new Map(here.flatMap((f) => (f.sha256 ? [[f.sha256, f] as const] : [])));
        const open: string[] = [];
        const fresh: Launched[] = [];
        const link = async (file: Parameters<typeof linkOrigin>[0], token: string | undefined) => {
          if (token) await linkOrigin(file, token).catch(() => undefined); // It still opens; only Save to original is missing.
        };
        for (const l of batch) {
          // Opened from here before, and the original hasn't changed: carry on with that copy and its edits.
          const mine = l.knownId ? here.find((f) => f.id === l.knownId) : undefined;
          if (mine) {
            open.push(mine.id);
            continue;
          }
          const hash = l.file.size <= HASH_LIMIT_BYTES ? await sha256Hex(await l.file.arrayBuffer()).catch(() => null) : null;
          const same = hash ? known.get(hash) : undefined;
          if (same) {
            await link(same, l.token);
            open.push(same.id);
          } else fresh.push(l);
        }
        if (fresh.length) {
          const results = await lib.importFiles(fresh.map((l) => l.file), null);
          for (const [i, r] of results.entries()) {
            if (r.status === "added") {
              await link(r.record, fresh[i]?.token);
              open.push(r.record.id);
            } else toast.show({ message: `Couldn't open “${r.name}”: ${r.reason}`, tone: "danger", duration: 8000 });
          }
        }
        // Opening tabs directly, because several navigations in a row would only land on the last one.
        // With no room for another tab, the current one shows the last file instead.
        const last = open.at(-1);
        if (last && live.current.tabs.tabs.length >= MAX_TABS) navigate(fileHref(last));
        else for (const id of open) live.current.dispatchTabs({ type: "open", href: fileHref(id) });
      }
    } finally {
      running.current = false;
    }
  }, []);

  useEffect(() => {
    const queue = (window as unknown as { launchQueue?: LaunchQueue }).launchQueue;
    if (!queue?.setConsumer) return;
    queue.setConsumer((params) => {
      const handles = (params.files ?? []).filter((h) => h.kind !== "directory" && h.getFile);
      if (!handles.length) return;
      void Promise.all(handles.map((h) => h.getFile!().catch(() => null))).then((files) => {
        waiting.current.push(...files.flatMap((file) => (file ? [{ file }] : [])));
        void drain();
      });
    });
  }, [drain]);

  // "Save for later" in the browser extension: the link comes after the #, which never leaves the browser.
  useEffect(() => {
    const sent = new URLSearchParams(window.location.hash.slice(1));
    const url = sent.get("later");
    if (!url || !/^https?:\/\//.test(url)) return;
    window.history.replaceState(window.history.state, "", window.location.pathname);
    live.current.navigate(`/app/saved/?add=${encodeURIComponent(url)}&title=${encodeURIComponent(sent.get("title") ?? "")}`);
  }, []);

  // Android's Share menu: files open like any other; a link goes to Saved.
  useEffect(() => {
    readyServiceWorker();
    const shared = new URLSearchParams(window.location.search).get("shared");
    if (!shared) return;
    window.history.replaceState(window.history.state, "", window.location.pathname);
    const failed = () => live.current.toast.show({ message: "What you shared couldn't be received. Try adding it from inside Crate.", tone: "danger", duration: 8000 });
    if (shared === "failed") return failed();
    void takeShared().then(({ files, link }) => {
      waiting.current.push(...files.map((file) => ({ file })));
      void drain();
      if (link) live.current.navigate(`/app/saved/?add=${encodeURIComponent(link.url)}&title=${encodeURIComponent(link.title)}`);
    }, failed);
  }, [drain]);

  // Mac app: collect what Finder opened before this page was ready, then each time it opens more.
  useEffect(() => {
    if (!onDesktop()) return;
    const collect = () =>
      void takeOpened().then(
        ({ files, problems }) => {
          for (const message of problems) live.current.toast.show({ message, tone: "danger", duration: 8000 });
          waiting.current.push(...files);
          void drain();
        },
        (e: unknown) => live.current.toast.show({ message: e instanceof Error ? e.message : "Couldn't open that file.", tone: "danger" }),
      );
    const off = listenDesktop({ opened: collect });
    collect();
    return off;
  }, [drain]);

  const ready = lib.status.state === "ready";
  useEffect(() => {
    if (ready) void drain();
  }, [ready, drain]);

  // "Start a note" and the like on the website: /app/?new=text opens the box for a new file.
  useEffect(() => {
    if (!ready) return;
    const kind = new URLSearchParams(window.location.search).get("new");
    if (!kind) return;
    window.history.replaceState(window.history.state, "", window.location.pathname);
    if (kind === "lock") live.current.ui.openLock();
    else if (kind === "text" || kind === "markdown" || kind === "organizer") live.current.ui.createNew(kind, null);
  }, [ready]);

  return null;
}
