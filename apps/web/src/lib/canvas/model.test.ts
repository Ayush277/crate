import { describe, expect, it } from "vitest";
import { bestSides, edgePath, groupMembers, parseCanvas, serializeCanvas } from "./model";

describe("canvas", () => {
  it("reads JSON Canvas, dropping bad cards and dangling connections", () => {
    const r = parseCanvas(JSON.stringify({ nodes: [{ id: "a", type: "text", text: "Hi", x: 0, y: 0, width: 200, height: 100 }, { id: "b", type: "nope" }], edges: [{ id: "e", fromNode: "a", toNode: "b" }] }));
    expect(r.ok && r.doc.nodes.length).toBe(1);
    expect(r.ok && r.doc.edges.length).toBe(0);
    expect(r.ok && r.dropped).toBe(2);
    expect(parseCanvas("").ok).toBe(true);
    expect(parseCanvas("{oops").ok).toBe(false);
  });
  it("round-trips and keeps groups underneath", () => {
    const doc = { nodes: [{ id: "t", type: "text" as const, text: "x", x: 10.4, y: 0, width: 100, height: 50 }, { id: "g", type: "group" as const, label: "G", x: 0, y: -20, width: 300, height: 200 }], edges: [] };
    const out = JSON.parse(serializeCanvas(doc));
    expect(out.nodes.map((n: { id: string }) => n.id)).toEqual(["g", "t"]);
    expect(out.nodes[1].x).toBe(10);
    expect(groupMembers(doc, "g")).toEqual(["t"]);
  });
  it("connects facing sides", () => {
    expect(bestSides({ x: 0, y: 0, width: 10, height: 10 }, { x: 100, y: 0, width: 10, height: 10 })).toEqual(["right", "left"]);
    expect(edgePath({ x: 0, y: 0, width: 10, height: 10 }, "right", { x: 100, y: 0, width: 10, height: 10 }, "left").d).toMatch(/^M10,5 C/);
  });
});
