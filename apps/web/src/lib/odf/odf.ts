/** Reading OpenDocument files (.odt and .odp, as LibreOffice and OpenOffice write them). */
import { strFromU8, unzipSync } from "fflate";

export class OdfError extends Error {}

export const kids = (el: Element | null | undefined, ...names: string[]) => (el ? Array.from(el.children).filter((c) => !names.length || names.includes(c.localName)) : []);
export const kid = (el: Element | null | undefined, name: string) => kids(el, name)[0] ?? null;
export const all = (el: Element | Document | null | undefined, name: string) => (el ? Array.from(el.getElementsByTagNameNS("*", name)) : []);
/** An attribute by its plain name, whatever prefix the file uses (fo:color, svg:width…). */
export const at = (el: Element | null | undefined, name: string): string | null => {
  if (!el) return null;
  for (const a of Array.from(el.attributes)) if (a.localName === name) return a.value;
  return null;
};
/** The same, when two prefixes share a name: at("fo", "font-size"). */
export const atNs = (el: Element | null | undefined, prefix: string, name: string) => el?.getAttribute(`${prefix}:${name}`) ?? null;

const UNITS: Record<string, number> = { cm: 1 / 2.54, mm: 1 / 25.4, in: 1, inch: 1, pt: 1 / 72, pc: 1 / 6, px: 1 / 96 };
/** A length such as "2.5cm" in inches; null when it isn't one. */
export function inches(v: string | null | undefined): number | null {
  const m = /^\s*(-?[\d.]+)\s*([a-z]+)\s*$/i.exec(v ?? "");
  const u = m && UNITS[m[2]!.toLowerCase()];
  return m && u ? Number(m[1]) * u : null;
}

/** How letters look, with everything their styles inherit worked out. */
export interface Look {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  color?: string;
  back?: string;
  /** Points. */
  size?: number;
  font?: string;
  raise?: "super" | "sub";
}
/** Paragraph, shape and page settings, as the raw attributes of each properties element, nearest style first. */
export type Props = Record<string, string>;

export interface Style {
  look: Look;
  /** Properties elements merged down the chain of parents: "paragraph", "graphic", "drawing-page"… */
  props: Record<string, Props>;
  /** List style named by the style, if any. */
  list: string | null;
  /** The list this style carries itself (presentation outlines do). */
  ownList: Element | null;
  master: string | null;
  /** This style's name and its parents', nearest first. */
  names: string[];
}

export interface Odf {
  content: Document;
  styles: Document;
  file: (path: string) => Uint8Array | null;
  /** A picture inside the file as a data: address, or null when browsers can't show its kind. */
  picture: (href: string | null) => string | null;
  style: (family: string, name: string | null | undefined) => Style;
  listStyle: (name: string | null | undefined) => Element | null;
}

const LIMIT = 300 * 1024 * 1024;

export function openOdf(bytes: Uint8Array): Odf {
  let files: Record<string, Uint8Array>;
  let total = 0;
  try {
    files = unzipSync(bytes, {
      filter: (f) => {
        total += f.originalSize;
        return total <= LIMIT;
      },
    });
  } catch {
    throw new OdfError("It isn't a readable OpenDocument file. It may be damaged.");
  }
  if (total > LIMIT) throw new OdfError("Its contents are too large to open here.");
  if (/<manifest:encryption-data\b/.test(files["META-INF/manifest.xml"] ? strFromU8(files["META-INF/manifest.xml"]) : "")) throw new OdfError("It's protected with a password. Open it in LibreOffice and save it without one first.");
  const parse = (name: string): Document => {
    const text = files[name] ? strFromU8(files[name]!) : `<x xmlns="urn:x"/>`;
    const doc = new DOMParser().parseFromString(text, "application/xml");
    if (doc.getElementsByTagName("parsererror").length) throw new OdfError("Part of it isn't valid. The file may be damaged.");
    return doc;
  };
  if (!files["content.xml"]) throw new OdfError("Its text (content.xml) is missing. The file may be damaged.");
  const content = parse("content.xml");
  const styles = parse("styles.xml");

  const named = new Map<string, Element>();
  const lists = new Map<string, Element>();
  const fonts = new Map<string, string>();
  const defaults = new Map<string, Element>();
  // Styles made for one place (content.xml) come last, so they win over the shared ones.
  for (const doc of [styles, content]) {
    for (const el of all(doc, "style")) if (at(el, "name")) named.set(`${at(el, "family")}|${at(el, "name")}`, el);
    for (const el of all(doc, "default-style")) defaults.set(at(el, "family") ?? "", el);
    for (const el of all(doc, "list-style")) if (at(el, "name")) lists.set(at(el, "name")!, el);
    for (const el of all(doc, "font-face")) if (at(el, "name")) fonts.set(at(el, "name")!, (at(el, "font-family") ?? at(el, "name")!).replace(/^['"]|['"]$/g, ""));
  }

  const lookOf = (p: Props, base: Look): Look => {
    const l: Look = { ...base };
    if (p["font-weight"]) l.bold = p["font-weight"] === "bold" || Number(p["font-weight"]) >= 600;
    if (p["font-style"]) l.italic = p["font-style"] !== "normal";
    if (p["text-underline-style"]) l.underline = p["text-underline-style"] !== "none";
    if (p["text-line-through-style"]) l.strike = p["text-line-through-style"] !== "none";
    if (/^#[0-9a-f]{6}$/i.test(p.color ?? "")) l.color = p.color!;
    if (p["use-window-font-color"] === "true") delete l.color;
    if (p["background-color"]) {
      if (/^#[0-9a-f]{6}$/i.test(p["background-color"])) l.back = p["background-color"];
      else delete l.back;
    }
    const size = p["font-size"];
    if (size?.endsWith("%")) l.size = ((l.size ?? 12) * parseFloat(size)) / 100;
    else if (inches(size) !== null) l.size = Math.round(inches(size)! * 72 * 10) / 10;
    const font = p["font-name"] ? (fonts.get(p["font-name"]) ?? p["font-name"]) : p["font-family"];
    if (font) l.font = font.split(",")[0]!.replace(/['"]/g, "").trim();
    const pos = p["text-position"];
    if (pos) {
      const up = pos.startsWith("super") ? 1 : pos.startsWith("sub") ? -1 : parseFloat(pos);
      if (up > 0) l.raise = "super";
      else if (up < 0) l.raise = "sub";
      else delete l.raise;
    }
    return l;
  };

  const cache = new Map<string, Style>();
  const style = (family: string, name: string | null | undefined): Style => {
    const key = `${family}|${name ?? ""}`;
    const hit = cache.get(key);
    if (hit) return hit;
    const chain: Element[] = [];
    const names: string[] = [];
    let el = name ? named.get(key) : undefined;
    while (el && !chain.includes(el)) {
      chain.unshift(el);
      names.push(at(el, "display-name") ?? at(el, "name") ?? "");
      el = named.get(`${family}|${at(el, "parent-style-name")}`);
    }
    if (defaults.has(family)) chain.unshift(defaults.get(family)!);
    const out: Style = { look: {}, props: {}, list: null, ownList: null, master: null, names };
    for (const s of chain) {
      for (const p of kids(s)) {
        if (!p.localName.endsWith("-properties")) continue;
        const kind = p.localName.slice(0, -"-properties".length);
        const own: Props = {};
        // Asian and complex-script variants have names of their own, so plain names are enough.
        for (const a of Array.from(p.attributes)) own[a.localName] = a.value;
        out.props[kind] = { ...out.props[kind], ...own };
        if (kind === "text") out.look = lookOf(own, out.look);
        const inner = kid(p, "list-style");
        if (inner) out.ownList = inner;
      }
      if (at(s, "list-style-name") !== null) out.list = at(s, "list-style-name");
      if (at(s, "master-page-name")) out.master = at(s, "master-page-name");
    }
    cache.set(key, out);
    return out;
  };

  const pictures = new Map<string, string | null>();
  const picture = (href: string | null): string | null => {
    const path = (href ?? "").replace(/^\.\//, "");
    if (pictures.has(path)) return pictures.get(path)!;
    const b = files[path];
    let out: string | null = null;
    if (b) {
      const head = strFromU8(b.subarray(0, 300), true);
      const type = head.startsWith("\x89PNG") ? "png" : head.startsWith("\xff\xd8") ? "jpeg" : head.startsWith("GIF8") ? "gif" : head.startsWith("RIFF") && head.slice(8, 12) === "WEBP" ? "webp" : null;
      if (type) {
        let s = "";
        for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
        out = `data:image/${type};base64,${btoa(s)}`;
      }
    }
    pictures.set(path, out);
    return out;
  };

  return { content, styles, file: (p) => files[p.replace(/^\.\//, "")] ?? null, picture, style, listStyle: (n) => (n ? (lists.get(n) ?? null) : null) };
}

/** What a level of a list looks like: numbers, or a bullet; null for no mark at all. */
export function levelOf(list: Element | null, level: number): { ordered: boolean; mark: string; start: number } | null {
  const el = kids(list).find((x) => at(x, "level") === String(level));
  if (!el) return list ? null : { ordered: false, mark: "•", start: 1 };
  if (el.localName === "list-level-style-number") return at(el, "num-format") ? { ordered: true, mark: at(el, "num-format")!, start: Number(at(el, "start-value") ?? 1) || 1 } : null;
  const mark = at(el, "bullet-char") ?? "•";
  return { ordered: false, mark, start: 1 };
}
