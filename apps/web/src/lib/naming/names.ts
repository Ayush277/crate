import { splitName } from "@crate/file-core";
import { COLUMNS, KINDS, type Kind } from "./kinds";

/**
 * Works out a name for a file from the words in it, on this device: its own title, the kind of
 * paper it is, or the columns of a sheet. Nothing here is guessed from outside the file.
 */
export interface NameIdea {
  /** Without the extension. */
  base: string;
  why: string;
  /** Good enough to use without asking. */
  sure: boolean;
}

const words = (s: string) => new Set(s.split(" "));

/* ---------- names that say nothing ---------- */

const FILLER = words(
  "img image images pic picture photo photos scan scanned scanner camscanner doc docs document documents file files download downloads untitled unnamed new copy of final attachment attachments export exported output temp tmp whatsapp screenshot screen shot dsc dscn dcim pxl vid video mvimg pdf doc docx xls xlsx csv ppt pptx txt sheet sheets spreadsheet workbook book presentation slide slides word excel powerpoint adobe microsoft google version ver page pages at am pm null undefined data unknown default print view viewer getfile filename upload uploads received",
);
const YEAR_OR_DATE = /^((19|20)\d{2}([-_. ]\d{1,2}){0,2}|\d{1,2}[-_. ]\d{1,2}[-_. ](19|20)?\d{2}|(19|20)\d{2}-\d{2})$/;

/** “94856”, “document (3)”, “IMG_2034”, “3f2a9c…”: a name with no word in it that says what the file is. */
export function saysNothing(name: string): boolean {
  const base = splitName(name).base.normalize("NFC").replace(/( \(\d+\)| copy( \d+)?| - copy)+$/i, "").trim();
  // A date is often the whole point of a name.
  if (YEAR_OR_DATE.test(base)) return false;
  if (/^[0-9a-f]{8}-?([0-9a-f]{4}-?){3}[0-9a-f]{12}$/i.test(base) || (/^[0-9a-f]{12,}$/i.test(base) && /\d/.test(base))) return true;
  for (const token of base.split(/[^\p{L}\p{N}]+/u)) {
    if (/^([qh][1-4]|fy\d{2,4}|cv|hr|id)$/i.test(token)) return false;
    // Letters and digits taking turns is an ID, not a word.
    if ((token.match(/\p{L}(?=\p{N})|\p{N}(?=\p{L})/gu)?.length ?? 0) >= 3) continue;
    for (const run of token.match(/\p{L}+/gu) ?? []) {
      if (FILLER.has(run.toLowerCase())) continue;
      if (/^[a-z]+$/i.test(run)) {
        if (run.length < (run === token ? 2 : 3)) continue;
        if (run.length > 4 && !/[aeiouy]/i.test(run)) continue;
        if ((run.match(/[a-z](?=[A-Z])/g)?.length ?? 0) >= 4) continue;
      }
      return false;
    }
  }
  return true;
}

/** “1”, “02”: often a page or chapter in an order someone chose, so never changed without asking. */
export const isShortNumber = (name: string) => /^\d{1,3}$/.test(splitName(name).base.trim());

/* ---------- tidying ---------- */

const SMALL = words("a an and as at by for from in into of on or the to with vs");
const CAPS = words("iit nit iiit upi gst pan ssc hsc upsc cbse icse aicte ugc mba bca mca bba it ai ml cse ece eee hr cv id usa uk uae ipl api ui ux ii iii iv vi");
const MAX = 70;

/** SHOUTED TITLES become Title Case; short forms such as TCS stay as they are. */
function calm(s: string): string {
  if (/\p{Ll}/u.test(s) || !/\p{Lu}{2}/u.test(s)) return s;
  return s.replace(/\p{L}[\p{L}'’]*/gu, (w, at: number) => {
    const low = w.toLowerCase();
    if (at > 0 && SMALL.has(low)) return low;
    if (CAPS.has(low) || (w.length <= 5 && !/[AEIOUY]/.test(w) && /^[A-Z]+$/.test(w))) return w;
    return w.charAt(0) + low.slice(1);
  });
}

function tidy(raw: string): string {
  let s = raw
    .normalize("NFC")
    .replace(/[/\\]/g, "-")
    .replace(/\s*:\s*/g, " - ")
    .replace(/[*?"“”<>|#_\u0000-\u001f\u200b-\u200f\ufeff]/g, " ") // eslint-disable-line no-control-regex
    .replace(/\s+/g, " ")
    .replace(/^[\s\-–—.,;•·()\]]+|[\s\-–—.,;•·([]+$/g, "");
  s = calm(s);
  if (s.length <= MAX) return s;
  const cut = s.slice(0, MAX + 1);
  return cut.slice(0, Math.max(cut.lastIndexOf(" "), MAX / 2)).replace(/[\s\-–—.,;(]+$/, "");
}

/* ---------- reading the text ---------- */

/** “R E N T A L” is how a spaced-out heading comes out of a PDF. */
const unspace = (s: string) => (/^(\p{L} ){3,}\p{L}\b/u.test(s) ? s.replace(/(\p{L}) (?=\p{L}( |$))/gu, "$1") : s);

const ORG = /\b(pvt\.? ?ltd|private limited|limited|ltd|llp|inc|bank|university|institute|college|school|academy|hospital|corporation|technologies|airlines?|railways?|foundation)\b/i;
const NOT_A_TITLE = /^(page|date|dated|to|from|dear|ref|reference|tel|phone|ph|mobile|e-?mail|address|website|www|s\.? ?no|sr\.? ?no|sl\.? ?no|confidential|private|copyright|©|table of contents|contents|index|name|signature|figure|fig|table|gstin|cin|published|downloaded|printed|generated|hi|hello|the following|we|i|you|this|they|he|she|there|in|on|at)\b/i;

/** An organisation's own name at the top of a page, unless the line goes on to say what the page is. */
const isLetterhead = (line: string) => ORG.test(line) && !KINDS.some((k) => k.strong.test(line));

function isTitle(line: string): boolean {
  if (line.length < 5 || line.length > 100 || NOT_A_TITLE.test(line)) return false;
  if (/@|https?:|www\.|\.com\b|[;,]$|[^.]\.$/.test(line)) return false;
  if (!/^[\p{Lu}\p{Lo}\p{N}“"(]/u.test(line)) return false;
  // “Roll No: 42” is a field, not a heading.
  if (/^[^:]{2,24}:\s*\S/.test(line) && !/^(chapter|unit|module|part|lecture|week|topic|day|lab|experiment)\b/i.test(line)) return false;
  const letters = line.match(/[\p{L}\p{M}]/gu)?.length ?? 0;
  if (letters < 4 || letters / line.replace(/\s/g, "").length < 0.6) return false;
  const count = line.split(" ").length;
  return count <= 13 && !saysNothing(`${line}.x`);
}

const linesOf = (text: string) =>
  text
    .split("\n")
    .map((l) => unspace(l.replace(/^#{1,6}\s+|[*_`]{2,}/g, "").replace(/\s+/g, " ").trim()))
    .filter(Boolean);

/** The first heading, passing over the letterhead above it. */
function titleOf(lines: string[]): { text: string; at: number } | null {
  for (let i = 0; i < Math.min(lines.length, 12); i++) {
    const line = lines[i]!;
    if (!isTitle(line) || isLetterhead(line)) continue;
    const next = lines[i + 1];
    // Carries on in the next line: a title over two lines, or simply a paragraph.
    if (next && /^\p{Ll}/u.test(next)) {
      const both = `${line} ${next}`;
      if (i > 2 || both.length > 100 || /[.,;]$/.test(next) || /^\p{Ll}/u.test(lines[i + 2] ?? "")) continue;
      return { text: both, at: i };
    }
    return { text: line, at: i };
  }
  return null;
}

/* ---------- what tells two of a kind apart ---------- */

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const NAME_STOPS = /\b(roll|reg|employee|emp|student|date|designation|department|dept|father|mother|has|have|is|was|son|daughter|s\/o|d\/o|w\/o|of|from|pnr|age|sex|gender|dob|branch|class|course|and|for|with|bearing|id|no|phone|mobile|email|address|sir|madam|team|candidate|applicant|hiring|manager|customer|resume|curriculum|vitae|profile|page)\b.*$/i;

function person(text: string, lines: string[], kind: string): string | null {
  const said =
    /(?:\bname of (?:the )?(?:employee|student|candidate|passenger|patient)|\b(?:employee|student|candidate|passenger|patient|applicant)(?:'s)? name|(?:^|\n)name)\s*[:\-–]\s*([^\n]{3,60})/i.exec(text)?.[1] ??
    /\b(?:certify that|awarded to|presented to)\s+([^\n]{3,60})/i.exec(text)?.[1] ??
    /(?:^|\n)dear\s+([^\n,]{3,40})/i.exec(text)?.[1] ??
    (kind === "Resume" ? lines.slice(0, 4).find((l) => /^\p{L}[\p{L}.'’]*( \p{L}[\p{L}.'’]*){1,3}$/u.test(l) && !NAME_STOPS.test(l)) : undefined);
  if (!said) return null;
  const clean = said.replace(/^((mr|mrs|ms|miss|dr|prof|shri|smt|kumari)\.?\s+)+/i, "").replace(NAME_STOPS, "").replace(/[^\p{L}\p{M}.'’ ].*$/u, "").trim();
  const parts = clean.split(/\s+/).filter(Boolean).slice(0, 3);
  if (!parts.length || parts.join("").length < 3 || !parts.every((p) => /^[\p{Lu}\p{Lo}]/u.test(p))) return null;
  return calm(parts.join(" "));
}

function org(lines: string[]): string | null {
  for (const l of lines.slice(0, 15)) {
    if (l.length > 80 || !isLetterhead(l) || /[:@]/.test(l)) continue;
    const s = l
      .split(/,|\s[-–|]\s/)[0]!
      .replace(/\b(pvt\.? ?ltd|private limited|limited|ltd|llp|inc)\b\.?/gi, "")
      .replace(/[\s.(&]+$/, "")
      .trim();
    if (s.length > 2 && s.length <= 45 && s.split(" ").length <= 6 && /^\p{Lu}/u.test(s) && !/\d/.test(s)) return calm(s);
  }
  return null;
}

function month(text: string): string | null {
  const head = text.slice(0, 2500).replace(/\b(d\.?o\.?b\b|date of birth|birth date|born)[^\n]{0,30}/gi, "");
  const said = /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b[ ,.'’/-]{1,3}(?:\d{1,2}(?:st|nd|rd|th)?,? +)?((?:19|20)\d{2})\b/i.exec(head);
  if (said) return `${MONTHS.find((m) => m.toLowerCase().startsWith(said[1]!.toLowerCase().slice(0, 3)))} ${said[2]}`;
  const num = /\b(\d{1,2})[/.-](\d{1,2})[/.-]((?:19|20)\d{2})\b/.exec(head);
  if (!num) return null;
  // Day first, unless that can't be right.
  const m = Number(num[2]) <= 12 ? Number(num[2]) : Number(num[1]);
  return m >= 1 && m <= 12 ? `${MONTHS[m - 1]} ${num[3]}` : null;
}

function number(text: string): string | null {
  const m = /\binvoice\s*(?:no|number|num|id|#)\.?\s*[:#-]?\s*([a-z0-9][a-z0-9/-]{1,18})/i.exec(text)?.[1];
  return m && /\d/.test(m) ? m : null;
}

/* ---------- which kind it is ---------- */

interface Match {
  kind: Kind;
  found: string;
  score: number;
  hints: number;
  at: number;
}

/** `top` is how much of the start counts as saying what it is; in a sheet, only what's above the rows. */
function kindOf(text: string, title: string | null, top: number, sheet: boolean): Match | null {
  let best: Match | null = null;
  for (const kind of KINDS) {
    const m = kind.strong.exec(text);
    const hints = new Set((kind.hints ? text.match(kind.hints) : null)?.map((h) => h.toLowerCase().replace(/\s+/g, " ").replace(/s$/, "")) ?? []).size;
    let score = Math.min(hints, 5);
    if (m) {
      if (title && kind.strong.test(title)) score += 8;
      else if (m.index < top) score += 5;
      else score += (text.match(new RegExp(kind.strong.source, "gi"))?.length ?? 0) >= 3 ? 4 : sheet ? 0 : 2;
    } else if (!kind.hintsAlone || hints < 5 || (kind.needs && !kind.needs.test(text))) continue;
    else if (hints > 5) score = 7;
    const at = m?.index ?? text.length;
    if (!best || score > best.score || (score === best.score && at < best.at)) best = { kind, found: m?.[0] ?? "", score, hints, at };
  }
  return best && best.score >= 5 ? best : null;
}

const nameOf = (m: Match) => (typeof m.kind.name === "string" ? m.kind.name : m.kind.name(m.found.replace(/\s+/g, " ")));

function fromKind(m: Match, text: string, lines: string[]): string {
  const kind = nameOf(m);
  const details = (m.kind.detail ?? []).map((d) => (d === "person" ? person(text, lines, kind) : d === "org" ? org(lines) : d === "month" ? month(text) : number(text)));
  return [kind, ...details.filter((d): d is string => !!d && !kind.toLowerCase().includes(d.toLowerCase()))].slice(0, 3).join(" - ");
}

/* ---------- sheets ---------- */

const NUMERIC = /^[\s\d.,:%/₹$€£+()-]+$/;
function cells(line: string): string[] {
  const list = line.includes("\t") ? line.split("\t") : [...line.matchAll(/("(?:[^"]|"")*"|[^,;]*)(?:[,;]|$)/g)].map((m) => m[1]!.replace(/^"|"$/g, "").replace(/""/g, '"'));
  return list.map((c) => c.replace(/\s+/g, " ").trim()).filter(Boolean);
}

/** What a sheet says about itself: the words above its rows, its columns and its tab. */
function readSheet(pages: string[], named: boolean) {
  const raw = (pages.find((p) => p.split("\n").length > (named ? 2 : 1)) ?? pages[0] ?? "").slice(0, 12_000);
  const lines = raw.split("\n");
  const tab = named ? (lines.shift() ?? "").trim() : "";
  const sheet = tab && !saysNothing(`${tab}.x`) ? tidy(tab) : null;
  const rows = lines.map(cells).filter((r) => r.length);
  // The row of headings: the first about as wide as the table, past any “Company: Infosys” lines above it.
  const wide = Math.max(2, ...rows.slice(0, 15).map((r) => r.length));
  const at = rows.slice(0, 15).findIndex((r) => r.length >= Math.max(2, wide * 0.6) && r.every((c) => c.length <= 40 && !NUMERIC.test(c)));
  const head = at >= 0 ? rows[at]! : [];
  const before = rows.slice(0, at >= 0 ? at : 3);
  const above = before.filter((r) => r.length === 1).map((r) => unspace(r[0]!));
  const title = above.find((l) => isTitle(l) && !isLetterhead(l)) ?? null;
  // Words above the columns say what it is; words further down are only its contents.
  const top = [tab, ...before.map((r) => r.join(" ")), head.join(" ")].join("\n");
  const text = `${top}\n${rows.slice(at + 1).map((r) => r.join(" ")).join("\n")}`;
  const kind = kindOf(text, title ?? tab, top.length, true);
  const columns = head.map((h) => h.toLowerCase().replace(/[_.]+/g, " ")).join(" | ");
  const list = columns ? COLUMNS.find((c) => c.has.every((r) => r.test(columns))) : undefined;
  return { sheet, head, above, title, top, kind, list };
}

function sheetIdea(pages: string[], named: boolean): NameIdea | null {
  const { sheet, head, above, title, top, kind, list } = readSheet(pages, named);
  // A bare “Shortlisted candidates” still leaves out who for; a longer title says it itself.
  const short = !!title && !!kind?.kind.strong.test(title) && title.split(" ").length < 4;
  if (title && !short) return { base: tidy(title), why: "The title in the sheet", sure: true };
  if (kind && kind.score >= 6) return { base: tidy(fromKind(kind, top, above)), why: `Reads like “${nameOf(kind)}”`, sure: true };
  if (list) return { base: tidy(sheet && !sheet.toLowerCase().includes(list.name.toLowerCase()) ? `${list.name} - ${sheet}` : list.name), why: `Its columns: ${head.slice(0, 4).join(", ")}`, sure: true };
  if (sheet) return { base: sheet, why: "The name of its sheet", sure: true };
  const plain = head.filter((h) => /\p{L}{3}/u.test(h) && h.length <= 24 && !/^(s|sr|sl)\.? ?no/i.test(h)).slice(0, 3);
  if (plain.length < 2) return null;
  const [last, ...rest] = [...plain].reverse();
  return { base: tidy(`${rest.reverse().join(", ")} and ${last}`), why: "Its first columns", sure: false };
}

/* ---------- the idea ---------- */

const SHEETS = words("xlsx xls ods csv tsv");
const PAPERS = words("pdf docx doc odt cratedoc pptx ppt odp txt md epub");
const PICTURES = words("png jpeg webp gif heic");

/** Kinds of file whose words can name them. Code and data are left alone: other files may point at them. */
export const nameable = (formatId: string) => SHEETS.has(formatId) || PAPERS.has(formatId) || PICTURES.has(formatId);

export function suggestName(file: { name: string; formatId: string }, pages: string[], ocrPages = 0): NameIdea | null {
  if (!nameable(file.formatId)) return null;
  const idea = SHEETS.has(file.formatId) ? sheetIdea(pages, !["csv", "tsv"].includes(file.formatId)) : paperIdea(pages, PICTURES.has(file.formatId), ocrPages > 0);
  if (!idea || idea.base.length < 3 || saysNothing(`${idea.base}.x`)) return null;
  return idea.base.toLowerCase() === splitName(file.name).base.toLowerCase() ? null : idea;
}

function readPaper(pages: string[], read: boolean) {
  const text = pages.slice(0, 4).join("\n").slice(0, 12_000);
  const lines = linesOf(text);
  if (!lines.length) return null;
  const flat = lines.join("\n");
  const title = titleOf(lines);
  const kind = kindOf(flat, title?.text ?? null, 600, false);
  const inTitle = !!title && !!kind?.kind.strong.test(title.text);
  // A title about something else beats a word that only turns up in passing.
  const passing = !!kind && !!title && !read && !inTitle && (kind.kind.titled || (kind.hints < 3 && kind.at > 150));
  return { lines, flat, title, kind: passing ? null : kind, inTitle };
}

function paperIdea(pages: string[], picture: boolean, read: boolean): NameIdea | null {
  const paper = readPaper(pages, read);
  if (!paper) return null;
  const { lines, flat, title, kind, inTitle } = paper;
  if (kind) {
    // A heading such as “Rental Agreement for Flat 4B” says more than the kind alone.
    const own = title && !read && inTitle && title.text.split(" ").length >= 4 ? tidy(title.text) : null;
    return { base: own ?? tidy(fromKind(kind, flat, lines)), why: own ? "The title inside it" : `Reads like “${nameOf(kind)}”`, sure: kind.score >= (read ? 8 : 7) };
  }
  // Words read off a photo are too rough to be a title.
  if (picture || !title) return null;
  return { base: tidy(title.text), why: "The title inside it", sure: !read && title.at < 4 && title.text.split(" ").length >= 2 };
}

/* ---------- what kind of file it is ---------- */

/**
 * What a file is, in words such as “Invoice” or “Marksheet”: from its name when that says so, or
 * else from the words inside it. Null when neither is clear enough to act on without asking.
 */
export function kindOfFile(file: { name: string; formatId: string }, pages: string[], ocrPages = 0): string | null {
  if (!nameable(file.formatId)) return null;
  const said = splitName(file.name).base.replace(/[_.\-–—]+/g, " ").replace(/(\p{Ll})(?=\p{Lu})/gu, "$1 ").replace(/\s+/g, " ");
  for (const kind of KINDS) {
    const m = kind.strong.exec(said);
    // A “lab report” is a blood test or college work: only what's inside can tell.
    if (m && /^lab(oratory)? report$/i.test(m[0])) break;
    if (m) return typeof kind.name === "string" ? kind.name : kind.name(m[0]);
  }
  if (!pages.length) return null;
  if (SHEETS.has(file.formatId)) {
    const { kind, list } = readSheet(pages, !["csv", "tsv"].includes(file.formatId));
    return kind && kind.score >= 6 ? nameOf(kind) : (list?.name ?? null);
  }
  const kind = readPaper(pages, ocrPages > 0)?.kind;
  return kind && kind.score >= (ocrPages > 0 ? 8 : 7) ? nameOf(kind) : null;
}
