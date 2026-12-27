"use client";

import { useLayoutEffect, useRef } from "react";

/** What a menu or the search list has lit; a line whose second menu is open stays lit. */
const LIT = '[role^="menuitem"][data-highlighted], [cmdk-item][data-selected="true"]';
const OPEN = '[role="menuitem"][aria-haspopup="menu"][data-state="open"]';

/** The edge that leads, and the one that follows. Only the second springs, inwards, so the pill never leaves its box and makes it scroll. */
const FRONT = "130ms cubic-bezier(.2,.8,.2,1)";
const BACK = "320ms cubic-bezier(.3,1.35,.5,1)";

/** What the pill goes under in a toolbar: the plain buttons, not ones with a colour or a thumb of their own. */
export const GLIDE_OVER = 'button:not([role="radio"], [role="switch"], [data-variant="primary"], [data-variant="secondary"])';

/**
 * One highlight that travels to the choice under the pointer or the arrow keys, instead of each line
 * lighting up by itself. Its front edge leaves first and the back edge catches up, so it stretches on
 * the way. It lies under the choices and moves nothing. The look is `.crate-glide` in globals.css.
 *
 * Put it first inside a positioned box. In a menu it follows what the menu has lit; `hover` names
 * what it follows with the mouse in a toolbar or the sidebar.
 */
export function Glide({ hover }: { hover?: string }) {
  const ref = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const pill = ref.current;
    const host = pill?.parentElement;
    if (!pill || !host) return;
    let pointed: HTMLElement | null = null;
    let last = { x: 0, y: 0 };
    let off = 0;

    /** Whether there is something to be under, and the pill is now under it. */
    const place = (jump = false): boolean => {
      const box = pill.offsetParent;
      // The choice has been made: the highlight stays on it while the menu goes.
      if (!(box instanceof HTMLElement) || box.dataset.chosen !== undefined) return false;
      const el = hover ? pointed : (host.querySelector<HTMLElement>(LIT) ?? host.querySelector<HTMLElement>(OPEN));
      let x = 0;
      let y = 0;
      let up: Element | null = el;
      while (up instanceof HTMLElement && up !== box) {
        x += up.offsetLeft;
        y += up.offsetTop;
        up = up.offsetParent;
      }
      if (!el || up !== box) {
        // Between two choices nothing is lit for a moment: it waits, so it can travel on to the next one.
        off ||= window.setTimeout(() => pill.removeAttribute("data-on"), 120);
        return false;
      }
      window.clearTimeout(off);
      off = 0;
      const still = jump || !pill.hasAttribute("data-on");
      pill.style.transition = still ? "none" : "";
      const [down, right] = [y >= last.y, x >= last.x];
      pill.style.setProperty("--glide-t", down ? BACK : FRONT);
      pill.style.setProperty("--glide-b", down ? FRONT : BACK);
      pill.style.setProperty("--glide-l", right ? BACK : FRONT);
      pill.style.setProperty("--glide-r", right ? FRONT : BACK);
      pill.style.top = `${y}px`;
      pill.style.left = `${x}px`;
      pill.style.bottom = `${box.clientHeight - y - el.offsetHeight}px`;
      pill.style.right = `${box.clientWidth - x - el.offsetWidth}px`;
      if (still) {
        void pill.offsetHeight;
        pill.style.transition = "";
      }
      pill.toggleAttribute("data-danger", el.dataset.danger !== undefined);
      pill.setAttribute("data-on", "");
      last = { x, y };
      return true;
    };

    const sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => place(true));
    if (pill.offsetParent) sizes?.observe(pill.offsetParent);

    if (!hover) {
      place(true);
      const changes = new MutationObserver(() => place());
      changes.observe(host, { subtree: true, childList: true, attributeFilter: ["data-highlighted", "data-selected", "data-state"] });
      return () => {
        window.clearTimeout(off);
        changes.disconnect();
        sizes?.disconnect();
      };
    }

    // What's pointed at drops its own hover colour while the pill is under it.
    const point = (el: HTMLElement | null) => {
      if (pointed) delete pointed.dataset.glided;
      pointed = el;
      if (place() && el) el.dataset.glided = "";
    };
    const over = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const el = (e.target as Element).closest<HTMLElement>(hover);
      const next = el && host.contains(el) && !el.matches(":disabled, [aria-current]") ? el : null;
      if (next === pointed) return;
      point(next);
    };
    const leave = () => point(null);
    host.dataset.glides = "";
    host.addEventListener("pointerover", over);
    host.addEventListener("pointerleave", leave);
    return () => {
      window.clearTimeout(off);
      if (pointed) delete pointed.dataset.glided;
      delete host.dataset.glides;
      host.removeEventListener("pointerover", over);
      host.removeEventListener("pointerleave", leave);
      sizes?.disconnect();
    };
  }, [hover]);

  return <span ref={ref} aria-hidden data-ui="glide" className="crate-glide" />;
}
