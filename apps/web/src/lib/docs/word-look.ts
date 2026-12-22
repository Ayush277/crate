import JSZip from "jszip";

/**
 * How a Word file's own styles look: the fonts, sizes, colours and spacing of its normal text,
 * title and headings, as CSS for the page Crate shows. Text formatted by hand carries its own
 * marks already; this fills in what the file's styles say for the rest.
 */

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";

/** Fonts Office ships that other computers don't have, with the closest ones that are likely there. */
const LIKE: Record<string, string> = {
  calibri: "Carlito, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif",
  aptos: "'Segoe UI', 'Helvetica Neue', Arial, sans-serif",
  "aptos display": "'Segoe UI', 'Helvetica Neue', Arial, sans-serif",
  "calibri light": "Carlito, 'Segoe UI Light', 'Helvetica Neue', Arial, sans-serif",
  cambria: "Caladea, Georgia, 'Times New Roman', serif",
  "times new roman": "Tinos, Times, serif",
  georgia: "'Times New Roman', serif",
  garamond: "'EB Garamond', Georgia, serif",
  "book antiqua": "Palatino, Georgia, serif",
  "courier new": "Courier, monospace",
  consolas: "Menlo, monospace",
};

type Look = Record<string, string>;

const child = (el: Element | null | undefined, name: string) => (el ? (Array.from(el.children).find((c) => c.localName === name && c.namespaceURI === W) ?? null) : null);
const attr = (el: Element | null | undefined, name = "val") => el?.getAttributeNS(W, name) ?? el?.getAttribute(`w:${name}`) ?? null;
const off = (v: string | null) => v === "0" || v === "false" || v === "none";
const num = (v: string | null) => (v !== null && /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : null);
const pt = (n: number) => `${Math.round(n * 100) / 100}pt`;

function family(name: string): string | null {
  // The name goes into a style sheet, so only plain letters, digits, spaces and dashes are let through.
  const clean = name.replace(/[^\p{L}\p{N} -]/gu, "").trim();
  return clean ? `'${clean}', ${LIKE[clean.toLowerCase()] ?? "'Helvetica Neue', Arial, sans-serif"}` : null;
}

function look(el: Element | null, theme: { major: string; minor: string }): Look {
  const out: Look = {};
  const r = child(el, "rPr");
  const p = child(el, "pPr");
  const fonts = child(r, "rFonts");
  const themed = attr(fonts, "asciiTheme") ?? attr(fonts, "hAnsiTheme");
  const face = themed ? (themed.startsWith("major") ? theme.major : theme.minor) : (attr(fonts, "ascii") ?? attr(fonts, "hAnsi"));
  const f = face ? family(face) : null;
  if (f) out["font-family"] = f;
  const size = num(attr(child(r, "sz")));
  if (size && size >= 8 && size <= 200) out["font-size"] = pt(size / 2);
  const colour = attr(child(r, "color"));
  if (colour && /^[0-9a-f]{6}$/i.test(colour)) out.color = `#${colour}`;
  const b = child(r, "b");
  if (b) out["font-weight"] = off(attr(b)) ? "400" : "700";
  const i = child(r, "i");
  if (i) out["font-style"] = off(attr(i)) ? "normal" : "italic";
  if (child(r, "caps") && !off(attr(child(r, "caps")))) out["text-transform"] = "uppercase";
  const jc = attr(child(p, "jc"));
  const align = jc === "center" ? "center" : jc === "right" || jc === "end" ? "right" : jc === "both" ? "justify" : jc ? "left" : null;
  if (align) out["text-align"] = align;
  const space = child(p, "spacing");
  const before = num(attr(space, "before"));
  const after = num(attr(space, "after"));
  if (before !== null) out["margin-top"] = pt(Math.min(before / 20, 72));
  if (after !== null) out["margin-bottom"] = pt(Math.min(after / 20, 72));
  const line = num(attr(space, "line"));
  // "Single" in Word is a little taller than the letters themselves.
  if (line && (attr(space, "lineRule") ?? "auto") === "auto") out["line-height"] = String(Math.round(Math.min(3, Math.max(0.8, line / 240)) * 1.2 * 100) / 100);
  return out;
}

const css = (selector: string, l: Look) => {
  const { color, ...rest } = l;
  const body = Object.entries(rest).map(([k, v]) => `${k}:${v}`).join(";");
  // A style's ink is chosen for white paper; in the dark theme the page's own ink is used.
  return `${body ? `${selector}{${body}}` : ""}${color ? `:root:not([data-theme="dark"]) ${selector}{color:${color}}` : ""}`;
};

/** CSS for the page inside `scope`, or "" when the file has no styles to read. */
export async function wordLook(bytes: Uint8Array, scope = "[data-word-look]"): Promise<string> {
  const zip = await JSZip.loadAsync(bytes);
  const read = async (path: string) => (await zip.file(path)?.async("string")) ?? "";
  const [stylesXml, themeXml, bodyXml] = await Promise.all([read("word/styles.xml"), read("word/theme/theme1.xml"), read("word/document.xml")]);
  if (!stylesXml) return "";
  const parse = (xml: string) => new DOMParser().parseFromString(xml, "application/xml");
  const styles = parse(stylesXml);
  if (styles.getElementsByTagName("parsererror").length) return "";
  const themeFont = (which: "majorFont" | "minorFont") => (themeXml ? parse(themeXml).getElementsByTagNameNS(A, which)[0]?.getElementsByTagNameNS(A, "latin")[0]?.getAttribute("typeface") : null) || "Calibri";
  const theme = { major: themeFont("majorFont"), minor: themeFont("minorFont") };

  const all = Array.from(styles.getElementsByTagNameNS(W, "style")).filter((s) => attr(s, "type") === "paragraph");
  const byId = new Map(all.map((s) => [attr(s, "styleId") ?? "", s]));
  const named = (name: string) => all.find((s) => (attr(child(s, "name")) ?? "").toLowerCase() === name);
  /** A style with what it's based on filled in underneath. */
  const full = (s: Element | undefined, depth = 0): Look => (!s || depth > 8 ? {} : { ...full(byId.get(attr(child(s, "basedOn")) ?? ""), depth + 1), ...look(s, theme) });

  const defaults = styles.getElementsByTagNameNS(W, "docDefaults")[0];
  const base: Look = { "font-family": family(theme.minor) ?? "sans-serif", "font-size": "10pt", "line-height": "1.2", "margin-top": "0", "margin-bottom": "0" };
  Object.assign(base, look(child(child(defaults, "rPrDefault"), "rPr")?.parentElement ?? null, theme), look(child(child(defaults, "pPrDefault"), "pPr")?.parentElement ?? null, theme));
  Object.assign(base, full(all.find((s) => attr(s, "default") === "1") ?? named("normal")));

  const { "margin-top": top, "margin-bottom": bottom, "text-align": align, ...text } = base;
  const page = `${scope} .crate-md.crate-doc`;
  let out = css(page, text) + css(`${page} > p`, { "margin-top": top ?? "0", "margin-bottom": bottom ?? "0", ...(align ? { "text-align": align } : {}) });
  out += `${page} > p:empty::after{content:"\\200b"}${page} :is(td,th) p{margin:0}${page} table{font-size:inherit}${page} th{background:none;font-weight:inherit}`;
  const heading = (selector: string, s: Element | undefined) => {
    if (!s) return "";
    // A heading in Word is as bold as its style says, and no bolder.
    return css(selector, { "letter-spacing": "normal", border: "0", padding: "0", "font-weight": "400", ...base, ...full(s) });
  };
  for (let n = 1; n <= 4; n++) out += heading(`${page} h${n}`, named(`heading ${n}`));
  const title = named("title");
  const firstStyle = /<w:pStyle w:val="([^"]+)"/.exec(/<w:p[ >][\s\S]*?<\/w:p>/.exec(bodyXml)?.[0] ?? "")?.[1];
  if (title && firstStyle && firstStyle === attr(title, "styleId")) out += heading(`${page} > h1:first-child`, title);
  return out;
}
