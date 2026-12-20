"use client";

import { Button } from "@crate/ui";
import type { Editor } from "@tiptap/react";
import { GitCompareArrows } from "lucide-react";
import { useEffect, useState } from "react";

type Change = { pos: number; size: number; kind: "ins" | "del"; text: string };

/** Tracked insertions and deletions from Word, in document order. */
function trackedChanges(editor: Editor): Change[] {
  const out: Change[] = [];
  editor.state.doc.descendants((n, pos) => {
    if (n.type.name === "wordInline" && (n.attrs.kind === "ins" || n.attrs.kind === "del")) out.push({ pos, size: n.nodeSize, kind: n.attrs.kind as "ins" | "del", text: String(n.attrs.label ?? "") });
  });
  return out;
}

/**
 * Word's tracked changes, accepted or rejected all at once. Accepting keeps inserted text as
 * ordinary text and drops deleted text; rejecting does the opposite. Undo brings them back.
 */
export function TrackedChanges({ editor, readOnly }: { editor: Editor; readOnly: boolean }) {
  const [count, setCount] = useState(() => trackedChanges(editor).length);
  useEffect(() => {
    const update = () => setCount(trackedChanges(editor).length);
    editor.on("update", update);
    return () => {
      editor.off("update", update);
    };
  }, [editor]);
  if (!count) return null;

  const settle = (accept: boolean) => {
    const changes = trackedChanges(editor).reverse();
    const tr = editor.state.tr;
    for (const c of changes) {
      const keep = c.kind === "ins" ? accept : !accept;
      if (keep && c.text) tr.replaceWith(c.pos, c.pos + c.size, editor.state.schema.text(c.text));
      else tr.delete(c.pos, c.pos + c.size);
    }
    editor.view.dispatch(tr);
  };

  return (
    <div role="note" className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-line-subtle bg-sunken px-3 py-1.5 text-xs text-ink-2">
      <GitCompareArrows size={14} aria-hidden className="shrink-0 text-ink-3" />
      <span className="min-w-[200px] flex-1">
        This file has {count} tracked {count === 1 ? "change" : "changes"} from Word: <span className="text-[#1a7f37] underline">insertions</span> and <span className="text-[#c62828] line-through">deletions</span>.
      </span>
      {readOnly ? null : (
        <>
          <Button size="xs" onClick={() => settle(true)}>
            Accept all
          </Button>
          <Button size="xs" variant="ghost" onClick={() => settle(false)}>
            Reject all
          </Button>
        </>
      )}
    </div>
  );
}
