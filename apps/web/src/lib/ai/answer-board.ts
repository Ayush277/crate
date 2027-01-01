import { bestSides, bounds, cardText, newId, type CanvasDoc, type CanvasNode } from "@/lib/canvas/model";
import type { Bit } from "./assistant";
import { addCards, cardHeight, placeFile, type NewCard } from "./board";
import type { Pointer } from "./reading";

/** A place an answer points at, with what the answer said there. */
export interface Proved {
  at: Pointer;
  said: string;
}

const placeKey = (p: Pointer) => `${p.file}|${p.spot.page ?? ""}|${p.spot.sheet ?? ""}|${p.spot.cell ?? ""}|${p.spot.text ?? ""}`;
const plain = (t: string) => t.replace(/[*_`#>]/g, "").replace(/\s*\|\s*/g, " · ").replace(/^[\s·•\-–\d.)]+(?=\p{L})/u, "").replace(/[\s·:,;(]+$/, "").replace(/\s+/g, " ").trim();

/** Every place an answer points at, once each, in the order they come. */
export function provedIn(bits: readonly Bit[]): Proved[] {
  const out = new Map<string, Proved>();
  let before = "";
  for (const b of bits) {
    if (b.kind === "text") before += b.text;
    else if (b.kind === "sum") before += b.value;
    else if (b.kind === "ref") {
      const line = before.trimEnd().split("\n").at(-1) ?? "";
      // Bold marks go first: "36,000.** It…" is two sentences.
      const said = plain(line.replace(/[*_`]/g, "").split(/(?<=[.!?।])\s+/).at(-1) ?? "");
      const key = placeKey(b.at);
      if (!out.has(key)) out.set(key, { at: b.at, said });
    }
  }
  return [...out.values()];
}

const titled = (s: string) => (s.length <= 80 ? s : `${s.slice(0, 80).replace(/\s+\S*$/, "")}…`);

/** An answer as a board: the answer on the left, joined to a card for each place that proves it. */
export function boardFrom(question: string, answer: string, bits: readonly Bit[], files: readonly { id: string; name: string; path: string; slides?: boolean }[]): CanvasDoc {
  let doc: CanvasDoc = { nodes: [], edges: [] };
  const proved = provedIn(bits);
  files.forEach((f, i) => {
    const here = proved.filter((p) => p.at.file === i);
    if (!here.length) return;
    const cards: NewCard[] = here.map(({ at, said }) => {
      const quote = at.words.slice(0, 600);
      const { page, sheet, cell, text } = at.spot;
      return {
        title: titled(said || quote),
        body: quote.length > 220 ? `${quote.slice(0, 220)}…` : quote,
        info: { kind: "fact", proof: { id: f.id, name: f.name, quote, ...(page ? { page } : {}), ...(sheet ? { sheet } : {}), ...(cell ? { cell } : {}), ...(text ? { text: text.slice(0, 600) } : {}), ...(f.slides ? { slide: true as const } : {}) } },
      };
    });
    doc = addCards(placeFile(doc, f), f.id, cards);
  });
  const width = 420;
  const height = Math.min(900, cardHeight(question, answer, width));
  const b = bounds(doc.nodes);
  const main: CanvasNode = { id: newId(), type: "text", text: cardText(titled(question), answer), x: b ? b.x - width - 160 : 0, y: b ? b.y : 0, width, height };
  const edges = doc.nodes.flatMap((n) => {
    if (n.type !== "text") return [];
    const [fromSide, toSide] = bestSides(main, n);
    return [{ id: newId(), fromNode: main.id, toNode: n.id, fromSide, toSide }];
  });
  return { ...doc, nodes: [main, ...doc.nodes], edges: [...doc.edges, ...edges] };
}
