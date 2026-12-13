"use client";

import { cx } from "@crate/ui";
import { useEditorState, type Editor } from "@tiptap/react";
import { Plus } from "lucide-react";
import { setActiveTab, tabsOf } from "@/lib/docs/fold";

/**
 * Inline tabs: when "Show as tabs" is on, each Heading 1 section of the document is a tab here.
 * Renaming a tab is editing its heading; the arrow keys move between tabs (WAI-ARIA tabs pattern).
 */
export function DocTabs({ editor, readOnly }: { editor: Editor; readOnly: boolean }) {
  const t = useEditorState({ editor, selector: ({ editor: e }) => tabsOf(e.state) });
  if (!t.on) return null;
  const pick = (i: number) => setActiveTab(editor.view, i);
  const addTab = () => {
    const end = editor.state.doc.content.size;
    editor
      .chain()
      .insertContentAt(end, [
        { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: `Tab ${t.tabs.length + 1}` }] },
        { type: "paragraph" },
      ])
      .run();
    // The new heading is the last tab; open it.
    requestAnimationFrame(() => setActiveTab(editor.view, tabsOf(editor.state).tabs.length - 1));
  };
  return (
    <div className="mx-auto flex max-w-[860px] items-end gap-1 overflow-x-auto px-1 pb-0" aria-label="Document tabs">
      {t.tabs.length ? (
        <div role="tablist" aria-label="Sections" className="flex min-w-0 items-end gap-1">
          {t.tabs.map((tab, i) => (
            <button
              key={tab.pos}
              type="button"
              role="tab"
              aria-selected={i === t.active}
              tabIndex={i === t.active ? 0 : -1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(i)}
              onKeyDown={(e) => {
                const n = t.tabs.length;
                const to = e.key === "ArrowRight" ? (i + 1) % n : e.key === "ArrowLeft" ? (i - 1 + n) % n : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : -1;
                if (to < 0) return;
                e.preventDefault();
                pick(to);
              }}
              className={cx(
                "max-w-[200px] shrink-0 truncate rounded-t-md border border-b-0 px-3 py-1.5 text-sm outline-none focus-visible:shadow-focus",
                i === t.active ? "border-line-subtle bg-surface font-medium text-ink" : "border-transparent text-ink-2 hover:bg-surface/60 hover:text-ink",
              )}
            >
              {tab.title}
            </button>
          ))}
        </div>
      ) : (
        <p className="px-2 py-1.5 text-xs text-ink-3">Add a Heading 1 to make the first tab.</p>
      )}
      {readOnly ? null : (
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={addTab} aria-label="Add a tab" title="Add a tab" className="mb-1 grid size-7 shrink-0 place-items-center rounded-sm text-ink-2 outline-none hover:bg-surface hover:text-ink focus-visible:shadow-focus">
          <Plus size={14} aria-hidden />
        </button>
      )}
    </div>
  );
}
