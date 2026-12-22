/**
 * A PowerPoint 97–2003 deck (.ppt) as a PowerPoint file Crate can draw, present and edit. Text,
 * pictures, simple shapes, colours and backgrounds come across from the binary file ([MS-PPT]).
 */
import type { DeckFromOdp } from "@/lib/odf/slides";
import { openOle } from "./doc";

interface Rec {
  type: number;
  inst: number;
  /** Where its contents start and end. */
  from: number;
  to: number;
  box: boolean;
}
interface Run {
  text: string;
  options: Record<string, unknown>;
}
type Box = [x: number, y: number, w: number, h: number];

const cp1252 = new TextDecoder("windows-1252");
const utf16 = new TextDecoder("utf-16le");
const hex = (r: number, g: number, b: number) => [r, g, b].map((n) => n.toString(16).padStart(2, "0")).join("").toUpperCase();

/** Office's shape numbers, and PowerPoint's names for the shapes worth drawing. */
const SHAPES: Record<number, string> = { 1: "rect", 2: "roundRect", 3: "ellipse", 4: "diamond", 5: "triangle", 6: "rtTriangle", 7: "parallelogram", 8: "trapezoid", 9: "hexagon", 10: "octagon", 11: "plus", 12: "star5", 13: "rightArrow", 15: "homePlate", 16: "cube", 20: "line", 22: "can", 23: "donut", 32: "line", 55: "chevron", 56: "pentagon", 66: "leftArrow", 67: "downArrow", 68: "upArrow", 69: "leftRightArrow", 74: "heart", 109: "flowChartProcess", 110: "flowChartDecision" };
/** Text sizes PowerPoint starts from when the file doesn't give one, by what the text is for. */
const SIZES = [44, 28, 12, 0, 18, 28, 40, 24, 20];

export async function pptToPptx(bytes: Uint8Array, title: string): Promise<DeckFromOdp> {
  const stream = openOle(bytes);
  const doc = stream("PowerPoint Document");
  const user = stream("Current User");
  if (!doc || !user) throw new Error(stream("PP40") ? "It was made by a version of PowerPoint older than PowerPoint 97, which Crate can't read." : "There are no PowerPoint slides in this file.");
  const v = new DataView(doc.buffer, doc.byteOffset, doc.byteLength);
  const uv = new DataView(user.buffer, user.byteOffset, user.byteLength);
  if (uv.getUint32(12, true) === 0xf3d1c4df) throw new Error("It is protected with a password. Remove the password in PowerPoint first.");
  const pictures = stream("Pictures");
  const lost = new Map<string, number>();
  const missing = (what: string) => lost.set(what, (lost.get(what) ?? 0) + 1);

  const rec = (at: number): Rec => {
    const head = v.getUint16(at, true);
    const from = at + 8;
    return { type: v.getUint16(at + 2, true), inst: head >> 4, from, to: Math.min(doc.length, from + v.getUint32(at + 4, true)), box: (head & 15) === 15 };
  };
  const inside = (r: Rec | undefined): Rec[] => {
    const out: Rec[] = [];
    if (!r) return out;
    for (let p = r.from; p + 8 <= r.to; ) {
      const c = rec(p);
      out.push(c);
      p = Math.max(c.to, p + 8);
    }
    return out;
  };
  const child = (r: Rec | undefined, type: number) => inside(r).find((c) => c.type === type);

  // The latest save's table says where each slide is; older saves only fill gaps.
  const where = new Map<number, number>();
  let docId = 0;
  const seen = new Set<number>();
  for (let edit = uv.getUint32(16, true); edit && edit + 28 <= doc.length && !seen.has(edit); ) {
    seen.add(edit);
    const e = rec(edit).from;
    docId ||= v.getUint32(e + 16, true);
    const dir = rec(v.getUint32(e + 12, true));
    for (let p = dir.from; p + 4 <= dir.to; ) {
      const h = v.getUint32(p, true);
      p += 4;
      for (let i = 0; i < h >>> 20 && p + 4 <= dir.to; i++, p += 4) if (!where.has((h & 0xfffff) + i)) where.set((h & 0xfffff) + i, v.getUint32(p, true));
    }
    edit = v.getUint32(e + 8, true);
  }
  const at = (id: number) => (where.has(id) ? rec(where.get(id)!) : undefined);
  const root = at(docId);
  if (!root || root.type !== 1000) throw new Error("Its list of slides couldn't be found.");
  const size = child(root, 1001)!;
  const U = 576;
  const W = v.getInt32(size.from, true) / U;
  const H = v.getInt32(size.from + 4, true) / U;

  /** Pictures kept in the file, in the order shapes refer to them. */
  const blips = inside(child(child(child(root, 1035), 0xf000), 0xf001)).map((b): string | null => {
    if (b.type !== 0xf007 || !pictures) return null;
    const p = v.getUint32(b.from + 28, true);
    if (p + 8 > pictures.length) return null;
    const pv = new DataView(pictures.buffer, pictures.byteOffset, pictures.byteLength);
    const inst = pv.getUint16(p, true) >> 4;
    const type = pv.getUint16(p + 2, true);
    const end = p + 8 + pv.getUint32(p + 4, true);
    if (type !== 0xf01d && type !== 0xf01e && type !== 0xf02a) return null;
    const data = pictures.subarray(p + 8 + ([0x46b, 0x6e3, 0x6e1].includes(inst) ? 33 : 17), end);
    let s = "";
    for (let k = 0; k < data.length; k += 0x8000) s += String.fromCharCode(...data.subarray(k, k + 0x8000));
    return `data:image/${type === 0xf01e ? "png" : "jpeg"};base64,${btoa(s)}`;
  });

  const lists = inside(root).filter((r) => r.type === 4080);
  interface Entry {
    id: number;
    slideId: number;
    texts: Rec[][];
  }
  const entries = (inst: number): Entry[] => {
    const out: Entry[] = [];
    for (const r of inside(lists.find((l) => l.inst === inst))) {
      if (r.type === 1011) out.push({ id: v.getUint32(r.from, true), slideId: v.getUint32(r.from + 12, true), texts: [] });
      else if (r.type === 3999) out.at(-1)?.texts.push([r]);
      else out.at(-1)?.texts.at(-1)?.push(r);
    }
    return out;
  };
  const masters = new Map(entries(1).map((m) => [m.slideId, at(m.id)]));
  const slides = entries(0);
  if (!slides.length) throw new Error("There are no slides in this file.");

  const schemeOf = (s: Rec | undefined): string[] => {
    const c = inside(s).find((r) => r.type === 2032 && r.inst === 1);
    return c ? Array.from({ length: 8 }, (_, i) => hex(doc[c.from + i * 4]!, doc[c.from + i * 4 + 1]!, doc[c.from + i * 4 + 2]!)) : ["FFFFFF", "000000", "808080", "000000", "BBE0E3", "333399", "009999", "99CC00"];
  };
  const props = (sp: Rec) => {
    const out = new Map<number, number>();
    for (const o of inside(sp)) if (o.type === 0xf00b) for (let i = 0; i < o.inst && o.from + i * 6 + 6 <= o.to; i++) out.set(v.getUint16(o.from + i * 6, true) & 0x3fff, v.getUint32(o.from + i * 6 + 2, true));
    return out;
  };
  const colour = (n: number | undefined, scheme: string[]) => (n === undefined ? null : n >>> 24 === 8 ? (scheme[n & 255] ?? null) : n >>> 24 === 0 || n >>> 24 === 2 ? hex(n & 255, (n >> 8) & 255, (n >> 16) & 255) : null);

  /** One text box's words, split where the look or the line changes. */
  const words = (atoms: Rec[], scheme: string[]): { runs: Run[]; type: number; plain: string } => {
    const head = atoms.find((a) => a.type === 3999);
    const type = head ? v.getUint32(head.from, true) : 4;
    const chars = atoms.find((a) => a.type === 4000 || a.type === 4008);
    const text = chars ? (chars.type === 4000 ? utf16 : cp1252).decode(doc.subarray(chars.from, chars.to)) : "";
    const heading = type === 0 || type === 6;
    const base = { fontSize: SIZES[type] || 18, color: scheme[heading ? 3 : 1]! };
    const paras: { end: number; level: number; bullet: boolean | null; align: number }[] = [];
    const looks: { end: number; o: Record<string, unknown> }[] = [];
    const st = atoms.find((a) => a.type === 4001);
    if (st) {
      let p = st.from;
      const u16 = () => ((p += 2), p <= st.to ? v.getUint16(p - 2, true) : 0);
      const u32 = () => ((p += 4), p <= st.to ? v.getUint32(p - 4, true) : 0);
      for (let n = 0; n <= text.length && p < st.to; ) {
        n += u32();
        const level = u16();
        const m = u32();
        const b = m & 0xf ? u16() : null;
        if (m & 0x80) u16();
        if (m & 0x10) u16();
        if (m & 0x40) u16();
        if (m & 0x20) u32();
        const align = m & 0x800 ? u16() : heading ? 1 : 0;
        for (const bit of [0x1000, 0x2000, 0x4000, 0x100, 0x400, 0x8000]) if (m & bit) u16();
        if (m & 0x100000) p += u16() * 4;
        for (const bit of [0x10000, 0xe0000, 0x200000]) if (m & bit) u16();
        paras.push({ end: n, level, bullet: b === null || !(m & 1) ? null : (b & 1) === 1, align });
      }
      for (let n = 0; n <= text.length && p < st.to; ) {
        n += u32();
        const m = u32();
        const o: Record<string, unknown> = {};
        if (m & 0xffff) {
          const s = u16();
          if (s & 1) o.bold = true;
          if (s & 2) o.italic = true;
          if (s & 4) o.underline = { style: "sng" };
        }
        for (const bit of [0x10000, 0x200000, 0x400000, 0x800000]) if (m & bit) u16();
        if (m & 0x20000) o.fontSize = Math.min(400, Math.max(1, u16()));
        if (m & 0x40000) {
          const c = u32();
          const i = c >>> 24;
          o.color = i === 0xfe ? hex(c & 255, (c >> 8) & 255, (c >> 16) & 255) : (scheme[i] ?? base.color);
        }
        if (m & 0x80000) {
          const raise = u16();
          if (raise) o[raise > 0x7fff ? "subscript" : "superscript"] = true;
        }
        looks.push({ end: n, o });
      }
    }
    const runs: Run[] = [];
    let start = 0;
    for (const line of text.replace(/\r$/, "").split("\r")) {
      const para = paras.find((x) => start < x.end) ?? { level: 0, bullet: null, align: heading ? 1 : 0 };
      const bullet = line.trim() !== "" && (para.bullet ?? [1, 7, 8].includes(type));
      const own = { ...(bullet ? { bullet: true } : {}), ...(para.level ? { indentLevel: Math.min(para.level, 8) } : {}), align: ["left", "center", "right", "justify"][para.align] ?? "left" };
      const end = start + line.length;
      for (let i = start; i < end || i === start; ) {
        const look = looks.find((l) => i < l.end) ?? { end: Infinity, o: {} };
        const j = Math.min(end, Math.max(i + 1, look.end));
        const bits = text.slice(i, j).split("\v");
        bits.forEach((bit, k) => runs.push({ text: bit, options: { ...base, ...look.o, ...own, ...(k ? { softBreakBefore: true } : {}) } }));
        i = Math.max(j, i + 1);
      }
      runs.at(-1)!.options.breakLine = true;
      start = end + 1;
    }
    return { runs, type, plain: text.replace(/[\r\v]+/g, " ").trim() };
  };

  const { default: PptxGenJS } = await import("pptxgenjs");
  const pptx = new PptxGenJS();
  pptx.defineLayout({ name: "PPT", width: W, height: H });
  pptx.layout = "PPT";
  pptx.title = title;
  pptx.company = "Crate";
  pptx.defineSlideMaster({ title: "TITLED", background: { color: "FFFFFF" }, objects: [{ placeholder: { options: { name: "title", type: "title", x: 0.5, y: 0.3, w: W - 1, h: 1 }, text: "" } }] });
  pptx.defineSlideMaster({ title: "PLAIN", background: { color: "FFFFFF" } });

  const drawing = (s: Rec | undefined) => child(child(s, 1036), 0xf002);

  for (const entry of slides) {
    const rec0 = at(entry.id);
    if (!rec0) continue;
    const info = child(rec0, 1007);
    const master = info ? masters.get(v.getUint32(info.from + 12, true)) : undefined;
    const follow = info ? v.getUint16(info.from + 20, true) : 0;
    const scheme = schemeOf(follow & 2 && master ? master : rec0);
    const ground = child(drawing(follow & 4 && master ? master : rec0), 0xf004);
    const back = ground ? colour(props(ground).get(0x181), scheme) : null;

    interface Shape {
      sp: Rec;
      box: Box;
      kind: number;
      text: ReturnType<typeof words> | null;
      flip: number;
    }
    const shapes: Shape[] = [];
    const gather = (group: Rec, map: (b: Box) => Box, depth: number, own: boolean) => {
      const parts = inside(group);
      for (const [n, sp] of parts.entries()) {
        if (sp.type === 0xf003 && depth < 12) {
          // A group: its first shape says how the coordinates inside it map onto the slide.
          const lead = child(sp, 0xf004);
          const g = child(lead, 0xf009);
          const place = anchor(lead, map);
          if (g && place) {
            const [l, t, r, b] = [0, 4, 8, 12].map((k) => v.getInt32(g.from + k, true)) as [number, number, number, number];
            const [kx, ky] = [place[2] / (r - l || 1), place[3] / (b - t || 1)];
            gather(sp, ([x, y, w, h]) => [place[0] + (x - l) * kx, place[1] + (y - t) * ky, w * kx, h * ky], depth + 1, own);
          } else gather(sp, map, depth + 1, own);
          continue;
        }
        if (sp.type !== 0xf004 || n === 0) continue;
        const head = child(sp, 0xf00a);
        const box = anchor(sp, map);
        if (!head || !box) continue;
        const flags = v.getUint32(head.from + 4, true);
        if (flags & 8) continue; // deleted
        const holder = child(child(sp, 0xf011), 3011);
        if (!own && holder) continue; // the master's own sample text
        const tb = child(sp, 0xf00d);
        let atoms = inside(tb);
        const ref = atoms.find((a) => a.type === 3998);
        if (ref) atoms = entry.texts[v.getUint32(ref.from, true)] ?? [];
        const text = atoms.length ? words(atoms, scheme) : null;
        shapes.push({ sp, box, kind: head.inst, text: text?.plain ? text : null, flip: flags & 0xc0 });
      }
    };
    const anchor = (sp: Rec | undefined, map: (b: Box) => Box): Box | null => {
      const c = child(sp, 0xf010);
      if (c && c.to - c.from >= 16) {
        const [t, l, r, b] = [0, 4, 8, 12].map((k) => v.getInt32(c.from + k, true)) as [number, number, number, number];
        return [l / U, t / U, (r - l) / U, (b - t) / U];
      }
      if (c) {
        const [t, l, r, b] = [0, 2, 4, 6].map((k) => v.getInt16(c.from + k, true)) as [number, number, number, number];
        return [l / U, t / U, (r - l) / U, (b - t) / U];
      }
      const k = child(sp, 0xf00f);
      if (!k) return null;
      const [l, t, r, b] = [0, 4, 8, 12].map((n) => v.getInt32(k.from + n, true)) as [number, number, number, number];
      return map([l, t, r - l, b - t]);
    };
    const same = (b: Box): Box => [b[0] / U, b[1] / U, b[2] / U, b[3] / U];
    const tree = (s: Rec | undefined) => child(drawing(s), 0xf003);
    if (follow & 1 && master && tree(master)) gather(tree(master)!, same, 0, false);
    if (tree(rec0)) gather(tree(rec0)!, same, 0, true);

    const heading = shapes.find((s) => s.text && (s.text.type === 0 || s.text.type === 6));
    const slide = pptx.addSlide({ masterName: heading ? "TITLED" : "PLAIN" });
    if (back) slide.background = { color: back };
    for (const s of shapes) {
      const p = props(s.sp);
      const [x, y, w, h] = s.box;
      const place = { x, y, w: Math.max(0.01, w), h: Math.max(0.01, h), ...(p.has(4) ? { rotate: Math.round(((p.get(4)! | 0) / 65536 + 360) % 360) } : {}) };
      const pic = p.get(0x104);
      if (pic) {
        const src = blips[pic - 1];
        if (src) slide.addImage({ data: src, ...place });
        else missing("pictures in an old drawing format");
        continue;
      }
      const fillBits = p.get(0x1bf);
      const lineBits = p.get(0x1ff);
      const drawn = s.kind !== 202 && s.kind !== 0 && !(s.text && s === heading);
      const filled = fillBits === undefined ? drawn && p.has(0x181) : (fillBits & 0x10) !== 0;
      const lined = lineBits === undefined ? drawn && p.has(0x1c0) : (lineBits & 8) !== 0;
      const fill = filled ? { fill: { color: colour(p.get(0x181), scheme) ?? scheme[4]! } } : {};
      const line = lined ? { line: { color: colour(p.get(0x1c0), scheme) ?? scheme[1]!, width: Math.max(0.75, (p.get(0x1cb) ?? 9525) / 12700) } } : {};
      const flips = { ...(s.flip & 0x40 ? { flipH: true } : {}), ...(s.flip & 0x80 ? { flipV: true } : {}) };
      const shape = SHAPES[s.kind];
      if (s.text) {
        const anchorV = (["top", "middle", "bottom"] as const)[(p.get(0x87) ?? (s === heading ? 1 : 0)) % 3] ?? "top";
        const opts = { ...place, ...fill, ...line, valign: anchorV, fit: "shrink" as const, ...(s === heading ? { placeholder: "title" } : {}), ...(shape && shape !== "rect" && s !== heading ? { shape: shape as never } : {}) };
        slide.addText(s.text.runs as never, opts as never);
      } else if (shape && (filled || lined)) slide.addShape(shape as never, { ...place, ...fill, ...line, ...flips } as never);
      else if (s.kind === 0 && drawn) missing("freehand drawings");
    }
  }
  const out = (await pptx.write({ outputType: "blob" })) as Blob;
  return { blob: out, slides: slides.length, notKept: [...lost.keys()] };
}
