import type { FileFamily } from "@crate/design-system";

/**
 * The central format registry. Every format Crate recognises is declared here once, with honest
 * support labels per capability. UI, detection, filters and the public format plan all read this.
 */

export type Capability = "view" | "edit" | "import" | "export";
/** The phase that delivers a capability, or "unsupported". */
export type SupportStatus = { phase: number } | "unsupported";

export type Signature =
  | "pdf"
  | "png"
  | "jpeg"
  | "gif"
  | "webp"
  | "zip"
  | "ole2"
  | "mp3"
  | "wav"
  | "ogg"
  | "mp4"
  | "webm"
  | "heic"
  | "epub"
  | "sqlite"
  | "cratelock"
  | "text"
  | "binary";

export interface FormatDescriptor {
  id: string;
  /** Human kind shown in lists, e.g. "Excel workbook". */
  kind: string;
  /** Row on the public format plan; formats in one group share support labels. */
  group: string;
  family: FileFamily;
  extensions: readonly string[];
  mimes: readonly string[];
  /** Signatures the file's bytes may have. Empty = no expectation (anything goes). */
  signatures: readonly Signature[];
  support: Readonly<Record<Capability, SupportStatus>>;
  limitations: readonly string[];
  /** Largest file Crate will accept for this format, in bytes. */
  maxBytes: number;
  processing: "local";
}

const MB = 1024 * 1024;
const no: SupportStatus = "unsupported";
const p = (phase: number): SupportStatus => ({ phase });

type Def = Omit<FormatDescriptor, "processing" | "maxBytes"> & { maxBytes?: number };

const IMPORT = p(2);
const TEXT_LIMIT = "Files over 10 MB show the first 10 MB and can't be edited here.";
const TEXT_EDIT = "Edits are saved as UTF-8 text.";
const textSupport = { view: p(3), edit: p(4), import: IMPORT, export: no } as const;
const tableSupport = { view: p(3), edit: p(4), import: IMPORT, export: p(4) } as const;
const WORKBOOK_KEEPS = "values, formulas, number formats, merged cells, column widths, sheets and cell notes";
const XLSX_EDIT = `Edited in place: only the cells you change are written, formatting included, and the rest of the file stays as it was. Charts, pictures and shapes on sheets are kept, and charts made in Crate are added as Excel charts. Pivot tables, tables, chart sheets, protection, row heights and anything else Crate doesn't show stay in the file too; Excel redraws pivot tables from your numbers when it opens it. Rows and columns can't be added or removed on a sheet that holds a pivot table.`;
const WORKBOOK = `Opens read-only. Editing makes a copy that keeps ${WORKBOOK_KEEPS}, but not fonts, colours, charts, images or macros.`;
const RECALC = "Over 200 functions are recalculated as you edit; formulas that use others keep their last result.";

const defs: Def[] = [
  { id: "pdf", kind: "PDF document", group: "PDF", family: "pdf", extensions: ["pdf"], mimes: ["application/pdf"], signatures: ["pdf"], support: { view: p(3), edit: p(8), import: IMPORT, export: no }, limitations: ["Annotations (pen, highlighter, shapes, text, notes and signatures) are kept beside the PDF while you work. Signatures are placed as images, not certificate-based digital signatures. “Save to this PDF” writes them into the file itself; or save a marked-up copy.", "Select and copy text. Right-click a page to add a note, or to highlight, underline or strike through the selected text.", "PDF tools rearrange, turn, remove, extract, split and merge pages into new PDFs. Bookmarks aren't kept; protected PDFs can't be changed.", "PDF tools also edit a line of text, add a watermark or page numbers, and set or remove a password. New text uses the PDF's nearest standard font.", "Password-protected PDFs ask for the password here; it is never saved.", "Scripts and forms inside PDFs never run."], maxBytes: 500 * MB },

  { id: "png", kind: "PNG image", group: "Images", family: "media", extensions: ["png"], mimes: ["image/png"], signatures: ["png"], support: { view: p(3), edit: no, import: IMPORT, export: no }, limitations: [] },
  { id: "jpeg", kind: "JPEG image", group: "Images", family: "media", extensions: ["jpg", "jpeg"], mimes: ["image/jpeg"], signatures: ["jpeg"], support: { view: p(3), edit: no, import: IMPORT, export: no }, limitations: [] },
  { id: "gif", kind: "GIF image", group: "Images", family: "media", extensions: ["gif"], mimes: ["image/gif"], signatures: ["gif"], support: { view: p(3), edit: no, import: IMPORT, export: no }, limitations: [] },
  { id: "webp", kind: "WebP image", group: "Images", family: "media", extensions: ["webp"], mimes: ["image/webp"], signatures: ["webp"], support: { view: p(3), edit: no, import: IMPORT, export: no }, limitations: [] },
  { id: "svg", kind: "SVG image", group: "SVG", family: "media", extensions: ["svg"], mimes: ["image/svg+xml"], signatures: ["text"], support: { view: p(3), edit: no, import: IMPORT, export: no }, limitations: ["Shown as an image, so scripts and external resources never load. Source view available."], maxBytes: 20 * MB },

  { id: "heic", kind: "iPhone photo", group: "iPhone photos (HEIC)", family: "media", extensions: ["heic", "heif"], mimes: ["image/heic", "image/heif"], signatures: ["heic"], support: { view: p(8), edit: no, import: IMPORT, export: no }, limitations: ["New, and tested only on sample files so far. If one looks wrong, please report it.", "Decoded on this device. Large photos take a few seconds.", "Converts to JPEG, PNG, WebP or PDF. Live Photo video, depth and HDR data aren't used."], maxBytes: 100 * MB },

  { id: "txt", kind: "Plain text", group: "Plain text & logs", family: "code", extensions: ["txt", "text"], mimes: ["text/plain"], signatures: ["text"], support: textSupport, limitations: [TEXT_EDIT, TEXT_LIMIT] },
  { id: "log", kind: "Log file", group: "Plain text & logs", family: "code", extensions: ["log"], mimes: ["text/plain"], signatures: ["text"], support: textSupport, limitations: [TEXT_EDIT, TEXT_LIMIT] },
  { id: "md", kind: "Markdown", group: "Markdown", family: "doc", extensions: ["md", "markdown"], mimes: ["text/markdown"], signatures: ["text"], support: textSupport, limitations: ["Raw HTML isn't rendered and remote images aren't loaded.", "Edited as Markdown text.", TEXT_LIMIT] },
  { id: "plan", kind: "Organizer", group: "Organizer", family: "doc", extensions: ["crateplan"], mimes: ["application/vnd.crate.plan+json"], signatures: ["text"], support: { view: p(4), edit: p(4), import: IMPORT, export: no }, limitations: ["A page with a banner, icon and title, boxes of tick lists, a calendar with marked days, and notes. Saved as readable JSON.", "Marked days and dated items export as an .ics calendar that Google Calendar, Apple Calendar and Outlook import, and each has a link that opens Google Calendar with the event filled in. Events from a Google Calendar .ics can be imported as marks.", TEXT_LIMIT] },
  { id: "canvas", kind: "Board", group: "Board", family: "other", extensions: ["canvas"], mimes: ["application/json"], signatures: ["text"], support: { view: p(3), edit: p(4), import: IMPORT, export: no }, limitations: ["Saved in the open JSON Canvas format, so it also opens in Obsidian. Cards for files point at files in your Crate library; removing a card never deletes the file.", TEXT_LIMIT] },
  { id: "json", kind: "JSON", group: "JSON, YAML, XML, SQL", family: "code", extensions: ["json"], mimes: ["application/json"], signatures: ["text"], support: textSupport, limitations: [TEXT_EDIT, TEXT_LIMIT] },
  { id: "yaml", kind: "YAML", group: "JSON, YAML, XML, SQL", family: "code", extensions: ["yaml", "yml"], mimes: ["application/yaml", "text/yaml"], signatures: ["text"], support: textSupport, limitations: ["Aliases are expanded at most 100 times.", TEXT_EDIT, TEXT_LIMIT] },
  { id: "xml", kind: "XML", group: "JSON, YAML, XML, SQL", family: "code", extensions: ["xml"], mimes: ["application/xml", "text/xml"], signatures: ["text"], support: textSupport, limitations: ["External entities and DTDs are never fetched.", TEXT_EDIT, TEXT_LIMIT] },
  { id: "sql", kind: "SQL script", group: "JSON, YAML, XML, SQL", family: "code", extensions: ["sql"], mimes: ["application/sql"], signatures: ["text"], support: textSupport, limitations: ["Shown as text; never executed.", TEXT_EDIT, TEXT_LIMIT] },
  { id: "source", kind: "Source code", group: "Source code", family: "code", extensions: ["js", "mjs", "ts", "tsx", "jsx", "py", "rb", "go", "rs", "java", "kt", "c", "h", "cpp", "cs", "php", "swift", "sh", "css", "html", "toml", "ini"], mimes: ["text/javascript", "text/x-python", "text/css", "text/html"], signatures: ["text"], support: textSupport, limitations: ["Shown as text only; never executed or rendered.", TEXT_EDIT, TEXT_LIMIT] },

  { id: "csv", kind: "CSV", group: "CSV", family: "sheet", extensions: ["csv"], mimes: ["text/csv"], signatures: ["text"], support: tableSupport, limitations: ["Delimiter and encoding are detected.", "Edited as a table and saved with the same delimiter, as UTF-8.", "Exports to Excel (.xlsx).", TEXT_LIMIT] },
  { id: "tsv", kind: "TSV", group: "CSV", family: "sheet", extensions: ["tsv"], mimes: ["text/tab-separated-values"], signatures: ["text"], support: tableSupport, limitations: ["Delimiter and encoding are detected.", "Edited as a table and saved with the same delimiter, as UTF-8.", "Exports to Excel (.xlsx).", TEXT_LIMIT] },
  { id: "xlsx", kind: "Excel workbook", group: "Excel workbook", family: "sheet", extensions: ["xlsx", "xlsm"], mimes: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/vnd.ms-excel.sheet.macroEnabled.12"], signatures: ["zip"], support: { view: p(4), edit: p(4), import: IMPORT, export: p(4) }, limitations: [XLSX_EDIT, RECALC, "Exports the open sheet to CSV.", "Workbooks with macros (.xlsm) open and save too: the macros stay in the file for Excel, and never run here. This is new, and tested only on sample files."], maxBytes: 200 * MB },
  { id: "xls", kind: "Excel 97–2003 workbook", group: "Excel workbook", family: "sheet", extensions: ["xls"], mimes: ["application/vnd.ms-excel"], signatures: ["ole2"], support: { view: p(4), edit: p(4), import: IMPORT, export: p(4) }, limitations: [WORKBOOK, RECALC, "The edited copy is an .xlsx file.", "Crate can't check .xls files for charts or macros."], maxBytes: 200 * MB },
  { id: "ods", kind: "OpenDocument spreadsheet", group: "OpenDocument spreadsheet", family: "sheet", extensions: ["ods"], mimes: ["application/vnd.oasis.opendocument.spreadsheet"], signatures: ["zip"], support: { view: p(4), edit: p(4), import: IMPORT, export: p(4) }, limitations: [WORKBOOK, RECALC, "Crate can't check .ods files for charts or macros."], maxBytes: 200 * MB },
  { id: "docx", kind: "Word document", group: "Word document", family: "doc", extensions: ["docx"], mimes: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"], signatures: ["zip"], support: { view: p(4), edit: p(8), import: IMPORT, export: p(4) }, limitations: ["Previewed by converting to simple HTML (Mammoth).", "Edit in place: saving rewrites only the paragraphs and tables you changed. Everything else (styles, page setup, headers and footers, footnotes, Word comments, tracked changes, pictures, text boxes, charts and fields) stays exactly as Word wrote it. Edit headers, footers and footnotes, resize and move pictures, accept or reject tracked changes one by one or all at once, and make letters from a spreadsheet (mail merge). Fields, text boxes and charts show as locked pieces.", "Or convert to an editable Crate document, listing what isn't kept.", "Saved and exported Word files keep headings, fonts, sizes, colours, highlights, alignment, lists, links, tables, PNG/JPEG/GIF images and notes (as Word comments)."], maxBytes: 200 * MB },
  { id: "doc", kind: "Word 97–2003 document", group: "Old Word & PowerPoint files", family: "doc", extensions: ["doc"], mimes: ["application/msword"], signatures: ["ole2"], support: { view: p(8), edit: no, import: IMPORT, export: no }, limitations: ["New, and tested only on sample files so far. If one looks wrong, please report it.", "A simplified view: text, headings, lists, tables, links, inline pictures and text styles. Headers, footers, footnotes, comments and drawn shapes aren't shown.", "To edit, Crate makes a Word (.docx) copy or a Crate document; the original isn't changed.", "Password-protected files and files from before Word 97 can't be opened."], maxBytes: 100 * MB },
  { id: "cratedoc", kind: "Crate document", group: "Crate document", family: "doc", extensions: ["cratedoc"], mimes: ["application/vnd.crate.doc+json"], signatures: ["text"], support: { view: p(4), edit: p(4), import: IMPORT, export: p(4) }, limitations: ["Headings, paragraphs, bold, italic, underline, strikethrough, code, fonts, sizes, colours, highlights, alignment, lists, links, quotes, tables, images and notes.", "Find and replace; word count.", "Exports to Word (.docx), Markdown and plain text. Markdown can't hold fonts, colours, alignment or notes, and Crate says so when exporting."], maxBytes: 100 * MB },
  { id: "pptx", kind: "PowerPoint deck", group: "PowerPoint", family: "slide", extensions: ["pptx"], mimes: ["application/vnd.openxmlformats-officedocument.presentationml.presentation"], signatures: ["zip"], support: { view: p(5), edit: p(8), import: IMPORT, export: no }, limitations: ["Approximate slide preview: text, shapes, tables, pictures and common charts. Fonts, animations, SmartArt and embedded audio or video can differ or be missing.", "Exact text outline with speaker notes and SmartArt text; save it as Markdown.", "Present full screen.", "Edit on the slide: move, resize, turn and format text, pictures, shapes and tables; add slides, speaker notes and themes. Saves by itself, and only changed slides are rewritten. Charts, animations and transitions can be added and changed; SmartArt is kept but not edited. Formatting applies to the whole box or to the words you select.", "Decks over 80 MB open as an outline first."], maxBytes: 200 * MB },
  { id: "ppt", kind: "PowerPoint 97–2003 deck", group: "Old Word & PowerPoint files", family: "slide", extensions: ["ppt"], mimes: ["application/vnd.ms-powerpoint"], signatures: ["ole2"], support: { view: p(8), edit: no, import: IMPORT, export: no }, limitations: ["New, and tested only on sample files so far. If a deck looks wrong, please report it.", "Approximate slide preview: text, pictures, common shapes, colours and backgrounds. Animations, charts, tables' lines and old drawing formats can differ or be missing.", "To edit, Crate makes a PowerPoint (.pptx) copy; the original isn't changed.", "Password-protected files can't be opened."], maxBytes: 200 * MB },
  { id: "epub", kind: "EPUB book", group: "EPUB books", family: "doc", extensions: ["epub"], mimes: ["application/epub+zip"], signatures: ["epub"], support: { view: p(8), edit: no, import: IMPORT, export: no }, limitations: ["New, and tested only on sample files so far. If one looks wrong, please report it.", "Read as one long page with a list of chapters, in Crate's own type. The book's own fonts and layout aren't used, and scripts never run.", "Books with copy protection (DRM) can't be opened."], maxBytes: 200 * MB },
  { id: "cratelock", kind: "Locked folder", group: "Locked folder", family: "archive", extensions: ["cratelock"], mimes: ["application/vnd.crate.lock"], signatures: ["cratelock"], support: { view: p(8), edit: p(8), import: IMPORT, export: no }, limitations: ["Files encrypted on this device with a password (AES-256-GCM). Names and contents can't be seen, searched or synced readable without it.", "The password can't be reset or recovered, by anyone.", "Up to 200 MB for each file inside."], maxBytes: 1024 * MB },
  { id: "odt", kind: "OpenDocument text", group: "OpenDocument text & slides", family: "doc", extensions: ["odt"], mimes: ["application/vnd.oasis.opendocument.text"], signatures: ["zip"], support: { view: p(8), edit: no, import: IMPORT, export: no }, limitations: ["A simplified view: headings, text styles, lists, links, tables, pictures and footnotes. Drawn shapes, charts and comments aren't shown.", "To edit, Crate makes a Word copy or a Crate document; the original isn't changed."] },
  { id: "odp", kind: "OpenDocument presentation", group: "OpenDocument text & slides", family: "slide", extensions: ["odp"], mimes: ["application/vnd.oasis.opendocument.presentation"], signatures: ["zip"], support: { view: p(8), edit: no, import: IMPORT, export: no }, limitations: ["Approximate slide preview: text, pictures, tables and common shapes. Gradients show as one colour; animations and free-drawn shapes aren't shown.", "To edit, Crate makes a PowerPoint copy; the original isn't changed."] },
  { id: "sqlite", kind: "SQLite database", group: "SQLite databases", family: "sheet", extensions: ["sqlite", "sqlite3", "db", "db3"], mimes: ["application/vnd.sqlite3"], signatures: ["sqlite"], support: { view: p(8), edit: no, import: IMPORT, export: p(8) }, limitations: ["New, and tested only on sample files so far. If one looks wrong, please report it.", "Read-only: tables can be sorted, searched, asked about and saved as Excel. The database itself is never changed.", "Password-protected databases (SQLCipher) can't be opened.", "Newest changes an app keeps in a separate -wal file aren't in it."], maxBytes: 200 * MB },
  { id: "zip", kind: "ZIP archive", group: "ZIP archive", family: "archive", extensions: ["zip"], mimes: ["application/zip"], signatures: ["zip"], support: { view: p(5), edit: no, import: IMPORT, export: no }, limitations: ["Lists contents without unpacking the whole archive.", "Adds single files or extracts all (up to 500 files and 500 MB) into a new folder.", "Never extracts unsafe paths, links, password-protected entries or likely zip bombs; each is marked.", "Archives inside are added as files, not opened.", "Single files over 200 MB aren't extracted."] },

  { id: "mp3", kind: "MP3 audio", group: "Audio & video", family: "media", extensions: ["mp3"], mimes: ["audio/mpeg"], signatures: ["mp3"], support: { view: p(5), edit: no, import: IMPORT, export: no }, limitations: ["Played by your browser, so only codecs it supports.", "No editing, trimming or conversion."] },
  { id: "wav", kind: "WAV audio", group: "Audio & video", family: "media", extensions: ["wav"], mimes: ["audio/wav"], signatures: ["wav"], support: { view: p(5), edit: no, import: IMPORT, export: no }, limitations: ["Played by your browser, so only codecs it supports.", "No editing, trimming or conversion."] },
  { id: "ogg", kind: "Ogg audio", group: "Audio & video", family: "media", extensions: ["ogg", "oga"], mimes: ["audio/ogg"], signatures: ["ogg"], support: { view: p(5), edit: no, import: IMPORT, export: no }, limitations: ["Played by your browser, so only codecs it supports.", "No editing, trimming or conversion."] },
  // Two signatures each, so a file without an extension is still taken for the video kind, which plays both.
  { id: "m4a", kind: "M4A audio", group: "Audio & video", family: "media", extensions: ["m4a"], mimes: ["audio/mp4"], signatures: ["mp4", "mp3"], support: { view: p(8), edit: no, import: IMPORT, export: no }, limitations: ["Played by your browser, so only codecs it supports.", "No editing, trimming or conversion."] },
  { id: "weba", kind: "WebM audio", group: "Audio & video", family: "media", extensions: ["weba"], mimes: ["audio/webm"], signatures: ["webm", "ogg"], support: { view: p(8), edit: no, import: IMPORT, export: no }, limitations: ["Played by your browser, so only codecs it supports.", "No editing, trimming or conversion."] },
  { id: "mp4", kind: "MP4 video", group: "Audio & video", family: "media", extensions: ["mp4", "m4v"], mimes: ["video/mp4"], signatures: ["mp4"], support: { view: p(5), edit: no, import: IMPORT, export: no }, limitations: ["Played by your browser, so only codecs it supports.", "No editing, trimming or conversion."] },
  { id: "webm", kind: "WebM video", group: "Audio & video", family: "media", extensions: ["webm"], mimes: ["video/webm"], signatures: ["webm"], support: { view: p(5), edit: no, import: IMPORT, export: no }, limitations: ["Played by your browser, so only codecs it supports.", "No editing, trimming or conversion."] },
];

export const DEFAULT_MAX_BYTES = 1024 * MB;

export const formats: readonly FormatDescriptor[] = defs.map((d) => ({ maxBytes: DEFAULT_MAX_BYTES, ...d, processing: "local" }));

/** Fallback for files Crate does not recognise. They are still stored and downloadable. */
export const unknownFormat: FormatDescriptor = {
  id: "other",
  kind: "File",
  group: "Other files",
  family: "other",
  extensions: [],
  mimes: [],
  signatures: [],
  support: { view: no, edit: no, import: IMPORT, export: no },
  limitations: ["Crate does not recognise this format. It is stored as-is and can be downloaded."],
  maxBytes: DEFAULT_MAX_BYTES,
  processing: "local",
};

const byId = new Map<string, FormatDescriptor>([...formats, unknownFormat].map((f) => [f.id, f]));
const byExt = new Map<string, FormatDescriptor>();
for (const f of formats) for (const e of f.extensions) byExt.set(e, f);

export function getFormat(id: string): FormatDescriptor {
  return byId.get(id) ?? unknownFormat;
}

export function formatForExtension(ext: string): FormatDescriptor | undefined {
  return byExt.get(ext.toLowerCase());
}

export const capabilityLabels: Record<Capability, string> = { view: "View", edit: "Edit", import: "Import", export: "Export" };

/** The milestone this build represents. Update when a phase ships. */
export const CURRENT_PHASE = 8;

export function isAvailable(s: SupportStatus, currentPhase = CURRENT_PHASE): boolean {
  return s !== "unsupported" && s.phase <= currentPhase;
}

export function statusLabel(s: SupportStatus, currentPhase = CURRENT_PHASE): string {
  if (s === "unsupported") return "Unsupported";
  return s.phase <= currentPhase ? "Available" : "Coming later";
}

export interface FormatGroup {
  name: string;
  family: FileFamily;
  extensions: string[];
  support: Readonly<Record<Capability, SupportStatus>>;
  note: string;
}

/** Formats grouped for the public format plan. */
export function formatGroups(): FormatGroup[] {
  const groups = new Map<string, FormatGroup>();
  for (const f of [...formats, unknownFormat]) {
    const g = groups.get(f.group);
    if (g) g.extensions.push(...f.extensions);
    else groups.set(f.group, { name: f.group, family: f.family, extensions: [...f.extensions], support: f.support, note: f.limitations[0] ?? "" });
  }
  return [...groups.values()];
}

/** Library filter families with their labels, in display order. */
export const familyLabels: ReadonlyArray<readonly [FileFamily, string]> = [
  ["sheet", "Spreadsheets"],
  ["doc", "Documents"],
  ["slide", "Presentations"],
  ["pdf", "PDFs"],
  ["code", "Code & data"],
  ["media", "Media"],
  ["archive", "Archives"],
  ["other", "Other"],
];
