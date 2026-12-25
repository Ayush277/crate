"use client";

import { useToast } from "@crate/ui";
import { useEffect, useRef } from "react";
import { useLibrary } from "@/components/library/library-context";
import { useShell } from "@/components/shell/shell-context";
import { folderArchived, folderHidden, folderMap } from "@/lib/library/ops";
import { fileHref, folderHref } from "@/lib/places";
import { queueTidy } from "@/lib/naming/queue";
import { say } from "@/lib/notices";
import { countFile, runLinks, setKeeper, stopPhone, useSendState } from "@/lib/send/hosts";

const PHONE = "From phone";

/**
 * Keeps files that other devices send. Collecting links work whenever Crate is open, on any page, in
 * whichever of its tabs was first.
 */
export default function SendHosts() {
  const lib = useLibrary();
  const { navigate, href } = useShell();
  const toast = useToast();
  const live = useRef({ lib, navigate, toast, href });
  useEffect(() => {
    live.current = { lib, navigate, toast, href };
  });

  useEffect(() => {
    /** The folder with this id, or this name at the top of the library, or a new one. One at a time, so two files don't make two. */
    let queue: Promise<unknown> = Promise.resolve();
    const folder = (id: string | null, name: string): Promise<string | null> => {
      const find = async () => {
        const { lib } = live.current;
        const fm = folderMap(lib.snapshot.folders);
        const there = lib.snapshot.folders.filter((f) => !folderHidden(fm, f.id) && !folderArchived(fm, f.id));
        const have = there.find((f) => f.id === id) ?? there.find((f) => f.parentId === null && f.name.toLowerCase() === name.toLowerCase());
        if (have) return have.id;
        const made = await lib.createFolder(name, null);
        if ("error" in made) return null;
        // The list on screen catches up a moment later; the next file should find it.
        await new Promise((r) => setTimeout(r, 60));
        return made.id;
      };
      const run = queue.then(find, find);
      queue = run.catch(() => undefined);
      return run;
    };
    setKeeper({
      fromPhone: async (f) => {
        const made = await live.current.lib.createFile(f.name, await folder(null, PHONE), f);
        queueTidy([made]);
        say({ id: `file:${made.id}`, tone: "good", about: "files", title: `“${made.name}” arrived from your phone`, href: fileHref(made.id), quiet: true }, [made.id]);
        if (!live.current.href.includes("t=phone")) live.current.toast.show({ message: `“${made.name}” arrived from your phone.`, action: { label: "Open", onClick: () => live.current.navigate(fileHref(made.id)) } });
        return { id: made.id, name: made.name, size: made.size };
      },
      collected: async (f, from, link) => {
        const into = await folder(link.folderId, link.title);
        const made = await live.current.lib.createFile(from ? `${from} - ${f.name}` : f.name, into, f);
        countFile(link.id, into);
        say({ id: `file:${made.id}`, tone: "good", about: "files", title: `${from || "Someone"} sent “${made.name}”`, note: link.title, href: fileHref(made.id), quiet: true }, [made.id]);
        if (!live.current.href.includes("t=collect")) live.current.toast.show({ message: `${from || "Someone"} sent “${made.name}” to ${link.title}.`, action: { label: "Show", onClick: () => live.current.navigate(folderHref(into)) } });
      },
    });
    return () => {
      setKeeper(null);
      stopPhone();
    };
  }, []);

  const ready = lib.status.state === "ready";
  const any = useSendState().links.length > 0;
  useEffect(() => {
    if (!ready || !any) return;
    if (!navigator.locks) return runLinks();
    // Only one tab answers a link. When that one is closed, the next takes over.
    let stop: (() => void) | null = null;
    let release: () => void = () => undefined;
    const held = new Promise<void>((r) => (release = r));
    const ctl = new AbortController();
    void navigator.locks
      .request("crate-collect", { signal: ctl.signal }, () => {
        if (ctl.signal.aborted) return;
        stop = runLinks();
        return held;
      })
      .catch(() => undefined);
    return () => {
      ctl.abort();
      stop?.();
      release();
    };
  }, [ready, any]);

  return null;
}

