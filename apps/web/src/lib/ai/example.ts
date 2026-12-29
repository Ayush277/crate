import { inside, serializeCanvas, type CanvasDoc, type CardInfo } from "@/lib/canvas/model";
import { FACTS, JOINS, type PaperId } from "@/lib/example-board";
import { addCards, linkEdges, placeFile } from "./board";

/** The example as a real board: laid out and joined by the same code that lays out a person's own. */
export function exampleBoard(files: readonly { paper: PaperId; id: string; name: string; path: string }[]): string {
  let doc: CanvasDoc = { nodes: [], edges: [] };
  for (const f of files) {
    const cards = FACTS.filter((x) => x.paper === f.paper).map((x) => {
      const amounts = `${x.title} ${x.note}`.match(/₹[\d,]+/g);
      const info: CardInfo = {
        kind: x.kind,
        proof: { id: f.id, name: f.name, quote: x.quote ?? x.title, ...(x.page ? { page: x.page, text: x.quote } : {}), ...(x.at === undefined ? {} : { at: x.at }) },
        ...(amounts ? { amounts } : {}),
      };
      return { title: x.title, body: x.note, info };
    });
    doc = addCards(placeFile(doc, f), f.id, cards);
  }
  // Two by two instead of one long row, so all of it is in view.
  const frames = doc.nodes.filter((n) => n.type === "group");
  const frameOf = (i: number) => frames.find((g) => g.label === files[i]?.name);
  for (const [i, above] of [[2, frameOf(1)], [3, frameOf(0)]] as const) {
    const g = frameOf(i);
    if (!g || !above) continue;
    const [dx, dy] = [above.x - g.x, above.y + above.height + 60 - g.y];
    doc = { ...doc, nodes: doc.nodes.map((n) => (n.id === g.id || inside(n, g) ? { ...n, x: n.x + dx, y: n.y + dy } : n)) };
  }
  const cardFor = (fact: string) => {
    const x = FACTS.find((f) => f.id === fact)!;
    return doc.nodes.find((n) => n.type === "text" && n.card?.proof?.quote === (x.quote ?? x.title));
  };
  const joins = JOINS.flatMap(([a, b, label]) => {
    const [from, to] = [cardFor(a), cardFor(b)];
    return from && to ? [{ fromNode: from.id, toNode: to.id, label }] : [];
  });
  return serializeCanvas({ ...doc, edges: linkEdges(joins) });
}
