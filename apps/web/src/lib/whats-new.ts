/**
 * What the bell in the title bar shows, newest first. Add an entry when something people can see
 * changes; its `id` is what "already seen" is remembered by, so never reuse or edit one.
 */
export interface Release {
  id: string;
  /** The day it came out, when the id isn't that day. */
  on?: string;
  title: string;
  items: { title: string; note: string; href?: string }[];
}

export const WHATS_NEW: readonly Release[] = [
  {
    id: "2027-01-02",
    on: "2027-01-01",
    title: "Send a link people can edit",
    items: [
      { title: "View or Edit", note: "Share now asks what people may do. With Edit they change the file itself, any time, without an account and without you there. Everyone's changes come together. The link lasts up to 7 days; your file stays." },
      { title: "Live editing starts again", note: "The live server falls asleep when nobody needs it. Crate now wakes it, tells you while it waits, and brings a live file back by itself." },
    ],
  },
  {
    id: "2027-01-01",
    on: "2026-12-29",
    title: "Find it, and see it marked",
    items: [
      { title: "Search shows the words themselves", note: "Type a few words on Home and see them marked in the real page, row or photo. Press one and its file opens right there. No AI.", href: "/app/" },
      { title: "Tabs you can tell apart", note: "Clear boxes in the dark, smaller tabs as you open more, and a button that lists them all by name. Up to 50 at once." },
      { title: "Speaking works in more browsers", note: "If your browser can't turn speech into words, Crate can do it on your device, after one free download of about 80 MB.", href: "/app/settings/ai/" },
      { title: "Everything Crate does", note: "The whole list, numbered, on one page.", href: "/features/#everything" },
    ],
  },
  {
    id: "2026-12-31",
    on: "2026-12-29",
    title: "One thing, made easy",
    items: [
      { title: "Drop in a file and ask", note: "Home is one box now. Ask anything about your files, and every answer opens the line it came from.", href: "/app/" },
      { title: "Three places in the menu", note: "Home, Files and Boards. Money, Plan, Saved and Team are waiting in Extras, with everything still in them.", href: "/app/settings/extras/" },
      { title: "The right jobs on every file", note: "Open a file and the three things people do most with it are one press away." },
      { title: "A new chat", note: "See what goes with your question and how many tokens it takes, where the answer says so, and turn any answer into a board." },
      { title: "A calmer look", note: "Crate starts in Professional: clean white or soft black, nothing moving. The other ten styles are in Settings.", href: "/app/settings/" },
    ],
  },
  {
    id: "2026-12-30",
    on: "2026-12-29",
    title: "Crate shows you the proof",
    items: [
      { title: "Boards made from your files", note: "Drop in a few files and AI turns them into short cards. Press a card and its file opens at the exact line it came from. There's an example to try, with no AI needed.", href: "/app/?example" },
      { title: "Bring your own AI", note: "Free ones that need no card, your own Claude or OpenAI key, or one on your computer. Nothing is sent until you ask.", href: "/app/settings/ai/" },
      { title: "Jobs it does for you", note: "Bills to Excel, bills matched with the bank, a check before you send, what changed, forms filled, files translated, and slides from a sheet.", href: "/app/tools/" },
      { title: "Money", note: "Say “lunch 180” and it's written down, sorted and added up. Photos of bills and bank statements work too.", href: "/app/money/" },
      { title: "Saved", note: "Videos, podcasts and pages in lists of your own, with notes tied to the moment they're about.", href: "/app/saved/" },
      { title: "Team", note: "Shared folders, tasks and signed approvals, encrypted on each device. The old Team page is under Live files.", href: "/app/team/" },
      { title: "One box on Home", note: "Say, type or paste anything, and it goes to the right place.", href: "/app/" },
    ],
  },
  {
    id: "2026-12-29",
    title: "Your files, right on Home",
    items: [
      { title: "One click opens", note: "Files you add show on Home straight away, marked New until you open them. Click one to open it, or press its star to keep it.", href: "/app/" },
      { title: "Recent, Starred, Added, Edited, All files", note: "Choose which files Home shows, only one type if you like, in the order you want, as cards or a list. Home remembers it, apart from the Library.", href: "/app/" },
      { title: "Folders on Home", note: "Open a folder in one click, drop files on it, or make a new one. Pinned folders come first.", href: "/app/" },
    ],
  },
  {
    id: "2026-12-28-d",
    title: "Three tabs to read, without an account",
    items: [
      { title: "A simpler free limit", note: "Without an account you can add three files and have three tabs open, to read. Editing, new files and new folders need a free account. Your files stay on your device, and you can always download them." },
      { title: "Seen means seen", note: "Once you've looked at a notification, its colour leaves the bell and doesn't come back when Crate reloads." },
    ],
  },
  {
    id: "2026-12-28-c",
    title: "Three files without an account",
    items: [
      { title: "One more file to try", note: "You can open three files before signing up. It was two." },
      { title: "The rest opens with a free account", note: "New files, Tools, Templates, the Planner and the Graph now need one, like sharing and PDF tools already did. Files you have stay on your device, and you can always download them." },
    ],
  },
  {
    id: "2026-12-28-b",
    title: "Nightfall and Professional",
    items: [
      { title: "Professional, a style for work", note: "Pure white or pure black, thin lines, and nothing that moves or glows. Choose it under Settings, Appearance, Style, or in the Theme menu.", href: "/app/settings/appearance/" },
      { title: "Nightfall, a style for evenings", note: "Blue glass over mountains at dusk, with cards lit from below. It is in the Theme menu too.", href: "/app/settings/appearance/" },
      { title: "A new website and sign-in page", note: "Crate's website has a new look, and signing up has a page of its own. The name and role you type there go on your profile." },
    ],
  },
  {
    id: "2026-12-28",
    title: "Select by dragging",
    items: [
      { title: "Draw a box around files", note: "Press on an empty spot and drag. Everything the box touches is selected. Hold Shift to add to what you have.", href: "/app/library/" },
      { title: "Text you can read on any colour", note: "Fill a cell, row or column in a sheet and its text turns white or black to suit. Excel shows it the same way." },
      { title: "A highlight that follows you", note: "In menus, search, toolbars and the sidebar, one highlight glides to what you point at and fills with colour when you choose." },
    ],
  },
  {
    id: "2026-12-25-d",
    title: "Crate in nine styles",
    items: [
      { title: "Styles", note: "Terminal, Blocks, Newspaper, Retro, Arcade, Sketchbook, Clay and Blueprint. Each changes the shapes, lines, buttons and type, not only the colours. Glass brings back the look you had.", href: "/app/settings/appearance/" },
      { title: "The whole name", note: "Click a file or folder and its full name shows at the bottom of the page. A long name that's cut keeps its end, so 1, 2 and 3 are always there to see.", href: "/app/library/" },
      { title: "Select all, and more", note: "Select all, deselect all, only files, only folders, all of one kind, or everything you haven't selected." },
      { title: "A bell with colours", note: "Red needs you, yellow is coming up, green is new or updated. It says what it's about beside it and in the list." },
    ],
  },
  {
    id: "2026-12-25-c",
    title: "A real map of your files",
    items: [
      { title: "Graph with names", note: "Every file, folder and tag by name, joined by what connects them. Filter it, colour it, or look only around one file.", href: "/app/graph/" },
      { title: "More themes", note: "14 new ones, your own from any colour, another for dark mode, and choices for glass, background and corners.", href: "/app/settings/appearance/" },
      { title: "No more backup downloads", note: "Crate no longer saves ZIP files by itself. Keep a copy in your Google Drive, or download a backup when you want one. If you had automatic copies on, turn them on again in Settings.", href: "/app/settings/storage/" },
      { title: "Auto sync", note: "Google Drive syncs after every change, or only when you press Sync now. Your choice.", href: "/app/account/" },
      { title: "The logo goes Home", note: "The website is in Settings, under About.", href: "/app/settings/about/" },
    ],
  },
  {
    id: "2026-12-25-b",
    title: "A calmer, simpler Crate",
    items: [
      { title: "Home with one list", note: "Your files show once, under Continue, Edited or Added, and they sit higher on the page.", href: "/app/" },
      { title: "Drag files into folders", note: "Drag one or several onto a folder, the Library or Trash. The place they'd go into lights up.", href: "/app/library/" },
      { title: "Shorter menus", note: "The bar above a file keeps Edit, Share and More. A right-click shows the usual things first and groups the rest." },
      { title: "A bar for your thumb", note: "On a phone, Home, Library, New, Search and Tools are along the bottom." },
      { title: "Search in Settings", note: "Type font or backup and go straight to it.", href: "/app/settings/" },
    ],
  },
  {
    id: "2026-12-25-a",
    title: "Files that look after themselves",
    items: [
      { title: "Sorted into folders", note: "A bill, marksheet or rental agreement you add goes into the folder it belongs in, with an Undo. Choose the folders, add your own rules or switch it off.", href: "/app/tools/?t=sort" },
      { title: "Important dates", note: "Due dates, last dates and expiry dates found inside your files, on Home when they're near. Add one to the Planner or your calendar.", href: "/app/tools/?t=dates" },
      { title: "Browser extension", note: "Save a web page, a picture or a file straight into Crate, from Chrome, Edge, Brave or Comet.", href: "/extension/" },
    ],
  },
  {
    id: "2026-12-24-e",
    title: "Files name themselves",
    items: [
      { title: "No more 94856.xlsx", note: "A file you add under a name that says nothing gets one from the words inside it, such as Shortlisted candidates or Rental agreement. Undo puts the old name back.", href: "/app/settings/ai/" },
      { title: "Name by what's inside", note: "A new tool for the files you already have: look over the suggested names, change any, and rename them together.", href: "/app/tools/?t=names" },
      { title: "A hint when you rename", note: "Rename shows a name taken from the file's own words. Click it to use it." },
    ],
  },
  {
    id: "2026-12-24-d",
    title: "Crate for Mac 0.3",
    items: [
      { title: "Copy history", note: "Press ⌃⌥V to see the text and pictures you copied today and use one again. Off until you switch it on; kept in memory only.", href: "/app/settings/mac/" },
      { title: "Widgets on the desktop", note: "A glass panel with today's tasks, a note and recent files, under your windows. Switch it on in Settings, Menu bar.", href: "/app/settings/mac/" },
      { title: "How to get it", note: "Mac app only, as a new download: quit Crate, then drag the new copy over the old one. Your files stay.", href: "/download/" },
    ],
  },
  {
    id: "2026-12-24-c",
    title: "From your phone, and from friends",
    items: [
      { title: "Phone to computer", note: "Scan a code with your phone, choose files, and they land in Crate. It works the other way too. No cable or app.", href: "/app/tools/?t=phone" },
      { title: "Collect files", note: "Send one link, and other people's files arrive in a folder of yours. They need no account.", href: "/app/tools/?t=collect" },
      { title: "Focus with a timer", note: "One file, a small timer, and everything else out of the way.", href: "/app/tools/?t=focus" },
      { title: "Exam plan", note: "Your syllabus and a date become a plan for each day in the Planner.", href: "/app/tools/?t=exam" },
      { title: "Your week", note: "A card with what you got done in the last seven days, to keep or share.", href: "/app/tools/?t=week" },
    ],
  },
  {
    id: "2026-12-24-b",
    title: "Crate for Mac 0.2",
    items: [
      { title: "In the menu bar", note: "Search, recent files, today's tasks, a quick note and Snip, from the top of the screen. ⌥ Space searches from any app.", href: "/download/" },
      { title: "Keep files as you go", note: "Drop them on the shelf that shows while you drag, or right-click them in Finder to add, join or turn into a PDF." },
      { title: "Sync and backups on the Mac", note: "Google Drive sync and automatic backups work in the Mac app too." },
      { title: "How to get it", note: "Mac app only, as a new download: quit Crate, then drag the new copy over the old one. Your files stay.", href: "/download/" },
    ],
  },
  {
    id: "2026-12-24-a",
    title: "Look faster, lose nothing",
    items: [
      { title: "Quick look", note: "Choose a file and press Space to see it large without opening it. The arrow keys go to the next one. Shift+Space ticks a file.", href: "/app/library/" },
      { title: "Automatic backup", note: "Daily or weekly, into a folder you choose, only when something has changed. Turn it on in Settings.", href: "/app/settings/storage/" },
      { title: "Find duplicates", note: "Shows files you have more than once and moves the spare copies to Trash.", href: "/app/tools/?t=duplicates" },
    ],
  },
  {
    id: "2026-12-23-g",
    title: "Open a file in one step",
    items: [
      { title: "A new look inside", note: "Clear glass panels, two-tone icons, a floating sidebar and top bar, and a redesigned profile, account menu and settings." },
      { title: "Phones: just the file", note: "A file you open to read fills the screen with nothing around it. A small button brings the tools back." },
      { title: "Drop a file on the website", note: "Every page for a kind of file, and the home page, opens your file straight into its own tab." },
      { title: "No account to start", note: "Open your first files before you make an account." },
      { title: "A calmer start", note: "Someone new sees one place to put a file. Phones no longer show keyboard shortcuts." },
      { title: "Totals show straight away", note: "Excel files from billing apps and exports no longer open with empty formula cells." },
    ],
  },
  {
    id: "2026-12-23-d",
    title: "A new website, and a livelier Home",
    items: [
      { title: "Good morning, with the crate", note: "Home greets you again beside the crate filling up with files. Point at it to fill it again.", href: "/app/" },
      { title: "New is on Home", note: "The New button moved out of the sidebar and back onto Home, next to Add files.", href: "/app/" },
      { title: "A new website", note: "White on black, clear glass, and a bar at the top that shrinks as you scroll." },
    ],
  },
  {
    id: "2026-12-23-c",
    title: "A new look for Crate",
    items: [
      { title: "Clear glass panels", note: "See-through panels on one flat colour, in light and dark. Open files stay on solid white, so they read as before." },
      { title: "One bar at the top", note: "Tabs, back and forward share a single bar, so your file gets more room. Search is now in the sidebar." },
      { title: "A simpler Home", note: "New files, what you had open and your day, without the clutter.", href: "/app/" },
      { title: "Prefer the old colours?", note: "Choose the Paper theme in Settings.", href: "/app/settings/appearance/" },
    ],
  },
  {
    id: "2026-12-23-b",
    title: "Works without internet, and much easier on a phone",
    items: [
      { title: "Scan to PDF", note: "Add photos of paper pages. Crate finds the edges, straightens them, and you choose colour, grey or black and white.", href: "/app/tools/?t=scan" },
      { title: "Works without internet", note: "Open Crate once with a connection. After that it opens without one, and you can keep working on your files.", href: "/app/" },
      { title: "Your day on Home", note: "Today's tasks and reminders. Tick them off or add one right there.", href: "/app/" },
      { title: "Big buttons on phones", note: "Word and Excel tools sit at the bottom, by your thumb, and stay above the keyboard." },
      { title: "Move your tabs", note: "Drag a tab to a new place, or right-click it and choose Move left or Move right." },
      { title: "Opens faster", note: "Crate loads less than half as much code before it shows." },
    ],
  },
  {
    id: "2026-12-23",
    title: "New fonts, boxes you can resize, and files that reopen where you left off",
    items: [
      { title: "Pick up where you left off", note: "A PDF reopens on the page you left, a document at the word you were typing, a sheet at its cell. Crate itself opens on your last file." },
      { title: "Fonts and text size", note: "Ten typefaces for the app, serifs for documents, and four text sizes.", href: "/app/settings/appearance/" },
      { title: "Resize your list boxes", note: "Drag the corner of any box in an organizer or the Planner. Double-click it for the normal size." },
      { title: "A tidier sidebar", note: "Files, Create and Plan in their own groups, with New at the top." },
      { title: "A calmer look", note: "No gradients, glows or moving parts." },
    ],
  },
  {
    id: "2026-12-22",
    title: "Files are easier to look at",
    items: [
      { title: "One slim bar above each file", note: "More room for the file itself; notes about it sit behind the (i) button." },
      { title: "Word on its own paper", note: "The file's own size, fonts, colours and spacing, with a contents list and zoom." },
      { title: "Swipe between slides", note: "PowerPoint opens straight to the slides, and works on a phone." },
    ],
  },
];

const SEEN = "crate.whatsNew.seen";
/** True on the first visit, when nothing is "new" yet. Remembers that this browser has been here. */
export function firstVisit(): boolean {
  try {
    const first = localStorage.getItem(SEEN) === null;
    if (first) localStorage.setItem(SEEN, WHATS_NEW[0]!.id);
    return first;
  } catch {
    return false; // storage blocked
  }
}
