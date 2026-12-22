"use client";

import { useToast } from "@crate/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { showSpoken } from "@/lib/find";
import { scriptLang, sentences } from "@/lib/reading";
import { itemsOf, kindOf, measure } from "./use-place";

const synth = () => (typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null);
export const canListen = () => synth() !== null;

/** The voices this browser has. They can arrive a moment after the page. */
export function useVoices(): SpeechSynthesisVoice[] {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  useEffect(() => {
    const s = synth();
    if (!s) return;
    const read = () => setVoices(s.getVoices());
    read();
    s.addEventListener?.("voiceschanged", read);
    return () => s.removeEventListener?.("voiceschanged", read);
  }, []);
  return voices;
}

/** The chosen voice, or one on this device for the text's language. Voices that send text to a server are used only when chosen. */
export function pickVoice(voices: SpeechSynthesisVoice[], chosen: string, text: string): SpeechSynthesisVoice | null {
  const want = scriptLang(text);
  const mine = voices.find((v) => v.voiceURI === chosen);
  if (mine && (!want || mine.lang.toLowerCase().startsWith(want))) return mine;
  const local = voices.filter((v) => v.localService);
  const lang = want ?? (navigator.language || "en").slice(0, 2).toLowerCase();
  const fits = local.filter((v) => v.lang.toLowerCase().startsWith(lang));
  return fits.find((v) => v.default) ?? fits[0] ?? (want ? null : (local.find((v) => v.default) ?? local[0] ?? null));
}

const BLOCK = "p,li,td,th,h1,h2,h3,h4,h5,h6,pre,blockquote,div";

/** An element's text, and a way back from a stretch of it to the page. */
function readText(root: Element, pdf: boolean): { text: string; range: (from: number, to: number) => Range } {
  const nodes: { node: Text; at: number }[] = [];
  let text = "";
  let block: Element | null = null;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (!n.nodeValue || n.parentElement?.closest("button,script,style,[aria-hidden='true'],[data-find-skip]") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
    const b = n.parentElement?.closest(BLOCK) ?? null;
    if (text) text += pdf ? " " : b !== block ? "\n" : "";
    block = b;
    nodes.push({ node: n, at: text.length });
    text += n.nodeValue;
  }
  const point = (offset: number): [Text, number] => {
    let k = nodes.length - 1;
    while (k > 0 && nodes[k]!.at > offset) k--;
    return [nodes[k]!.node, Math.min(Math.max(0, offset - nodes[k]!.at), nodes[k]!.node.length)];
  };
  return {
    text,
    range: (from, to) => {
      const r = document.createRange();
      r.setStart(...point(from));
      r.setEnd(...point(to));
      return r;
    },
  };
}

const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

/** A PDF page's text is drawn as it comes into view; wait for it. */
async function pageLayer(page: Element, stopped: () => boolean): Promise<Element | null> {
  for (let k = 0; k < 60 && !stopped(); k++) {
    const layer = page.querySelector("[data-text-ready]");
    if (layer) return layer;
    await wait(100);
  }
  return null;
}

/**
 * Reads the file aloud with the browser's own voices, a sentence at a time, marking the sentence
 * and keeping it in view. Starts at the selected text, or at what's on screen.
 */
export function useListen(scroller: HTMLElement | null, options: { voices: SpeechSynthesisVoice[]; voice: string; speed: number }) {
  const [on, setOn] = useState(false);
  const run = useRef(0);
  const opts = useRef(options);
  useEffect(() => {
    opts.current = options;
  });
  const toast = useToast();

  const stop = useCallback(() => {
    run.current++;
    synth()?.cancel();
    showSpoken(null);
    setOn(false);
  }, []);
  // A different file or view, or leaving read mode, stops the voice.
  useEffect(() => stop, [scroller, stop]);

  const start = useCallback(async () => {
    const s = synth();
    if (!s || !scroller) return;
    const me = ++run.current;
    const stopped = () => run.current !== me;
    s.cancel();
    setOn(true);
    const pdf = kindOf(scroller) === "pdf";
    let scrolledAt = -1e9;
    const onWheel = () => {
      scrolledAt = performance.now();
    };
    scroller.addEventListener("wheel", onWheel, { passive: true });
    scroller.addEventListener("touchmove", onWheel, { passive: true });

    const sel = window.getSelection();
    const from = sel && sel.rangeCount && !sel.isCollapsed && scroller.contains(sel.anchorNode) ? sel.getRangeAt(0).cloneRange() : null;
    const items = () => itemsOf(scroller);
    let i = measure(scroller)?.i ?? 0;
    if (from) for (let k = 0; k < items().length; k++) if (items()[k]!.contains(from.startContainer)) i = k;

    let spoke = false;
    let silent = 0;
    let problem = "";
    for (; i < items().length && !stopped() && !problem; i++) {
      const item = items()[i]!;
      if (pdf && !item.querySelector("[data-text-ready]")) item.scrollIntoView({ block: "start" });
      const root = pdf ? await pageLayer(item, stopped) : item;
      if (stopped()) break;
      const { text, range } = root ? readText(root, pdf) : { text: "", range: () => document.createRange() };
      const parts = sentences(text);
      if (!parts.length) {
        // Scanned pages have no text; give up after a few rather than flick through the whole file.
        if (pdf && ++silent >= 4) {
          problem = spoke ? "The next pages have no text to read; they may be scans." : "There's no text to read here. These pages may be scans.";
        }
        continue;
      }
      silent = 0;
      for (const [a, b] of parts) {
        if (stopped()) break;
        const r = range(a, b);
        if (from && !spoke && item.contains(from.startContainer) && r.comparePoint(from.startContainer, from.startOffset) > 0) continue;
        const words = text.slice(a, b).replace(/(\p{L})-\s+(\p{Ll})/gu, "$1$2").replace(/\s+/g, " ");
        const voice = pickVoice(opts.current.voices, opts.current.voice, words);
        if (!voice) {
          problem = opts.current.voices.length ? "This device has no voice for this language. Choose one under Reading settings (Aa)." : "This browser has no voices to read with.";
          break;
        }
        showSpoken(r);
        const box = r.getBoundingClientRect();
        const view = scroller.getBoundingClientRect();
        if (performance.now() - scrolledAt > 4000 && (box.top < view.top + 40 || box.bottom > view.top + view.height * 0.8)) {
          scroller.scrollBy({ top: box.top - view.top - view.height * 0.25, behavior: "smooth" });
        }
        const u = new SpeechSynthesisUtterance(words);
        u.voice = voice;
        u.lang = voice.lang;
        u.rate = opts.current.speed;
        const how = await new Promise<string>((done) => {
          u.onend = () => done("");
          u.onerror = (e) => done(e.error || "error");
          s.speak(u);
        });
        if (stopped()) break;
        if (how) {
          problem = "The voice stopped. Try another one under Reading settings (Aa).";
          break;
        }
        spoke = true;
      }
    }
    scroller.removeEventListener("wheel", onWheel);
    scroller.removeEventListener("touchmove", onWheel);
    if (stopped()) return;
    showSpoken(null);
    setOn(false);
    if (problem) toast.show({ message: problem });
    else if (!spoke) toast.show({ message: "There's no text to read here." });
  }, [scroller, toast]);

  return { on, start, stop };
}
