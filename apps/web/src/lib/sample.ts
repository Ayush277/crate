/**
 * The sample workspace: four small files made on the spot (nothing is downloaded), about a made-up
 * lighthouse trip, so someone can try opening, editing and searching before adding their own files.
 * Every name and number in them is invented.
 */

import { PAPERS, type Paper, type PaperId } from "./example-board";

export const SAMPLE_FOLDER = "Sample workspace";
/** A word that appears inside all of them but in none of their names. */
export const SAMPLE_WORD = "lighthouse";

const NOTES = `# Start here

This folder is a small sample. Change anything you like, then remove it from Home when you're done.

## Try this

- [ ] Press ⌘K (Ctrl+K on Windows) and type **lighthouse**. Crate finds it inside the spreadsheet and the PDF too.
- [ ] Open *Trip budget* and change a number. The total follows.
- [ ] Open *Coast guide* and choose Annotate to draw on it.
- [ ] Open *Trip plan* and tick something off.

Everything here is made up, and it all stays on this device.
`;

async function budget(): Promise<Blob> {
  const XLSX = await import("xlsx");
  const rows: (string | number)[][] = [
    ["Item", "Category", "Nights", "Cost each", "Booked"],
    ["Harbour guest house", "Stay", 2, 64, "Yes"],
    ["Lighthouse keeper's cottage", "Stay", 1, 118, "No"],
    ["Train tickets", "Travel", 1, 46, "Yes"],
    ["Ferry", "Travel", 1, 22, "No"],
    ["Meals", "Food", 3, 35, "No"],
  ];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws["A8"] = { t: "s", v: "Total" };
  ws["D8"] = { t: "n", v: 64 * 2 + 118 + 46 + 22 + 35 * 3, f: "SUMPRODUCT(C2:C6,D2:D6)" };
  ws["!ref"] = "A1:E8";
  ws["!cols"] = [{ wch: 28 }, { wch: 12 }, { wch: 9 }, { wch: 11 }, { wch: 9 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Budget");
  return new Blob([XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

async function guide(): Promise<Blob> {
  const { PDFDocument, StandardFonts, rgb } = await import("@cantoo/pdf-lib");
  const doc = await PDFDocument.create();
  doc.setTitle("Coast guide");
  const [plain, bold] = [await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold)];
  const pages: { title: string; lines: string[] }[] = [
    { title: "A short coast guide", lines: ["Day 1. Arrive by train and walk the harbour wall before dinner.", "Day 2. Take the morning ferry. The last one back leaves at 17:30.", "Day 3. Climb the headland early, while the path is quiet.", "", "This is a sample file. The place and the times are invented."] },
    { title: "The lighthouse", lines: ["The lighthouse stands at the end of the headland path.", "It has 142 steps, and the lamp room opens from 10:00 to 16:00.", "Bring a jacket: it is always windier at the top.", "", "Tip: choose Annotate, pick the highlighter, and mark a line."] },
  ];
  for (const p of pages) {
    const page = doc.addPage([595, 842]);
    page.drawRectangle({ x: 0, y: 722, width: 595, height: 120, color: rgb(0.153, 0.278, 0.851) });
    page.drawText(p.title, { x: 48, y: 770, size: 28, font: bold, color: rgb(1, 1, 1) });
    p.lines.forEach((l, i) => page.drawText(l, { x: 48, y: 676 - i * 26, size: 13, font: plain, color: rgb(0.15, 0.15, 0.17) }));
  }
  return new Blob([(await doc.save()) as Uint8Array<ArrayBuffer>], { type: "application/pdf" });
}

async function plan(): Promise<Blob> {
  const m = await import("@/lib/plan/model");
  const base = m.emptyPlan("Trip plan");
  const items = (words: string[], done = 0) => words.map((text, i) => ({ id: m.newId(), text, done: i < done }));
  return new Blob(
    [
      m.serializePlan({
        ...base,
        boxes: [
          { ...base.boxes[0]!, id: m.newId(), title: "Before we go", items: items(["Book the train", "Reserve the guest house", "Ask about lighthouse opening times", "Pack jackets"], 2) },
          { ...base.boxes[0]!, id: m.newId(), title: "While there", items: items(["Harbour walk", "Morning ferry", "Headland path"]) },
        ],
      }),
    ],
    { type: "application/json" },
  );
}

/** The example's papers, one short line under another, so the board can point at a whole line. */
async function paperPdf(p: Paper): Promise<Blob> {
  const { PDFDocument, StandardFonts, rgb } = await import("@cantoo/pdf-lib");
  const doc = await PDFDocument.create();
  doc.setTitle(p.short);
  const [plain, bold] = [await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold)];
  for (const [n, { title, lines }] of p.pages.entries()) {
    const page = doc.addPage([595, 842]);
    page.drawText(title, { x: 56, y: 764, size: 22, font: bold, color: rgb(0.1, 0.1, 0.12) });
    page.drawLine({ start: { x: 56, y: 748 }, end: { x: 539, y: 748 }, thickness: 1, color: rgb(0.8, 0.8, 0.83) });
    lines.forEach((l, i) => page.drawText(l, { x: 56, y: 714 - i * 30, size: 12, font: plain, color: rgb(0.2, 0.2, 0.23) }));
    page.drawText(`Example paper made by Crate. Every name and number is invented.   ${n + 1}/${p.pages.length}`, { x: 56, y: 48, size: 9, font: plain, color: rgb(0.5, 0.5, 0.54) });
  }
  return new Blob([(await doc.save()) as Uint8Array<ArrayBuffer>], { type: "application/pdf" });
}

/** The example board's files. The video is the only thing fetched; without a connection the board does without it. */
export async function exampleFiles(): Promise<{ paper: PaperId; name: string; data: Blob }[]> {
  const video = await fetch("/example/walk-round-the-flat.mp4")
    .then((r) => (r.ok && r.headers.get("content-type")?.startsWith("video/") ? r.blob() : null))
    .catch(() => null);
  const all = await Promise.all(PAPERS.map(async (p) => ({ paper: p.id, name: p.file, data: p.ext === "pdf" ? await paperPdf(p) : video })));
  return all.flatMap((f) => (f.data ? [{ ...f, data: f.data }] : []));
}

export async function sampleFiles(): Promise<{ name: string; data: Blob }[]> {
  return [
    { name: "Start here.md", data: new Blob([NOTES], { type: "text/markdown" }) },
    { name: "Trip budget.xlsx", data: await budget() },
    { name: "Coast guide.pdf", data: await guide() },
    { name: "Trip plan.crateplan", data: await plan() },
  ];
}
