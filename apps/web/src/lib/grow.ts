/** A file's card grows into the open file, and shrinks back when it closes. Plain navigation where the browser can't, or with reduced motion. */

const NAME = "crate-file";
/** Longest the screen may hold still for the next page; after this it changes with a plain fade. */
const WAIT = 300;

interface Transition {
  ready: Promise<void>;
  finished: Promise<void>;
  updateCallbackDone: Promise<void>;
}
type Doc = Document & { startViewTransition?: (update: () => Promise<void>) => Transition };

let running = false;

/** The row or card that stands for a file on this page. */
const cardOf = (id: string) => () => document.querySelector<HTMLElement>(`[data-grow="${CSS.escape(id)}"], [data-item-id="${CSS.escape(id)}"]`);
const openFile = () => document.querySelector<HTMLElement>("[data-grow-target]");

function appears(find: () => HTMLElement | null): Promise<HTMLElement | null> {
  return new Promise((done) => {
    const began = performance.now();
    const look = () => {
      const el = find();
      if (el || performance.now() - began > WAIT) done(el);
      else setTimeout(look, 12);
    };
    look();
  });
}

function morph(from: HTMLElement | null, to: () => HTMLElement | null, go: () => void) {
  const doc = document as Doc;
  const box = from?.getBoundingClientRect();
  const seen = !!box && box.bottom > 0 && box.top < window.innerHeight;
  if (running || !from || !seen || !doc.startViewTransition || document.hidden || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return go();
  running = true;
  let landed: HTMLElement | null = null;
  from.style.viewTransitionName = NAME;
  const t = doc.startViewTransition(async () => {
    from.style.viewTransitionName = "";
    go();
    landed = await appears(to);
    if (landed) landed.style.viewTransitionName = NAME;
  });
  const over = () => {
    running = false;
    if (landed) landed.style.viewTransitionName = "";
  };
  t.ready.catch(() => undefined);
  t.updateCallbackDone.catch(() => undefined);
  t.finished.then(over, over);
}

export const growInto = (fileId: string, go: () => void) => morph(cardOf(fileId)(), openFile, go);
export const shrinkFrom = (fileId: string, go: () => void) => morph(openFile(), cardOf(fileId), go);
