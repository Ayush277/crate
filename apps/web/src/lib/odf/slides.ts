/**
 * An OpenDocument presentation (.odp) as a PowerPoint file, which Crate can draw, present, turn into a
 * PDF and edit. Text, pictures, tables, common shapes, backgrounds and speaker notes come across.
 */
import { all, at, atNs, inches, kid, kids, levelOf, openOdf, type Look, type Props, type Style } from "./odf";

export interface DeckFromOdp {
  blob: Blob;
  slides: number;
  notKept: string[];
}
interface Place {
  x: number;
  y: number;
  w: number;
  h: number;
  rotate?: number;
  flipH?: boolean;
  flipV?: boolean;
}
type Run = { text: string; options: Record<string, unknown> };

/** LibreOffice's shape names, and PowerPoint's for the same shape. */
const SHAPES: Record<string, string> = {
  rectangle: "rect", "round-rectangle": "roundRect", ellipse: "ellipse", circle: "ellipse", "isosceles-triangle": "triangle", "right-triangle": "rtTriangle", trapezoid: "trapezoid", diamond: "diamond", parallelogram: "parallelogram", "regular-pentagon": "pentagon", hexagon: "hexagon", octagon: "octagon", cross: "plus", ring: "donut", "block-arc": "blockArc", can: "can", cube: "cube", paper: "foldedCorner", frame: "frame", smiley: "smileyFace", sun: "sun", moon: "moon", lightning: "lightningBolt", heart: "heart", cloud: "cloud", forbidden: "noSmoking",
  "right-arrow": "rightArrow", "left-arrow": "leftArrow", "up-arrow": "upArrow", "down-arrow": "downArrow", "left-right-arrow": "leftRightArrow", "up-down-arrow": "upDownArrow", "pentagon-right": "homePlate", chevron: "chevron", star4: "star4", star5: "star5", star8: "star8", star24: "star24", "rectangular-callout": "wedgeRectCallout", "round-rectangular-callout": "wedgeRoundRectCallout", "round-callout": "wedgeEllipseCallout", "cloud-callout": "cloudCallout",
  "flowchart-process": "flowChartProcess", "flowchart-alternate-process": "flowChartAlternateProcess", "flowchart-decision": "flowChartDecision", "flowchart-data": "flowChartInputOutput", "flowchart-document": "flowChartDocument", "flowchart-terminator": "flowChartTerminator", "flowchart-connector": "flowChartConnector", "flowchart-preparation": "flowChartPreparation",
};
const PLACEHOLDERS = new Set(["title", "outline", "subtitle", "text", "graphic", "object", "chart", "table", "notes", "page", "header", "footer", "date-time", "page-number"]);

const hex = (v: string | undefined) => (/^#[0-9a-f]{6}$/i.test(v ?? "") ? v!.slice(1).toUpperCase() : null);

export async function odpToPptx(bytes: Uint8Array, title: string): Promise<DeckFromOdp> {
  const odf = openOdf(bytes);
  const { default: PptxGenJS } = await import("pptxgenjs");
  const pptx = new PptxGenJS();
  const lost = new Map<string, number>();
  const missing = (what: string) => lost.set(what, (lost.get(what) ?? 0) + 1);

  const masters = new Map(all(odf.styles, "master-page").map((m) => [at(m, "name") ?? "", m]));
  const pages = kids(kid(all(odf.content, "body")[0], "presentation"), "page");
  if (!pages.length) pages.push(...all(odf.content, "page").filter((p) => p.parentElement?.localName !== "notes"));
  const layout = all(odf.styles, "page-layout").find((l) => at(l, "name") === at(masters.get(at(pages[0], "master-page-name") ?? "") ?? [...masters.values()][0], "page-layout-name"));
  const size = kid(layout, "page-layout-properties");
  const W = inches(at(size, "page-width")) ?? 11.02;
  const H = inches(at(size, "page-height")) ?? 6.2;
  pptx.defineLayout({ name: "ODP", width: W, height: H });
  pptx.layout = "ODP";
  pptx.title = title;
  pptx.company = "Crate";

  // A real title box, so PowerPoint and Crate know each slide's title for outlines and screen readers.
  pptx.defineSlideMaster({ title: "TITLED", background: { color: "FFFFFF" }, objects: [{ placeholder: { options: { name: "title", type: "title", x: 0.5, y: 0.3, w: W - 1, h: 1 }, text: "" } }] });
  pptx.defineSlideMaster({ title: "PLAIN", background: { color: "FFFFFF" } });

  const gradients = new Map(all(odf.styles, "gradient").map((g) => [at(g, "name") ?? "", g]));
  const images = new Map(all(odf.styles, "fill-image").map((g) => [at(g, "name") ?? "", at(g, "href")]));
  /** PowerPoint files made here take plain fills, so a gradient becomes the colour halfway through it. */
  const fillOf = (g: Props | undefined): { color: string; transparency?: number } | null => {
    if (!g || g.fill === "none") return null;
    const see = g.opacity?.endsWith("%") ? { transparency: Math.round(100 - parseFloat(g.opacity)) } : {};
    if (g.fill === "gradient") {
      const el = gradients.get(g["fill-gradient-name"] ?? "");
      const [a, b] = [hex(at(el, "start-color") ?? undefined), hex(at(el, "end-color") ?? undefined)];
      if (!a || !b) return null;
      missing("colour gradients (shown as one colour)");
      const mid = [0, 2, 4].map((i) => Math.round((parseInt(a.slice(i, i + 2), 16) + parseInt(b.slice(i, i + 2), 16)) / 2).toString(16).padStart(2, "0")).join("");
      return { color: mid.toUpperCase(), ...see };
    }
    const c = hex(g["fill-color"]);
    return c && (g.fill === "solid" || g.fill === undefined) ? { color: c, ...see } : null;
  };
  const lineOf = (g: Props | undefined) => {
    if (!g || g.stroke === "none" || !g.stroke) return null;
    const w = inches(g["stroke-width"]) ?? 0;
    return { color: hex(g["stroke-color"]) ?? "000000", width: Math.max(0.75, w * 72), ...(g.stroke === "dash" ? { dashType: "dash" as const } : {}), ...(g["marker-end"] ? { endArrowType: "triangle" as const } : {}), ...(g["marker-start"] ? { beginArrowType: "triangle" as const } : {}) };
  };

  const styleOf = (el: Element): Style => (atNs(el, "presentation", "style-name") ? odf.style("presentation", atNs(el, "presentation", "style-name")) : odf.style("graphic", atNs(el, "draw", "style-name") ?? at(el, "style-name")));

  const runOptions = (l: Look) => ({
    ...(l.bold ? { bold: true } : {}),
    ...(l.italic ? { italic: true } : {}),
    ...(l.underline ? { underline: { style: "sng" } } : {}),
    ...(l.strike ? { strike: "sngStrike" } : {}),
    ...(l.raise === "super" ? { superscript: true } : l.raise === "sub" ? { subscript: true } : {}),
    ...(l.back ? { highlight: l.back.slice(1) } : {}),
    color: l.color?.slice(1).toUpperCase() ?? "000000",
    fontSize: Math.min(400, Math.max(1, Math.round((l.size ?? 18) * 10) / 10)),
    ...(l.font ? { fontFace: l.font } : {}),
  });

  const runs = (el: Element, look: Look, slideNo: number, link?: string): Run[] => {
    const out: Run[] = [];
    const push = (text: string, more: Record<string, unknown> = {}) => out.push({ text, options: { ...runOptions(look), ...(link ? { hyperlink: { url: link } } : {}), ...more } });
    for (const n of Array.from(el.childNodes)) {
      if (n.nodeType === 3) {
        const t = (n.nodeValue ?? "").replace(/[\t\r\n ]+/g, " ");
        if (t) push(t);
        continue;
      }
      if (n.nodeType !== 1) continue;
      const c = n as Element;
      if (c.localName === "s") push(" ".repeat(Number(at(c, "c") ?? 1) || 1));
      else if (c.localName === "tab") push("\t");
      else if (c.localName === "line-break") out.push({ text: "", options: { ...runOptions(look), softBreakBefore: true } });
      else if (c.localName === "span") out.push(...runs(c, { ...look, ...odf.style("text", at(c, "style-name")).look }, slideNo, link));
      else if (c.localName === "a") out.push(...runs(c, look, slideNo, /^(https?:|mailto:)/i.test(at(c, "href") ?? "") ? at(c, "href")! : link));
      else if (c.localName === "page-number") push(String(slideNo));
      else if (c.localName !== "annotation" && c.localName !== "note") out.push(...runs(c, look, slideNo, link));
    }
    return out;
  };

  /** The words in a box as PowerPoint runs. Outline boxes take each level's look from the "outline2"… styles. */
  const words = (els: Element[], box: Style, slideNo: number, outline: string | null): Run[] => {
    const out: Run[] = [];
    const para = (p: Element, level: number, mark: { ordered: boolean; mark: string; start: number } | null) => {
      const st = odf.style("paragraph", at(p, "style-name"));
      const levelLook = outline && level > 1 ? odf.style("presentation", `${outline}${level}`).look : box.look;
      const look = { ...box.look, ...levelLook, ...st.look };
      const align = { center: "center", end: "right", right: "right", justify: "justify" }[st.props.paragraph?.["text-align"] ?? box.props.paragraph?.["text-align"] ?? ""];
      const options: Record<string, unknown> = {
        align: align ?? "left",
        ...(mark ? { bullet: mark.ordered ? { type: "number", ...(mark.start > 1 ? { numberStartAt: mark.start } : {}) } : { characterCode: "2022" }, ...(level > 1 ? { indentLevel: level - 1 } : {}) } : {}),
      };
      const top = inches(st.props.paragraph?.["margin-top"] ?? box.props.paragraph?.["margin-top"]);
      const bottom = inches(st.props.paragraph?.["margin-bottom"] ?? box.props.paragraph?.["margin-bottom"]);
      if (top) options.paraSpaceBefore = Math.round(top * 72);
      if (bottom) options.paraSpaceAfter = Math.round(bottom * 72);
      const line = runs(p, look, slideNo);
      if (!line.length) line.push({ text: "", options: runOptions(look) });
      line.forEach((r, i) => out.push({ text: r.text, options: { ...r.options, ...options, ...(i === line.length - 1 ? { breakLine: true } : {}) } }));
    };
    const list = (el: Element, level: number, inherited: Element | null) => {
      const own = odf.listStyle(at(el, "style-name")) ?? inherited;
      for (const li of kids(el, "list-item", "list-header"))
        for (const c of kids(li)) {
          if (c.localName === "list") list(c, level + 1, own);
          else para(c, level, li.localName === "list-item" ? levelOf(own ?? box.ownList, level) : null);
        }
    };
    for (const el of els) {
      if (el.localName === "list") list(el, 1, null);
      else if (el.localName === "p" || el.localName === "h") para(el, 1, null);
    }
    return out;
  };

  const placeOf = (el: Element): Place => {
    const n = (name: string) => inches(atNs(el, "svg", name)) ?? 0;
    const p: Place = { x: n("x"), y: n("y"), w: n("width"), h: n("height") };
    if (!p.h) p.h = inches(at(kid(el, "text-box"), "min-height")) ?? 0;
    const t = atNs(el, "draw", "transform");
    if (t) {
      // "rotate (angle) translate (x y)": turned about its top-left corner, then moved.
      const turn = Number(/rotate\s*\(\s*(-?[\d.e-]+)/.exec(t)?.[1] ?? 0);
      const move = /translate\s*\(\s*(-?[\d.]+[a-z]+)[\s,]+(-?[\d.]+[a-z]+)/i.exec(t);
      const [tx, ty] = [inches(move?.[1]) ?? 0, inches(move?.[2]) ?? 0];
      const [c, s] = [Math.cos(turn), Math.sin(turn)];
      const [cx, cy] = [(p.w / 2) * c + (p.h / 2) * s, (-p.w / 2) * s + (p.h / 2) * c];
      p.x = tx + cx - p.w / 2;
      p.y = ty + cy - p.h / 2;
      const deg = Math.round(((-turn * 180) / Math.PI) * 10) / 10;
      if (deg) p.rotate = ((deg % 360) + 360) % 360;
    }
    return p;
  };

  let heading: Element | null = null;
  type Slide = ReturnType<typeof pptx.addSlide>;
  const round = (p: Place) => ({ ...p, x: +p.x.toFixed(4), y: +p.y.toFixed(4), w: Math.max(0.01, +p.w.toFixed(4)), h: Math.max(0.01, +p.h.toFixed(4)) });

  const boxed = (st: Style) => {
    const g = st.props.graphic ?? {};
    const pad = (side: string) => (inches(g[`padding-${side}`] ?? g.padding) ?? (side === "left" || side === "right" ? 0.1 : 0.05)) * 72;
    const valign = { middle: "middle", center: "middle", bottom: "bottom" }[g["textarea-vertical-align"] ?? ""] ?? "top";
    // pptxgenjs reads these in points: left, right, bottom, top.
    return { valign, margin: [pad("left"), pad("right"), pad("bottom"), pad("top")].map((x) => Math.round(x)), wrap: g["wrap-option"] !== "no-wrap" };
  };

  const draw = (slide: Slide, el: Element, slideNo: number, onMaster: boolean) => {
    const cls = atNs(el, "presentation", "class");
    // A master's own title, outline, date and number boxes only say where the slide's go.
    if (onMaster && cls && PLACEHOLDERS.has(cls)) return;
    if (at(el, "placeholder") === "true") return;
    const st = styleOf(el);
    const g = st.props.graphic;
    const place = round(placeOf(el));
    const text = (els: Element[], shape?: string, more: Record<string, unknown> = {}) => {
      const own = at(el, "text-style-name") ? odf.style("paragraph", at(el, "text-style-name")) : null;
      const box: Style = own ? { ...st, look: { ...st.look, ...own.look }, props: { ...st.props, paragraph: { ...st.props.paragraph, ...own.props.paragraph } } } : st;
      const outline = cls === "outline" ? (/^(.*?)1?$/.exec(at(named(el), "parent-style-name") ?? atNs(el, "presentation", "style-name") ?? "")?.[1] ?? null) : null;
      const list = words(els, box, slideNo, outline);
      const fill = fillOf(g);
      const line = lineOf(g);
      if (!list.some((r) => r.text.trim()) && !fill && !line) return;
      const options = { ...place, ...boxed(st), ...(shape ? { shape } : {}), ...(fill ? { fill } : {}), ...(line ? { line } : {}), ...(el === heading ? { placeholder: "title" } : {}), ...(g?.["fit-to-size"] === "shrink-to-fit" ? { fit: "shrink" } : {}), ...more };
      slide.addText((list.length ? list : [{ text: "" }]) as never, options as never);
    };
    switch (el.localName) {
      case "g":
        for (const c of kids(el)) draw(slide, c, slideNo, onMaster);
        return;
      case "frame": {
        const box = kid(el, "text-box");
        if (box) return text(kids(box));
        const table = kid(el, "table");
        if (table) return grid(slide, table, place, slideNo);
        const src = kids(el, "image").map((i) => odf.picture(at(i, "href"))).find(Boolean);
        if (src) {
          const label = kid(el, "title")?.textContent ?? kid(el, "desc")?.textContent ?? "";
          slide.addImage({ data: src, ...place, ...(label ? { altText: label } : {}) });
          if (kid(el, "object")) missing("charts and objects (shown as pictures)");
        } else missing(kid(el, "plugin") ? "sound and video" : kid(el, "object") ? "charts and objects" : "pictures in a format browsers can't show");
        return;
      }
      case "custom-shape": {
        const geo = kid(el, "enhanced-geometry");
        const type = (at(geo, "type") ?? "").replace(/^mso-spt\d+$/, "");
        const shape = SHAPES[type] ?? (type.startsWith("ooxml-") ? type.slice(6) : null);
        if (!shape) missing("unusual shapes (shown as rectangles)");
        text(kids(el, "p", "h", "list"), shape ?? "rect", { ...(at(geo, "mirror-horizontal") === "true" ? { flipH: true } : {}), ...(at(geo, "mirror-vertical") === "true" ? { flipV: true } : {}) });
        return;
      }
      case "rect":
        return text(kids(el, "p", "h", "list"), at(el, "corner-radius") && inches(at(el, "corner-radius")) ? "roundRect" : "rect");
      case "ellipse":
      case "circle":
        return text(kids(el, "p", "h", "list"), "ellipse");
      case "line":
      case "connector": {
        const n = (name: string) => inches(atNs(el, "svg", name)) ?? 0;
        const [x1, y1, x2, y2] = [n("x1"), n("y1"), n("x2"), n("y2")];
        const line = lineOf(g);
        if (line) slide.addShape("line" as never, { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1), line, ...(x2 < x1 ? { flipH: true } : {}), ...(y2 < y1 ? { flipV: true } : {}) });
        return;
      }
      case "polygon":
      case "polyline": {
        const view = (atNs(el, "svg", "viewBox") ?? "").split(/[\s,]+/).map(Number);
        const pts = (at(el, "points") ?? "").trim().split(/\s+/).map((p) => p.split(",").map(Number));
        if (view.length !== 4 || !view[2] || !view[3] || pts.length < 2) return missing("drawn lines");
        const points = pts.map(([x, y], i) => ({ x: ((x! - view[0]!) / view[2]!) * place.w, y: ((y! - view[1]!) / view[3]!) * place.h, ...(i ? {} : { moveTo: true }) }));
        const fill = el.localName === "polygon" ? fillOf(g) : null;
        const line = lineOf(g);
        slide.addShape("custGeom" as never, { ...place, points: [...points, ...(el.localName === "polygon" ? [{ close: true }] : [])], ...(fill ? { fill } : {}), ...(line ? { line } : {}) } as never);
        return;
      }
      case "path":
      case "regular-polygon":
      case "caption":
      case "scene":
        missing("free-drawn shapes");
        return;
      default:
    }
  };

  const named = (el: Element) => {
    const name = atNs(el, "presentation", "style-name");
    return name ? (all(odf.content, "style").find((s) => at(s, "name") === name && at(s, "family") === "presentation") ?? all(odf.styles, "style").find((s) => at(s, "name") === name && at(s, "family") === "presentation") ?? null) : null;
  };

  const grid = (slide: Slide, table: Element, place: Place, slideNo: number) => {
    const widths = kids(table, "table-column").flatMap((c) => Array.from({ length: Number(at(c, "number-columns-repeated") ?? 1) || 1 }, () => inches(odf.style("table-column", at(c, "style-name")).props["table-column"]?.["column-width"]) ?? 1));
    const heights: number[] = [];
    const rows = all(table, "table-row").map((r) => {
      heights.push(inches(odf.style("table-row", at(r, "style-name")).props["table-row"]?.["row-height"]) ?? 0.3);
      return kids(r, "table-cell").map((c) => {
        const st = odf.style("table-cell", at(c, "style-name") ?? at(r, "default-cell-style-name"));
        const list = words(kids(c), st, slideNo, null);
        if (list.length) delete list.at(-1)!.options.breakLine;
        const fill = fillOf(st.props.graphic) ?? fillOf(st.props["table-cell"]);
        const span = (n: string) => Number(at(c, n) ?? 1);
        return { text: list, options: { ...(fill ? { fill } : {}), ...(span("number-columns-spanned") > 1 ? { colspan: span("number-columns-spanned") } : {}), ...(span("number-rows-spanned") > 1 ? { rowspan: span("number-rows-spanned") } : {}), valign: boxed(st).valign } };
      });
    });
    if (rows.length) slide.addTable(rows as never, { x: place.x, y: place.y, w: place.w, colW: widths, rowH: heights, border: { type: "solid", pt: 0.75, color: "BFBFBF" }, autoPage: false } as never);
  };

  for (const [i, page] of pages.entries()) {
    heading = kids(page, "frame").find((f) => atNs(f, "presentation", "class") === "title" && at(f, "placeholder") !== "true" && (kid(f, "text-box")?.textContent ?? "").trim()) ?? null;
    const slide = pptx.addSlide({ masterName: heading ? "TITLED" : "PLAIN" });
    const master = masters.get(at(page, "master-page-name") ?? "") ?? null;
    const own = odf.style("drawing-page", atNs(page, "draw", "style-name")).props["drawing-page"];
    const shared = odf.style("drawing-page", atNs(master, "draw", "style-name")).props["drawing-page"];
    const back = own?.fill && own.fill !== "none" ? own : own?.["background-visible"] === "false" ? undefined : shared;
    const picture = back?.fill === "bitmap" ? odf.picture(images.get(back["fill-image-name"] ?? "") ?? null) : null;
    if (picture) slide.background = { data: picture };
    else slide.background = { color: fillOf(back)?.color ?? "FFFFFF" };
    if (own?.visibility === "hidden") slide.hidden = true;
    if (kid(page, "par") || kid(page, "seq")) if (all(kid(page, "par"), "par").length > 1) missing("animations");
    if (own?.["background-objects-visible"] !== "false") for (const el of kids(master)) draw(slide, el, i + 1, true);
    for (const el of kids(page)) draw(slide, el, i + 1, false);
    const said = kids(kid(page, "notes"), "frame")
      .filter((f) => at(f, "placeholder") !== "true")
      .flatMap((f) => kids(kid(f, "text-box")))
      .map((p) => p.textContent ?? "")
      .join("\n")
      .trim();
    if (said) slide.addNotes(said);
  }
  if (!pages.length) pptx.addSlide({ masterName: "PLAIN" });

  const made = (await pptx.write({ outputType: "blob" })) as Blob;
  return { blob: new Blob([made], { type: "application/vnd.openxmlformats-officedocument.presentationml.presentation" }), slides: pages.length, notKept: [...lost].map(([what, n]) => (n > 1 ? `${what} (${n})` : what)) };
}
