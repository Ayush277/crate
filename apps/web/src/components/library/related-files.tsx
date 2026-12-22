"use client";

import { getFormat, type FileRecord } from "@crate/file-core";
import { FileTypeIcon } from "@crate/ui";
import { useEffect, useMemo, useState } from "react";
import { useShell } from "@/components/shell/shell-context";
import { parseCanvas } from "@/lib/canvas/model";
import { readPinned } from "@/lib/docs/cover-data";
import { fileActive, folderMap } from "@/lib/library/ops";
import { fileHref } from "@/lib/places";
import { useLibrary } from "./library-context";

interface Link {
  /** The file at the other end. */
  other: FileRecord;
  /** How they're connected, in words. */
  how: string;
}

const MAX_SCAN = 150;
const MAX_BYTES = 3 * 1024 * 1024;

/**
 * Backlinks and connections, like Obsidian's: canvases this file is on (and what it's joined to
 * there), documents that pin it, and, for a canvas, the files on it. Read from the files themselves.
 */
export function RelatedFiles({ file }: { file: FileRecord }) {
  const { snapshot, getBytes } = useLibrary();
  const { navigate } = useShell();
  const fm = useMemo(() => folderMap(snapshot.folders), [snapshot.folders]);
  const [found, setFound] = useState<{ key: string; links: Link[] } | null>(null);
  const sources = useMemo(
    () =>
      snapshot.files
        .filter((f) => (f.formatId === "canvas" || f.formatId === "cratedoc") && f.size <= MAX_BYTES && fileActive(fm, f))
        .sort((a, b) => b.modifiedAt - a.modifiedAt)
        .slice(0, MAX_SCAN),
    [snapshot.files, fm],
  );
  const key = `${file.id}:${file.modifiedAt}:${sources.map((s) => `${s.id}@${s.modifiedAt}`).join(",")}`;

  useEffect(() => {
    let cancelled = false;
    const byId = new Map(snapshot.files.map((f) => [f.id, f]));
    void (async () => {
      const links: Link[] = [];
      const seen = new Set<string>();
      const push = (other: FileRecord | undefined, how: string) => {
        if (!other || other.id === file.id || !fileActive(fm, other)) return;
        const k = `${other.id}|${how}`;
        if (seen.has(k)) return;
        seen.add(k);
        links.push({ other, how });
      };
      for (const src of sources) {
        if (cancelled) return;
        let text: string;
        try {
          const b = await getBytes(src);
          if (!b) continue;
          text = await b.text();
        } catch {
          continue;
        }
        if (!text.includes(file.id) && src.id !== file.id) continue;
        if (src.formatId === "canvas") {
          const p = parseCanvas(text);
          if (!p.ok) continue;
          const mine = new Set(p.doc.nodes.filter((n) => n.type === "file" && n.crateId === file.id).map((n) => n.id));
          if (src.id === file.id) {
            for (const n of p.doc.nodes) if (n.type === "file" && n.crateId) push(byId.get(n.crateId), "On this canvas");
            continue;
          }
          if (!mine.size) continue;
          push(src, "Canvas it's on");
          const nodes = new Map(p.doc.nodes.map((n) => [n.id, n]));
          for (const e of p.doc.edges) {
            const out = mine.has(e.fromNode);
            const inn = mine.has(e.toNode);
            if (!out && !inn) continue;
            const other = nodes.get(out ? e.toNode : e.fromNode);
            if (other?.type !== "file" || !other.crateId) continue;
            push(byId.get(other.crateId), e.label ? (out ? `${e.label} →` : `← ${e.label}`) : out ? "Connects to" : "Connected from");
          }
        } else {
          try {
            const doc = JSON.parse(text) as { content?: { attrs?: { pinnedFiles?: unknown } } };
            const pins = readPinned(doc.content?.attrs?.pinnedFiles);
            if (src.id === file.id) for (const id of pins) push(byId.get(id), "Pinned here");
            else if (pins.includes(file.id)) push(src, "Document that pins it");
          } catch {
            /* not a readable document */
          }
        }
      }
      if (!cancelled) setFound({ key, links });
    })();
    return () => {
      cancelled = true;
    };
    // `key` captures every input that changes the answer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const links = found?.key === key ? found.links : null;
  return (
    <section className="mt-4" aria-label="Connected files">
      <h3 className="text-2xs font-medium text-ink-3">Connected files</h3>
      {links === null ? (
        <p className="mt-1 text-xs text-ink-3">Looking…</p>
      ) : links.length === 0 ? (
        <p className="mt-1 text-xs text-ink-3">Nothing links here yet. Add it to a canvas, or pin it in a document, to connect it to other files.</p>
      ) : (
        <ul className="mt-1 space-y-0.5">
          {links.map((l) => (
            <li key={`${l.other.id}|${l.how}`}>
              <button type="button" onClick={() => navigate(fileHref(l.other.id))} className="flex w-full items-center gap-2 rounded-sm px-1.5 py-1 text-left text-xs transition-colors hover:bg-sunken focus-visible:shadow-focus">
                <FileTypeIcon ext={l.other.name.split(".").pop() ?? ""} family={getFormat(l.other.formatId).family} size={16} />
                <span className="min-w-0 flex-1 truncate text-ink">{l.other.name}</span>
                <span className="shrink-0 text-ink-3">{l.how}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
