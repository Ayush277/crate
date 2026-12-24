"use client";

import { cx, FileTypeIcon } from "@crate/ui";
import { getFormat } from "@crate/file-core";
import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore, type PointerEvent as ReactPointerEvent } from "react";
import { glyphExt } from "@/lib/library/glyph";
import { folderMap, folderPath, itemId, itemName, type Item } from "@/lib/library/ops";
import { FolderGlyph } from "./file-list";
import { useLibrary } from "./library-context";

const ROOT = "root";
const TRASH = "trash";
const ATTR = "data-drop-folder";

/** Spread on anything that stands for a folder, so files can be dropped on it. Null is the Library itself. */
export const dropFolder = (id: string | null) => ({ [ATTR]: id ?? ROOT });
/** Spread on Trash. */
export const dropTrash = { [ATTR]: TRASH };

export type DropPlace = { el: HTMLElement; kind: "folder"; folderId: string | null } | { el: HTMLElement; kind: "trash" };

/** The folder under the pointer, if there is one. */
export function dropPlaceAt(target: EventTarget | null): DropPlace | null {
  const el = target instanceof Element ? target.closest<HTMLElement>(`[${ATTR}]`) : null;
  const id = el?.getAttribute(ATTR);
  if (!el || !id) return null;
  return id === TRASH ? { el, kind: "trash" } : { el, kind: "folder", folderId: id === ROOT ? null : id };
}

let lit: HTMLElement | null = null;
/** Lights up one drop target at a time. */
export function lightUp(el: HTMLElement | null) {
  if (lit === el) return;
  lit?.removeAttribute("data-drop-over");
  el?.setAttribute("data-drop-over", "");
  lit = el;
}

// What's being held, shared with the stack drawn beside the pointer.
let held: Item[] = [];
const NONE: Item[] = [];
const watchers = new Set<() => void>();
const hold = (items: Item[]) => {
  held = items;
  for (const w of watchers) w();
};
const place = { x: 0, y: 0 };
const watch = (w: () => void) => {
  watchers.add(w);
  return () => void watchers.delete(w);
};

/** Drags files and folders onto a folder, the Library or Trash. With a mouse or pen only: on a touch screen a drag scrolls, and Move to… is in the menu. */
export function useItemDrag() {
  const { snapshot, move, trash } = useLibrary();
  const fm = useMemo(() => folderMap(snapshot.folders), [snapshot.folders]);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  return useCallback(
    (e: ReactPointerEvent<HTMLElement>, items: Item[], onStart: () => void) => {
      if (e.button !== 0 || e.pointerType === "touch" || e.shiftKey || e.metaKey || e.ctrlKey || !items.length || (e.target as Element).closest("button, a, input, [role=menu]")) return;
      stop.current?.();
      const x0 = e.clientX;
      const y0 = e.clientY;
      const scroller = scrollParent(e.currentTarget);
      let on = false;
      let frame = 0;

      const allowed = (p: DropPlace | null) => {
        if (!p) return null;
        if (p.kind === "trash") return p;
        const above = new Set(folderPath(fm, p.folderId).map((f) => f.id));
        if (items.some((i) => i.type === "folder" && above.has(i.folder.id))) return null;
        return items.every((i) => (i.type === "file" ? i.file.folderId : i.folder.parentId) === p.folderId) ? null : p;
      };
      const under = () => allowed(dropPlaceAt(document.elementFromPoint(place.x, place.y)));
      const follow = () => {
        const stack = document.getElementById("crate-held");
        if (stack) stack.style.transform = `translate(${place.x + 14}px, ${place.y + 12}px)`;
      };
      // Near the top or bottom of the list, it scrolls along.
      const roll = () => {
        const box = scroller.getBoundingClientRect();
        const by = place.y < box.top + 48 ? -10 : place.y > box.bottom - 48 ? 10 : 0;
        if (by && place.x > box.left && place.x < box.right) {
          scroller.scrollTop += by;
          lightUp(under()?.el ?? null);
        }
        frame = requestAnimationFrame(roll);
      };
      const onMove = (ev: PointerEvent) => {
        place.x = ev.clientX;
        place.y = ev.clientY;
        if (!on) {
          if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
          on = true;
          onStart();
          hold(items);
          document.documentElement.dataset.dragging = "";
          frame = requestAnimationFrame(roll);
        }
        ev.preventDefault();
        window.getSelection()?.removeAllRanges();
        follow();
        lightUp(under()?.el ?? null);
      };
      const end = () => {
        cancelAnimationFrame(frame);
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", end);
        window.removeEventListener("blur", end);
        window.removeEventListener("keydown", onKey, true);
        delete document.documentElement.dataset.dragging;
        lightUp(null);
        if (on) hold(NONE);
        on = false;
        stop.current = null;
      };
      const onUp = () => {
        const to = on ? under() : null;
        if (on) {
          // Letting go isn't also a click on whatever is underneath.
          const eat = (c: Event) => {
            c.preventDefault();
            c.stopPropagation();
          };
          window.addEventListener("click", eat, { capture: true, once: true });
          setTimeout(() => window.removeEventListener("click", eat, true), 0);
        }
        end();
        if (to?.kind === "trash") void trash(items);
        else if (to) void move(items, to.folderId);
      };
      const onKey = (ev: KeyboardEvent) => {
        if (ev.key !== "Escape" || !on) return;
        ev.preventDefault();
        ev.stopPropagation();
        end();
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", end);
      window.addEventListener("blur", end);
      window.addEventListener("keydown", onKey, true);
      stop.current = end;
    },
    [fm, move, trash],
  );
}

function scrollParent(el: HTMLElement): HTMLElement {
  for (let p = el.parentElement; p; p = p.parentElement) if (p.scrollHeight > p.clientHeight && /auto|scroll/.test(getComputedStyle(p).overflowY)) return p;
  return document.documentElement;
}

/** What you're holding, as a small stack beside the pointer with how many there are. */
export function HeldStack() {
  const items = useSyncExternalStore(
    watch,
    () => held,
    () => NONE,
  );
  const first = items[0];
  if (!first) return null;
  return (
    <div id="crate-held" aria-hidden className="pointer-events-none fixed left-0 top-0 z-[var(--z-toast)]" style={{ transform: `translate(${place.x + 14}px, ${place.y + 12}px)` }}>
      {items.slice(1, 3).map((i, n) => (
        <span key={itemId(i)} className="absolute inset-0 rounded-md bg-raised shadow-1" style={{ transform: `translate(${(n + 1) * 4}px, ${(n + 1) * 4}px)`, zIndex: -1 - n }} />
      ))}
      <span className="flex h-9 max-w-[240px] items-center gap-2 rounded-md bg-raised pl-2 pr-3 text-sm font-medium text-ink shadow-3">
        {first.type === "folder" ? <FolderGlyph id={first.folder.id} size={18} /> : <FileTypeIcon ext={glyphExt(first.file.name, first.file.formatId)} family={getFormat(first.file.formatId).family} size={18} />}
        <span className="truncate">{itemName(first)}</span>
      </span>
      {items.length > 1 ? <span className={cx("absolute -right-2 -top-2 grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1.5 text-2xs font-semibold tabular-nums text-accent-ink shadow-1")}>{items.length}</span> : null}
    </div>
  );
}
