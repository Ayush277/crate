"use client";

import type { FileRecord } from "@crate/file-core";
import { useCallback } from "react";
import { useReadings } from "@/components/ai/use-chat";
import { useLibrary } from "@/components/library/library-context";
import { aiReady, seesPictures, type AiSettings } from "@/lib/ai/ai";
import { billByCrate, BILL_COLUMNS, rowsByAi, type BillRow, type Column } from "@/lib/ai/bills";
import { statementLines } from "@/lib/money/read-file";
import { readStatement, type Paid } from "@/lib/money/statement";

export type StatementRow = Paid & { file: string; fileId: string };

/** Reads one paper: a bank statement line by line, or the bills in it, with the person's AI if there is one. */
export function useReadBill() {
  const { getBytes } = useLibrary();
  const read = useReadings();
  return useCallback(
    async (file: FileRecord, settings: AiSettings, today: string, signal: AbortSignal, o: { columns?: readonly Column[]; /** Look for a statement first. */ statements?: boolean; /** It is one, whatever it's called. */ surely?: boolean } = {}): Promise<{ statement: StatementRow[]; unsure: number } | { rows: BillRow[] }> => {
      if (o.statements && ["pdf", "csv", "xlsx", "xls"].includes(file.formatId)) {
        const blob = await getBytes(file);
        const s = blob ? await statementLines(file.name, blob).then((l) => readStatement(l, today), (e: unknown) => (o.surely ? Promise.reject(e) : null)) : null;
        const isOne = s && s.list.length >= (o.surely ? 1 : 3) && (o.surely || file.formatId !== "pdf" || /statement|passbook|account/i.test(`${file.name} ${(await read(file.id)).lines.slice(0, 30).map((l) => l.text).join(" ")}`));
        if (isOne) return { statement: s.list.map((p) => ({ ...p, file: file.name, fileId: file.id })), unsure: s.unsure };
      }
      if (o.surely) throw new Error("No payments were found in it. Use the PDF, Excel or CSV statement from your bank's site.");
      const r = await read(file.id);
      signal.throwIfAborted();
      const withAi = aiReady(settings).ok;
      const seen = seesPictures(settings) ? r : { ...r, picture: undefined };
      const reading = r.kind === "sheet" ? { ...seen, lines: r.book!.sheets.flatMap((s) => s.rows.map((row, i) => ({ n: i + 1, text: row.flatMap((c) => (c && c.v !== null ? [String(c.v)] : [])).join("  ") }))).filter((l) => l.text), kind: "lines" as const } : seen;
      if (!reading.lines.length && !(withAi && reading.picture)) throw new Error("No words found in it. If it's a scan, turn on OCR in Settings, AI.");
      return { rows: withAi ? (await rowsByAi(settings, reading, o.columns ?? BILL_COLUMNS, today, signal)).rows : billByCrate(reading, today) };
    },
    [getBytes, read],
  );
}
