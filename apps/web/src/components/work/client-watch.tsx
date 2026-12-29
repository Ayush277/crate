"use client";

import { useEffect, useRef } from "react";
import { useReadings } from "@/components/ai/use-chat";
import { useLibrary } from "@/components/library/library-context";
import { fileActive, folderMap } from "@/lib/library/ops";
import { setAsks, useSendState } from "@/lib/send/hosts";
import { place, tellPaper } from "@/lib/work/papers";
import { useClients } from "./use-clients";

/**
 * Looks at each paper that lands in a client's folder, on any page, and puts it under what it is. Only
 * Crate's own rules: nothing a client sends goes to an AI until you ask for it on their page.
 */
export default function ClientWatch() {
  const { snapshot, status } = useLibrary();
  const { clients, edit } = useClients();
  const { links } = useSendState();
  const read = useReadings();
  const busy = useRef(new Set<string>());

  useEffect(() => {
    if (status.state !== "ready" || !clients?.length) return;
    const fm = folderMap(snapshot.folders);
    for (const c of clients) {
      if (!c.folderId) continue;
      for (const f of snapshot.files) {
        if (f.folderId !== c.folderId || c.seen.includes(f.id) || busy.current.has(f.id) || !fileActive(fm, f)) continue;
        busy.current.add(f.id);
        void (async () => {
          const r = await read(f.id).catch(() => null);
          const text = !r ? "" : r.kind === "sheet" ? (r.book?.sheets ?? []).map((s) => s.rows.slice(0, 60).map((row) => row.flatMap((x) => (x && x.v !== null ? [String(x.v)] : [])).join(" ")).join("\n")).join("\n") : r.lines.map((l) => l.text).join("\n").slice(0, 60_000);
          await edit(c.id, (now) => (now.seen.includes(f.id) ? now : { ...place(now, f.id, tellPaper(now, f.name, text, !text.trim() && Boolean(r?.picture))), fresh: now.fresh + 1, came: Date.now() }));
        })().finally(() => busy.current.delete(f.id));
      }
    }
  }, [clients, snapshot, status.state, read, edit]);

  // What the client sees on their page follows the list here.
  useEffect(() => {
    for (const c of clients ?? []) if (c.linkId && links.some((l) => l.id === c.linkId)) setAsks(c.linkId, c.needs.map((n) => ({ text: n.name, note: n.hint, got: n.state === "got" })));
  }, [clients, links]);
  return null;
}
