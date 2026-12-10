import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import * as XLSX from "xlsx";

type Fixture = { name: string; mimeType: string; buffer: Buffer };
const mod = process.platform === "darwin" ? "Meta" : "Control";

async function open(page: Page) {
  await page.goto("/app/library/");
  await expect(page.getByText("Opening your library…")).toBeHidden();
}

async function add(page: Page, files: Fixture[]) {
  await page.getByTestId("file-input").setInputFiles(files);
  await expect(page.getByRole("region", { name: "Import" })).toContainText(`Added ${files.length}`);
}

async function openFile(page: Page, name: string) {
  await page.getByRole("grid", { name: "Library" }).getByRole("row").filter({ hasText: name }).dblclick();
  await page.waitForURL(/\/app\/file\//);
  await expect(page.locator("main h2.text-xl")).toHaveText(name);
  return page.getByRole("region", { name: "Preview" });
}

const status = (page: Page) => page.getByTestId("save-status");

async function download(page: Page, menu: string, item: string) {
  await page.getByRole("button", { name: menu }).click();
  const [d] = await Promise.all([page.waitForEvent("download"), page.getByRole("menuitem", { name: item }).click()]);
  return { name: d.suggestedFilename(), bytes: await readFile((await d.path())!) };
}

function workbook(): Buffer {
  const ws = XLSX.utils.aoa_to_sheet([
    ["Item", "Qty", "Price"],
    ["Pens", 4, 1.5],
    ["Paper", 2, 6],
  ]);
  ws["D1"] = { t: "s", v: "Total" };
  ws["D2"] = { t: "n", f: "B2*C2", v: 6 };
  ws["D3"] = { t: "n", f: "B3*C3", v: 12 };
  ws["!ref"] = "A1:D3";
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Orders");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

test.describe("editing", () => {
  test("Crate document: write, autosave, reload, export to Word and Markdown, re-import", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: "New", exact: true }).click();
    await page.getByRole("menuitem", { name: "Document" }).click();
    await page.waitForURL(/\/app\/file\//);
    await expect(page.locator("main h2.text-xl")).toHaveText("Untitled document.cratedoc");

    const doc = page.getByRole("textbox", { name: "Document Untitled document.cratedoc" });
    await doc.click();
    await page.getByLabel("Text style").selectOption("h1");
    await page.keyboard.type("Quarterly plan");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Ship the ");
    await page.keyboard.press(`${mod}+b`);
    await page.keyboard.type("viewers");
    await page.keyboard.press(`${mod}+b`);
    await page.keyboard.type(" first.");
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "Numbered list" }).click();
    await page.keyboard.type("Spreadsheets");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Documents");
    await expect(status(page)).toHaveText("Saved", { timeout: 10_000 });
    expect((await new AxeBuilder({ page }).include("section[aria-label='Preview']").analyze()).violations).toEqual([]);

    await page.reload();
    await expect(doc.locator("h1")).toHaveText("Quarterly plan");
    await expect(doc.locator("strong")).toHaveText("viewers");
    await expect(doc.locator("ol li")).toHaveCount(2);

    const md = await download(page, "Export", "Markdown (.md)");
    expect(md.name).toBe("Untitled document.md");
    expect(md.bytes.toString()).toBe("# Quarterly plan\n\nShip the **viewers** first.\n\n1.  Spreadsheets\n2.  Documents\n");

    const word = await download(page, "Export", "Word document (.docx)");
    expect(word.name).toBe("Untitled document.docx");
    await page.goto("/app/library/");
    await add(page, [{ name: "plan.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", buffer: word.bytes }]);
    const preview = await openFile(page, "plan.docx");
    await expect(preview.getByRole("document").locator("h1")).toHaveText("Quarterly plan");
    await expect(preview.getByRole("document").locator("ol li")).toHaveCount(2);
    await preview.getByRole("button", { name: "Convert to Crate document" }).click();
    await expect(page.locator("main h2.text-xl")).toHaveText("plan.cratedoc");
    await expect(page.getByRole("textbox", { name: "Document plan.cratedoc" }).locator("strong")).toHaveText("viewers");
  });

  test("text: edit, keep CRLF line endings, view the saved result", async ({ page }) => {
    await open(page);
    await add(page, [{ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("line one\r\nline two\r\n") }]);
    const p = await openFile(page, "notes.txt");
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    const editor = p.getByRole("textbox", { name: "Edit notes.txt" });
    await editor.click();
    await page.keyboard.press(`${mod}+End`);
    await page.keyboard.type("line three");
    await expect(status(page)).toHaveText("Saved", { timeout: 10_000 });
    await page.getByRole("button", { name: "Done" }).click();
    await expect(p.getByRole("textbox", { name: "Contents of notes.txt" })).toContainText("line three");
    const [d] = await Promise.all([page.waitForEvent("download"), page.locator("main").getByRole("button", { name: "Download", exact: true }).first().click()]);
    expect((await readFile((await d.path())!)).toString()).toBe("line one\r\nline two\r\nline three");
  });

  test("CSV: edit cells by keyboard, sort, undo, and save with the same delimiter", async ({ page }) => {
    await open(page);
    await add(page, [{ name: "stock.csv", mimeType: "text/csv", buffer: Buffer.from("item;qty\nPens;4\nPaper;2\n") }]);
    const p = await openFile(page, "stock.csv");
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    const grid = p.getByRole("grid", { name: "Sheet CSV in stock.csv" });
    await grid.focus();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.type("40");
    await page.keyboard.press("Enter");
    await expect(p.getByLabel("Selected cell")).toHaveText("B3");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("Enter");
    await page.keyboard.press(`${mod}+a`);
    await page.keyboard.type("Paper, A4");
    await page.keyboard.press("Enter");
    await expect(status(page)).toHaveText("Saved", { timeout: 10_000 });

    await page.getByRole("button", { name: "Sort column A A to Z" }).click();
    await expect(grid.getByRole("row").nth(2)).toContainText("Paper, A4");
    await p.getByRole("toolbar").getByRole("button", { name: "Undo" }).click();
    await expect(grid.getByRole("row").nth(2)).toContainText("Pens");
    await expect(status(page)).toHaveText("Saved", { timeout: 10_000 });

    await page.getByRole("button", { name: "Done" }).click();
    await expect(p.getByRole("grid", { name: "Table in stock.csv" })).toContainText("Paper, A4");
    const [d] = await Promise.all([page.waitForEvent("download"), page.locator("main").getByRole("button", { name: "Download", exact: true }).first().click()]);
    expect((await readFile((await d.path())!)).toString()).toBe("item;qty\nPens;40\nPaper, A4;2\n");
  });

  test("workbook: read-only with fidelity notes, edit a copy, export keeps formulas", async ({ page }) => {
    await open(page);
    await add(page, [{ name: "orders.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: workbook() }]);
    const p = await openFile(page, "orders.xlsx");
    await expect(p.getByRole("grid", { name: "Sheet Orders in orders.xlsx" })).toHaveAttribute("aria-readonly", "true");
    await expect(p.getByRole("note").first()).toContainText("Not kept from this file: Fonts, colours, fills and borders");
    await expect(p).toContainText("2 cells have formulas");
    await expect(page.getByRole("button", { name: "Edit", exact: true })).toHaveCount(0);

    await p.getByRole("button", { name: "Edit a copy" }).click();
    await expect(page.locator("main h2.text-xl")).toHaveText("orders (edited).xlsx");
    const grid = page.getByRole("grid", { name: "Sheet Orders in orders (edited).xlsx" });
    await grid.getByRole("gridcell", { name: "4", exact: true }).click();
    await page.keyboard.type("10");
    await page.keyboard.press("Enter");
    await expect(status(page)).toHaveText("Saved", { timeout: 10_000 });
    expect((await new AxeBuilder({ page }).include("section[aria-label='Preview']").analyze()).violations).toEqual([]);

    const x = await download(page, "Export", "Excel workbook (.xlsx)");
    const ws = XLSX.read(x.bytes).Sheets.Orders!;
    expect(ws.B2).toMatchObject({ v: 10 });
    expect(ws.D2).toMatchObject({ f: "B2*C2" });

    await page.goto("/app/library/");
    await expect(page.getByRole("grid", { name: "Library" })).toContainText("orders.xlsx");
    const original = await openFile(page, "orders.xlsx");
    await expect(original.getByRole("gridcell", { name: "4", exact: true })).toBeVisible();
  });

  test("recovers unsaved changes after the tab closes unexpectedly", async ({ page, context }) => {
    await open(page);
    await add(page, [{ name: "draft.md", mimeType: "text/markdown", buffer: Buffer.from("# Draft\n") }]);
    const p = await openFile(page, "draft.md");
    const url = page.url();
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await p.getByRole("textbox", { name: "Edit draft.md" }).click();
    await page.keyboard.press(`${mod}+End`);
    await page.keyboard.type("Unsaved thought");
    await page.waitForTimeout(150); // the draft is written; the autosave (0.8 s) hasn't run
    await page.close({ runBeforeUnload: false });

    const next = await context.newPage();
    await next.goto(url);
    await next.getByRole("button", { name: "Edit", exact: true }).click();
    const prompt = next.getByRole("alertdialog", { name: "Recover unsaved changes?" });
    await expect(prompt).toBeVisible();
    await prompt.getByRole("button", { name: "Restore changes" }).click();
    await expect(next.getByRole("textbox", { name: "Edit draft.md" })).toContainText("Unsaved thought");
    await expect(next.getByTestId("save-status")).toHaveText("Saved", { timeout: 10_000 });
    await next.getByRole("button", { name: "Done" }).click();
    await expect(next.getByRole("region", { name: "Preview" }).getByRole("document")).toContainText("Unsaved thought");
  });

  test("never overwrites a save from another tab; keeps both versions", async ({ page, context }) => {
    await open(page);
    await add(page, [{ name: "shared.txt", mimeType: "text/plain", buffer: Buffer.from("base\n") }]);
    await openFile(page, "shared.txt");
    const url = page.url();
    const other = await context.newPage();
    await other.goto(url);
    for (const p of [page, other]) await p.getByRole("button", { name: "Edit", exact: true }).click();

    await page.getByRole("textbox", { name: "Edit shared.txt" }).click();
    await page.keyboard.type("A ");
    await expect(status(page)).toHaveText("Saved", { timeout: 10_000 });

    await other.getByRole("textbox", { name: "Edit shared.txt" }).click();
    await other.keyboard.type("B ");
    await expect(status(other)).toHaveText("Not saved: changed elsewhere", { timeout: 10_000 });
    await other.getByRole("button", { name: "Save my version as a copy" }).click();
    await expect(other.locator("main h2.text-xl")).toHaveText("shared copy.txt");
    const copy = other.getByRole("region", { name: "Preview" }).getByRole("textbox");
    await expect(copy).toContainText("B");
    await expect(copy).not.toContainText("A");
  });

  test("new spreadsheet from the command palette", async ({ page }) => {
    await open(page);
    await page.keyboard.press(`${mod}+k`);
    await page.getByRole("combobox").fill("New spreadsheet");
    await page.keyboard.press("Enter");
    await expect(page.locator("main h2.text-xl")).toHaveText("Untitled spreadsheet.xlsx");
    const grid = page.getByRole("grid", { name: "Sheet Sheet1 in Untitled spreadsheet.xlsx" });
    await grid.focus();
    await page.keyboard.type("Hello");
    await page.keyboard.press("Tab");
    await page.keyboard.type("42");
    await page.keyboard.press("Enter");
    await expect(status(page)).toHaveText("Saved", { timeout: 10_000 });
    await page.reload();
    await expect(page.getByRole("grid", { name: "Sheet Sheet1 in Untitled spreadsheet.xlsx" })).toContainText("Hello");
  });
});
