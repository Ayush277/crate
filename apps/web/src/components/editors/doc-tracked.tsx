"use client";

import { Button, IconButton } from "@crate/ui";
import { Fragment } from "@tiptap/pm/model";
import type { Transaction } from "@tiptap/pm/state";
import type { Editor } from "@tiptap/react";
import { ChevronDown, ChevronUp, GitCompareArrows } from "lucide-react";
import { useEffect, useState } from "react";

type Change = { pos: number; size: number; kind: "ins" | "del"; text: string; title: string; inner: string | null };

/** Tracked insertions and deletions from Word, in document order. */
function trackedChanges(editor: Editor): Change[] {
  const out: Change[] = [];
  editor.state.doc.descendants((n, pos) => {
    if (n.type.name === "wordInline" && (n.attrs.kind === "ins" || n.attrs.kind === "del"))
      out.push({ pos, size: n.nodeSize, kind: n.attrs.kind as "ins" | "del", text: String(n.attrs.label ?? ""), title: String(n.attrs.title ?? ""), inner: (n.attrs.inner as string | null) ?? null });
  });
  return out;
}

/** Accepting keeps inserted text and drops deleted text; rejecting does the opposite. */
function settle(editor: Editor, tr: Transaction, c: Change, accept: boolean) {
  const { schema } = editor.state;
  if ((c.kind === "ins") !== accept) return void tr.delete(c.pos, c.pos + c.size);
  let what = c.text ? Fragment.from(schema.text(c.text)) : Fragment.empty;
  try {
    if (c.inner) what = Fragment.fromJSON(schema, JSON.parse(c.inner));
  } catch {
    // The words alone, without their formatting.
  }
  tr.replaceWith(c.pos, c.pos + c.size, what);
}

/** Word's tracked changes, accepted or rejected one at a time or all at once. Undo brings them back. */
export function TrackedChanges({ editor, readOnly }: { editor: Editor; readOnly: boolean }) {
  const [state, setState] = useState(() => ({ list: trackedChanges(editor), at: 0 }));
  useEffect(() => {
    const update = () => setState((s) => ({ ...s, list: trackedChanges(editor) }));
    // Clicking a change in the text makes it the current one.
    const pick = () => {
      const { from, to } = editor.state.selection;
      const list = trackedChanges(editor);
      const i = list.findIndex((c) => c.pos === from && c.pos + c.size === to);
      if (i >= 0) setState({ list, at: i });
    };
    editor.on("update", update);
    editor.on("selectionUpdate", pick);
    return () => {
      editor.off("update", update);
      editor.off("selectionUpdate", pick);
    };
  }, [editor]);
  const { list } = state;
  if (!list.length) return null;
  const at = Math.min(state.at, list.length - 1);
  const c = list[at]!;
  const who = / by (.+)$/.exec(c.title)?.[1];

  const go = (i: number) => {
    const next = list[(i + list.length) % list.length]!;
    editor.chain().setNodeSelection(next.pos).run();
    const dom = editor.view.nodeDOM(next.pos);
    if (dom instanceof HTMLElement) dom.scrollIntoView({ block: "center", behavior: "smooth" });
    setState({ list, at: (i + list.length) % list.length });
  };
  const run = (which: Change[], accept: boolean) => {
    const tr = editor.state.tr;
    for (const x of [...which].reverse()) settle(editor, tr, x, accept);
    editor.view.dispatch(tr);
  };

  return (
    <div role="note" className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-line-subtle bg-sunken px-3 py-1.5 text-xs text-ink-2">
      <GitCompareArrows size={14} aria-hidden className="shrink-0 text-ink-3" />
      <span className="min-w-[200px] flex-1 truncate" title="Formatting changes and joined paragraphs that Word tracks stay marked in the file.">
        Change {at + 1} of {list.length}: {who ?? "Someone"} {c.kind === "ins" ? "added" : "deleted"}{" "}
        <span className={c.kind === "ins" ? "text-[#1a7f37] underline" : "text-[#c62828] line-through"}>{c.text.slice(0, 80) || "something that isn't text"}</span>
      </span>
      <IconButton size="sm" variant="ghost" label="Previous change" onClick={() => go(at - 1)}>
        <ChevronUp size={14} aria-hidden />
      </IconButton>
      <IconButton size="sm" variant="ghost" label="Next change" onClick={() => go(at + 1)}>
        <ChevronDown size={14} aria-hidden />
      </IconButton>
      {readOnly ? null : (
        <>
          <Button size="xs" onClick={() => run([c], true)}>
            Accept
          </Button>
          <Button size="xs" onClick={() => run([c], false)}>
            Reject
          </Button>
          <Button size="xs" variant="ghost" onClick={() => run(list, true)}>
            Accept all
          </Button>
          <Button size="xs" variant="ghost" onClick={() => run(list, false)}>
            Reject all
          </Button>
        </>
      )}
    </div>
  );
}
