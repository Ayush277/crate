"use client";

import { HASH_LIMIT_BYTES, sha256Hex } from "@crate/file-core";
import { useToast } from "@crate/ui";
import { useCallback, useEffect, useRef } from "react";
import { useLibrary } from "@/components/library/library-context";
import { fileHref } from "@/lib/places";
import { useShell } from "./shell-context";

interface LaunchParams {
  files?: readonly { kind?: string; getFile?: () => Promise<File> }[];
}
interface LaunchQueue {
  setConsumer: (fn: (p: LaunchParams) => void) => void;
}

/**
 * Files opened with installed Crate (double-click, Open with → Crate) arrive here from the browser.
 * Each one opens in its own tab: a file already in the library with the same contents opens as it is,
 * anything new is added to the library first. Files that arrive before the library has loaded wait.
 */
export function LaunchFiles() {
  const lib = useLibrary();
  const { navigate } = useShell();
  const toast = useToast();
  const live = useRef({ lib, navigate, toast });
  const waiting = useRef<File[]>([]);
  const running = useRef(false);

  useEffect(() => {
    live.current = { lib, navigate, toast };
  });

  const drain = useCallback(async () => {
    if (running.current || live.current.lib.status.state !== "ready") return;
    running.current = true;
    try {
      while (waiting.current.length) {
        const batch = waiting.current.splice(0);
        const { lib, navigate, toast } = live.current;
        const known = new Map<string, string>();
        for (const f of lib.snapshot.files) if (f.sha256 && f.trashedAt === null) known.set(f.sha256, f.id);
        const open: string[] = [];
        const fresh: File[] = [];
        for (const file of batch) {
          const hash = file.size <= HASH_LIMIT_BYTES ? await sha256Hex(await file.arrayBuffer()).catch(() => null) : null;
          const id = hash ? known.get(hash) : undefined;
          if (id) open.push(id);
          else fresh.push(file);
        }
        if (fresh.length) {
          for (const r of await lib.importFiles(fresh, null)) {
            if (r.status === "added") open.push(r.record.id);
            else toast.show({ message: `Couldn't open “${r.name}”: ${r.reason}`, tone: "danger", duration: 8000 });
          }
        }
        for (const id of open) navigate(fileHref(id));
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
        waiting.current.push(...files.filter((f): f is File => !!f));
        void drain();
      });
    });
  }, [drain]);

  const ready = lib.status.state === "ready";
  useEffect(() => {
    if (ready) void drain();
  }, [ready, drain]);

  return null;
}
