/**
 * What search engines read about the website: its address, and one page for each thing people search
 * for ("open Excel online", "PDF editor online"...). Every claim here must be true of Crate today.
 */
export const SITE_URL = "https://cratefiles.vercel.app";
export const SITE_NAME = "Crate";
export const SITE_TITLE = "Crate: open Excel, Word, PDF and PowerPoint files, free in your browser";
export const SITE_DESCRIPTION =
  "Open, edit, convert and organise Excel, Word, PDF, PowerPoint, CSV, Markdown and text files in your browser. Free, no install, and your files stay on your device.";

export interface Tool {
  slug: string;
  /** The search people type, used as the page's title. */
  title: string;
  /** Short name for links. */
  name: string;
  tag: string;
  description: string;
  lead: string;
  /** File-core format ids this page is about; their notes are shown under "Good to know". */
  formats: string[];
  can: string[];
  steps: string[];
  faq: { q: string; a: string }[];
}

const PRIVATE = "No. Files open in your browser and are stored on your device. Nothing is uploaded to a server unless you choose to share or edit live, and live editing is end-to-end encrypted.";
const FREE = "Yes, Crate is free. Try it with two files as a guest; a free account (sign in with Google) opens everything else, PDF tools, converting and share links included. Nothing you save gets a watermark.";

export const TOOLS: Tool[] = [
  {
    slug: "open-excel-online",
    title: "Open and edit Excel files online, free",
    name: "Excel viewer and editor",
    tag: "Excel · XLSX · XLS · ODS",
    description: "Open, view and edit Excel spreadsheets (.xlsx, .xls, .ods) online for free. Formulas, formatting, charts, filters and pivots, right in your browser. No upload, no install.",
    lead: "Drop in an .xlsx, .xls or .ods file and it opens as a real spreadsheet: formulas, formatting, filters, charts and more. Save it back as Excel.",
    formats: ["xlsx", "xls", "ods"],
    can: ["Edit cells with formulas, number formats, fonts, colours and borders", "Sort, filter, freeze panes and find and replace", "Drop-down lists, checkboxes and conditional formatting", "Eleven chart types, pivot summaries and a dashboard view", "Over 200 functions, from XLOOKUP to IRR", "Save back to the same .xlsx with its pivot tables and charts kept, or export to CSV or PDF"],
    steps: ["Open Crate in your browser", "Drag your Excel file in, or click Add files", "Edit, then download it as .xlsx"],
    faq: [
      { q: "Do I need Microsoft Excel?", a: "No. Crate reads and writes .xlsx itself, in your browser." },
      { q: "Is my spreadsheet uploaded?", a: PRIVATE },
      { q: "Is it free?", a: FREE },
    ],
  },
  {
    slug: "open-word-online",
    title: "Open and edit Word documents online, free",
    name: "Word document viewer and editor",
    tag: "Word · DOCX",
    description: "Open, read and edit Word documents (.docx) online for free. Headings, lists, tables, images and comments, in your browser with nothing to install.",
    lead: "Open a .docx straight in the browser, read it as it looks, and edit it in place or as a Crate document. Save it back as Word.",
    formats: ["docx"],
    can: ["Read Word files with headings, lists, tables and pictures", "Edit text, fonts, colours, alignment and lists", "Headers, footers, page numbers and footnotes", "Accept or reject tracked changes one by one", "Mail merge from a spreadsheet, to Word or PDF", "Export to Word, PDF, Markdown or plain text"],
    steps: ["Open Crate in your browser", "Drag your .docx in", "Read or edit it, then download"],
    faq: [
      { q: "Do I need Microsoft Word?", a: "No. Crate opens .docx files itself, in your browser." },
      { q: "Is my document uploaded?", a: PRIVATE },
      { q: "Is it free?", a: FREE },
    ],
  },
  {
    slug: "pdf-editor-online",
    title: "Free online PDF viewer and editor",
    name: "PDF viewer and editor",
    tag: "PDF",
    description: "View, annotate, sign, merge and split PDF files online for free. Highlight, draw, add notes and signatures in your browser; your PDF never leaves your device.",
    lead: "Open any PDF, mark it up with a pen, highlighter, shapes, text and notes, sign it, and rearrange, split or merge pages.",
    formats: ["pdf"],
    can: ["Highlight, underline, draw and add text or notes", "Add a signature", "Rearrange, rotate, remove, extract and split pages", "Merge several PDFs into one", "Edit a line of text, add a watermark or page numbers, set or remove a password", "Select and copy text, password-protected PDFs included"],
    steps: ["Open Crate in your browser", "Drag your PDF in", "Mark it up or use PDF tools, then save"],
    faq: [
      { q: "Is my PDF uploaded?", a: PRIVATE },
      { q: "Can I sign a PDF?", a: "Yes, as an image of your signature placed on the page. It isn't a certificate-based digital signature." },
      { q: "Is it free?", a: FREE },
    ],
  },
  {
    slug: "open-powerpoint-online",
    title: "Open PowerPoint files online, free",
    name: "PowerPoint viewer",
    tag: "PowerPoint · PPTX",
    description: "Open and present PowerPoint presentations (.pptx) online for free. See every slide, edit right on the slide, add pictures and new slides, and present full screen in your browser.",
    lead: "Open a .pptx deck in the browser, flip through the slides, present full screen, and edit right on the slide: move things, change text, add pictures and new slides.",
    formats: ["pptx"],
    can: ["See every slide, with an outline and speaker notes", "Present full screen", "Move, resize and format text, pictures, shapes and tables", "Add, reorder, duplicate and delete slides", "Charts, animations and transitions", "Change the theme and speaker notes", "Turn the deck into a PDF", "Save the outline as Markdown"],
    steps: ["Open Crate in your browser", "Drag your .pptx in", "Present it, or edit and download"],
    faq: [
      { q: "Do I need PowerPoint?", a: "No. Crate opens .pptx files itself, in your browser." },
      { q: "Will it look exactly like PowerPoint?", a: "Close, not exact: text, shapes, tables, pictures and common charts are drawn; some fonts, animations and SmartArt can differ." },
      { q: "Is it free?", a: FREE },
    ],
  },
  {
    slug: "csv-viewer-online",
    title: "Free online CSV viewer and editor",
    name: "CSV viewer and editor",
    tag: "CSV · TSV",
    description: "Open, view and edit CSV and TSV files online as a spreadsheet. Sort, filter and convert to Excel for free, right in your browser.",
    lead: "CSV files open as a clean table: the delimiter and encoding are detected for you. Edit it like a spreadsheet and save it as CSV or Excel.",
    formats: ["csv", "tsv"],
    can: ["Detects commas, semicolons, tabs and encodings", "Sort, filter and edit like a spreadsheet", "Save as CSV, or export to Excel (.xlsx)"],
    steps: ["Open Crate in your browser", "Drag your CSV in", "Edit it, then download as CSV or Excel"],
    faq: [
      { q: "Is my data uploaded?", a: PRIVATE },
      { q: "Is it free?", a: FREE },
    ],
  },
  {
    slug: "markdown-editor-online",
    title: "Free online Markdown editor with live preview",
    name: "Markdown editor",
    tag: "Markdown · MD",
    description: "Write and preview Markdown online for free: a side-by-side live preview, outline, checklists and [[links]] between notes, in your browser.",
    lead: "Write Markdown with a live preview beside it, jump around with the outline, and connect notes to each other.",
    formats: ["md"],
    can: ["Write, Split and Preview views", "Toolbar for headings, lists, tables and checklists", "Outline, word count and reading time", "Link notes with [[File name]] and see them on the Graph"],
    steps: ["Open Crate in your browser", "Click New, then Markdown note", "Write; it saves as you go"],
    faq: [
      { q: "Where are my notes saved?", a: "On your device, in your browser's storage. Download them as .md files any time." },
      { q: "Is it free?", a: FREE },
    ],
  },
  {
    slug: "json-viewer-online",
    title: "Free online JSON viewer and formatter",
    name: "JSON viewer and formatter",
    tag: "JSON",
    description: "View, validate, format and minify JSON online for free. Tree view, error lines and key sorting, all in your browser.",
    lead: "Open a JSON file to see it as a tree, find errors by line, and format, minify or sort its keys in one click.",
    formats: ["json"],
    can: ["Tree and text views", "Shows the line of any syntax error", "Format, minify and sort keys"],
    steps: ["Open Crate in your browser", "Drag your .json in", "Read, fix or format it"],
    faq: [
      { q: "Is my JSON uploaded?", a: PRIVATE },
      { q: "Is it free?", a: FREE },
    ],
  },
  {
    slug: "online-notepad",
    title: "Free online notepad with checklists",
    name: "Online notepad",
    tag: "Text · TXT",
    description: "A free online notepad: write plain text notes with clickable checkboxes, a banner and title, find and replace, text tools and word count. Saved on your device.",
    lead: "Plain text, made pleasant: a title and banner on top, [ ] checkboxes you can tick, and tools to sort, tidy and change case.",
    formats: ["txt"],
    can: ["Clickable [ ] checkboxes with a progress bar", "Find and replace, insert the date or a to-do list", "Sort lines, remove duplicates, change case", "Fonts, sizes and lined or grid paper"],
    steps: ["Open Crate in your browser", "Click New, then Text note", "Write; it saves as you go"],
    faq: [
      { q: "Do my notes stay private?", a: PRIVATE },
      { q: "Is it free?", a: FREE },
    ],
  },
  {
    slug: "daily-planner-online",
    title: "Free online daily planner and organizer",
    name: "Daily planner",
    tag: "Organizer",
    description: "Plan your day online for free: boxes of to-do lists with tick boxes, a month calendar to mark days, notes, and links to add events to Google Calendar.",
    lead: "An organizer page with a banner and title, colour-coded to-do lists, a calendar to mark important days, and one-click links to Google Calendar.",
    formats: ["plan"],
    can: ["Several to-do lists on one page, each with progress", "Mark days on a month calendar, with times and colours", "Add any item or day to Google Calendar", "Export an .ics calendar, or import one"],
    steps: ["Open Crate in your browser", "Click New, then Organizer", "Add lists, tick things off, mark days"],
    faq: [
      { q: "Does it sync with Google Calendar?", a: "Each item has a link that opens Google Calendar with the event filled in, and you can export or import .ics files. It doesn't sync automatically." },
      { q: "Is it free?", a: FREE },
    ],
  },
];

export const toolBySlug = (slug: string) => TOOLS.find((t) => t.slug === slug);
