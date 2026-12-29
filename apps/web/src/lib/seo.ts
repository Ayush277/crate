/**
 * What search engines read about the website: its address, and one page for each thing people search
 * for ("open Excel online", "PDF editor online"...). Every claim here must be true of Crate today.
 */
export const SITE_URL = "https://cratefiles.vercel.app";
export const SITE_NAME = "Crate";
export const SITE_TITLE = "Crate: open Excel, Word, PDF and PowerPoint files in one app, free";
export const SITE_DESCRIPTION =
  "Nobody reads all 40 pages. Crate does. Open any PDF, Word, Excel or PowerPoint file free in your browser, ask it anything, and see the exact line the answer came from.";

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
  /** Everyday jobs, listed apart from the "open this kind of file" pages. */
  everyday?: boolean;
  /** Where the page's button goes. For a tool, the tool itself. */
  href?: string;
  /** The button's words. */
  cta?: string;
  /** What to call the file this page is for ("Excel file"). Set on pages that open one right there. */
  drop?: string;
  /** Limits to say plainly, before any notes from `formats`. */
  limits?: string[];
}

const PRIVATE = "No. Files open in your browser and are stored on your device. Nothing is uploaded to a server unless you choose to share or edit live, and live editing is end-to-end encrypted.";
const FREE = "Yes, Crate is free. Read three files without an account; a free account (sign in with Google) opens everything else, editing, PDF tools, converting and share links included. Nothing you save gets a watermark.";

const LOCAL = "No. It's done in your browser, on your device. Nothing is uploaded.";
const OPEN = "Yes. This tool is free: sign in with Google once and use it as often as you like. Results have no watermark.";

export const TOOLS: Tool[] = [
  {
    slug: "open-excel-online",
    drop: "Excel file",
    title: "Open and edit Excel files online, free",
    name: "Excel viewer and editor",
    tag: "Excel · XLSX · XLS · ODS",
    description: "Open, view and edit Excel spreadsheets (.xlsx, .xls, .ods) online for free. Formulas, formatting, charts, filters and pivots, right in your browser. No upload, no install.",
    lead: "Drop in an .xlsx, .xls or .ods file and it opens as a real spreadsheet: formulas, formatting, filters, charts and more. Save it back as Excel.",
    formats: ["xlsx", "xls", "ods"],
    can: ["Edit cells with formulas, number formats, fonts, colours and borders", "Sort, filter, freeze panes and find and replace", "Drop-down lists, checkboxes and conditional formatting", "Eleven chart types, pivot summaries and a dashboard view", "Over 200 functions, from XLOOKUP to IRR", "Save back to the same .xlsx with its pivot tables and charts kept, or export to CSV or PDF"],
    steps: ["Choose your Excel file at the top of this page, or drop it in", "It opens in Crate, in its own tab", "Edit, then download it as .xlsx"],
    faq: [
      { q: "Do I need Microsoft Excel?", a: "No. Crate reads and writes .xlsx itself, in your browser." },
      { q: "Is my spreadsheet uploaded?", a: PRIVATE },
      { q: "Is it free?", a: FREE },
    ],
  },
  {
    slug: "open-word-online",
    drop: "Word file",
    title: "Open and edit Word documents online, free",
    name: "Word document viewer and editor",
    tag: "Word · DOCX",
    description: "Open, read and edit Word documents (.docx) online for free. Headings, lists, tables, images and comments, in your browser with nothing to install.",
    lead: "Open a .docx straight in the browser, read it as it looks, and edit it in place or as a Crate document. Save it back as Word.",
    formats: ["docx"],
    can: ["Read Word files with headings, lists, tables and pictures", "Edit text, fonts, colours, alignment and lists", "Headers, footers, page numbers and footnotes", "Accept or reject tracked changes one by one", "Mail merge from a spreadsheet, to Word or PDF", "Export to Word, PDF, Markdown or plain text"],
    steps: ["Choose your Word file at the top of this page, or drop it in", "It opens in Crate, in its own tab", "Read or edit it, then download"],
    faq: [
      { q: "Do I need Microsoft Word?", a: "No. Crate opens .docx files itself, in your browser." },
      { q: "Is my document uploaded?", a: PRIVATE },
      { q: "Is it free?", a: FREE },
    ],
  },
  {
    slug: "pdf-editor-online",
    drop: "PDF",
    title: "Free online PDF viewer and editor",
    name: "PDF viewer and editor",
    tag: "PDF",
    description: "View, annotate, sign, merge and split PDF files online for free. Highlight, draw, add notes and signatures in your browser; your PDF never leaves your device.",
    lead: "Open any PDF, mark it up with a pen, highlighter, shapes, text and notes, sign it, and rearrange, split or merge pages.",
    formats: ["pdf"],
    can: ["Highlight, underline, draw and add text or notes", "Add a signature", "Rearrange, rotate, remove, extract and split pages", "Merge several PDFs into one", "Edit a line of text, add a watermark or page numbers, set or remove a password", "Select and copy text, password-protected PDFs included"],
    steps: ["Choose your PDF at the top of this page, or drop it in", "It opens in Crate, in its own tab", "Mark it up or use PDF tools, then save"],
    faq: [
      { q: "Is my PDF uploaded?", a: PRIVATE },
      { q: "Can I sign a PDF?", a: "Yes, as an image of your signature placed on the page. It isn't a certificate-based digital signature." },
      { q: "Is it free?", a: FREE },
    ],
  },
  {
    slug: "open-powerpoint-online",
    drop: "PowerPoint file",
    title: "Open PowerPoint files online, free",
    name: "PowerPoint viewer",
    tag: "PowerPoint · PPTX",
    description: "Open and present PowerPoint presentations (.pptx) online for free. See every slide, edit right on the slide, add pictures and new slides, and present full screen in your browser.",
    lead: "Open a .pptx deck in the browser, flip through the slides, present full screen, and edit right on the slide: move things, change text, add pictures and new slides.",
    formats: ["pptx"],
    can: ["See every slide, with an outline and speaker notes", "Present full screen", "Move, resize and format text, pictures, shapes and tables", "Add, reorder, duplicate and delete slides", "Charts, animations and transitions", "Change the theme and speaker notes", "Turn the deck into a PDF", "Save the outline as Markdown"],
    steps: ["Choose your PowerPoint file at the top of this page, or drop it in", "It opens in Crate, in its own tab", "Present it, or edit and download"],
    faq: [
      { q: "Do I need PowerPoint?", a: "No. Crate opens .pptx files itself, in your browser." },
      { q: "Will it look exactly like PowerPoint?", a: "Close, not exact: text, shapes, tables, pictures and common charts are drawn; some fonts, animations and SmartArt can differ." },
      { q: "Is it free?", a: FREE },
    ],
  },
  {
    slug: "csv-viewer-online",
    drop: "CSV file",
    title: "Free online CSV viewer and editor",
    name: "CSV viewer and editor",
    tag: "CSV · TSV",
    description: "Open, view and edit CSV and TSV files online as a spreadsheet. Sort, filter and convert to Excel for free, right in your browser.",
    lead: "CSV files open as a clean table: the delimiter and encoding are detected for you. Edit it like a spreadsheet and save it as CSV or Excel.",
    formats: ["csv", "tsv"],
    can: ["Detects commas, semicolons, tabs and encodings", "Sort, filter and edit like a spreadsheet", "Save as CSV, or export to Excel (.xlsx)"],
    steps: ["Choose your CSV file at the top of this page, or drop it in", "It opens in Crate, in its own tab", "Edit it, then download as CSV or Excel"],
    faq: [
      { q: "Is my data uploaded?", a: PRIVATE },
      { q: "Is it free?", a: FREE },
    ],
  },
  {
    slug: "markdown-editor-online",
    href: "/app/?new=markdown",
    cta: "Start writing",
    title: "Free online Markdown editor with live preview",
    name: "Markdown editor",
    tag: "Markdown · MD",
    description: "Write and preview Markdown online for free: a side-by-side live preview, outline, checklists and [[links]] between notes, in your browser.",
    lead: "Write Markdown with a live preview beside it, jump around with the outline, and connect notes to each other.",
    formats: ["md"],
    can: ["Write, Split and Preview views", "Toolbar for headings, lists, tables and checklists", "Outline, word count and reading time", "Link notes with [[File name]] and see them on the Graph"],
    steps: ["Click Start writing and name your note", "Type on the left; the preview follows on the right", "Write; it saves as you go"],
    faq: [
      { q: "Where are my notes saved?", a: "On your device, in your browser's storage. Download them as .md files any time." },
      { q: "Is it free?", a: FREE },
    ],
  },
  {
    slug: "json-viewer-online",
    drop: "JSON file",
    title: "Free online JSON viewer and formatter",
    name: "JSON viewer and formatter",
    tag: "JSON",
    description: "View, validate, format and minify JSON online for free. Tree view, error lines and key sorting, all in your browser.",
    lead: "Open a JSON file to see it as a tree, find errors by line, and format, minify or sort its keys in one click.",
    formats: ["json"],
    can: ["Tree and text views", "Shows the line of any syntax error", "Format, minify and sort keys"],
    steps: ["Choose your JSON file at the top of this page, or drop it in", "It opens in Crate, in its own tab", "Read, fix or format it"],
    faq: [
      { q: "Is my JSON uploaded?", a: PRIVATE },
      { q: "Is it free?", a: FREE },
    ],
  },
  {
    slug: "online-notepad",
    href: "/app/?new=text",
    cta: "Start a note",
    title: "Free online notepad with checklists",
    name: "Online notepad",
    tag: "Text · TXT",
    description: "A free online notepad: write plain text notes with clickable checkboxes, a banner and title, find and replace, text tools and word count. Saved on your device.",
    lead: "Plain text, made pleasant: a title and banner on top, [ ] checkboxes you can tick, and tools to sort, tidy and change case.",
    formats: ["txt"],
    can: ["Clickable [ ] checkboxes with a progress bar", "Find and replace, insert the date or a to-do list", "Sort lines, remove duplicates, change case", "Fonts, sizes and lined or grid paper"],
    steps: ["Click Start a note and name it", "Add checkboxes, a banner or a date", "Write; it saves as you go"],
    faq: [
      { q: "Do my notes stay private?", a: PRIVATE },
      { q: "Is it free?", a: FREE },
    ],
  },
  {
    slug: "daily-planner-online",
    href: "/app/?new=organizer",
    cta: "Start a plan",
    title: "Free online daily planner and organizer",
    name: "Daily planner",
    tag: "Organizer",
    description: "Plan your day online for free: boxes of to-do lists with tick boxes, a month calendar to mark days, notes, and links to add events to Google Calendar.",
    lead: "An organizer page with a banner and title, colour-coded to-do lists, a calendar to mark important days, and one-click links to Google Calendar.",
    formats: ["plan"],
    can: ["Several to-do lists on one page, each with progress", "Mark days on a month calendar, with times and colours", "Add any item or day to Google Calendar", "Export an .ics calendar, or import one"],
    steps: ["Click Start a plan and name it", "Add lists, tick things off, mark days"],
    faq: [
      { q: "Does it sync with Google Calendar?", a: "Each item has a link that opens Google Calendar with the event filled in, and you can export or import .ics files. It doesn't sync automatically." },
      { q: "Is it free?", a: FREE },
    ],
  },
  {
    slug: "compress-photo-to-50kb",
    title: "Compress a photo to 50 KB, 20 KB or 100 KB, free",
    name: "Photo size reducer",
    tag: "Photos · KB limit",
    description: "Reduce a photo to under 20 KB, 50 KB, 100 KB or any limit you type, for exam, job and government forms. Free, and the photo isn't uploaded.",
    lead: "Online forms often refuse a photo that's too large. Pick the limit, and Crate finds the best quality that fits under it.",
    formats: [],
    can: ["Limits of 20, 50, 100, 200 and 500 KB, or type your own", "Keep the photo's shape, or set an exact width and height in pixels", "See the result, its size and its pixels before you save", "Opens JPG, PNG, WebP and iPhone HEIC photos", "Take the photo with your camera"],
    steps: ["Open the tool and choose a photo", "Pick the largest size the form allows", "Download the JPG"],
    limits: ["The result is a JPG.", "With exact pixels the edges are cut to fit; the photo is never stretched.", "If a photo can't get below the limit at the pixels you set, Crate says so."],
    faq: [
      { q: "Is my photo uploaded?", a: LOCAL },
      { q: "Will the photo look worse?", a: "A little, the smaller you go. Crate lowers the quality first and the number of pixels only when it has to, and you see the result before saving." },
      { q: "Is it free?", a: OPEN },
    ],
    everyday: true,
    href: "/app/tools/?t=photo",
    cta: "Reduce a photo",
  },
  {
    slug: "passport-size-photo-maker",
    title: "Passport size photo maker, free online",
    name: "Passport photo maker",
    tag: "35 × 45 mm · 2 × 2 in",
    description: "Make a passport size photo online for free: 35 × 45 mm, 2 × 2 inch, PAN card size or your own. Get one photo to upload and a 4 × 6 or A4 sheet to print.",
    lead: "Crop a photo to the right size with a guide for the face, then get one file for the form and a sheet of copies to print and cut.",
    formats: [],
    can: ["35 × 45 mm, 51 × 51 mm (2 × 2 in), 25 × 35 mm or any size in mm", "A face guide while you move and zoom the photo", "A print sheet on 4 × 6 in photo paper or A4, at 300 dpi", "Keep the photo under 20, 50, 100 or 200 KB"],
    steps: ["Open the tool and choose a photo", "Pick the size and line up the face", "Download the photo, or the sheet to print"],
    limits: ["Crate doesn't change the background. Take the photo against a plain, light wall.", "Rules differ between forms and countries, so check the one you're filling in. Crate doesn't check whether a photo will be accepted.", "Print the sheet at 100%, without “fit to page”."],
    faq: [
      { q: "Is my photo uploaded?", a: LOCAL },
      { q: "Can I print it at home?", a: "Yes. The sheet is made for 4 × 6 in photo paper or A4 at 300 dpi. Print it at 100% and cut along the thin lines." },
      { q: "Is it free?", a: OPEN },
    ],
    everyday: true,
    href: "/app/tools/?t=passport",
    cta: "Make a passport photo",
  },
  {
    slug: "signature-resize-20kb",
    title: "Clean up and resize a signature to 20 KB, free",
    name: "Signature resizer",
    tag: "Signature · JPG · PNG",
    description: "Photograph your signature and get it clean, cropped and under 20 KB for online forms. White or transparent background. Free, and nothing is uploaded.",
    lead: "Sign on white paper and take a photo. Crate removes the paper and shadows, crops to the ink and keeps the file under the limit.",
    formats: [],
    can: ["Removes the paper and its shadows, leaving the ink", "Black, blue or the ink's own colour", "White background (JPG) or none (PNG)", "Keep the JPG under 20, 50, 100 or 200 KB"],
    steps: ["Open the tool and choose Signature", "Pick a photo of your signature", "Adjust the slider, then download"],
    limits: ["Works best with a dark pen on plain white paper in good light.", "This is a picture of your signature, not a certificate-based digital signature."],
    faq: [
      { q: "Is my signature uploaded?", a: LOCAL },
      { q: "Can I put it on a PDF?", a: "Yes. Open the PDF in Crate and choose Sign to place it on the page." },
      { q: "Is it free?", a: OPEN },
    ],
    everyday: true,
    href: "/app/tools/?t=passport&p=signature",
    cta: "Clean up a signature",
  },
  {
    slug: "document-scanner-online",
    title: "Scan documents to PDF online, free",
    name: "Document scanner",
    tag: "Camera · PDF",
    description: "Turn photos of paper into a clean PDF online for free. Finds the page, straightens it and brightens it. Several pages in one PDF, with no watermark and no upload.",
    lead: "Photograph each page. Crate finds the corners, straightens the paper, clears the shadows and puts every page into one PDF.",
    formats: [],
    can: ["Finds the page's corners, which you can drag to correct", "Colour, grey, black and white, or as photographed, and lighter or darker", "Add many photos at once, then turn, reorder or remove pages", "Use your camera, photos on your device or files in Crate", "One PDF, with no watermark"],
    steps: ["Photograph each page, then add all the photos", "Pick colour, grey or black and white", "Save the PDF"],
    limits: ["Works best with all four corners in the photo. On strongly patterned cloth you may need to drag the corners yourself.", "In the Mac app, choose photos from your files; the live camera works in the browser."],
    faq: [
      { q: "Are my papers uploaded?", a: LOCAL },
      { q: "Can I search the text?", a: "Yes, for printed English text. Once the PDF is in your Crate library, its text is read on your device so search can find it." },
      { q: "Is it free?", a: OPEN },
    ],
    everyday: true,
    href: "/app/tools/?t=scan",
    cta: "Scan a document",
  },
  {
    slug: "gst-invoice-generator",
    title: "Free GST invoice generator, with UPI QR code",
    name: "GST invoice maker",
    tag: "Invoice · GST · PDF",
    description: "Make a GST invoice online for free and save it as a PDF. CGST, SGST and IGST worked out for you, total in words, HSN codes and a UPI QR code to pay with.",
    lead: "Fill in the items, and Crate works out CGST and SGST or IGST, writes the total in words and makes a clean PDF.",
    formats: [],
    can: ["CGST and SGST, or IGST for a customer in another state", "A different GST rate and HSN or SAC code for each item", "Discount, rounding, and the total in words", "A UPI QR code with the amount filled in", "Checks a GSTIN for typing mistakes", "Remembers your details and the next invoice number on your device"],
    steps: ["Open the tool and fill in your details", "Add the customer and the items", "Make the PDF"],
    limits: ["Crate does the sums. Check the tax rates, HSN codes and what your invoice must show yourself.", "It doesn't file returns or make e-invoices or e-way bills."],
    faq: [
      { q: "Are my invoices uploaded?", a: LOCAL },
      { q: "Can I make a bill without GST?", a: "Yes. Turn off “Charge GST” and it becomes a plain invoice." },
      { q: "Is it free?", a: OPEN },
    ],
    everyday: true,
    href: "/app/tools/?t=invoice",
    cta: "Make an invoice",
  },
  {
    slug: "qr-code-generator",
    title: "Free QR code generator and reader",
    name: "QR code maker and reader",
    tag: "QR · UPI · Wi-Fi",
    description: "Make a QR code for a link, text, Wi-Fi or UPI payment for free, as PNG or SVG. Read one with your camera or from a picture. The codes never expire.",
    lead: "Make a code for a link, some text, your Wi-Fi or a UPI payment, or find out what a code says before you open it.",
    formats: [],
    can: ["Codes for text, links, Wi-Fi and UPI payments", "Save as PNG or SVG", "Read a code with the camera or from a picture", "See the full address before opening it"],
    steps: ["Open the tool", "Type a link, or choose Wi-Fi or UPI", "Download the code"],
    limits: ["The code holds what you typed, so it can't be changed later and nobody counts the scans.", "Anyone who scans a Wi-Fi code can read the password in it."],
    faq: [
      { q: "Do the codes expire?", a: "No. The link or text is inside the code itself, so it doesn't depend on Crate." },
      { q: "Is what I type uploaded?", a: LOCAL },
      { q: "Is it free?", a: OPEN },
    ],
    everyday: true,
    href: "/app/tools/?t=qr",
    cta: "Make a QR code",
  },
  {
    slug: "heic-to-jpg",
    drop: "HEIC photo",
    title: "Open HEIC photos and convert them to JPG, free",
    name: "HEIC viewer and converter",
    tag: "HEIC · JPG · PNG",
    description: "Open iPhone HEIC photos in your browser and convert them to JPG, PNG, WebP or PDF for free. The photos are decoded on your device, not uploaded.",
    lead: "iPhone photos often don't open on other computers. Crate opens .heic files in the browser and saves them as JPG, PNG, WebP or PDF.",
    formats: ["heic"],
    can: ["View .heic and .heif photos, full screen too", "Convert to JPG, PNG, WebP or PDF", "Turn and flip a photo", "Copy the printed words out of a photo"],
    steps: ["Choose your HEIC photo at the top of this page, or drop it in", "It opens in Crate; right-click it and choose Convert", "Pick JPG"],
    faq: [
      { q: "Are my photos uploaded?", a: LOCAL },
      { q: "Is it free?", a: FREE },
    ],
    everyday: true,
  },
  {
    slug: "image-to-text",
    drop: "photo",
    title: "Copy text from a photo, free online",
    name: "Image to text",
    tag: "Photo · OCR",
    description: "Get the text out of a photo or screenshot online for free. The words are read on your device, ready to copy or save as a note. Nothing is uploaded.",
    lead: "Open a photo of a page, a sign or a screenshot, choose Copy text, and the words are ready to copy or keep as a note.",
    formats: [],
    can: ["Reads printed text in JPG, PNG, WebP and HEIC pictures", "Correct the text before you copy it", "Save it as a text file beside the photo"],
    steps: ["Choose your photo at the top of this page, or drop it in", "It opens in Crate; choose Copy text", "Check it, then copy or save"],
    limits: ["Reads printed English. Handwriting and other scripts, Hindi included, aren't read reliably.", "Blurred or slanted photos give more mistakes, so check the result."],
    faq: [
      { q: "Is my photo uploaded?", a: LOCAL },
      { q: "Is it free?", a: FREE },
    ],
    everyday: true,
  },
  {
    slug: "flashcard-maker",
    title: "Free flashcard maker from your own notes",
    name: "Flashcards and quiz",
    tag: "Study",
    description: "Turn your notes into flashcards and a quiz for free. Paste text or pick a PDF, Word or text file; cards you miss come back sooner.",
    lead: "Paste your notes or pick a file. Crate finds the questions and definitions in it, and brings back the cards you miss.",
    formats: [],
    can: ["Finds “Term: meaning” lines, Q: and A: lines, and headings with text under them", "Change, add or remove cards before saving", "Review: cards you know come back after 1, 3, 7, 16 and 35 days", "A multiple-choice quiz from four cards or more", "Decks are ordinary CSV files you can open anywhere"],
    steps: ["Open the tool and paste notes or choose a file", "Check the cards and save", "Review them, or take the quiz"],
    limits: ["Crate doesn't make up questions. The cards are your own words, so notes need terms, questions or headings in them."],
    faq: [
      { q: "Does it use AI?", a: "No. It looks for patterns in your text, on your device." },
      { q: "Are my notes uploaded?", a: LOCAL },
      { q: "Is it free?", a: OPEN },
    ],
    everyday: true,
    href: "/app/tools/?t=cards",
    cta: "Make flashcards",
  },
  {
    slug: "expense-tracker-online",
    title: "Free expense tracker online with charts",
    name: "Expense tracker",
    tag: "Money · CSV",
    description: "Track daily expenses online for free: say or type “lunch 180” and it is sorted and added up. Monthly totals, charts and a limit, saved on your own device.",
    lead: "Say or type what you spent. Crate sorts it, adds up the month and shows where the money went.",
    formats: [],
    can: ["Say or type it in your own words, like “burger 390 at McDonald's”", "Read a photo of a bill, or bring in a bank statement", "Totals for the day, week and month, and a limit you set", "Charts by category and for the last six months", "Rupees, dollars, euros and more", "Everything is in Expenses.csv, which opens in Excel too"],
    steps: ["Open Money", "Say or type what you spent", "See the month's charts"],
    limits: ["It doesn't connect to a bank or read your messages. You add each expense, paste a payment message, or bring in a statement.", "The entries are on this device. Download the file or make a backup to keep a copy elsewhere."],
    faq: [
      { q: "Who can see my expenses?", a: "Nobody else. They're in a file in your browser's storage on this device, and aren't uploaded." },
      { q: "Is it free?", a: OPEN },
    ],
    everyday: true,
    href: "/app/money/",
    cta: "Add an expense",
  },
  {
    slug: "voice-recorder-online",
    title: "Free online voice recorder",
    name: "Voice recorder",
    tag: "Microphone · Audio",
    description: "Record your voice online for free, with pause and resume, and save it as an audio file. The recording stays on your device.",
    lead: "Press Record, pause when you need to, and keep the result as an ordinary audio file.",
    formats: [],
    can: ["Record, pause and go on", "Listen before you save", "Save in your library or download it"],
    steps: ["Open the tool and press Record", "Allow the microphone", "Stop, name it and save"],
    limits: ["Saves .m4a or WebM audio, whichever your browser can record.", "Works in the browser; the Mac app doesn't record yet."],
    faq: [
      { q: "Is my recording uploaded?", a: LOCAL },
      { q: "Is it free?", a: OPEN },
    ],
    everyday: true,
    href: "/app/tools/?t=voice",
    cta: "Record a voice note",
  },
  {
    slug: "epub-reader-online",
    drop: "EPUB book",
    title: "Free online EPUB reader",
    name: "EPUB reader",
    tag: "Books · EPUB",
    description: "Read EPUB books in your browser for free: full screen, warm, grey or night pages, larger text, read aloud, and it opens where you stopped. Nothing is uploaded.",
    lead: "Open an .epub and read it full screen, with the page colour, font and text size you like. Crate remembers where you stopped.",
    formats: ["epub"],
    can: ["Full-screen Read mode with page colours and text sizes", "Jump to a chapter", "Read aloud with your device's own voices", "Scrolls by itself at the speed you choose", "Opens again where you stopped"],
    steps: ["Choose your EPUB book at the top of this page, or drop it in", "It opens in Crate; choose Read", "Set the colour and text size"],
    faq: [
      { q: "Is my book uploaded?", a: LOCAL },
      { q: "Can it open Kindle books?", a: "No. Kindle files and books with copy protection (DRM) can't be opened. Plain .epub files can." },
      { q: "Is it free?", a: FREE },
    ],
    everyday: true,
  },
  {
    slug: "open-doc-and-ppt-files",
    drop: "old Word or PowerPoint file",
    title: "Open old .doc and .ppt files online, free",
    name: "Old Word and PowerPoint viewer",
    tag: "Word 97–2003 · PPT",
    description: "Open old Word (.doc) and PowerPoint (.ppt) files in your browser for free, without Microsoft Office. Read them, or make a .docx or .pptx copy to edit.",
    lead: "Files from Word and PowerPoint 97–2003 open in the browser. To change one, Crate makes a modern copy and leaves the original alone.",
    formats: ["doc", "ppt"],
    can: ["Read .doc files with headings, lists, tables and links", "See and present .ppt slides", "Make a .docx or .pptx copy to edit", "Search the words inside them"],
    steps: ["Choose your old Word or PowerPoint file at the top of this page, or drop it in", "Read it, or choose to edit a copy", "Download the new .docx or .pptx"],
    faq: [
      { q: "Do I need Microsoft Office?", a: "No. Crate reads the files itself, in your browser." },
      { q: "Is my file uploaded?", a: PRIVATE },
      { q: "Is it free?", a: FREE },
    ],
  },
  {
    slug: "password-protect-files",
    href: "/app/?new=lock",
    cta: "Make a locked folder",
    title: "Lock files with a password, free online",
    name: "Locked folder",
    tag: "Private · AES-256",
    description: "Put any files in a password-locked folder for free. They're encrypted on your device with AES-256; nobody can see their names or contents without the password.",
    lead: "Choose files and a password. They go into one encrypted file that you can keep in Crate or anywhere else.",
    formats: ["cratelock"],
    can: ["Lock any kind of file, several together", "Names are hidden too, not only the contents", "View files inside without taking them out", "Locks itself after 10 minutes without use", "Change the password later"],
    steps: ["Make a locked folder and choose its password", "Put files in it, or right-click files in Crate and choose Lock with a password", "Keep the password somewhere safe"],
    limits: ["If you forget the password, nobody can open the files, Crate included.", "The originals stay in your library unless you choose to delete them.", "It opens only in Crate."],
    faq: [
      { q: "Can Crate open my locked folder?", a: "No. The password never leaves your device and isn't stored, so there's no way to reset it." },
      { q: "Is it free?", a: FREE },
    ],
    everyday: true,
  },
];

export const everydayTools = TOOLS.filter((t) => t.everyday);
export const fileTools = TOOLS.filter((t) => !t.everyday);
export const toolBySlug = (slug: string) => TOOLS.find((t) => t.slug === slug);
