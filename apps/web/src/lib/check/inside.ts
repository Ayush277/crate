import type { Finding } from "./finding";

/** Things a file carries that nobody sees when it's open: comments, tracked changes, hidden sheets, a photo's place. */
const count = (s: string, re: RegExp) => s.match(re)?.length ?? 0;
const tell = (level: Finding["level"], title: string, note: string): Finding => ({ level, title, note, by: "crate" });
const text = (xml: string, tag: string) => new RegExp(`<${tag}[^>]*>([^<]{1,80})</${tag}>`).exec(xml)?.[1]?.trim() ?? "";
const n = (k: number, one: string, many: string) => (k === 1 ? one : many.replace("#", String(k)));

export async function checkInside(formatId: string, blob: Blob): Promise<Finding[]> {
  const out: Finding[] = [];
  if (["docx", "pptx", "xlsx"].includes(formatId)) {
    const { default: JSZip } = await import("jszip");
    const zip = await JSZip.loadAsync(await blob.arrayBuffer()).catch(() => null);
    if (!zip) return out;
    const read = async (name: string) => (await zip.file(name)?.async("string")) ?? "";
    const names = Object.keys(zip.files);
    if (formatId === "docx") {
      const doc = await read("word/document.xml");
      const tracked = count(doc, /<w:(?:ins|del|moveFrom|moveTo)\s/g);
      if (tracked) out.push(tell("wrong", n(tracked, "A tracked change is still inside", "# tracked changes are still inside"), "The other person can see what was changed. Accept or reject them in Word first."));
      const notes = count(await read("word/comments.xml"), /<w:comment\s/g);
      if (notes) out.push(tell("wrong", n(notes, "A comment is still inside", "# comments are still inside"), "The other person can read it."));
      const hidden = count(doc, /<w:vanish\s*\/>/g);
      if (hidden) out.push(tell("look", "There's hidden text", "Words marked as hidden in Word are still in the file."));
    }
    if (formatId === "xlsx") {
      const hidden = [...(await read("xl/workbook.xml")).matchAll(/<sheet\b[^>]*\bstate="(?:hidden|veryHidden)"[^>]*>/g)].map((m) => /\bname="([^"]*)"/.exec(m[0])?.[1] ?? "").filter(Boolean);
      if (hidden.length) out.push(tell("look", n(hidden.length, "A sheet is hidden", "# sheets are hidden"), `${hidden.slice(0, 4).join(", ")}. Anyone can show it again in Excel.`));
      const notes = (await Promise.all(names.filter((x) => /^xl\/comments\d*\.xml$/.test(x)).map(read))).reduce((k, x) => k + count(x, /<comment\s/g), 0);
      if (notes) out.push(tell("look", n(notes, "A note is still in a cell", "# notes are still in cells"), "The other person can read it."));
    }
    if (formatId === "pptx") {
      const slides = await Promise.all(names.filter((x) => /^ppt\/slides\/slide\d+\.xml$/.test(x)).map(read));
      const hidden = slides.filter((x) => /<p:sld\b[^>]*\bshow="0"/.test(x)).length;
      if (hidden) out.push(tell("look", n(hidden, "A slide is hidden", "# slides are hidden"), "It's still in the file, and anyone can show it."));
      const notes = (await Promise.all(names.filter((x) => /^ppt\/notesSlides\/notesSlide\d+\.xml$/.test(x)).map(read))).filter((x) => [...x.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => m[1]).join("").replace(/\d+|‹#›/g, "").trim().length > 3).length;
      if (notes) out.push(tell("look", n(notes, "A slide has speaker notes", "# slides have speaker notes"), "The other person can read what you planned to say."));
      if (names.some((x) => /^ppt\/comments\//.test(x))) out.push(tell("wrong", "Comments are still inside", "The other person can read them."));
    }
    const who = [text(await read("docProps/core.xml"), "dc:creator"), text(await read("docProps/core.xml"), "cp:lastModifiedBy")].filter((x, i, all) => x && !/^(?:crate|sheetjs|un-?named|pptxgenjs|openpyxl|python-docx|microsoft.*)$/i.test(x) && all.indexOf(x) === i);
    if (who.length) out.push(tell("tip", "The file names who made it", `${who.join(" and ")}. It's shown under File, Info.`));
  }
  if (formatId === "jpeg" && (await hasPlace(blob))) out.push(tell("look", "This photo says where it was taken", "Phones save the place inside the picture. Photo under a size limit, in Tools, makes a copy without it."));
  return out;
}

/** A GPS block in a JPEG's EXIF. */
export async function hasPlace(blob: Blob): Promise<boolean> {
  const d = new DataView(await blob.slice(0, 128 * 1024).arrayBuffer());
  if (d.byteLength < 12 || d.getUint16(0) !== 0xffd8) return false;
  let at = 2;
  while (at + 10 < d.byteLength) {
    const mark = d.getUint16(at);
    const size = d.getUint16(at + 2);
    if (mark === 0xffe1 && d.getUint32(at + 4) === 0x45786966) {
      const base = at + 10;
      if (base + 8 > d.byteLength) return false;
      const le = d.getUint16(base) === 0x4949;
      const ifd = base + d.getUint32(base + 4, le);
      if (ifd + 2 > d.byteLength) return false;
      const n = d.getUint16(ifd, le);
      for (let i = 0; i < n && ifd + 2 + i * 12 + 12 <= d.byteLength; i++) {
        if (d.getUint16(ifd + 2 + i * 12, le) !== 0x8825) continue;
        const gps = base + d.getUint32(ifd + 2 + i * 12 + 8, le);
        return gps + 2 <= d.byteLength && d.getUint16(gps, le) > 1;
      }
      return false;
    }
    if ((mark & 0xff00) !== 0xff00 || mark === 0xffda) return false;
    at += 2 + size;
  }
  return false;
}
