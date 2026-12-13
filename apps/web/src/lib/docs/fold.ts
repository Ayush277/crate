import { Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";

/**
 * Collapsible headings and inline tabs for Crate documents.
 *
 * - Heading 1–3 can be folded: the blocks under it are hidden until the next heading of the same
 *   or a higher level, or a divider (---). Folding is remembered in the document (`folded`).
 * - "Show as tabs" (`tabs` on the document) turns each Heading 1 section into a tab above the
 *   page. Text before the first Heading 1 is always shown.
 *
 * Nothing is removed: hidden blocks stay in the document, in exports and in search. When the
 * cursor or a search result lands in a hidden block, its heading unfolds or its tab opens.
 */

export interface BlockInfo {
  type: string;
  level?: number;
  folded?: boolean;
}

export interface Layout {
  /** Top-level block indexes that are hidden. */
  hidden: Set<number>;
  /** Heading 1 sections when tabs are on: the heading's block index and its title. */
  tabs: { index: number; title: string }[];
  /** Number of blocks each folded heading hides, by heading block index. */
  folds: Map<number, number>;
}

const FOLDABLE = 3;

/** Documents with more top-level blocks than this let the browser skip drawing off-screen blocks. */
export const LONG_DOC_BLOCKS = 150;

/** Works out what to hide. Pure, so it can be tested without an editor. */
export function layoutBlocks(blocks: (BlockInfo & { title?: string })[], tabsOn: boolean, active: number): Layout {
  const hidden = new Set<number>();
  const folds = new Map<number, number>();
  const tabs = tabsOn ? blocks.flatMap((b, i) => (b.type === "heading" && b.level === 1 ? [{ index: i, title: b.title?.trim() || "Untitled tab" }] : [])) : [];
  if (tabs.length) {
    const tab = Math.max(0, Math.min(tabs.length - 1, active));
    const start = tabs[tab]!.index;
    const end = tabs[tab + 1]?.index ?? blocks.length;
    for (let i = tabs[0]!.index; i < blocks.length; i++) if (i < start || i >= end) hidden.add(i);
  }
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i]!;
    if (hidden.has(i) || b.type !== "heading" || !b.folded || (b.level ?? 9) > FOLDABLE) continue;
    let n = 0;
    for (let j = i + 1; j < blocks.length; j++) {
      const x = blocks[j]!;
      if (x.type === "horizontalRule" || (x.type === "heading" && (x.level ?? 9) <= b.level!)) break;
      if (!hidden.has(j)) n++;
      hidden.add(j);
    }
    folds.set(i, n);
  }
  return { hidden, tabs, folds };
}

const blocksOf = (doc: PMNode) => {
  const out: (BlockInfo & { title: string; pos: number; size: number })[] = [];
  doc.forEach((node, pos) => out.push({ type: node.type.name, level: node.attrs.level as number | undefined, folded: !!node.attrs.folded, title: node.textContent, pos, size: node.nodeSize }));
  return out;
};

interface FoldState {
  active: number;
  layout: Layout;
  blocks: ReturnType<typeof blocksOf>;
}

export const foldKey = new PluginKey<FoldState>("crateFold");

const compute = (doc: PMNode, active: number): FoldState => {
  const blocks = blocksOf(doc);
  return { active, blocks, layout: layoutBlocks(blocks, !!doc.attrs.tabs, active) };
};

/** The tab state for the toolbar's tab strip. */
export function tabsOf(state: EditorState): { on: boolean; tabs: { index: number; title: string; pos: number }[]; active: number } {
  const s = foldKey.getState(state);
  if (!s) return { on: false, tabs: [], active: 0 };
  return { on: !!state.doc.attrs.tabs, tabs: s.layout.tabs.map((t) => ({ ...t, pos: s.blocks[t.index]!.pos })), active: Math.max(0, Math.min(s.layout.tabs.length - 1, s.active)) };
}

export function setActiveTab(view: EditorView, index: number) {
  const s = foldKey.getState(view.state);
  const tab = s?.layout.tabs[index];
  if (!s || !tab) return;
  const block = s.blocks[tab.index]!;
  // Put the cursor at the end of the tab's title so typing goes into the open tab.
  const tr = view.state.tr.setMeta(foldKey, index).setSelection(TextSelection.create(view.state.doc, block.pos + block.size - 1));
  view.dispatch(tr.scrollIntoView());
  view.focus();
}

export function toggleFold(view: EditorView, pos: number) {
  const node = view.state.doc.nodeAt(pos);
  if (!node || node.type.name !== "heading") return;
  view.dispatch(view.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, folded: !node.attrs.folded }));
}

/** Folds or unfolds every Heading 1–3. */
export function foldAll(view: EditorView, folded: boolean) {
  const tr = view.state.tr;
  view.state.doc.forEach((node, pos) => {
    if (node.type.name === "heading" && (node.attrs.level as number) <= FOLDABLE && !!node.attrs.folded !== folded) tr.setNodeMarkup(pos, undefined, { ...node.attrs, folded });
  });
  if (tr.docChanged) view.dispatch(tr);
}

/** The top-level block index that contains `pos`. */
const blockAt = (blocks: FoldState["blocks"], pos: number) => blocks.findIndex((b) => pos >= b.pos && pos < b.pos + b.size);

/** When the selection lands in hidden content (search, arrow keys, undo), unfold or switch tabs to show it. */
function reveal(state: EditorState): Transaction | null {
  const s = foldKey.getState(state);
  if (!s) return null;
  const { from, to } = state.selection;
  const i = blockAt(s.blocks, from);
  if (i < 0 || !s.layout.hidden.has(i) || blockAt(s.blocks, to) !== i) return null;
  const tr = state.tr;
  const tabs = s.layout.tabs;
  if (tabs.length && i >= tabs[0]!.index) {
    const t = tabs.findLastIndex((x) => x.index <= i);
    if (t !== s.active) tr.setMeta(foldKey, t);
  }
  // Unfold every folded heading above it that hides it.
  for (let j = i - 1; j >= 0; j--) {
    const b = s.blocks[j]!;
    if (b.type === "heading" && b.folded && s.layout.folds.has(j)) {
      let covers = true;
      for (let k = j + 1; k < i; k++) {
        const x = s.blocks[k]!;
        if (x.type === "horizontalRule" || (x.type === "heading" && (x.level ?? 9) <= b.level!)) covers = false;
      }
      if (covers) tr.setNodeMarkup(b.pos, undefined, { ...state.doc.nodeAt(b.pos)!.attrs, folded: false });
    }
  }
  return tr.docChanged || tr.getMeta(foldKey) !== undefined ? tr.setMeta("addToHistory", false) : null;
}

function toggleButton(view: EditorView, getPos: () => number | undefined, folded: boolean, count: number, level: number) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "crate-fold-toggle";
  b.contentEditable = "false";
  b.dataset.folded = String(folded);
  b.setAttribute("aria-expanded", String(!folded));
  b.setAttribute("aria-label", folded ? `Show ${count} hidden block${count === 1 ? "" : "s"} under this heading` : `Fold the section under this Heading ${level}`);
  b.title = folded ? `Unfold (${count} hidden)` : "Fold this section";
  b.innerHTML = '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  b.addEventListener("mousedown", (e) => {
    e.preventDefault();
    const pos = getPos();
    if (pos !== undefined) toggleFold(view, pos - 1);
  });
  b.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    const pos = getPos();
    if (pos !== undefined) toggleFold(view, pos - 1);
  });
  return b;
}

export const Folding = Extension.create({
  name: "crateFolding",
  addGlobalAttributes() {
    return [
      { types: ["doc"], attributes: { tabs: { default: false, rendered: false } } },
      {
        types: ["heading"],
        attributes: {
          folded: {
            default: false,
            parseHTML: (el) => el.getAttribute("data-folded") === "true",
            renderHTML: (attrs) => (attrs.folded ? { "data-folded": "true" } : {}),
          },
        },
      },
    ];
  },
  addProseMirrorPlugins() {
    return [
      new Plugin<FoldState>({
        key: foldKey,
        state: {
          init: (_, state) => compute(state.doc, 0),
          apply: (tr, prev, _old, state) => {
            const meta = tr.getMeta(foldKey) as number | undefined;
            if (!tr.docChanged && meta === undefined) return prev;
            return compute(state.doc, meta ?? prev.active);
          },
        },
        appendTransaction: (trs, _old, state) => (trs.some((t) => t.selectionSet || t.docChanged) ? reveal(state) : null),
        props: {
          // Long documents: the browser skips drawing far-off-screen blocks (see globals.css).
          attributes: (state): Record<string, string> => (state.doc.childCount > LONG_DOC_BLOCKS ? { class: "crate-long" } : {}),
          decorations: (state) => {
            const s = foldKey.getState(state);
            if (!s) return null;
            const decos: Decoration[] = [];
            s.blocks.forEach((b, i) => {
              if (s.layout.hidden.has(i)) decos.push(Decoration.node(b.pos, b.pos + b.size, { class: "crate-hidden" }));
              else if (b.type === "heading" && (b.level ?? 9) <= FOLDABLE) {
                const count = s.layout.folds.get(i) ?? 0;
                if (b.folded) decos.push(Decoration.node(b.pos, b.pos + b.size, { class: "crate-folded", "data-hidden": String(count) }));
                decos.push(Decoration.widget(b.pos + 1, (view, getPos) => toggleButton(view, getPos, !!b.folded, count, b.level!), { side: -1, ignoreSelection: true, key: `fold:${b.folded ? 1 : 0}:${count}:${b.level}` }));
              }
            });
            return DecorationSet.create(state.doc, decos);
          },
        },
      }),
    ];
  },
});
