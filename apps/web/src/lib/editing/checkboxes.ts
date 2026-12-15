import { RangeSetBuilder, type Extension } from "@codemirror/state";
import { Decoration, ViewPlugin, WidgetType, type DecorationSet, type EditorView, type ViewUpdate } from "@codemirror/view";

/**
 * Turns "[ ]" and "[x]" at the start of a line (after optional spaces and "- ") into a checkbox you
 * can click; done lines are struck through. The text stays plain: the file still says [ ] or [x].
 */
const BOX = /^(\s*(?:[-*]\s+)?)\[( |x|X)\]/;

class Check extends WidgetType {
  constructor(
    readonly done: boolean,
    readonly at: number,
  ) {
    super();
  }
  override eq(o: Check) {
    return o.done === this.done && o.at === this.at;
  }
  toDOM(view: EditorView) {
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = this.done;
    box.className = "cm-task-box";
    box.setAttribute("aria-label", this.done ? "Done: mark as not done" : "Mark as done");
    box.addEventListener("mousedown", (e) => e.preventDefault());
    box.addEventListener("click", (e) => {
      e.preventDefault();
      if (view.state.readOnly) return;
      view.dispatch({ changes: { from: this.at + 1, to: this.at + 2, insert: this.done ? " " : "x" } });
    });
    return box;
  }
  override ignoreEvent() {
    return false;
  }
}

function build(view: EditorView): DecorationSet {
  const b = new RangeSetBuilder<Decoration>();
  for (const { from, to } of view.visibleRanges) {
    let pos = from;
    while (pos <= to) {
      const line = view.state.doc.lineAt(pos);
      const m = BOX.exec(line.text);
      if (m) {
        const at = line.from + m[1]!.length;
        const done = m[2] !== " ";
        if (done) b.add(line.from, line.from, Decoration.line({ class: "cm-task-done" }));
        b.add(at, at + 3, Decoration.replace({ widget: new Check(done, at) }));
      }
      pos = line.to + 1;
    }
  }
  return b.finish();
}

export function checkboxes(): Extension {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = build(view);
      }
      update(u: ViewUpdate) {
        if (u.docChanged || u.viewportChanged) this.decorations = build(u.view);
      }
    },
    { decorations: (v) => v.decorations },
  );
}

/** Counts "[ ]" and "[x]" lines. */
export function taskCount(text: string): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (const line of text.split("\n")) {
    const m = BOX.exec(line);
    if (!m) continue;
    total++;
    if (m[2] !== " ") done++;
  }
  return { done, total };
}

/** Adds a checkbox to each selected line, or ticks/unticks lines that already have one. */
export function toggleTaskLines(view: EditorView) {
  const { state } = view;
  const changes: { from: number; to: number; insert: string }[] = [];
  const seen = new Set<number>();
  for (const r of state.selection.ranges) {
    for (let p = r.from; p <= r.to; ) {
      const line = state.doc.lineAt(p);
      if (!seen.has(line.number)) {
        seen.add(line.number);
        const m = BOX.exec(line.text);
        if (m) {
          const at = line.from + m[1]!.length + 1;
          changes.push({ from: at, to: at + 1, insert: m[2] === " " ? "x" : " " });
        } else {
          const indent = /^\s*/.exec(line.text)![0].length;
          changes.push({ from: line.from + indent, to: line.from + indent, insert: "[ ] " });
        }
      }
      p = line.to + 1;
    }
  }
  view.dispatch({ changes });
  view.focus();
}
