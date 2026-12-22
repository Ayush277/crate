"use client";

import { useEffect, useImperativeHandle, useRef, type Ref } from "react";
import type { RichPara, RichRun, RunLook, SlideObject, StyleChange } from "@/lib/slides/studio";

export interface TextBoxHandle {
  /** What's in the box now, or null when nothing changed. */
  read(): RichPara[] | null;
  /** Formats the selected words, or what's typed next when nothing is selected. */
  apply(change: StyleChange): void;
  /** Back to typing, where you were. */
  focus(): void;
}
export type LiveLook = RunLook & Pick<RichPara, "align" | "bullets">;
interface Place {
  p: number;
  at: number;
}
interface Selected {
  from: Place;
  to: Place;
}

/** Holds a place for the caret where there are no words yet. Never saved. */
const HOLD = "\u200B";
const clean = (s: string) => s.replaceAll(HOLD, "");
const lengthOf = (q: RichPara) => q.runs.reduce((n, r) => n + r.text.length, 0);
const wordy = /[\p{L}\p{N}_'’]/u;

function restyle(r: RichRun, c: StyleChange): RichRun {
  const { sizeBy, ...rest } = c;
  const change: StyleChange = { ...r.change, ...rest };
  if (sizeBy !== undefined) change.size = Math.max(1, r.look.size + sizeBy);
  const look = { ...r.look };
  if (change.size !== undefined) look.size = change.size;
  for (const k of ["bold", "italic", "underline"] as const) if (change[k] !== undefined) look[k] = change[k];
  if (change.color !== undefined) look.color = change.color.startsWith("#") ? change.color : `#${change.color}`;
  if (change.font !== undefined) look.font = change.font;
  return { ...r, look, change };
}

/** Splits a paragraph's runs in two at a character. */
function split(q: RichPara, at: number): [RichRun[], RichRun[]] {
  const a: RichRun[] = [];
  const b: RichRun[] = [];
  let n = 0;
  for (const r of q.runs) {
    const cut = Math.max(0, Math.min(r.text.length, at - n));
    if (cut) a.push({ ...r, text: r.text.slice(0, cut) });
    if (cut < r.text.length) b.push({ ...r, text: r.text.slice(cut) });
    n += r.text.length;
  }
  return [a, b];
}

/** Typing straight onto the slide, with every run in its own font, size and colour. */
export function TextBox({ object: o, scale, paras, shrink, onClose, onLook, ref }: { object: SlideObject; scale: number; paras: RichPara[]; shrink: number; onClose: () => void; onLook: (l: LiveLook) => void; ref: Ref<TextBoxHandle> }) {
  const host = useRef<HTMLDivElement>(null);
  const runKeys = useRef<RichRun[]>([]);
  const paraKeys = useRef<RichPara[]>([]);
  const start = useRef("");
  const past = useRef<{ model: RichPara[]; sel: Selected; at: number }[]>([]);
  const kept = useRef<Selected | null>(null);
  const closed = useRef(false);
  const latest = useRef({ onClose, onLook, scale });
  useEffect(() => {
    latest.current = { onClose, onLook, scale };
  });

  const fontSize = (l: RunLook) => `${l.size * shrink * latest.current.scale}pt`;
  const paint = (el: HTMLElement, l: RunLook) =>
    Object.assign(el.style, { fontFamily: `${l.font ? `"${l.font.replaceAll('"', "")}", ` : ""}sans-serif`, fontSize: fontSize(l), fontWeight: l.bold ? "700" : "400", fontStyle: l.italic ? "italic" : "normal", textDecoration: l.underline ? "underline" : "none", color: l.color ?? "#000" });

  const render = (model: RichPara[]) => {
    runKeys.current = [];
    paraKeys.current = [];
    const counts: number[] = [];
    host.current!.replaceChildren(
      ...model.map((q) => {
        const div = document.createElement("div");
        div.dataset.p = String(paraKeys.current.push(q) - 1);
        const k = latest.current.scale;
        Object.assign(div.style, { textAlign: { l: "left", ctr: "center", r: "right", just: "justify" }[q.align], paddingLeft: `${Math.max(0, q.left) * k}px`, position: "relative", minHeight: "1.2em", fontSize: fontSize(q.look) });
        counts.length = q.level + 1;
        if (q.bullets === "number") counts[q.level] = (counts[q.level] ?? 0) + 1;
        else counts[q.level] = 0;
        if (q.bullets !== "none") {
          div.dataset.bullet = q.bullets === "disc" ? "•" : `${counts[q.level]}.`;
          div.style.setProperty("--at", `${Math.max(0, q.left + q.hang) * k}px`);
        }
        const runs = q.runs.length ? q.runs : [{ text: "", src: null, look: q.look }];
        runs.forEach((r, i) => {
          const span = document.createElement("span");
          span.dataset.r = String(runKeys.current.push(r) - 1);
          paint(span, r.look);
          // A closing line break only shows when something follows it.
          span.textContent = r.text === "" || (i === runs.length - 1 && r.text.endsWith("\n")) ? r.text + HOLD : r.text;
          div.appendChild(span);
        });
        return div;
      }),
    );
  };

  const read = (): RichPara[] => {
    const out: RichPara[] = [];
    let loose: RichPara | null = null;
    const take = (q: RichPara, node: Node) => {
      const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
      const first = node instanceof Element ? node.querySelector("[data-r]") : null;
      const fallback: RichRun = runKeys.current[Number((first as HTMLElement | null)?.dataset.r ?? -1)] ?? { ...(q.runs.at(-1) ?? { src: null, look: q.look }), text: "" };
      for (let n: Node | null = node.nodeType === 3 ? node : walker.nextNode(); n; n = node.nodeType === 3 ? null : walker.nextNode()) {
        const text = clean(n.nodeValue ?? "");
        const at = (n.parentElement?.closest("[data-r]") as HTMLElement | null)?.dataset.r;
        const from = at === undefined ? fallback : runKeys.current[Number(at)]!;
        if (text) q.runs.push({ ...from, text });
        else if (!q.runs.length) q.look = from.look;
      }
    };
    for (const node of Array.from(host.current?.childNodes ?? [])) {
      const key = node instanceof HTMLElement ? node.dataset.p : undefined;
      if (key !== undefined || (node instanceof HTMLElement && node.tagName === "DIV")) {
        const from = paraKeys.current[Number(key ?? 0)] ?? paraKeys.current[0]!;
        const q: RichPara = { ...from, runs: [] };
        if (from.runs.length) q.look = from.runs.at(-1)!.look;
        take(Object.assign(q, { runs: [] as RichRun[] }), node);
        // An emptied paragraph keeps the look its last words had.
        if (!q.runs.length && from.runs.length) q.runs = [{ ...from.runs.at(-1)!, text: "" }];
        loose = null;
        out.push(q);
      } else {
        if (!loose) out.push((loose = { ...paraKeys.current[0]!, runs: [] }));
        take(loose, node);
      }
    }
    return out.length ? out : [{ ...paraKeys.current[0]!, runs: [] }];
  };

  // --- selection, as paragraph and character

  const placeOf = (node: Node, offset: number): Place | null => {
    const el = host.current;
    if (!el?.contains(node)) return null;
    let top: Node = node;
    if (node === el) {
      const next = el.childNodes[offset];
      if (!next) return { p: Math.max(0, el.childNodes.length - 1), at: clean(el.lastChild?.textContent ?? "").length };
      return { p: offset, at: 0 };
    }
    while (top.parentNode !== el) top = top.parentNode!;
    const range = document.createRange();
    range.setStart(top, 0);
    range.setEnd(node, offset);
    return { p: Array.from(el.childNodes).indexOf(top as ChildNode), at: clean(range.toString()).length };
  };
  const selection = (): Selected | null => {
    const s = window.getSelection();
    if (!s?.rangeCount) return null;
    const r = s.getRangeAt(0);
    const from = placeOf(r.startContainer, r.startOffset);
    const to = placeOf(r.endContainer, r.endOffset);
    return from && to ? { from, to } : null;
  };
  const pointAt = (w: Place, end: boolean): [Node, number] => {
    const div = host.current!.childNodes[w.p] ?? host.current!.lastChild!;
    const walker = document.createTreeWalker(div, NodeFilter.SHOW_TEXT);
    let left = w.at;
    let last: [Node, number] = [div, 0];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const raw = n.nodeValue ?? "";
      const len = clean(raw).length;
      last = [n, raw.length];
      if (left < len || (left === len && (end || !len))) return [n, raw === HOLD ? 1 : left];
      left -= len;
    }
    return last;
  };
  const select = (s: Selected) => {
    const range = document.createRange();
    const same = s.from.p === s.to.p && s.from.at === s.to.at;
    range.setStart(...pointAt(s.from, same));
    range.setEnd(...pointAt(s.to, true));
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    kept.current = s;
  };

  const remember = (typing = false) => {
    const last = past.current.at(-1);
    const now = Date.now();
    if (typing && last && now - last.at < 700) return void (last.at = now);
    past.current.push({ model: read(), sel: selection() ?? kept.current ?? { from: { p: 0, at: 0 }, to: { p: 0, at: 0 } }, at: typing ? now : 0 });
    if (past.current.length > 100) past.current.shift();
  };
  const show = (model: RichPara[], sel: Selected) => {
    render(model);
    host.current!.focus({ preventScroll: true });
    select(sel);
    report();
  };
  const report = () => {
    const s = selection() ?? kept.current;
    if (!s) return;
    kept.current = s;
    const model = read();
    const q = model[s.from.p] ?? model[0]!;
    const same = s.from.p === s.to.p && s.from.at === s.to.at;
    // The caret types in the look of the words before it; a selection shows its first word's.
    let n = 0;
    let look = q.runs[0]?.look ?? q.look;
    for (const r of q.runs) {
      if (same ? s.from.at > n : s.from.at >= n) look = r.look;
      n += r.text.length;
    }
    latest.current.onLook({ ...look, align: q.align, bullets: q.bullets });
  };

  /** Puts lines of plain text in place of the selection. */
  const insert = (lines: string[]) => {
    const s = selection() ?? kept.current;
    if (!s) return;
    remember();
    const model = read();
    const a = model[s.from.p]!;
    const [head, tailOfFirst] = split(a, s.from.at);
    const tail = s.from.p === s.to.p ? split(a, s.to.at)[1] : split(model[s.to.p]!, s.to.at)[1];
    const like: RichRun = head.at(-1) ?? tailOfFirst[0] ?? { text: "", src: a.runs[0]?.src ?? null, look: a.look, ...(a.runs[0]?.change ? { change: a.runs[0].change } : {}) };
    const made = lines.map((text, i): RichPara => ({ ...a, look: like.look, runs: [...(i ? [] : head), ...(text ? [{ ...like, text }] : []), ...(i === lines.length - 1 ? tail : [])] }));
    const p = s.from.p + lines.length - 1;
    const at = (lines.length === 1 ? s.from.at : 0) + lines.at(-1)!.length;
    model.splice(s.from.p, s.to.p - s.from.p + 1, ...made);
    // An empty first run keeps the caret's look through the redraw.
    for (const q of made) if (!q.runs.length) q.runs = [{ ...like, text: "" }];
    show(model, { from: { p, at }, to: { p, at } });
  };

  const paraChange = (q: RichPara, c: NonNullable<RichPara["change"]>): RichPara => {
    const next = { ...q, change: { ...q.change, ...c } };
    if (c.align) next.align = c.align;
    if (c.level !== undefined) {
      next.left = Math.max(0, q.left + (c.level - q.level) * 48);
      next.level = c.level;
    }
    if (c.bullets) {
      next.bullets = c.bullets;
      next.left = next.level * 48 + (c.bullets === "none" ? 0 : 36);
      next.hang = c.bullets === "none" ? 0 : -36;
    }
    return next;
  };
  const eachPara = (c: (q: RichPara) => NonNullable<RichPara["change"]>) => {
    const s = selection() ?? kept.current;
    if (!s) return;
    remember();
    show(read().map((q, i) => (i >= s.from.p && i <= s.to.p ? paraChange(q, c(q)) : q)), s);
  };

  const apply = (c: StyleChange) => {
    const { align, bullets, size, sizeBy, bold, italic, underline, color, font } = c;
    if (align || bullets) eachPara(() => ({ ...(align ? { align } : {}), ...(bullets ? { bullets } : {}) }));
    const run = Object.fromEntries(Object.entries({ size, sizeBy, bold, italic, underline, color, font }).filter(([, v]) => v !== undefined)) as StyleChange;
    if (!Object.keys(run).length) return;
    const s = selection() ?? kept.current;
    if (!s) return;
    remember();
    const model = read();
    let { from, to } = s;
    if (from.p === to.p && from.at === to.at) {
      const text = model[from.p]!.runs.map((r) => r.text).join("");
      let a = from.at;
      let b = from.at;
      while (a > 0 && wordy.test(text[a - 1]!)) a--;
      while (b < text.length && wordy.test(text[b]!)) b++;
      if (a < from.at && b > from.at) {
        from = { p: from.p, at: a };
        to = { p: from.p, at: b };
      } else {
        // Nothing to format yet: what's typed next gets the look.
        const q = model[from.p]!;
        const [head, tail] = split(q, from.at);
        const like = head.at(-1) ?? tail[0] ?? q.runs[0] ?? { text: "", src: null, look: q.look };
        q.runs = [...head, { ...restyle(like, run), text: HOLD }, ...tail];
        render(model);
        host.current!.focus({ preventScroll: true });
        const hold = Array.from(host.current!.childNodes[from.p]!.childNodes).find((n) => n.textContent === HOLD || n.textContent === HOLD + HOLD);
        if (hold?.firstChild) window.getSelection()?.setPosition(hold.firstChild, 1);
        latest.current.onLook({ ...restyle(like, run).look, align: q.align, bullets: q.bullets });
        return;
      }
    }
    for (let p = from.p; p <= to.p; p++) {
      const q = model[p]!;
      const b = p === to.p ? to.at : lengthOf(q);
      const a = p === from.p ? from.at : 0;
      const [rest, tail] = split(q, b);
      const [head, mid] = split({ ...q, runs: rest }, a);
      q.runs = [...head, ...mid.map((r) => restyle(r, run)), ...tail];
      if (!q.runs.length) q.runs = [{ ...restyle({ text: "", src: null, look: q.look }, run) }];
    }
    show(model, s);
  };

  useImperativeHandle(ref, () => ({
    read: () => {
      if (closed.current) return null;
      const now = read();
      return JSON.stringify(now) === start.current ? null : now;
    },
    apply,
    focus: () => {
      host.current?.focus({ preventScroll: true });
      if (kept.current) select(kept.current);
    },
  }));

  useEffect(() => {
    render(paras);
    start.current = JSON.stringify(read());
    host.current!.focus({ preventScroll: true });
    const p = paras.length - 1;
    select({ from: { p, at: lengthOf(paras[p]!) }, to: { p, at: lengthOf(paras[p]!) } });
    report();
    const onSelect = () => document.activeElement === host.current && report();
    document.addEventListener("selectionchange", onSelect);
    return () => {
      document.removeEventListener("selectionchange", onSelect);
      closed.current = true;
    };
    // The box owns its words from here on; the parent reads them back when it closes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const s = kept.current;
    if (!host.current?.childNodes.length || !s) return;
    render(read());
    if (document.activeElement === host.current) select(s);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the zoom changes sizes
  }, [scale]);

  const s = o.style;
  return (
    <div className="flex size-full cursor-text flex-col" style={{ justifyContent: s?.anchor === "ctr" ? "center" : s?.anchor === "b" ? "flex-end" : "flex-start", padding: `${4.8 * scale}px ${9.6 * scale}px` }} onPointerDown={(e) => e.stopPropagation()}>
      <div
        ref={host}
        role="textbox"
        aria-multiline
        aria-label={`Text of ${o.name}`}
        contentEditable
        suppressContentEditableWarning
        spellCheck
        className="w-full shrink-0 select-text whitespace-pre-wrap break-words outline-none [&>[data-bullet]]:before:absolute [&>[data-bullet]]:before:left-[var(--at)] [&>[data-bullet]]:before:content-[attr(data-bullet)]"
        style={{ lineHeight: 1.2 }}
        onBlur={(e) => {
          // Using the toolbar or one of its menus isn't leaving the box.
          if (e.relatedTarget?.closest("[role=toolbar],[role=menu]") || !document.hasFocus()) return;
          latest.current.onClose();
        }}
        onBeforeInput={(e) => {
          const type = (e.nativeEvent as InputEvent).inputType;
          if (type?.startsWith("format")) e.preventDefault();
        }}
        onInput={(e) => {
          const el = host.current!;
          const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          let stray = el.childNodes.length !== paraKeys.current.length || el.querySelector("br") !== null;
          for (let n = walker.nextNode(); n && !stray; n = walker.nextNode()) stray = !n.parentElement?.closest("[data-r]");
          // Deleting can merge paragraphs, or take away the element that held the words' look.
          if (stray && !(e.nativeEvent as InputEvent).isComposing) {
            const at = selection();
            const model = read();
            render(model);
            if (at) select(at);
          }
          report();
        }}
        onDrop={(e) => e.preventDefault()}
        onPaste={(e) => {
          e.preventDefault();
          e.stopPropagation();
          insert(e.clipboardData.getData("text/plain").replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n"));
        }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.nativeEvent.isComposing) return;
          const mod = e.metaKey || e.ctrlKey;
          const k = e.key.toLowerCase();
          const now = selection();
          const caret = now && now.from.p === now.to.p && now.from.at === now.to.at ? now.from : null;
          if (k === "escape" || (mod && k === "enter")) latest.current.onClose();
          else if (k === "enter" && e.shiftKey) insert(["\n"]);
          else if (k === "enter") {
            const q = caret ? read()[caret.p] : null;
            if (q && q.bullets !== "none" && !lengthOf(q)) eachPara(() => ({ bullets: "none" }));
            else insert(["", ""]);
          } else if (k === "tab") eachPara((q) => ({ level: Math.max(0, Math.min(8, q.level + (e.shiftKey ? -1 : 1))) }));
          else if (mod && k === "z") {
            const p = past.current.pop();
            if (p) show(p.model, p.sel);
          } else if (mod && (k === "b" || k === "i" || k === "u")) {
            const key = { b: "bold", i: "italic", u: "underline" }[k] as "bold" | "italic" | "underline";
            const model = read();
            const q = now ? model[now.from.p] : null;
            const [, after] = q && now ? split(q, now.from.at) : [[], []];
            const at = (caret ? q && split(q, caret.at)[0].at(-1) : after[0]) ?? q?.runs[0];
            apply({ [key]: !(at?.look ?? q?.look)?.[key] });
          } else if (k === "backspace" && caret && caret.at === 0) {
            const model = read();
            const q = model[caret.p]!;
            if (q.bullets !== "none") eachPara(() => ({ bullets: "none" }));
            else if (caret.p > 0) {
              remember();
              const before = model[caret.p - 1]!;
              const at = lengthOf(before);
              before.runs = [...before.runs, ...q.runs];
              model.splice(caret.p, 1);
              show(model, { from: { p: caret.p - 1, at }, to: { p: caret.p - 1, at } });
            }
          } else {
            if (!mod && (k.length === 1 || k === "backspace" || k === "delete")) remember(true);
            return;
          }
          e.preventDefault();
        }}
      />
    </div>
  );
}
