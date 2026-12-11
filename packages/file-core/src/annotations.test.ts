import { describe, expect, it } from "vitest";
import { annotationSetSchema, boundsOf, eraseAt, hitTest, moved, outline, parseAnnotationSet, simplify, type Annotation } from "./annotations.ts";

const at = { page: 1, colour: "#e5484d", createdAt: 0 };
const pen: Annotation = { ...at, id: "a", kind: "ink", tool: "pen", width: 2, points: [[10, 10], [50, 10], [50, 50]] };
const box: Annotation = { ...at, id: "b", kind: "rect", width: 2, from: [100, 100], to: [200, 160] };
const ring: Annotation = { ...at, id: "c", kind: "ellipse", width: 2, from: [300, 300], to: [400, 360] };
const label: Annotation = { ...at, id: "d", kind: "text", at: [20, 200], size: 12, text: "Check this" };
const onTwo: Annotation = { ...box, id: "e", page: 2 };

describe("annotations", () => {
  it("validates stored sets and reports bad ones instead of dropping them silently", () => {
    const set = { fileId: "f1", sha256: "ab", annotations: [pen, box, ring, label], updatedAt: 1 };
    expect(parseAnnotationSet(set).set).toEqual(set);
    expect(parseAnnotationSet(null)).toEqual({ set: null, error: null });
    expect(parseAnnotationSet({ ...set, annotations: [{ ...pen, colour: "red" }] }).error).toBeTruthy();
    expect(parseAnnotationSet({ ...set, annotations: [{ ...box, kind: "star" }] }).error).toBeTruthy();
    expect(annotationSetSchema.safeParse({ ...set, annotations: [{ ...pen, points: [[Number.NaN, 1]] }] }).success).toBe(false);
  });

  it("hits strokes and outlines, not the empty inside of shapes", () => {
    const list = [pen, box, ring, label];
    expect(hitTest(list, 1, [30, 11], 3)?.id).toBe("a");
    expect(hitTest(list, 1, [150, 101], 3)?.id).toBe("b");
    expect(hitTest(list, 1, [150, 130], 3)).toBeNull();
    expect(hitTest(list, 1, [400, 330], 3)?.id).toBe("c");
    expect(hitTest(list, 1, [350, 330], 3)).toBeNull();
    expect(hitTest(list, 1, [30, 205], 2)?.id).toBe("d");
  });

  it("only hits annotations on the given page, topmost first", () => {
    expect(hitTest([box, onTwo], 2, [150, 100], 3)?.id).toBe("e");
    expect(hitTest([box, { ...box, id: "top" }], 1, [150, 100], 3)?.id).toBe("top");
  });

  it("moves every kind without changing its size", () => {
    const m = moved(box, 5, -5) as Extract<Annotation, { kind: "rect" }>;
    expect([m.from, m.to]).toEqual([[105, 95], [205, 155]]);
    expect(boundsOf(moved(pen, 10, 10))).toEqual({ ...boundsOf(pen), x: boundsOf(pen).x + 10, y: boundsOf(pen).y + 10 });
    expect((moved(label, 1, 2) as Extract<Annotation, { kind: "text" }>).at).toEqual([21, 202]);
  });

  it("outlines shapes as polylines that close and include arrow heads", () => {
    const [rect] = outline(box as Extract<Annotation, { kind: "rect" }>);
    expect(rect![0]).toEqual(rect!.at(-1));
    const arrow = outline({ ...at, id: "x", kind: "arrow", width: 2, from: [0, 0], to: [100, 0] });
    expect(arrow).toHaveLength(2);
    expect(arrow[1]![1]).toEqual([100, 0]);
  });

  it("thins dense strokes but keeps both ends", () => {
    const dense = Array.from({ length: 101 }, (_, i) => [i / 10, 0] as [number, number]);
    const thin = simplify(dense, 1);
    expect(thin.length).toBeLessThan(15);
    expect(thin[0]).toEqual([0, 0]);
    expect(thin.at(-1)).toEqual([10, 0]);
  });

  it("erases through part of a stroke, splitting it, and removes touched shapes whole", () => {
    let n = 0;
    const id = () => `n${++n}`;
    const line: Annotation = { ...at, id: "l", kind: "ink", tool: "pen", width: 2, points: [[0, 0], [100, 0]] };
    const pieces = eraseAt(line, [50, 0], 5, id);
    expect(pieces).toHaveLength(2);
    for (const piece of pieces) expect(piece.kind === "ink" && piece.points.every(([x]) => Math.abs(x - 50) > 5)).toBe(true);
    expect(eraseAt(line, [0, 0], 5, id)).toHaveLength(1);
    expect(eraseAt(line, [50, 40], 5, id)).toEqual([line]);
    expect(eraseAt(box, [150, 100], 3, id)).toEqual([]);
    expect(eraseAt(box, [150, 130], 3, id)).toEqual([box]);
  });
});
