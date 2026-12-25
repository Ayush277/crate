"use client";

import { useToast } from "@crate/ui";
import { useEffect, useRef } from "react";
import { useLibrary } from "@/components/library/library-context";
import { say as tellBell } from "@/lib/notices";
import { fileHref } from "@/lib/places";
import { useShell } from "./shell-context";

interface Clip {
  crate: "clip";
  from: "extension";
  type: "hello" | "file";
  id?: string;
  name?: string;
  mime?: string;
  data?: ArrayBuffer;
}
const say = (m: { type: "ready" | "bye" } | { type: "kept" | "failed"; id: string }) => window.postMessage({ crate: "clip", from: "page", ...m }, location.origin);

/**
 * Takes in what was saved with the browser extension (extension/crate.js passes it on inside this tab).
 * It goes to the top of the library, like any other new file, so it gets a name and a folder the same way.
 */
export function WebClips() {
  const lib = useLibrary();
  const { navigate } = useShell();
  const toast = useToast();
  const live = useRef({ lib, navigate, toast });
  useEffect(() => {
    live.current = { lib, navigate, toast };
  });
  const open = lib.status.state === "ready";

  useEffect(() => {
    if (!open) return;
    /** Asked again about one already taken, it only says so. */
    const kept = new Set<string>();
    const take = async (id: string, file: File) => {
      if (kept.has(id)) return say({ type: "kept", id });
      // Another import is running: this one waits for it.
      for (let i = 0; i < 40 && live.current.lib.job && !live.current.lib.job.results; i++) await new Promise((r) => setTimeout(r, 1000));
      const [result] = await live.current.lib.importFiles([file], null);
      if (result?.status !== "added") {
        live.current.toast.show({ message: result ? `Couldn't save “${file.name}”: ${result.reason}` : `“${file.name}” is still waiting in the extension.`, tone: "danger", duration: 8000 });
        return say({ type: "failed", id });
      }
      kept.add(id);
      say({ type: "kept", id });
      const { record } = result;
      tellBell({ id: `file:${record.id}`, tone: "good", about: "files", title: `“${record.name}” was saved from the web`, href: fileHref(record.id), quiet: true }, [record.id]);
      live.current.toast.show({ message: `Saved “${record.name}” from the web.`, action: { label: "Open", onClick: () => live.current.navigate(fileHref(record.id)) } });
    };
    const hear = (e: MessageEvent<Partial<Clip> | null>) => {
      const m = e.data;
      if (e.source !== window || e.origin !== location.origin || m?.crate !== "clip" || m.from !== "extension") return;
      if (m.type === "hello") say({ type: "ready" });
      else if (m.type === "file" && typeof m.id === "string" && typeof m.name === "string" && m.data instanceof ArrayBuffer) {
        const { id } = m;
        take(id, new File([m.data], m.name, { type: m.mime ?? "" })).catch(() => say({ type: "failed", id }));
      }
    };
    window.addEventListener("message", hear);
    say({ type: "ready" });
    return () => {
      window.removeEventListener("message", hear);
      say({ type: "bye" });
    };
  }, [open]);
  return null;
}
