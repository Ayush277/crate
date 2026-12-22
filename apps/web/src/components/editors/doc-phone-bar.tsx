"use client";

import type { Editor } from "@tiptap/react";
import { Bold, ChevronLeft, ImagePlus, IndentDecrease, IndentIncrease, Italic, KeyboardOff, Link2, List, ListChecks, ListOrdered, Minus, Plus, Quote, Redo2, Table2, Type, Underline, Undo2 } from "lucide-react";
import { useState } from "react";
import { PhoneBar, PhoneRow, PhoneTool } from "./phone-bar";

export interface DocState {
  block: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  bullet: boolean;
  ordered: boolean;
  task: boolean;
  quote: boolean;
  listItem: boolean;
  link: boolean;
  undo: boolean;
  redo: boolean;
}

const STYLES = [
  ["p", "Text"],
  ["h1", "Heading 1"],
  ["h2", "Heading 2"],
  ["h3", "Heading 3"],
] as const;

/** A document's everyday tools along the bottom of a phone; the full set stays in the bar at the top. */
export function DocPhoneBar({ editor, s, onBlock, onImage, onLink }: { editor: Editor; s: DocState; onBlock: (v: string) => void; onImage: () => void; onLink: () => void }) {
  const [part, setPart] = useState<"main" | "style" | "add">("main");
  const [typing, setTyping] = useState(false);
  // Keeps the selection but not the keyboard, so tools can be used on what's selected without it popping up.
  const chain = () => (editor.isFocused ? editor.chain().focus() : editor.chain());
  const back = (
    <PhoneTool label="Back to the main tools" onClick={() => setPart("main")}>
      <ChevronLeft size={20} aria-hidden />
    </PhoneTool>
  );
  const listKind = s.task ? "taskItem" : "listItem";
  return (
    <PhoneBar
      label="Editing tools"
      onKeyboard={() => {
        setTyping(true);
        editor.commands.scrollIntoView();
      }}
    >
      <PhoneRow>
        {part === "style" ? (
          <>
            {back}
            {STYLES.map(([v, name]) => (
              <PhoneTool key={v} wide label={name} on={s.block === v} onClick={() => (onBlock(v), setPart("main"))}>
                {name}
              </PhoneTool>
            ))}
            <PhoneTool label="Quote" on={s.quote} onClick={() => (chain().toggleBlockquote().run(), setPart("main"))}>
              <Quote size={19} aria-hidden />
            </PhoneTool>
          </>
        ) : part === "add" ? (
          <>
            {back}
            <PhoneTool wide label="Add a picture" onClick={() => (onImage(), setPart("main"))}>
              <span className="flex items-center gap-2"><ImagePlus size={18} aria-hidden /> Picture</span>
            </PhoneTool>
            <PhoneTool wide label="Add a table" onClick={() => (chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(), setPart("main"))}>
              <span className="flex items-center gap-2"><Table2 size={18} aria-hidden /> Table</span>
            </PhoneTool>
            <PhoneTool wide label={s.link ? "Edit link" : "Add a link"} on={s.link} onClick={() => (onLink(), setPart("main"))}>
              <span className="flex items-center gap-2"><Link2 size={18} aria-hidden /> Link</span>
            </PhoneTool>
            <PhoneTool wide label="Add a line" onClick={() => (chain().setHorizontalRule().run(), setPart("main"))}>
              <span className="flex items-center gap-2"><Minus size={18} aria-hidden /> Line</span>
            </PhoneTool>
          </>
        ) : (
          <>
            {typing && editor.isFocused ? (
              <PhoneTool label="Hide the keyboard" onClick={() => (editor.commands.blur(), setTyping(false))}>
                <KeyboardOff size={19} aria-hidden />
              </PhoneTool>
            ) : null}
            <PhoneTool label="Add something" onClick={() => setPart("add")}>
              <Plus size={20} aria-hidden />
            </PhoneTool>
            <PhoneTool label="Text style" on={s.block !== "p"} onClick={() => setPart("style")}>
              <Type size={19} aria-hidden />
            </PhoneTool>
            <PhoneTool label="Bold" on={s.bold} onClick={() => chain().toggleBold().run()}>
              <Bold size={19} aria-hidden />
            </PhoneTool>
            <PhoneTool label="Italic" on={s.italic} onClick={() => chain().toggleItalic().run()}>
              <Italic size={19} aria-hidden />
            </PhoneTool>
            <PhoneTool label="Underline" on={s.underline} onClick={() => chain().toggleUnderline().run()}>
              <Underline size={19} aria-hidden />
            </PhoneTool>
            <PhoneTool label="Bulleted list" on={s.bullet} onClick={() => chain().toggleBulletList().run()}>
              <List size={20} aria-hidden />
            </PhoneTool>
            <PhoneTool label="Undo" disabled={!s.undo} onClick={() => chain().undo().run()}>
              <Undo2 size={19} aria-hidden />
            </PhoneTool>
            <PhoneTool label="Redo" disabled={!s.redo} onClick={() => chain().redo().run()}>
              <Redo2 size={19} aria-hidden />
            </PhoneTool>
            <PhoneTool label="Checklist" on={s.task} onClick={() => chain().toggleTaskList().run()}>
              <ListChecks size={20} aria-hidden />
            </PhoneTool>
            <PhoneTool label="Numbered list" on={s.ordered} onClick={() => chain().toggleOrderedList().run()}>
              <ListOrdered size={20} aria-hidden />
            </PhoneTool>
            {s.listItem ? (
              <>
                <PhoneTool label="Move left" onClick={() => chain().liftListItem(listKind).run()}>
                  <IndentDecrease size={19} aria-hidden />
                </PhoneTool>
                <PhoneTool label="Move right" onClick={() => chain().sinkListItem(listKind).run()}>
                  <IndentIncrease size={19} aria-hidden />
                </PhoneTool>
              </>
            ) : null}
          </>
        )}
      </PhoneRow>
    </PhoneBar>
  );
}
