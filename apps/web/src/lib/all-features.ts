import { STYLES } from "@/lib/styles";
import { TEMPLATES } from "@/lib/templates/catalog";

/**
 * Everything Crate does, one line each. The number the website and the video give ("one of 200-odd
 * features") is the length of this list, so it can be counted by anyone: it's shown in full on the
 * Features page. Add a line when something new works, take it out when it goes, and never pad it.
 */
export const ALL_FEATURES: readonly { group: string; items: readonly string[] }[] = [
  {
    group: "Files it opens",
    items: ["Excel workbooks", "Word documents", "PowerPoint decks", "PDFs", "Word and PowerPoint files from before 2007", "OpenDocument text, sheets and slides", "CSV and TSV tables", "Markdown notes", "JSON", "YAML and XML", "Code and plain text", "JPG, PNG, WebP and GIF pictures", "iPhone photos (HEIC)", "SVG drawings", "Music and sound", "Video", "EPUB books", "ZIP archives", "SQLite databases"],
  },
  {
    group: "Search",
    items: ["One box that searches inside every file", "The words marked in the real page, row or photo", "Opens the file at that exact line", "Reads scanned PDFs", "Reads the words in photos", "⌘K for files, words and commands", "Find and replace in a file", "Questions in your own words", "Recent, starred, added and edited files", "Seven ways to sort", "Filter by kind of file", "Tags", "Files like this one", "A graph of all your files", "Colours and filters for the graph", "Only what's around one file"],
  },
  {
    group: "Keep things in order",
    items: ["Folders inside folders", "Drag files into folders", "Stars", "Your own icon for any file or folder", "Names from what's inside the file", "Files that sort themselves into folders", "Your own sorting rules", "Find duplicates", "Archive", "Trash you can restore from", "Older versions of every file", "Compare two versions", "Quick look with the space bar", "Select by drawing a box", "Grid, list and gallery", "Pack files into a ZIP", "Take files out of a ZIP", "Locked folders with a password", "Notes about a file"],
  },
  {
    group: "Tabs and screen",
    items: ["Up to 50 files open in tabs", "Tabs that shrink, with a list of them all", "Pinned tabs", "Named, coloured tab groups", "Move tabs by dragging", "Bring back a closed tab", "Files side by side", "Focus: hide everything but the file", "Full screen", "Files reopen where you left off", "Keyboard shortcuts"],
  },
  {
    group: "Spreadsheets",
    items: ["200+ formulas", "Sums across sheets", "Fill down and across", "Fonts, colours and borders", "Number formats", "Conditional formatting", "Drop-down lists and input rules", "Checkboxes in cells", "Sort and filter rows", "Frozen header row", "Cell notes", "Eleven kinds of chart", "Dashboards from a sheet", "Pivot summaries", "Small programs for a sheet", "Several sheets in one file", "Save back to Excel with its own parts kept"],
  },
  {
    group: "Documents",
    items: ["Edit Word files in place", "Crate's own documents", "Banners and page icons", "To-do lists", "Tables", "Table of contents", "Headers, footers and page numbers", "Footnotes", "Paper size and margins", "Comments and replies", "Tracked changes", "Mail merge from a sheet", "Sums worked out as you type", "Drawings", "Pictures", "Tabs inside one document", "Headings that fold", "Outline at the side", "Present a document", "Summary tiles", "Blocks that work, like small apps", "Spell check", "Word count", "Files pinned to a document", "Markdown with a live preview", "Print, or save as PDF"],
  },
  {
    group: "PDFs",
    items: ["Pen, marker and highlighter", "Shapes and arrows", "Text on the page", "Sticky notes", "Sign by drawing, typing or a picture", "Fill in forms", "Change a line of text", "Watermarks", "Page numbers", "Put a password on", "Take a password off", "Make a PDF smaller", "Move pages around", "Split a PDF", "Join PDFs", "Copy pages out", "Bookmarks", "PDF to Word", "Marks saved into the PDF itself"],
  },
  {
    group: "Slides",
    items: ["Edit right on the slide", "Move and resize anything", "New and copied slides", "Pictures, with cropping", "Shapes", "Tables on slides", "Charts on slides", "Animations", "Themes", "Slide backgrounds", "Speaker notes", "Presenter view with a timer", "Outline of the deck", "A PDF copy of the slides"],
  },
  {
    group: "Photos, scans and sound",
    items: ["Scan paper to PDF with your phone", "Pages straightened and brightened", "Photo under 20, 50 or 100 KB", "Passport photos", "A sheet of photos to print", "A clean signature from a photo", "Copy the text out of a photo", "Rotate and flip", "Convert between JPG, PNG and WebP", "Voice notes", "Playback at any speed"],
  },
  {
    group: "Reading",
    items: ["Read mode", "Warm, grey and night pages", "Read aloud", "Pages that scroll by themselves", "Your own text size, font and spacing", "Chapters in books"],
  },
  {
    group: "With the AI you choose",
    items: ["Ask beside any file", "Every answer shows its page", "Numbers checked against the file", "Tell a file what to change", "See every change before it's made", "Boards made from your files", "Red lines where files don't agree", "Ask the whole board", "A board into a report, slides or a list", "Free AI, with no card", "Your own Claude, OpenAI or Gemini key", "AI on your own computer", "Bills to Excel", "Match bills with the bank", "Client papers", "Check before you send", "What changed between two files", "Fill my form", "Translate a file", "File to presentation", "Meeting to tasks", "Dates that cost money", "Study pack", "Ask a database in plain words", "Claude Code and Codex can read the files you allow"],
  },
  {
    group: "Your day",
    items: ["Day, week and month plans", "Tasks typed the way you'd say them", "Tasks that repeat", "Reminders", "Doodles on any day", "Links to Google Calendar", "Organizer pages", "Important dates found in your files", "Focus timer", "Exam plan", "Flashcards", "Quiz", "Your week on a card", `${TEMPLATES.length} templates`, "Save your own templates"],
  },
  {
    group: "Money and bills",
    items: ["Say what you spent", "A photo of the bill", "Bank statements read in", "Payment messages read in", "Limits for the month", "Month report", "Invoice with GST", "A UPI code on the bill", "Make QR codes", "Read QR codes"],
  },
  {
    group: "Saved from the web",
    items: ["YouTube videos", "Podcasts", "Web pages", "Notes tied to the moment in a video", "Lists of your own", "Highlights from Readwise and Zotero", "Browser extension"],
  },
  {
    group: "Your voice",
    items: ["Speak instead of typing, anywhere", "Lists and paragraphs from what you say", "Voice typing that stays on your device", "Meeting notes with a transcript"],
  },
  {
    group: "Share and work together",
    items: ["A link to any file", "An end date on a link", "A password on a link", "Edit together, live", "Everyone's cursor and name", "Links that only let people look", "Collect files from other people", "Phone to computer", "Computer to phone", "A space for your team", "Shared folders", "Team tasks", "Approvals that are signed", "A weekly team report"],
  },
  {
    group: "Safe, and yours",
    items: ["Files stay on your device", "Works without internet", "Sync through your own Google Drive", "Everything in one backup ZIP", "Backups into a folder, daily or weekly", "Restore from a backup", "Nothing inside a file is ever run"],
  },
  {
    group: "On your Mac",
    items: ["A Mac app", "Files open with a double-click", "Save back to the original file", "A panel in the menu bar", "Search from any app", "A shelf while you drag", "Finder's right-click menu", "Copy history", "Desktop widgets"],
  },
  {
    group: "Your look",
    items: [`${STYLES.length} styles`, "Light and dark", "Colour themes, or your own colour", "Ten typefaces", "Four languages", "Installs from your browser, on a phone too"],
  },
];

export const FEATURE_NAMES: readonly string[] = ALL_FEATURES.flatMap((g) => g.items);
export const FEATURE_COUNT = FEATURE_NAMES.length;
