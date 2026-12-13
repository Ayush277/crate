"use client";

import type { JSONContent } from "@tiptap/core";
import type { Editor } from "@tiptap/react";
import { useEditorState } from "@tiptap/react";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { SkillSuggestions } from "@/components/skills/skills-ui";
import { useSkills } from "@/components/skills/skills-store";
import { searchSkills, type Skill } from "@/lib/ai/skills";
import { textToDoc } from "@/lib/docs/notebook";

interface Match {
  query: string;
  from: number;
  to: number;
}

/** The "@name" being typed just before the cursor, if any. */
function mentionAt(editor: Editor): Match | null {
  const sel = editor.state.selection;
  if (!sel.empty || !editor.isEditable) return null;
  const $f = sel.$from;
  if (!$f.parent.isTextblock || $f.parent.type.name === "codeBlock") return null;
  const before = $f.parent.textBetween(Math.max(0, $f.parentOffset - 42), $f.parentOffset, undefined, "￼");
  const m = before.match(/(?:^|\s)@([a-z0-9-]{0,40})$/);
  if (!m) return null;
  return { query: m[1]!, from: sel.from - m[1]!.length - 1, to: sel.from };
}

/**
 * Typing @ in a document lists your skills. Choosing one removes the typed "@name" and opens
 * the skill's Run window; nothing runs until Run is pressed there.
 */
export function SkillMentions({ editor, onPick }: { editor: Editor; onPick: (skill: Skill, at: number) => void }) {
  const skills = useSkills();
  const match = useEditorState({ editor, selector: ({ editor: e }) => mentionAt(e) });
  const [active, setActive] = useState(0);
  const [dismissed, setDismissed] = useState<number | null>(null);
  const query = match && dismissed !== match.from ? match.query : null;
  const items = useMemo(() => (query === null ? [] : searchSkills(skills, query)), [skills, query]);
  const open = items.length > 0;
  const index = Math.min(active, Math.max(0, items.length - 1));

  useEffect(() => {
    if (!open || !match) return;
    const host = editor.view.dom.parentElement;
    if (!host) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") setActive((a) => (Math.min(a, items.length - 1) + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length);
      else if (e.key === "Enter" || e.key === "Tab") pick(items[index]!);
      else if (e.key === "Escape") setDismissed(match.from);
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    const pick = (s: Skill) => {
      editor.chain().deleteRange({ from: match.from, to: match.to }).run();
      onPick(s, match.from);
      setActive(0);
    };
    host.addEventListener("keydown", onKey, true);
    return () => host.removeEventListener("keydown", onKey, true);
  }, [open, match, items, index, editor, onPick]);

  if (!open || !match) return null;
  let pos: { top: number; left: number };
  try {
    const c = editor.view.coordsAtPos(match.from);
    pos = { top: Math.min(c.bottom + 4, window.innerHeight - 280), left: Math.min(c.left, window.innerWidth - 300) };
  } catch {
    return null;
  }
  return createPortal(
    <SkillSuggestions
      items={items}
      active={index}
      style={{ position: "fixed", ...pos }}
      onPick={(s) => {
        editor.chain().deleteRange({ from: match.from, to: match.to }).run();
        onPick(s, match.from);
        setActive(0);
      }}
    />,
    document.body,
  );
}

/** The skill's result as document blocks, every piece of text marked as written by AI. */
export function aiContent(text: string, skill: string): JSONContent[] {
  const mark = (n: JSONContent): JSONContent => (n.type === "text" ? { ...n, marks: [...(n.marks ?? []), { type: "aiText", attrs: { skill } }] } : n.content ? { ...n, content: n.content.map(mark) } : n);
  return (textToDoc(text).content ?? []).map(mark);
}

/**
 * Puts a skill's result into the document: over the selection, or at `at` (where @name was
 * typed), or after the block holding the cursor. An empty paragraph is replaced rather than
 * left above the result.
 */
export function insertAiText(editor: Editor, text: string, skill: string, mode: "insert" | "replace", at: number | null) {
  const content = aiContent(text, skill);
  if (!content.length) return;
  const { state } = editor;
  const chain = editor.chain().focus();
  if (mode === "replace" && !state.selection.empty) return void chain.insertContentAt({ from: state.selection.from, to: state.selection.to }, content).run();
  const pos = Math.min(at ?? state.selection.to, state.doc.content.size);
  const $p = state.doc.resolve(pos);
  if ($p.parent.isTextblock && $p.parent.content.size === 0 && $p.depth > 0) return void chain.insertContentAt({ from: $p.before(), to: $p.after() }, content).run();
  const after = $p.depth > 0 ? $p.after(1) : pos;
  chain.insertContentAt(after, content).run();
}

/** Turns AI-marked text into ordinary text: in the selection, or the whole document when nothing is selected. */
export function acceptAiText(editor: Editor): number {
  const { from, to, empty } = editor.state.selection;
  const range = empty ? { from: 0, to: editor.state.doc.content.size } : { from, to };
  let n = 0;
  editor.state.doc.nodesBetween(range.from, range.to, (node) => {
    if (node.isText && node.marks.some((m) => m.type.name === "aiText")) n++;
  });
  if (n) editor.chain().command(({ tr, state }) => (tr.removeMark(range.from, range.to, state.schema.marks.aiText), true)).run();
  return n;
}
