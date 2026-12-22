/** Reading and writing the XML inside a PowerPoint file. */
import { DeckError } from "./outline";
import type { Box } from "./studio";

export const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
export const P = "http://schemas.openxmlformats.org/presentationml/2006/main";
export const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
export const CT = "http://schemas.openxmlformats.org/package/2006/content-types";
export const PR = "http://schemas.openxmlformats.org/package/2006/relationships";
export const DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n';
export const EMU = 9525;

export function parse(text: string): Document {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new DeckError("This presentation couldn't be edited", "Part of it isn't valid XML.");
  return doc;
}
export const print = (doc: Document) => DECL + new XMLSerializer().serializeToString(doc).replace(/^<\?xml[^>]*\?>\s*/, "");
export const kids = (el: Element, ...names: string[]) => Array.from(el.children).filter((c) => names.includes(c.localName));
export const kid = (el: Element | null | undefined, name: string) => (el ? (Array.from(el.children).find((c) => c.localName === name) ?? null) : null);
export const all = (el: Element | Document, name: string) => Array.from(el.getElementsByTagNameNS("*", name));
export const relsOf = (part: string) => `${part.split("/").slice(0, -1).join("/")}/_rels/${part.split("/").at(-1)}.rels`;
export const ridOf = (el: Element, name = "id") => el.getAttributeNS(R, name) ?? el.getAttribute(`r:${name}`) ?? "";
export const hex = (v: string) => v.replace("#", "").toUpperCase();
export const emu = (px: number) => Math.round(px * EMU);

/** Reads a fragment written with the usual prefixes into `doc`. */
export function fragment(doc: Document, xml: string): Element {
  const el = parse(`<x xmlns:a="${A}" xmlns:p="${P}" xmlns:r="${R}">${xml}</x>`).documentElement.firstElementChild!;
  return doc.importNode(el, true) as Element;
}

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const xfrm = (b: Omit<Box, "rot">) => `<a:xfrm><a:off x="${emu(b.x)}" y="${emu(b.y)}"/><a:ext cx="${emu(b.w)}" cy="${emu(b.h)}"/></a:xfrm>`;
