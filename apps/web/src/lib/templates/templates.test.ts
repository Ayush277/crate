import { describe, expect, it } from "vitest";
import { parseDoc } from "@/lib/docs/schema";
import { readBook } from "@/lib/sheets/book";
import { readDeck } from "@/lib/slides/outline";
import { searchTemplates, TEMPLATES } from "./catalog";

describe("template studio", () => {
  it("has unique ids and the categories the roadmap asks for", () => {
    expect(new Set(TEMPLATES.map((t) => t.id)).size).toBe(TEMPLATES.length);
    for (const id of ["todo", "daily-planner", "weekly-planner", "monthly-planner", "journal", "habit-tracker", "meeting-notes", "study-planner", "project-tracker", "budget", "report", "dashboard"]) {
      expect(TEMPLATES.some((t) => t.id === id)).toBe(true);
    }
  });

  it("every template builds a real file of its kind", async () => {
    for (const t of TEMPLATES) {
      const blob = await t.build();
      expect(blob.size, t.id).toBeGreaterThan(0);
      if (t.kind === "document") expect(parseDoc(await blob.text()).ok, t.id).toBe(true);
      if (t.kind === "markdown") expect(await blob.text(), t.id).toMatch(/^# /);
      if (t.kind === "presentation") expect((await readDeck(new Uint8Array(await blob.arrayBuffer()))).slides.length, t.id).toBeGreaterThan(4);
    }
  });

  it("spreadsheet templates keep their formulas", async () => {
    const budget = TEMPLATES.find((t) => t.id === "budget")!;
    const book = readBook(new Uint8Array(await (await budget.build()).arrayBuffer()), "xlsx");
    const cells = book.model.sheets[0]!.rows.flat().filter((c) => c?.f);
    expect(cells.some((c) => c!.f!.startsWith("SUM("))).toBe(true);
    const total = book.model.sheets[0]!.rows.find((r) => r[0]?.v === "Total income");
    expect(total?.[1]?.v).toBe(58000);
  });

  it("search matches names, descriptions and file types, within a category", () => {
    expect(searchTemplates(TEMPLATES, "budget", "All").map((t) => t.id)).toContain("budget");
    expect(searchTemplates(TEMPLATES, "workbook", "Money").every((t) => t.kind === "spreadsheet")).toBe(true);
    expect(searchTemplates(TEMPLATES, "", "Study").every((t) => t.category === "Study")).toBe(true);
  });
});
