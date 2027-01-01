import { describe, expect, it } from "vitest";
import { parseCanvas, serializeCanvas, type CanvasDoc } from "@/lib/canvas/model";
import { addCards, boardBits, boardText, cardsOn, checkLineCard, checkLinks, findWords, linkEdges, placeFile, placeMap, tidy, withSources } from "./board";
import type { Reading } from "./reading";

const line = (n: number, text: string, page = 1) => ({ n, text, page });
const rent: Reading = {
  file: { id: "rent", name: "rent.pdf", formatId: "pdf", modifiedAt: 1 },
  kind: "lines",
  lines: [line(1, "The rent is Rs 18,500 a month, payable on or before the 5th"), line(2, "day of each month by bank transfer."), line(3, "The deposit is Rs 55,500.", 2)],
};
const bank: Reading = { ...rent, file: { ...rent.file, id: "bank", name: "bank.pdf" }, lines: [line(1, "Rent paid to the owner: Rs 18,000")] };
const card = (title: string, text: string, words: string, at = 1, from = rent) => checkLineCard({ title, text, kind: "amount", line: at, words, people: [], amounts: [], dates: [] }, from)!;

describe("a card's proof", () => {
  it("is found by Crate, over two lines and with the wrong line number", () => {
    expect(findWords(rent.lines, "on or before the 5th day of each month", 3)?.map((l) => l.n)).toEqual([1, 2]);
    const c = card("Deposit", "The deposit is Rs 55,500.", "deposit is Rs 55,500", 1);
    expect(c.info.proof).toMatchObject({ id: "rent", page: 2 });
    expect(c.info.odd).toBeUndefined();
  });
  it("is missing when the file doesn't say it, and the strange number is named", () => {
    const c = card("Late fee", "A late fee of Rs 750.", "a late fee of Rs 750 was charged");
    expect(c.info.proof).toBeNull();
    expect(c.info.odd).toEqual(["750"]);
  });
  it("is never taken from words with another number", () => {
    expect(findWords(rent.lines, "The rent is Rs 19,500 a month, payable on or before the 5th")).toBeNull();
  });
});

const board = (): CanvasDoc => {
  let d: CanvasDoc = { nodes: [], edges: [] };
  for (const id of ["rent", "bank"]) d = placeFile(d, { id, name: `${id}.pdf`, path: `${id}.pdf` });
  d = addCards(d, "bank", [card("Rent paid", "Rent paid: Rs 18,000.", "Rent paid to the owner: Rs 18,000", 1, bank)]);
  return addCards(d, "rent", [card("Deposit", "The deposit is Rs 55,500.", "deposit is Rs 55,500"), card("Monthly rent", "The rent is Rs 18,500.", "rent is Rs 18,500")]);
};
const overlap = (d: CanvasDoc) => {
  const cards = d.nodes.filter((n) => n.type === "text");
  return cards.some((a, i) => cards.slice(i + 1).some((b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height));
};

describe("a board", () => {
  it("keeps cards inside their file's frame, apart from each other, and survives saving", () => {
    const d = board();
    expect(overlap(d)).toBe(false);
    const back = parseCanvas(serializeCanvas({ ...d, todo: [{ id: "x", part: 2 }] }));
    expect(back.ok && back.doc.todo).toEqual([{ id: "x", part: 2 }]);
    expect(back.ok && cardsOn(back.doc).filter((c) => c.info?.proof).length).toBe(3);
  });
  it("only joins cards that exist and come from different files", () => {
    const cards = cardsOn(board());
    const [a, b, c] = [cards.find((x) => x.title === "Rent paid")!, cards.find((x) => x.title === "Monthly rent")!, cards.find((x) => x.title === "Deposit")!];
    const links = checkLinks([{ a: a.ref, b: "c99", agree: true, why: "" }, { a: a.ref, b: b.ref, agree: false, why: "Rent" }, { a: b.ref, b: a.ref, agree: true, why: "again" }], cards);
    expect(links).toHaveLength(1);
    expect(links[0]).toMatchObject({ found: "clash" });
    expect(c).toBeTruthy();
  });
  it("turns joined cards to face each other", () => {
    const d = board();
    const cards = cardsOn(d);
    const id = (t: string) => cards.find((x) => x.title === t)!.id;
    const next = tidy({ ...d, edges: linkEdges([{ fromNode: id("Rent paid"), toNode: id("Monthly rent"), label: "Rent", found: "clash" }]) });
    expect(overlap(next)).toBe(false);
    const at = (t: string) => next.nodes.find((n) => n.id === id(t))!;
    expect(at("Rent paid").y).toBe(at("Monthly rent").y);
  });
  it("doesn't count the headings and copies of a mind map as cards", () => {
    const d = board();
    const before = cardsOn(d).length;
    const { doc } = placeMap(d, { title: "Flat", proof: null, points: [{ title: "Money", proof: null, points: [{ title: "Rent", proof: null, points: [], copy: "copy" }] }] });
    expect(cardsOn(doc)).toHaveLength(before);
  });
});

describe("asking a board", () => {
  it("turns [c1] into a card and drops ones that don't exist", () => {
    const cards = cardsOn(board());
    const bits = boardBits(`Rent is 18,500 [${cards[0]!.ref}, c99].`, cards);
    expect(bits.filter((b) => "card" in b)).toEqual([{ card: cards[0]!.id }]);
    expect(boardText(cards, "", 100_000).cut).toBe(false);
    expect(boardText(cards, "rent", 200).cut).toBe(true);
  });
  it("numbers the sources of a report in the order they're used", () => {
    const cards = cardsOn(board());
    const { md, used } = withSources(`A [${cards[1]!.ref}] and B [${cards[0]!.ref}] and A [${cards[1]!.ref}]`, cards);
    expect(md).toBe("A (1) and B (2) and A (1)");
    expect(used.map((c) => c.ref)).toEqual([cards[1]!.ref, cards[0]!.ref]);
  });
});
