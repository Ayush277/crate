/** Slide transitions and simple entrance animations, as PowerPoint stores them. */
import { A, all, fragment, kid, P } from "./xml";

export const TRANSITIONS = [
  ["none", "None"],
  ["fade", "Fade"],
  ["push", "Push"],
  ["wipe", "Wipe"],
  ["cover", "Cover"],
  ["split", "Split"],
  ["dissolve", "Dissolve"],
  ["cut", "Cut"],
] as const;
export type TransitionEffect = (typeof TRANSITIONS)[number][0];
export interface Transition {
  /** "other" is one made in PowerPoint that Crate keeps but can't name. */
  effect: TransitionEffect | "other";
  speed: "slow" | "med" | "fast";
  /** Seconds before moving on by itself; null waits for a click. */
  after: number | null;
}

export const EFFECTS = [
  ["appear", "Appear"],
  ["fade", "Fade in"],
  ["fly", "Fly in from below"],
  ["wipe", "Wipe from the left"],
] as const;
export type Effect = (typeof EFFECTS)[number][0];
export interface Animation {
  id: string;
  effect: Effect;
  start: "click" | "with" | "after";
}
/** `kept` means the slide has animations Crate can play as steps at most, not edit without replacing. */
export interface Motion {
  transition: Transition;
  animations: Animation[];
  kept: boolean;
}

const PRESET: Record<Effect, [id: number, subtype: number]> = { appear: [1, 0], fade: [10, 0], fly: [2, 4], wipe: [22, 8] };
const LENGTH = 500;

export function readMotion(doc: Document): Motion {
  const t = all(doc, "transition").find((e) => e.namespaceURI === P) ?? null;
  const child = t?.children[0]?.localName ?? null;
  const effect = !t ? "none" : (TRANSITIONS.find(([id]) => id === child)?.[0] ?? (child ? "other" : "none"));
  const spd = t?.getAttribute("spd");
  const tm = t?.getAttribute("advTm");
  const animations: Animation[] = [];
  let kept = false;
  for (const c of all(doc, "timing").flatMap((x) => all(x, "cTn"))) {
    if (!c.hasAttribute("presetClass")) continue;
    const id = all(c, "spTgt")[0]?.getAttribute("spid");
    const known = (Object.entries(PRESET) as [Effect, [number, number]][]).find(([, [p]]) => String(p) === c.getAttribute("presetID"))?.[0];
    if (!id || c.getAttribute("presetClass") !== "entr" || !known || all(c, "txEl").length) {
      kept = true;
      continue;
    }
    const node = c.getAttribute("nodeType");
    animations.push({ id, effect: known, start: node === "withEffect" ? "with" : node === "afterEffect" ? "after" : "click" });
  }
  return { transition: { effect, speed: spd === "slow" || spd === "med" ? spd : "fast", after: tm ? Number(tm) / 1000 : null }, animations, kept };
}

/** Where `name` goes among a slide's children: …, clrMapOvr, transition, timing, extLst. */
function place(doc: Document, el: Element, before: string[]) {
  const root = doc.documentElement;
  root.insertBefore(el, Array.from(root.children).find((c) => before.includes(c.localName)) ?? null);
}

export function writeTransition(doc: Document, t: Transition) {
  if (t.effect === "other") return;
  for (const e of Array.from(doc.documentElement.children)) if (e.localName === "transition" || (e.localName === "AlternateContent" && all(e, "transition").length)) e.remove();
  if (t.effect === "none" && t.after === null) return;
  const dir = { push: ' dir="u"', wipe: ' dir="l"', cover: ' dir="l"' }[t.effect as string] ?? "";
  place(doc, fragment(doc, `<p:transition spd="${t.speed}"${t.after === null ? "" : ` advTm="${Math.round(t.after * 1000)}"`}>${t.effect === "none" ? "" : `<p:${t.effect}${dir}/>`}</p:transition>`), ["timing", "extLst"]);
}

export function writeAnimations(doc: Document, list: Animation[]) {
  all(doc, "timing").forEach((t) => t.remove());
  if (!list.length) return;
  let n = 2;
  const id = () => ++n;
  const target = (s: string) => `<p:tgtEl><p:spTgt spid="${s}"/></p:tgtEl>`;
  const start = '<p:stCondLst><p:cond delay="0"/></p:stCondLst>';
  const effect = (a: Animation) => {
    const [preset, sub] = PRESET[a.effect];
    const slide = (attr: string, from: string, to: string) =>
      `<p:anim calcmode="lin" valueType="num"><p:cBhvr additive="base"><p:cTn id="${id()}" dur="${LENGTH}" fill="hold"/>${target(a.id)}<p:attrNameLst><p:attrName>${attr}</p:attrName></p:attrNameLst></p:cBhvr><p:tavLst><p:tav tm="0"><p:val><p:strVal val="${from}"/></p:val></p:tav><p:tav tm="100000"><p:val><p:strVal val="${to}"/></p:val></p:tav></p:tavLst></p:anim>`;
    const outer = id();
    const set = `<p:set><p:cBhvr><p:cTn id="${id()}" dur="1" fill="hold">${start}</p:cTn>${target(a.id)}<p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="visible"/></p:to></p:set>`;
    const move = a.effect === "fly" ? slide("ppt_x", "#ppt_x", "#ppt_x") + slide("ppt_y", "1+#ppt_h/2", "#ppt_y") : a.effect === "appear" ? "" : `<p:animEffect transition="in" filter="${a.effect === "fade" ? "fade" : "wipe(left)"}"><p:cBhvr><p:cTn id="${id()}" dur="${LENGTH}"/>${target(a.id)}</p:cBhvr></p:animEffect>`;
    return `<p:par><p:cTn id="${outer}" presetID="${preset}" presetClass="entr" presetSubtype="${sub}" fill="hold" nodeType="${a.start}Effect">${start}<p:childTnLst>${set}${move}</p:childTnLst></p:cTn></p:par>`;
  };
  const clicks = stepsOf(list)
    .map((group) => {
      const outer = id();
      const parts: Animation[][] = [];
      for (const a of group) {
        if (!parts.length || a.start === "after") parts.push([a]);
        else parts.at(-1)!.push(a);
      }
      // A slide whose first effect doesn't wait for a click starts by itself.
      const auto = group[0]!.start !== "click";
      return `<p:par><p:cTn id="${outer}" fill="hold"><p:stCondLst><p:cond delay="indefinite"/>${auto ? '<p:cond evt="onBegin" delay="0"><p:tn val="2"/></p:cond>' : ""}</p:stCondLst><p:childTnLst>${parts.map((x, i) => `<p:par><p:cTn id="${id()}" fill="hold"><p:stCondLst><p:cond delay="${i * LENGTH}"/></p:stCondLst><p:childTnLst>${x.map(effect).join("")}</p:childTnLst></p:cTn></p:par>`).join("")}</p:childTnLst></p:cTn></p:par>`;
    })
    .join("");
  const edge = (name: string, evt: string) => `<p:${name}><p:cond evt="${evt}" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:${name}>`;
  place(doc, fragment(doc, `<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst><p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>${clicks}</p:childTnLst></p:cTn>${edge("prevCondLst", "onPrev")}${edge("nextCondLst", "onNext")}</p:seq></p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>`), ["extLst"]);
}

/** Animations grouped by the click that starts them; the first group may start by itself. */
export function stepsOf(list: Animation[]): Animation[][] {
  const out: Animation[][] = [];
  for (const a of list) {
    if (a.start === "click" || !out.length) out.push([a]);
    else out.at(-1)!.push(a);
  }
  return out;
}

export const pictureCrop = (pic: Element) => {
  const s = kid(kid(pic, "blipFill"), "srcRect");
  const n = (a: string) => Math.max(0, (Number(s?.getAttribute(a)) || 0) / 100000);
  return { l: n("l"), t: n("t"), r: n("r"), b: n("b") };
};
export function writeCrop(doc: Document, pic: Element, c: { l: number; t: number; r: number; b: number }) {
  const fill = kid(pic, "blipFill");
  if (!fill) return;
  let s = kid(fill, "srcRect");
  if (!s) {
    s = doc.createElementNS(A, "a:srcRect");
    fill.insertBefore(s, kid(fill, "blip")?.nextSibling ?? null);
  }
  for (const k of ["l", "t", "r", "b"] as const) {
    if (c[k] > 0.0001) s.setAttribute(k, String(Math.round(c[k] * 100000)));
    else s.removeAttribute(k);
  }
}
