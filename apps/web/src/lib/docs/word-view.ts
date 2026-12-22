import type { NodeViewRenderer } from "@tiptap/core";

export interface WordInlineAttrs {
  wx: string | null;
  kind: string;
  label: string;
  title: string;
  img: string | null;
  w: number | null;
  h: number | null;
  note: string | null;
  inner: string | null;
}

/** How a locked piece of a Word file looks in the editor. A picture also gets a corner to drag. */
export const wordInlineView: NodeViewRenderer = ({ node, editor, getPos }) => {
  const kind = String(node.attrs.kind);
  const dom = document.createElement("span");
  dom.className = "crate-word-inline";
  dom.contentEditable = "false";
  dom.dataset.wordInline = "";
  dom.dataset.kind = kind;
  let now = node.attrs as WordInlineAttrs;
  let img: HTMLImageElement | null = null;
  const show = () => {
    dom.title = kind === "note" ? `${now.title || "Footnote"}${editor.isEditable ? " (click to edit)" : ""}` : now.title || now.label;
    if (img) img.style.width = now.w ? `${now.w}px` : "";
    else dom.textContent = now.label;
  };
  if (now.img) {
    const picture = (img = document.createElement("img"));
    picture.src = now.img;
    picture.alt = now.label || "Picture";
    picture.draggable = false;
    dom.append(picture);
    if (editor.isEditable && now.w && now.h) {
      const handle = document.createElement("span");
      handle.className = "crate-size-handle";
      handle.title = "Drag to resize";
      handle.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        const from = { x: e.clientX, w: picture.getBoundingClientRect().width };
        // The page can be zoomed, so the drag is measured against the picture as it's drawn.
        const zoom = from.w / (picture.offsetWidth || from.w);
        const max = (dom.closest(".crate-doc") as HTMLElement | null)?.clientWidth ?? 2000;
        let w = picture.offsetWidth;
        const move = (m: PointerEvent) => {
          w = Math.min(max, Math.max(16, (from.w + m.clientX - from.x) / zoom));
          picture.style.width = `${w}px`;
        };
        const up = () => {
          window.removeEventListener("pointermove", move);
          window.removeEventListener("pointerup", up);
          const pos = getPos();
          const node = pos === undefined ? null : editor.state.doc.nodeAt(pos);
          if (pos === undefined || !node || !now.w || !now.h) return;
          editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, w: Math.round(w), h: Math.round((w * now.h) / now.w) }, node.marks));
        };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
      });
      dom.append(handle);
    }
  }
  show();
  return {
    dom,
    update: (next) => {
      if (next.type !== node.type || next.attrs.kind !== kind || next.attrs.img !== now.img) return false;
      now = next.attrs as WordInlineAttrs;
      show();
      return true;
    },
    ignoreMutation: () => true,
    stopEvent: (e) => (e.target as HTMLElement | null)?.className === "crate-size-handle",
  };
};
