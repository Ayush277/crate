"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Shows the name of any icon-only control on hover (and on keyboard focus), across the whole app,
 * so every tool in every toolbar says what it is without each one being wrapped in a tooltip.
 * The name comes from the control's accessible label or its title. A title is taken over (moved
 * to data-title, and kept as the accessible name), because the browser's own title tooltip is slow
 * and the Mac app's web view doesn't always show it. Controls that already have a Crate tooltip
 * (data-tip), or visible text that says the same thing, are left alone.
 * File and folder names (data-full-name) are shown whole when there wasn't room for all of them.
 */
const CONTROL = '[data-full-name], button, [role="button"], [role="tab"], [role="radio"], [role="menuitemradio"], a[aria-label], a[title], label[aria-label], label[title], [title][tabindex]';
const DELAY = 450;

type Tip = { text: string; x: number; y: number; above: boolean };

function adoptTitle(el: Element) {
  const title = el.getAttribute("title");
  if (title === null) return;
  el.removeAttribute("title");
  el.setAttribute("data-title", title);
  if (!el.hasAttribute("aria-label") && !el.hasAttribute("aria-labelledby") && !(el.textContent ?? "").trim()) el.setAttribute("aria-label", title);
}

/** Whether some of the text in it doesn't show. */
const isCut = (el: Element) => [el, ...el.children].some((x) => x.scrollWidth > x.clientWidth + 1 || x.scrollHeight > x.clientHeight + 2);

/** The control or name under the pointer. A name that shows whole says nothing more, so what it's inside gets its turn. */
function targetOf(node: Element | null): Element | null {
  const el = node?.closest?.(CONTROL) ?? null;
  return el?.hasAttribute("data-full-name") && !isCut(el) ? (el.parentElement?.closest(CONTROL) ?? null) : el;
}

export function nameFor(el: Element): string | null {
  const full = el.getAttribute("data-full-name");
  if (full) return full;
  if (el.closest("[data-tip]") || el.closest("[data-no-hover-name]")) return null;
  adoptTitle(el);
  const title = el.getAttribute("data-title")?.trim();
  const text = (el.textContent ?? "").replace(/\s+/g, " ").trim();
  // A title is extra explanation, so it shows even beside visible text, unless it only repeats it.
  if (title && title.toLowerCase() !== text.toLowerCase()) return title;
  const label = (el.getAttribute("aria-label") ?? "").trim();
  if (!label) return null;
  if (text && text.toLowerCase().includes(label.toLowerCase())) return null;
  // A control showing real words (not just "B", "11" or "123") already explains itself.
  if (text.length > 12 && label.toLowerCase().includes(text.toLowerCase())) return null;
  return label;
}

export function HoverNames() {
  const [tip, setTip] = useState<Tip | null>(null);
  const timer = useRef<number | null>(null);
  const current = useRef<Element | null>(null);

  useEffect(() => {
    const clear = () => {
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = null;
      current.current = null;
      setTip(null);
    };
    const show = (el: Element, now: boolean) => {
      const text = nameFor(el);
      if (!text) return clear();
      if (current.current === el) return;
      clear();
      current.current = el;
      const place = () => {
        if (current.current !== el || !el.isConnected) return;
        const r = el.getBoundingClientRect();
        const above = r.bottom + 34 > window.innerHeight;
        setTip({ text, x: r.left + r.width / 2, y: above ? r.top - 6 : r.bottom + 6, above });
      };
      if (now) place();
      else timer.current = window.setTimeout(place, DELAY);
    };
    const over = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const el = targetOf(e.target as Element | null);
      if (el) show(el, false);
      else if (current.current) clear();
    };
    const focus = (e: FocusEvent) => {
      const el = (e.target as Element | null)?.closest?.(CONTROL);
      if (el && el.matches(":focus-visible")) show(el, true);
    };
    const leave = (e: PointerEvent) => {
      if (!current.current) return;
      const to = e.relatedTarget as Node | null;
      if (to && current.current.contains(to)) return;
      clear();
    };
    document.addEventListener("pointerover", over);
    document.addEventListener("pointerout", leave);
    document.addEventListener("focusin", focus);
    document.addEventListener("focusout", clear);
    document.addEventListener("pointerdown", clear, true);
    document.addEventListener("keydown", clear, true);
    window.addEventListener("scroll", clear, true);
    window.addEventListener("blur", clear);
    return () => {
      clear();
      document.removeEventListener("pointerover", over);
      document.removeEventListener("pointerout", leave);
      document.removeEventListener("focusin", focus);
      document.removeEventListener("focusout", clear);
      document.removeEventListener("pointerdown", clear, true);
      document.removeEventListener("keydown", clear, true);
      window.removeEventListener("scroll", clear, true);
      window.removeEventListener("blur", clear);
    };
  }, []);

  if (!tip) return null;
  const half = tip.text.length > 30 ? 160 : 90;
  const x = Math.min(Math.max(tip.x, half), window.innerWidth - half);
  return (
    <div
      aria-hidden
      data-testid="hover-name"
      className="pointer-events-none fixed z-[var(--z-toast)] max-w-[min(320px,calc(100vw-16px))] rounded-md bg-raised px-2 py-1 text-xs [overflow-wrap:anywhere] text-ink shadow-2 animate-[crate-fade_var(--motion-fast)_var(--ease-out)]"
      style={{ left: x, top: tip.y, transform: `translate(-50%, ${tip.above ? "-100%" : "0"})` }}
    >
      {tip.text}
    </div>
  );
}
