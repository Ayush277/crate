import type { FileRecord } from "@crate/file-core";
import { useEffect, useMemo, useState } from "react";
import { useTextIndex } from "@/components/search/text-index";
import { parseCanvas } from "@/lib/canvas/model";
import { readPinned } from "@/lib/docs/cover-data";
import { docText, parseDoc } from "@/lib/docs/schema";
import { wikiNames } from "@/lib/graph/links";
import type { Inside } from "@/lib/graph/model";
import { similarFiles, type Similar } from "@/lib/graph/similar";

const NOTES = new Set(["md", "txt", "log"]);
const MAX_NOTE = 512 * 1024;
const MAX_OTHER = 3 * 1024 * 1024;
const MOST = 600;
const cache = new Map<string, Inside | null>();

function read(file: FileRecord, text: string): Inside | null {
  const found: Inside = { names: [], canvas: [], joined: [], pinned: [] };
  if (file.formatId === "canvas") {
    const c = parseCanvas(text);
    if (!c.ok) return null;
    const files = new Map(c.doc.nodes.flatMap((n) => (n.type === "file" && n.crateId ? [[n.id, n.crateId] as const] : [])));
    found.canvas = [...new Set(files.values())];
    for (const e of c.doc.edges) {
      const [a, b] = [files.get(e.fromNode), files.get(e.toNode)];
      if (a && b && a !== b) found.joined.push([a, b]);
    }
  } else if (file.formatId === "cratedoc") {
    const d = parseDoc(text);
    if (!d.ok) return null;
    found.names = wikiNames(docText(d.doc.content));
    found.pinned = readPinned((JSON.parse(text) as { content?: { attrs?: { pinnedFiles?: unknown } } }).content?.attrs?.pinnedFiles);
  } else found.names = wikiNames(text);
  return found.names.length || found.canvas.length || found.pinned.length ? found : null;
}

/** Reads notes, documents and canvases for the files they mention, pin or hold. Each version is read once. */
export function useInside(files: readonly FileRecord[], getBytes: (f: FileRecord) => Promise<Blob | null | undefined>): Readonly<Record<string, Inside>> {
  const [found, setFound] = useState<Record<string, Inside>>({});
  useEffect(() => {
    let stop = false;
    void (async () => {
      const out: Record<string, Inside> = {};
      const readable = files.filter((f) => (NOTES.has(f.formatId) ? f.size <= MAX_NOTE : (f.formatId === "cratedoc" || f.formatId === "canvas") && f.size <= MAX_OTHER)).slice(0, MOST);
      for (const f of readable) {
        const key = `${f.id}:${f.modifiedAt}`;
        if (!cache.has(key)) {
          let inside: Inside | null = null;
          try {
            const blob = await getBytes(f);
            if (blob) inside = read(f, await blob.text());
          } catch {
            // Can't be read: it's a dot with no lines of its own.
          }
          cache.set(key, inside);
        }
        if (stop) return;
        const inside = cache.get(key);
        if (inside) out[f.id] = inside;
      }
      setFound(out);
    })();
    return () => {
      stop = true;
    };
  }, [files, getBytes]);
  return found;
}

/** Files that share telling words, from the text Crate has already read for search. */
export function useSimilar(files: readonly FileRecord[], on: boolean): readonly Similar[] {
  const { entries } = useTextIndex();
  const [similar, setSimilar] = useState<readonly Similar[]>([]);
  useEffect(() => {
    if (!on) return;
    // While files are still being read the text keeps changing: wait for a quiet moment.
    const t = setTimeout(() => {
      const recent = files.length > MOST ? [...files].sort((a, b) => b.modifiedAt - a.modifiedAt).slice(0, MOST) : files;
      setSimilar(similarFiles(recent.map((f) => ({ id: f.id, text: `${f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ")} ${entries.get(f.id)?.pages.join(" ").slice(0, 20_000) ?? ""}` }))));
    }, 700);
    return () => clearTimeout(t);
  }, [files, entries, on]);
  return useMemo(() => (on ? similar : []), [on, similar]);
}
