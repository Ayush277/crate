import type { FileRecord, Folder } from "@crate/file-core";
import { describe, expect, it } from "vitest";
import { step, type Body } from "./layout";
import { around, buildGraph, nameLines, type GraphInput } from "./model";
import { defaultGraph, graphSchema } from "./options";
import { finder } from "./query";
import { similarFiles } from "./similar";

const file = (id: string, name: string, more: Partial<FileRecord> = {}) => ({ id, name, formatId: "pdf", folderId: null, createdAt: 1, modifiedAt: 1, trashedAt: null, size: 1, ...more }) as FileRecord;
const folder = (id: string, name: string, parentId: string | null = null) => ({ id, name, parentId, trashedAt: null }) as Folder;
const input = (more: Partial<GraphInput>): GraphInput => ({ files: [], folders: new Map(), folderColours: {}, drawn: [], inside: {}, similar: [], options: defaultGraph, query: "", local: null, ...more });

describe("building the graph", () => {
  const files = [file("a", "Plan.md", { formatId: "md", folderId: "f2", tags: ["Exam"] }), file("b", "Notes.pdf", { tags: ["exam"] }), file("c", "Alone.pdf")];
  const folders = new Map([folder("f1", "College"), folder("f2", "Physics", "f1")].map((f) => [f.id, f]));

  it("joins files to folders and tags, whatever the case of the tag", () => {
    const g = buildGraph(input({ files, folders }));
    expect(g.nodes.map((n) => n.label).sort()).toEqual(["#Exam", "Alone.pdf", "College", "Notes.pdf", "Physics", "Plan.md"]);
    expect(g.edges.filter((e) => e.kind === "tag")).toHaveLength(2);
    expect(g.edges.filter((e) => e.kind === "folder")).toHaveLength(2);
  });
  it("joins a mention once, by the surest reason, and shows missing files only when asked", () => {
    const inside = { a: { names: ["notes", "Not here"], canvas: [], joined: [], pinned: [] } };
    const similar = [{ a: "a", b: "b", words: ["x"] }];
    const between = (o = {}) => buildGraph(input({ files, inside, similar, options: { ...defaultGraph, ...o } }));
    expect(between().edges.filter((e) => e.a === "a" && e.b === "b").map((e) => e.kind)).toEqual(["mention"]);
    expect(between().nodes.some((n) => n.type === "missing")).toBe(false);
    expect(between({ missing: true }).nodes.find((n) => n.type === "missing")?.label).toBe("Not here");
  });
  it("can leave out files with no connections, and show only what's around one", () => {
    expect(buildGraph(input({ files, options: { ...defaultGraph, alone: false } })).nodes.some((n) => n.id === "c")).toBe(false);
    const near = buildGraph(input({ files, folders, local: { id: "a", depth: 1 } }));
    expect(near.nodes.map((n) => n.id).sort()).toEqual(["a", "folder:f2", "tag:exam"]);
    expect([...around("a", buildGraph(input({ files, folders })).edges, 2)].sort()).toEqual(["a", "b", "folder:f1", "folder:f2", "tag:exam"]);
  });
  it("colours by group first", () => {
    const g = buildGraph(input({ files, options: { ...defaultGraph, groups: [{ find: "tag:exam", colour: "#112233" }] } }));
    expect(g.nodes.find((n) => n.id === "a")?.hex).toBe("#112233");
    expect(g.nodes.find((n) => n.id === "c")?.hex).toBeNull();
  });
});

describe("names, search and similar files", () => {
  it("writes a long name on two lines", () => {
    expect(nameLines("Short.pdf")).toEqual(["Short.pdf"]);
    expect(nameLines("Rental agreement - March 2024.pdf")).toEqual(["Rental agreement -", "March 2024.pdf"]);
    expect(nameLines("x".repeat(80)).every((l) => l.length <= 22)).toBe(true);
  });
  it("searches names, tags, folders and kinds, and leaves things out", () => {
    const f = { name: "Unit 2.pdf", kind: "PDF document", path: "College / Physics", tags: ["exam"] };
    for (const q of ["unit", "tag:exam", "folder:college kind:pdf", '"unit 2" -draft']) expect(finder(q)?.(f), q).toBe(true);
    for (const q of ["-unit", "tag:done", "kind:sheet"]) expect(finder(q)?.(f), q).toBe(false);
    expect(finder("  ")).toBeNull();
  });
  it("joins files that share telling words, not every file", () => {
    const s = similarFiles([
      { id: "a", text: "photosynthesis chlorophyll sunlight leaves glucose" },
      { id: "b", text: "chlorophyll absorbs sunlight; photosynthesis makes glucose" },
      { id: "c", text: "invoice payment bank landlord" },
    ]);
    expect(s.map((x) => [x.a, x.b])).toEqual([["a", "b"]]);
  });
});

describe("layout and settings", () => {
  it("comes to rest with no name on top of another", () => {
    const dots = Array.from({ length: 40 }, (_, i): Body => ({ x: Math.cos(i * 2.4) * 26 * Math.sqrt(i + 1), y: Math.sin(i * 2.4) * 26 * Math.sqrt(i + 1), vx: 0, vy: 0, fx: null, fy: null, r: 6, half: 50, below: 33, on: true }));
    const springs = dots.slice(4).map((b, i) => ({ a: dots[i % 4]!, b, length: 90, strength: 1 }));
    for (let alpha = 1; alpha > 0.004; alpha *= 0.985) step(dots, springs, alpha, { center: 1, repel: 1, pull: 0.5 });
    for (const [i, a] of dots.entries()) for (const b of dots.slice(i + 1)) expect(Math.abs(a.x - b.x) > 96 || Math.abs(a.y - b.y) > 42).toBe(true);
  });
  it("falls back setting by setting", () => {
    expect(graphSchema.parse({ names: 9, arrows: false })).toEqual({ ...defaultGraph, arrows: false });
  });
});
