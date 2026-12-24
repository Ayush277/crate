import type { FileRecord, Folder } from "@crate/file-core";
import { folderArchived, folderHidden, folderMap, folderPath } from "@/lib/library/ops";
import { kindOfFile } from "@/lib/naming/names";

/** A folder Crate knows how to fill, and the kinds of file that go in it. */
export interface Shelf {
  id: string;
  /** The folder made for it when there isn't one already. */
  folder: string;
  about: string;
  kinds: RegExp;
  /** Names of your own folders that clearly mean the same. The whole name has to fit. */
  like: RegExp;
}

export const SHELVES: readonly Shelf[] = [
  {
    id: "home",
    folder: "Rent and home",
    about: "Rental agreements, rent receipts, sale deeds",
    kinds: /^(rental agreement|rent receipt|sale deed)$/i,
    like: /^(my )?(rent(al|als)?|house|home|flat|apartment|property|rent (and|&) home)( (papers|documents|docs|agreements?))?$/i,
  },
  {
    id: "health",
    folder: "Health",
    about: "Lab reports, prescriptions, hospital bills",
    kinds: /^(medical report|prescription|hospital (bill|statement))$/i,
    like: /^(my )?(health|medical|medicine|hospital|doctor)( (records?|reports?|papers|documents|docs))?$/i,
  },
  {
    id: "money",
    folder: "Bank and tax",
    about: "Bank statements, salary slips, tax papers, insurance",
    kinds: /^(bank statement|salary slip|income tax papers|insurance policy|credit card (bill|statement)|balance sheet|profit and loss|expenses)$/i,
    like: /^(my )?(bank(ing)?|money|finances?|financial|tax(es)?|income tax|bank (and|&) tax)( (papers|documents|docs|statements?))?$/i,
  },
  {
    id: "bills",
    folder: "Bills and receipts",
    about: "Invoices, receipts, electricity and phone bills",
    kinds: /^(invoice|receipt|quotation|purchase order|\w+ (bill|receipt|statement))$/i,
    like: /^(my )?(bills?|invoices?|receipts?|(bills?|invoices?) (and|&) (receipts?|bills?))$/i,
  },
  {
    id: "college",
    folder: "College",
    about: "Marksheets, admit cards, timetables, question papers",
    kinds: /^(marksheet|admit card|seating plan|exam timetable|timetable|question paper|syllabus|attendance|marks list|student list|(lab|seminar|project) report)$/i,
    like: /^(my )?(college|university|school|uni|academics?|stud(y|ies)|education|exams?)( (papers|documents|docs|files|work|stuff))?$/i,
  },
  {
    id: "work",
    folder: "Jobs and work",
    about: "Resumes, offer letters, shortlists, contracts",
    kinds: /^(resume|cover letter|offer letter|shortlisted candidates|selected candidates|candidate list|merit list|salary list|employee list|non-disclosure agreement|(experience|relieving|recommendation|resignation) (letter|certificate)|(service|employment|partnership|franchise|consulting|consultancy|vendor|freelance) agreement|(internship|training) report)$/i,
    like: /^(my )?(jobs?|work|office|career|placements?|jobs? (and|&) work|internships?)( (papers|documents|docs|files|stuff))?$/i,
  },
  {
    id: "travel",
    folder: "Travel",
    about: "Tickets, boarding passes, bookings",
    kinds: /^ticket$/i,
    like: /^(my )?(travel(s|ling)?|trips?|tickets?|holidays?|vacations?)( (papers|documents|docs))?$/i,
  },
  {
    id: "certificates",
    folder: "Certificates",
    about: "Course, event and award certificates",
    kinds: /^certificate$/i,
    like: /^(my )?certificates?( (and|&) awards)?$/i,
  },
];

/* ---------- your choices, on this device only ---------- */

export interface OwnRule {
  id: string;
  /** Any of these, in the name or the words inside. */
  words: string[];
  folderId: string;
}
export interface SortChoices {
  /** Shelves that aren't used. */
  off: string[];
  /** Shelves sent to a folder of your choice, by its id. */
  folders: Record<string, string>;
  own: OwnRule[];
}

export const SORT_CHOICES = "crate.sorting";
const NONE: SortChoices = { off: [], folders: {}, own: [] };

export function readChoices(): SortChoices {
  try {
    const raw = JSON.parse(localStorage.getItem(SORT_CHOICES) ?? "{}") as Partial<SortChoices>;
    return {
      off: Array.isArray(raw.off) ? raw.off.filter((x) => typeof x === "string") : [],
      folders: raw.folders && typeof raw.folders === "object" ? raw.folders : {},
      own: Array.isArray(raw.own) ? raw.own.filter((r) => r && typeof r.folderId === "string" && Array.isArray(r.words) && r.words.length > 0) : [],
    };
  } catch {
    return NONE;
  }
}
/** False when this browser wouldn't keep it. */
export function keepChoices(c: SortChoices): boolean {
  try {
    localStorage.setItem(SORT_CHOICES, JSON.stringify(c));
    return true;
  } catch {
    return false;
  }
}

export const wordsFrom = (typed: string) => [...new Set(typed.split(",").map((w) => w.replace(/\s+/g, " ").trim().toLowerCase()).filter((w) => w.length > 1))].slice(0, 20);

/* ---------- where a file goes ---------- */

export interface SortIdea {
  /** An existing folder, or null when `make` has to be made first. */
  folderId: string | null;
  make: string | null;
  why: string;
}

const usable = (fm: Map<string, Folder>, id: string | undefined): id is string => !!id && fm.has(id) && !folderHidden(fm, id) && !folderArchived(fm, id);

/** Your folder for a shelf: the one you chose, or one whose name already says it. */
export function folderOf(shelf: Shelf, folders: Folder[], choices: SortChoices): string | null {
  const fm = folderMap(folders);
  const chosen = choices.folders[shelf.id];
  if (usable(fm, chosen)) return chosen;
  const fits = folders.filter((f) => usable(fm, f.id) && (f.name.trim().toLowerCase() === shelf.folder.toLowerCase() || shelf.like.test(f.name.trim())));
  // The one nearest the top, and Crate's own name for it before a similar one.
  fits.sort((a, b) => folderPath(fm, a.id).length - folderPath(fm, b.id).length || Number(b.name === shelf.folder) - Number(a.name === shelf.folder) || a.createdAt - b.createdAt);
  return fits[0]?.id ?? null;
}

const hasWord = (text: string, word: string) => {
  let at = text.indexOf(word);
  while (at >= 0) {
    // Whole words, so “rent” isn't found in “parent”.
    if (!/[\p{L}\p{N}]/u.test(text.charAt(at - 1)) && !/[\p{L}\p{N}]/u.test(text.charAt(at + word.length))) return true;
    at = text.indexOf(word, at + 1);
  }
  return false;
};

/** Where a file belongs, or null when it isn't clear. Your own rules come first. */
export function sortIdea(file: Pick<FileRecord, "name" | "formatId">, pages: string[], ocrPages: number, folders: Folder[], choices: SortChoices): SortIdea | null {
  if (choices.own.length) {
    const fm = folderMap(folders);
    const text = `${file.name.replace(/[_.\-–—]+/g, " ")}\n${pages.slice(0, 4).join("\n").slice(0, 12_000)}`.toLowerCase().replace(/[^\S\n]+/g, " ");
    for (const rule of choices.own) {
      const word = usable(fm, rule.folderId) ? rule.words.find((w) => hasWord(text, w)) : undefined;
      if (word) return { folderId: rule.folderId, make: null, why: `Your rule: “${word}”` };
    }
  }
  // A note or a saved web page is often about invoices or resumes without being one.
  const kind = ["md", "txt", "cratedoc"].includes(file.formatId) ? null : kindOfFile(file, pages, ocrPages);
  const shelf = kind ? SHELVES.find((s) => s.kinds.test(kind)) : undefined;
  if (!shelf || choices.off.includes(shelf.id)) return null;
  const folderId = folderOf(shelf, folders, choices);
  return { folderId, make: folderId ? null : shelf.folder, why: `Reads like “${kind}”` };
}

/* ---------- folders to choose from ---------- */

/** Every folder in use with its whole path, for a menu. */
export function folderChoices(folders: Folder[]): { id: string; path: string }[] {
  const fm = folderMap(folders);
  return folders
    .filter((f) => usable(fm, f.id))
    .map((f) => ({ id: f.id, path: folderPath(fm, f.id).map((x) => x.name).join(" / ") }))
    .sort((a, b) => a.path.localeCompare(b.path, undefined, { sensitivity: "base" }));
}
