import type { FileRecord } from "@crate/file-core";
import { SHEET_FORMATS } from "@/lib/sheets/book";

/** Ready buttons for a kind of file, so nobody has to know what to type. */
export interface Ready {
  label: string;
  ask: string;
}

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
      { label: "Total by month", ask: "Make a new sheet with the total for each month. If there is no column with dates, group by the column that makes the most sense instead, and say which one you used." },
      { label: "Find mistakes", ask: "Look for mistakes in this sheet: totals that leave rows out, numbers stored as text, missing values, the same row twice, one name spelled two ways, dates or amounts that don't fit. List each one with its cell and why. If it looks right, say so." },
      { label: "Explain this", ask: "Explain this sheet in simple words: what it holds, the few things worth knowing, and the main totals." },
      { label: "Clean it up", ask: "Clean this sheet up: turn numbers stored as text into numbers, show amounts as money, make the header row bold, and remove rows that are completely empty or exact copies of another row. Don't change any values." },
      { label: "Draw a chart", ask: "Draw the chart that shows this sheet best. If it needs totals first, make a sheet with them and draw the chart from that." },
    ];
  if (id === "docx" || id === "cratedoc" || id === "md" || id === "txt")
    return [
      { label: "Fix the spelling", ask: "Fix spelling and grammar mistakes. Change nothing else: keep my words, the meaning, names and numbers." },
      { label: "Make it shorter", ask: "Make this about half as long. Keep every fact, name, number and date that matters, and keep the headings." },
      { label: "Make it more formal", ask: "Rewrite this so it sounds polite and professional, in simple words. Keep the meaning, names, numbers and dates." },
      { label: "Explain this", ask: EXPLAIN },
      HINDI,
    ];
  if (id === "pptx")
    return [
      { label: "Check my slides", ask: "Check these slides as if I'm about to present them: spelling, slides with too much text, numbers or dates that don't agree, and anything missing. List each with its slide." },
      { label: "Fix the spelling", ask: "Fix spelling and grammar mistakes on the slides. Change nothing else." },
      { label: "Shorter bullets", ask: "Make the long bullets shorter and clearer. Keep every number and name." },
      { label: "What to say", ask: "Write what I should say for each slide, in simple spoken words, two or three sentences a slide." },
    ];
  if (id === "pdf" || id === "odt" || id === "doc" || id === "epub" || id === "odp" || id === "ppt")
    return [
      { label: "Explain this", ask: EXPLAIN },
      { label: "Dates and amounts", ask: "List every date and every amount that matters, in a table: what it is, the date or amount, and where it says so. Put the nearest last date first." },
      { label: "Short summary", ask: "Sum this up in five short points." },
      HINDI,
      { label: "What should I ask?", ask: "Which things in this are unclear, unusual or risky for me? List the questions I should ask before I agree to it." },
    ];
  if (["png", "jpeg", "webp", "gif", "heic", "svg"].includes(id))
    return [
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
