"use client";

import { ViewerError, type ViewerProps } from "@/components/viewers/frame";
import { useDecoded } from "@/components/viewers/text-viewer";
import { cardWords, parseCanvas } from "@/lib/canvas/model";
import { BoardPicture } from "./boards-page";

/** A board to look at, not to change: beside another file, or in a quick look. */
export default function BoardViewer({ file, blob }: ViewerProps) {
  const d = useDecoded(blob);
  if (d === null) return <p className="p-6 text-sm text-ink-3" role="status">Reading…</p>;
  const r = "error" in d ? { ok: false as const, message: d.error } : parseCanvas(d.text);
  if (!r.ok) return <ViewerError file={file} title="Couldn't open this board">{r.message}</ViewerError>;
  const cards = r.doc.nodes.filter((n) => n.type === "text" && n.text.trim());
  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-auto p-4">
      <div className="h-[45%] min-h-[200px] shrink-0 rounded-lg bg-sunken p-2">{r.doc.nodes.length ? <BoardPicture doc={r.doc} /> : null}</div>
      <ul className="grid gap-2 sm:grid-cols-2">
        {cards.slice(0, 200).map((n) => {
          const { title, body } = cardWords(n.type === "text" ? n.text : "");
          return (
            <li key={n.id} className="rounded-lg border border-line-subtle bg-surface p-3 text-sm">
              <p className="font-semibold text-ink">{title}</p>
              {body ? <p className="mt-0.5 whitespace-pre-wrap text-ink-2">{body}</p> : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
