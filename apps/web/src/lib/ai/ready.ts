import type { FileRecord } from "@crate/file-core";
import { SHEET_FORMATS } from "@/lib/sheets/book";
import type { ToolId } from "@/lib/tools/list";

/** Ready buttons for a kind of file, so nobody has to know what to type. */
export interface Ready {
  label: string;
  /** What is asked. Without it, the button starts a job of Crate's own. */
  ask?: string;
  job?: "check";
  /** A page of its own under Tools, opened with this file. */
  tool?: ToolId;
}

const CHECK: Ready = { label: "Check before I send it", job: "check" };
const COMPARE: Ready = { label: "What changed?", tool: "compare" };
const TRANSLATE: Ready = { label: "Translate it", tool: "translate" };
const SLIDES: Ready = { label: "Make slides from it", tool: "slides" };

const TASKS: Ready = { label: "Find the tasks", tool: "meeting" };
const ENDS: Ready = { label: "Warn me before it ends", tool: "renewals" };
const STUDY: Ready = { label: "Study from it", tool: "study" };

const EXPLAIN = "Explain this in simple words: what it is, what it says that matters, and what I have to do (with any last date and amount), if anything. Start with one sentence that sums it up.";
const HINDI: Ready = { label: "Explain in Hindi", ask: `${EXPLAIN} Answer in simple Hindi, in Devanagari.` };

export function readyFor(file: Pick<FileRecord, "formatId">): Ready[] {
  const id = file.formatId;
  if (id === "canvas")
    return [
      { label: "What doesn't match?", ask: "Which cards contradict each other, or don't agree on an amount, a date or a name? Give both sides for each. If everything agrees, say so." },
      { label: "What do I have to do?", ask: "What do I have to do, and by when? List the tasks and last dates on this board, the nearest first." },
      { label: "Short summary", ask: "Sum this board up in five short points." },
      { label: "Dates and amounts", ask: "List every date and every amount on this board in a table: what it is, the date or amount, and the card." },
      { label: "Who is who?", ask: "Who are the people and companies on this board, and what does each have to do with the others?" },
    ];
  if (id in SHEET_FORMATS)
    return [
      CHECK,
      { label: "Total by month", ask: "Make a new sheet with the total for each month. If there is no column with dates, group by the column that makes the most sense instead, and say which one you used." },
      { label: "Explain this", ask: "Explain this sheet in simple words: what it holds, the few things worth knowing, and the main totals." },
      { label: "Clean it up", ask: "Clean this sheet up: turn numbers stored as text into numbers, show amounts as money, make the header row bold, and remove rows that are completely empty or exact copies of another row. Don't change any values." },
      { label: "Draw a chart", ask: "Draw the chart that shows this sheet best. If it needs totals first, make a sheet with them and draw the chart from that." },
      SLIDES,
      COMPARE,
    ];
  if (id === "docx" || id === "cratedoc" || id === "md" || id === "txt")
    return [
      CHECK,
      { label: "Fix the spelling", ask: "Fix spelling and grammar mistakes. Change nothing else: keep my words, the meaning, names and numbers." },
      { label: "Make it shorter", ask: "Make this about half as long. Keep every fact, name, number and date that matters, and keep the headings." },
      { label: "Make it more formal", ask: "Rewrite this so it sounds polite and professional, in simple words. Keep the meaning, names, numbers and dates." },
      { label: "Explain this", ask: EXPLAIN },
      HINDI,
      TRANSLATE,
      SLIDES,
      STUDY,
      TASKS,
      COMPARE,
    ];
  if (id === "pptx")
    return [
      CHECK,
      { label: "Fix the spelling", ask: "Fix spelling and grammar mistakes on the slides. Change nothing else." },
      { label: "Shorter bullets", ask: "Make the long bullets shorter and clearer. Keep every number and name." },
      { label: "What to say", ask: "Write what I should say for each slide, in simple spoken words, two or three sentences a slide." },
      TRANSLATE,
      STUDY,
      COMPARE,
    ];
  if (id === "pdf" || id === "odt" || id === "doc" || id === "epub" || id === "odp" || id === "ppt")
    return [
      { label: "Explain this", ask: EXPLAIN },
      { label: "Dates and amounts", ask: "List every date and every amount that matters, in a table: what it is, the date or amount, and where it says so. Put the nearest last date first." },
      { label: "Short summary", ask: "Sum this up in five short points." },
      HINDI,
      { label: "What should I ask?", ask: "Which things in this are unclear, unusual or risky for me? List the questions I should ask before I agree to it." },
      ...(id === "pdf" ? [{ label: "Fill it in for me", tool: "fill" } satisfies Ready] : []),
      CHECK,
      TRANSLATE,
      SLIDES,
      STUDY,
      ENDS,
      COMPARE,
    ];
  if (["png", "jpeg", "webp", "gif", "heic", "svg"].includes(id))
    return [
      { label: "Put this bill in Excel", tool: "bills" },
      { label: "What does it say?", ask: "Write out the words in this picture, laid out as they are." },
      { label: "Explain this", ask: "Explain what this picture shows, in simple words. If it's a bill, notice or form, say what I have to do and by when." },
      { label: "Make it a table", ask: "Put what this picture says into a table." },
    ];
  return [
    { label: "Explain this", ask: EXPLAIN },
    { label: "Short summary", ask: "Sum this up in five short points." },
    { label: "Find mistakes", ask: "Look for mistakes in this file and list each one with where it is and why." },
  ];
}
