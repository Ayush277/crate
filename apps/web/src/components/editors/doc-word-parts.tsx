"use client";

import { Button, Dialog, inputClass, cx } from "@crate/ui";
import type { Editor } from "@tiptap/react";
import { useRef, useState } from "react";
import { readPage } from "@/lib/docs/page";
import type { HeaderLine } from "@/lib/docs/word-parts";

const PAGES = { default: "", first: "First page only", even: "Even pages only" };
const TOKENS = [
  { t: "{page}", label: "Page number" },
  { t: "{pages}", label: "Total pages" },
  { t: "{date}", label: "Date" },
  { t: "{tab}", label: "Tab" },
];

/** A Word file's own headers and footers, line by line. */
export function HeaderFooterDialog({ editor, lines, onClose }: { editor: Editor; lines: HeaderLine[]; onClose: () => void }) {
  const saved = (editor.state.doc.attrs.wordParts ?? {}) as Record<string, string>;
  const all: HeaderLine[] = (["header", "footer"] as const).flatMap((where) => {
    const own = lines.filter((l) => l.where === where);
    return own.some((l) => l.pages === "default") ? own : [...own, { key: `new:${where}`, where, pages: "default", section: 1, text: "" }];
  });
  const [text, setText] = useState<Record<string, string>>(() => Object.fromEntries(all.map((l) => [l.key, saved[l.key] ?? l.text])));
  const focused = useRef<{ key: string; el: HTMLInputElement } | null>(null);
  const sections = new Set(lines.map((l) => l.section)).size > 1;

  const insert = (t: string) => {
    const f = focused.current;
    const key = f?.key ?? all.find((l) => l.where === "footer")!.key;
    const v = text[key] ?? "";
    const at = f?.el.selectionStart ?? v.length;
    const to = f?.el.selectionEnd ?? at;
    setText({ ...text, [key]: v.slice(0, at) + t + v.slice(to) });
    requestAnimationFrame(() => {
      f?.el.focus();
      f?.el.setSelectionRange(at + t.length, at + t.length);
    });
  };
  const apply = () => {
    const changed = Object.fromEntries(all.filter((l) => text[l.key] !== l.text).map((l) => [l.key, text[l.key]!]));
    // The page view shows a plain version of the main header and footer.
    const main = (where: "header" | "footer") => all.filter((l) => l.where === where && l.pages === "default").map((l) => text[l.key]!);
    const words = (s: string[]) => s.join(" ").replace(/\{\w+\}/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
    const page = readPage(editor.state.doc.attrs.page);
    const numbered = main("footer").some((s) => s.includes("{page}"));
    editor
      .chain()
      .command(({ tr }) => {
        tr.setDocAttribute("wordParts", Object.keys(changed).length ? changed : null);
        if (page) tr.setDocAttribute("page", { ...page, header: words(main("header")), footer: numbered ? words(main("footer")).replace(/\b(page|of)\b/gi, "").replace(/\s+/g, " ").trim() : words(main("footer")), numbers: numbered });
        return true;
      })
      .run();
    onClose();
  };

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Header and footer"
      description="Changed words keep the look of the words they replace. Pictures and other fields stay where their marks are."
      width={620}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={apply}>
            Apply
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-2">
          Insert:
          {TOKENS.map((x) => (
            <Button key={x.t} size="xs" onMouseDown={(e) => e.preventDefault()} onClick={() => insert(x.t)}>
              {x.label}
            </Button>
          ))}
        </div>
        {(["header", "footer"] as const).map((where) => (
          <fieldset key={where} className="flex flex-col gap-1.5">
            <legend className="mb-1.5 text-xs font-medium text-ink-2">{where === "header" ? "Header" : "Footer"}</legend>
            {all
              .filter((l) => l.where === where)
              .map((l, i, own) => {
                const note = [sections ? `Section ${l.section}` : "", PAGES[l.pages]].filter(Boolean).join(" · ");
                const before = own[i - 1];
                return (
                  <div key={l.key}>
                    {note && (!before || before.section !== l.section || before.pages !== l.pages) ? <p className="mb-1 text-2xs text-ink-3">{note}</p> : null}
                    <input
                      aria-label={`${where === "header" ? "Header" : "Footer"} line ${i + 1}${note ? `, ${note}` : ""}`}
                      placeholder={where === "header" ? "Shown at the top of every page" : "Shown at the bottom of every page"}
                      className={cx(inputClass, "w-full")}
                      value={text[l.key]}
                      onFocus={(e) => (focused.current = { key: l.key, el: e.currentTarget })}
                      onChange={(e) => setText({ ...text, [l.key]: e.target.value })}
                    />
                  </div>
                );
              })}
          </fieldset>
        ))}
      </div>
    </Dialog>
  );
}

/** A footnote's text: an existing one, or a new one at the cursor. */
export function FootnoteDialog({ editor, at, readOnly, onClose }: { editor: Editor; at: number | null; readOnly: boolean; onClose: () => void }) {
  const node = at === null ? null : editor.state.doc.nodeAt(at);
  const [text, setText] = useState(String(node?.attrs.title ?? ""));
  const end = String(node?.attrs.note ?? "").startsWith("e");
  const locked = readOnly || (!!node && !!node.attrs.wx && !node.attrs.note);
  const save = () => {
    const t = text.trim();
    if (node && at !== null) {
      editor
        .chain()
        .command(({ tr }) => {
          if (t) tr.setNodeMarkup(at, undefined, { ...node.attrs, title: t }, node.marks);
          else tr.delete(at, at + node.nodeSize);
          return true;
        })
        .run();
    } else if (t) {
      const { to } = editor.state.selection;
      let n = 1;
      editor.state.doc.nodesBetween(0, to, (x) => void (x.type.name === "wordInline" && x.attrs.kind === "note" && n++));
      editor.chain().focus().insertContentAt(to, { type: "wordInline", attrs: { kind: "note", label: String(n), title: t } }).run();
    }
    onClose();
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={node ? (end ? "Endnote" : "Footnote") : "Add a footnote"}
      description={locked && !readOnly ? "This note can't be changed here." : node ? "Clear the text to take the note out. Lines you change lose bold, italics and links inside the note." : "Word numbers the notes in order when it opens the file."}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {locked ? "Close" : "Cancel"}
          </Button>
          {locked ? null : (
            <Button variant="primary" disabled={!node && !text.trim()} onClick={save}>
              {node && !text.trim() ? "Remove note" : "Save"}
            </Button>
          )}
        </>
      }
    >
      <textarea autoFocus aria-label="Note text" readOnly={locked} rows={4} value={text} onChange={(e) => setText(e.target.value)} className="w-full resize-y rounded-sm border border-line bg-surface px-2.5 py-2 text-sm text-ink outline-none focus:shadow-focus" />
    </Dialog>
  );
}
