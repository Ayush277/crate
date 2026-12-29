/** Bank statements and bills as files, turned into text the readers understand. Nothing leaves the device. */
import { detectFormat, SNIFF_BYTES } from "@crate/file-core";
import { extractText, openPdf } from "@/lib/search/extract";
import { fromGrid, type Bit, type Line } from "./statement";

export class NeedsPassword extends Error {
  constructor(readonly wrong: boolean) {
    super(wrong ? "That password didn't open it." : "This statement is locked with a password.");
  }
}

/** The words of each PDF page, in lines, each with its place across the page. */
async function pdfLines(blob: Blob, password?: string): Promise<Line[]> {
  const task = await openPdf(blob, password);
  let doc;
  try {
    doc = await task.promise;
  } catch (e) {
    void task.destroy();
    if (e instanceof Error && e.name === "PasswordException") throw new NeedsPassword(!!password);
    throw e;
  }
  try {
    const out: Line[] = [];
    for (let i = 1; i <= Math.min(doc.numPages, 200); i++) {
      const page = await doc.getPage(i);
      const { items } = await page.getTextContent();
      const bits = items.flatMap((it) => ("str" in it && it.str.trim() ? [{ text: it.str, from: it.transform[4] as number, to: (it.transform[4] as number) + it.width, y: it.transform[5] as number, size: Math.abs(it.transform[3] as number) || 9 }] : []));
      bits.sort((a, b) => b.y - a.y || a.from - b.from);
      const rows: (typeof bits)[] = [];
      for (const b of bits) {
        const row = rows.at(-1);
        if (row && Math.abs(row[0]!.y - b.y) < Math.max(2, b.size * 0.4)) row.push(b);
        else rows.push([b]);
      }
      for (const row of rows) {
        row.sort((a, b) => a.from - b.from);
        const line: Bit[] = [];
        let end = -Infinity;
        for (const b of row) {
          const last = line.at(-1);
          if (last && b.from - end < b.size * 0.75) {
            last.text += (b.from - end > b.size * 0.15 && !last.text.endsWith(" ") ? " " : "") + b.text;
            last.to = b.to;
          } else line.push({ text: b.text, from: b.from, to: b.to });
          end = b.to;
        }
        out.push(line.map((b) => ({ ...b, text: b.text.replace(/\s+/g, " ").trim() })));
      }
      page.cleanup();
    }
    return out;
  } finally {
    void task.destroy();
  }
}

/** The rows of a statement. */
export async function statementLines(name: string, blob: Blob, password?: string): Promise<Line[]> {
  const { format } = detectFormat(name, new Uint8Array(await blob.slice(0, SNIFF_BYTES).arrayBuffer()));
  if (format.id === "pdf") {
    const lines = await pdfLines(blob, password);
    if (!lines.length) throw new Error("This PDF is a picture of a statement, with no text in it. Download the statement from your bank's site or app instead.");
    return lines;
  }
  if (["csv", "tsv", "xlsx", "xls", "ods"].includes(format.id)) {
    const { readBook, display, isDateCell } = await import("@/lib/sheets/book");
    const XLSX = await import("xlsx");
    const { model } = readBook(new Uint8Array(await blob.arrayBuffer()), format.id as "csv");
    return fromGrid(
      model.sheets.flatMap((s) =>
        s.rows.map((r) =>
          r.map((c) => {
            // A real date, whatever way round it's shown.
            if (c && isDateCell(c)) return XLSX.SSF.format("yyyy-mm-dd", c.v as number);
            return c ? display(c).trim() : "";
          }),
        ),
      ),
    );
  }
  throw new Error("Choose a PDF, Excel or CSV statement.");
}

/** Everything written on a bill: from a photo (read with OCR on this device) or a PDF. */
export async function billText(name: string, blob: Blob, signal?: AbortSignal): Promise<string> {
  const { format } = detectFormat(name, new Uint8Array(await blob.slice(0, SNIFF_BYTES).arrayBuffer()));
  const { pages } = await extractText({ name, formatId: format.id }, blob, { ocr: true, ...(signal ? { signal } : {}) });
  return pages.join("\n");
}
