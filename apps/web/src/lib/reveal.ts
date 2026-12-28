import { flushSync } from "react-dom";

interface Transition {
  ready: Promise<void>;
  finished: Promise<void>;
  updateCallbackDone: Promise<void>;
}
type Doc = Document & { startViewTransition?: (update: () => Promise<void>) => Transition };

/** Longest the screen may hold still for the new look to be ready. */
const WAIT = 400;

/**
 * A new look spreads over the page in a circle, from the button that was pressed. It simply changes
 * where the browser can't do that, or with reduced motion. `done` says when the page wears it.
 */
export function reveal(from: Element | null, change: () => void, done: () => boolean) {
  const doc = document as Doc;
  if (!from || !doc.startViewTransition || document.hidden || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return change();
  const root = document.documentElement;
  const box = from.getBoundingClientRect();
  const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
  root.style.setProperty("--reveal-x", `${x}px`);
  root.style.setProperty("--reveal-y", `${y}px`);
  root.style.setProperty("--reveal-r", `${Math.ceil(Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)))}px`);
  root.dataset.reveal = "";
  const t = doc.startViewTransition(async () => {
    flushSync(change);
    for (const began = performance.now(); !done() && performance.now() - began < WAIT; ) await new Promise((r) => setTimeout(r, 12));
  });
  const over = () => {
    delete root.dataset.reveal;
    for (const v of ["x", "y", "r"]) root.style.removeProperty(`--reveal-${v}`);
  };
  t.ready.catch(() => undefined);
  t.updateCallbackDone.catch(() => undefined);
  t.finished.then(over, over);
}
