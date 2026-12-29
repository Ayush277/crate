export const TOOLS = [
  { id: "bills", label: "Bills to Excel", note: "Many bills, receipts or statements become one sheet. Each row opens the bill it came from.", words: ["invoice", "receipts", "extract", "spreadsheet", "gst", "accountant", "statement", "data entry", "ai", "purchase register"] },
  { id: "match", label: "Match bills with the bank", note: "Your bank statement beside your bills: what's paid, what isn't, and payments with no bill.", words: ["reconcile", "reconciliation", "statement", "paid", "unpaid", "gst", "accounts"] },
  { id: "clients", label: "Client papers", note: "A checklist for each client. They send papers by link, and each is checked and ticked off.", words: ["documents", "checklist", "kyc", "ca", "accountant", "collect", "gst", "loan"] },
  { id: "meeting", label: "Meeting to tasks", note: "Notes become tasks, each with a person, a date and the line it came from.", words: ["minutes", "action items", "notes", "to do", "follow up"] },
  { id: "renewals", label: "Dates that cost money", note: "Rent, insurance and contracts: when each renews, how much it costs and when to give notice.", words: ["renewal", "contract", "insurance", "lease", "rent", "notice", "subscription", "policy"] },
  { id: "check", label: "Check before you send", note: "Finds wrong totals, blanks left empty, dates that don't exist and names that don't match.", words: ["mistakes", "proofread", "errors", "review", "spelling", "verify", "ai", "hidden", "comments"] },
  { id: "compare", label: "What changed?", note: "Two versions of a file side by side: every changed amount, date and sentence.", words: ["compare", "difference", "diff", "versions", "contract", "agreement", "track changes"] },
  { id: "fill", label: "Fill my form", note: "Fills a PDF form from your own papers. You check each answer, then sign.", words: ["pdf form", "application", "autofill", "fill in", "ai", "admission", "kyc"] },
  { id: "translate", label: "Translate a file", note: "The same file in another language, with its layout, tables and pictures kept.", words: ["hindi", "english", "spanish", "language", "translation", "ai", "word", "powerpoint"] },
  { id: "slides", label: "File to presentation", note: "A report or a sheet becomes slides, with charts drawn from the real numbers.", words: ["powerpoint", "pptx", "slides", "deck", "presentation", "ai", "charts"] },
  { id: "phone", label: "Phone to computer", note: "Scan a code with your phone and its files land here. No cable, app or account.", words: ["transfer", "airdrop", "send", "photos", "android", "iphone", "receive", "share", "wifi"] },
  { id: "collect", label: "Collect files", note: "Send one link, and other people's files arrive in a folder of yours.", words: ["file request", "receive", "upload", "assignment", "dropbox", "link", "share"] },
  { id: "focus", label: "Focus", note: "One file, a timer, and everything else out of the way.", words: ["timer", "pomodoro", "concentrate", "deep work", "study", "distraction"] },
  { id: "exam", label: "Exam plan", note: "Your syllabus and a date become a plan for each day.", words: ["study plan", "timetable", "revision", "syllabus", "schedule", "test"] },
  { id: "scan", label: "Scan to PDF", note: "Add photos of pages. Crate finds the edges, straightens them and saves one PDF.", words: ["scan a document", "scanner", "camera", "pdf", "photo"] },
  { id: "photo", label: "Photo under a size limit", note: "Get a photo below 20, 50 or 100 KB for online forms.", words: ["compress", "resize", "kb", "reduce", "form", "jpg"] },
  { id: "passport", label: "Passport photo & signature", note: "Crop to the right size, make a print sheet, clean up a signature.", words: ["visa", "pan", "id photo", "signature", "print"] },
  { id: "qr", label: "QR codes", note: "Make one for text, a link, Wi-Fi or UPI, or read one.", words: ["barcode", "scan", "upi", "wifi"] },
  { id: "voice", label: "Voice note", note: "Record sound and keep it as a file.", words: ["record", "audio", "microphone", "recorder"] },
  { id: "links", label: "Saved", note: "Videos, podcasts and pages in lists of your own, with notes on the moment.", words: ["read later", "watch later", "youtube", "podcast", "bookmark", "save link", "url", "article"] },
  { id: "invoice", label: "Invoice with GST", note: "Fill in a bill, get the tax worked out and a PDF.", words: ["bill", "gst", "tax", "receipt"] },
  { id: "money", label: "Money", note: "Say or type what you spent. See where each month went.", words: ["expenses", "expense", "budget", "spending", "money", "tracker"] },
  { id: "study", label: "Study pack", note: "Your notes become what matters, cards, a quiz and questions to answer in your own words.", words: ["exam", "revision", "summary", "quiz", "questions", "flashcards", "notes", "learn", "ai", "test"] },
  { id: "cards", label: "Flashcards & quiz", note: "Turn your notes into cards and test yourself.", words: ["study", "revision", "exam", "learn", "flash cards"] },
  { id: "names", label: "Name by what's inside", note: "Files called 94856 or document (3) get names from the words in them.", words: ["rename", "auto rename", "bulk rename", "smart names", "file names", "numbers", "clean up", "organise"] },
  { id: "sort", label: "Sort into folders", note: "Loose files go to the folder they belong in: bills, college, work and more.", words: ["auto sort", "organise", "organize", "tidy", "clean up", "folders", "rules", "move"] },
  { id: "dates", label: "Important dates", note: "Due dates and last dates found inside your files, with reminders.", words: ["deadline", "due date", "expiry", "reminder", "calendar", "bills", "renewal", "last date"] },
  { id: "duplicates", label: "Find duplicates", note: "See files you have more than once and clear the spare copies.", words: ["duplicate files", "copies", "same file", "clean up", "free space", "storage"] },
  { id: "week", label: "Your week", note: "A card with what you got done in the last seven days.", words: ["summary", "stats", "wrapped", "recap", "report", "share"] },
] as const;
export type ToolId = (typeof TOOLS)[number]["id"];

/** The Tools page, by what you came to do. Each tool is in exactly one group. */
export const TOOL_GROUPS: readonly { label: string; tools: readonly ToolId[] }[] = [
  { label: "Office work", tools: ["bills", "match", "check", "compare", "fill", "translate", "slides", "clients", "meeting", "renewals"] },
  { label: "Scan and photos", tools: ["scan", "photo", "passport", "qr"] },
  { label: "Study", tools: ["study", "exam", "cards", "focus", "voice", "links"] },
  { label: "Money", tools: ["invoice", "money"] },
  { label: "Tidy up", tools: ["names", "sort", "duplicates", "dates", "week"] },
  { label: "Send and collect", tools: ["phone", "collect"] },
];

/** The tools opened most, once a few have been used more than once in all. */
export function mostUsed(uses: Readonly<Record<string, number>>, count = 4): ToolId[] {
  const used = TOOLS.filter((t) => (uses[t.id] ?? 0) > 0).sort((a, b) => uses[b.id]! - uses[a.id]!);
  return used.reduce((n, t) => n + uses[t.id]!, 0) < 3 ? [] : used.slice(0, count).map((t) => t.id);
}

/** Two of them grew into places of their own. */
const MOVED: Partial<Record<ToolId, string>> = { money: "/app/money/", links: "/app/saved/" };
export const toolHref = (id: ToolId) => MOVED[id] ?? `/app/tools/?t=${id}`;
