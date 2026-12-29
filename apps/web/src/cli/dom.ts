import { DOMParser as XmlParser, XMLSerializer as XmlPrinter } from "@xmldom/xmldom";
import { DOMParser as HtmlParser, parseHTML } from "linkedom";

/**
 * The few browser parts Crate's file readers use, for running outside a browser: web pages are read by
 * one library and XML (Word, PowerPoint, OpenDocument) by another, since neither does both well.
 */
const { document, Node, NodeFilter, HTMLElement } = parseHTML("<!doctype html><html><head></head><body></body></html>");

const elements = (n: { childNodes: ArrayLike<{ nodeType: number }> }) => Array.from(n.childNodes).filter((c) => c.nodeType === 1);
const some = new XmlParser().parseFromString("<a/>", "text/xml");
const missing: Record<string, (of: ReturnType<typeof elements>) => unknown> = { children: (e) => e, childElementCount: (e) => e.length, firstElementChild: (e) => e[0] ?? null, lastElementChild: (e) => e.at(-1) ?? null };
for (const n of [some, some.documentElement!])
  for (const [name, from] of Object.entries(missing))
    if (!(name in n)) Object.defineProperty(Object.getPrototypeOf(n), name, { get: function (this: Parameters<typeof elements>[0]) { return from(elements(this)); } });

class Parser {
  parseFromString(text: string, type: string): unknown {
    if (type === "text/html") return new HtmlParser().parseFromString(text, "text/html");
    try {
      return new XmlParser({ onError: (level: string, m: string) => { if (level === "fatalError") throw new Error(m); } }).parseFromString(text, type);
    } catch {
      // What a browser gives for XML it can't read.
      return new XmlParser().parseFromString("<parsererror/>", "text/xml");
    }
  }
}
Object.assign(globalThis, { DOMParser: Parser, XMLSerializer: XmlPrinter, document, Node, NodeFilter, Element: (some.documentElement as object).constructor, HTMLElement });
