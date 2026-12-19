import AxeBuilder from "@axe-core/playwright";
import { degrees, PDFDocument, StandardFonts } from "@cantoo/pdf-lib";
import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

type Fixture = { name: string; mimeType: string; buffer: Buffer };

/** A real PDF: one upright page and, optionally, one with /Rotate 90. */
async function makePdf(title: string, rotated = false): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  doc.addPage([612, 792]).drawText(title, { x: 72, y: 700, size: 24, font });
  const second = doc.addPage([612, 792]);
  second.drawText(`${title}, page two`, { x: 72, y: 700, size: 24, font });
  if (rotated) second.setRotation(degrees(90));
  return Buffer.from(await doc.save());
}

const pdf = async (name: string, title: string, rotated = false): Promise<Fixture> => ({ name, mimeType: "application/pdf", buffer: await makePdf(title, rotated) });

async function open(page: Page) {
  await page.goto("/app/library/");
  await expect(page.getByText("Opening your library…")).toBeHidden();
}

async function add(page: Page, files: Fixture[]) {
  await page.getByTestId("file-input").setInputFiles(files);
  await expect(page.getByRole("region", { name: "Import" })).toContainText(`Added ${files.length}`);
}

async function view(page: Page, name: string) {
  await page.getByRole("grid", { name: "Library" }).getByRole("row").filter({ hasText: name }).dblclick();
  await page.waitForURL(/\/app\/file\//);
  await expect(page.locator("main h2[title]")).toHaveText(name);
  await expect(page.locator('[data-page="1"] canvas')).toBeVisible();
}

const tools = (page: Page) => page.getByRole("toolbar", { name: "Annotation tools" });
const status = (page: Page) => page.getByTestId("annotation-status");
const marks = (page: Page, n: number) => page.locator(`[data-annotation-layer="${n}"] [data-annotation]`);

async function annotate(page: Page) {
  await page.getByRole("radio", { name: "Annotate" }).click();
  await expect(tools(page)).toBeVisible();
  await expect(status(page)).not.toHaveText("Loading annotations…");
}

async function pick(page: Page, tool: string) {
  if (["Rectangle", "Ellipse", "Line", "Arrow", "Highlight an area", "Underline", "Strike through"].includes(tool)) {
    await tools(page).getByRole("button", { name: /^Shapes/ }).click();
    await page.getByRole("menuitem", { name: tool, exact: true }).click();
  } else {
    await tools(page).getByRole("button", { name: tool, exact: true }).click();
  }
}

/** Drags across a page, with positions as fractions of the page's width and height. */
async function drag(page: Page, n: number, from: [number, number], to: [number, number]) {
  const p = page.locator(`[data-page="${n}"]`);
  await p.scrollIntoViewIfNeeded();
  const box = (await p.boundingBox())!;
  await page.mouse.move(box.x + box.width * from[0], box.y + box.height * from[1]);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * to[0], box.y + box.height * to[1], { steps: 8 });
  await page.mouse.up();
}

async function clickAt(page: Page, n: number, at: [number, number]) {
  const box = (await page.locator(`[data-page="${n}"]`).boundingBox())!;
  await page.mouse.click(box.x + box.width * at[0], box.y + box.height * at[1]);
}

/** Where an annotation sits, as fractions of its page: the same at any zoom if it's aligned. */
async function placeOf(page: Page, n: number, index = 0) {
  const p = (await page.locator(`[data-page="${n}"]`).boundingBox())!;
  const m = (await marks(page, n).nth(index).boundingBox())!;
  return [(m.x - p.x) / p.width, (m.y - p.y) / p.height, m.width / p.width, m.height / p.height];
}

function expectSamePlace(a: number[], b: number[]) {
  a.forEach((v, i) => expect(v).toBeCloseTo(b[i]!, 2));
}

async function saved(page: Page) {
  await expect(status(page)).toHaveText("Saved in Crate", { timeout: 10_000 });
}

test.describe("PDF annotations", () => {
  test("annotations stay aligned through zoom and rotation, persist, and stay with their own PDF", async ({ page }) => {
    await open(page);
    await add(page, [await pdf("report.pdf", "Quarterly report", true)]);
    // A different PDF with the same name, in another folder.
    await page.getByRole("button", { name: "New folder" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Create" }).click();
    await page.getByRole("grid", { name: "Library" }).getByRole("row").filter({ hasText: "New folder" }).dblclick();
    await add(page, [await pdf("report.pdf", "Another report")]);
    await page.getByRole("link", { name: "Library" }).first().click();

    await view(page, "report.pdf");
    await annotate(page);
    await pick(page, "Pen");
    await drag(page, 1, [0.2, 0.3], [0.5, 0.35]);
    await pick(page, "Rectangle");
    await drag(page, 2, [0.3, 0.2], [0.6, 0.4]);
    await saved(page);
    await expect(marks(page, 1)).toHaveCount(1);
    await expect(marks(page, 2)).toHaveCount(1);

    const pen = await placeOf(page, 1);
    const box = await placeOf(page, 2);
    // Drawn where the pointer went, on the upright page and on the rotated one.
    expect(pen[0]).toBeCloseTo(0.2, 1);
    expect(box[0]).toBeCloseTo(0.3, 1);
    expect(box[1]).toBeCloseTo(0.2, 1);

    for (let i = 0; i < 2; i++) await page.getByRole("button", { name: "Zoom in" }).click();
    expectSamePlace(await placeOf(page, 1), pen);
    await page.setViewportSize({ width: 1000, height: 700 });
    await page.getByRole("button", { name: "Fit width" }).click();
    expectSamePlace(await placeOf(page, 1), pen);

    await page.reload();
    await expect(page.locator('[data-page="1"] canvas')).toBeVisible();
    await expect(marks(page, 1)).toHaveCount(1);
    expectSamePlace(await placeOf(page, 1), pen);
    await page.locator('[data-page="2"]').scrollIntoViewIfNeeded();
    await expect(marks(page, 2)).toHaveCount(1);
    expectSamePlace(await placeOf(page, 2), box);

    // The other report.pdf has none of them.
    await page.getByRole("link", { name: "Library" }).first().click();
    await page.getByRole("grid", { name: "Library" }).getByRole("row").filter({ hasText: "New folder" }).dblclick();
    await view(page, "report.pdf");
    await expect(page.locator('[data-page="1"] [data-annotation-layer]')).toBeAttached();
    await expect(marks(page, 1)).toHaveCount(0);
  });

  test("every tool: draw, erase, undo, redo, select, move, delete, text and sticky notes", async ({ page }) => {
    await open(page);
    await add(page, [await pdf("notes.pdf", "Notes")]);
    await view(page, "notes.pdf");
    await annotate(page);

    for (const tool of ["Pen", "Marker", "Highlighter"]) {
      await pick(page, tool);
      await drag(page, 1, [0.1, 0.5], [0.4, 0.5]);
    }
    for (const shape of ["Ellipse", "Line", "Arrow", "Highlight an area", "Underline", "Strike through"]) {
      await pick(page, shape);
      await drag(page, 1, [0.5, 0.6], [0.8, 0.7]);
    }
    await expect(marks(page, 1)).toHaveCount(9);

    await tools(page).getByRole("button", { name: "Undo" }).click();
    await expect(marks(page, 1)).toHaveCount(8);
    await tools(page).getByRole("button", { name: "Redo" }).click();
    await expect(marks(page, 1)).toHaveCount(9);

    // The eraser removes whole marks it passes over.
    await pick(page, "Eraser");
    await drag(page, 1, [0.25, 0.45], [0.25, 0.55]);
    await expect(marks(page, 1)).toHaveCount(6);
    await tools(page).getByRole("button", { name: "Undo" }).click();
    await expect(marks(page, 1)).toHaveCount(9);

    // Back to just the pen stroke, then select, move by dragging, and delete with the keyboard.
    for (let i = 0; i < 8; i++) await tools(page).getByRole("button", { name: "Undo" }).click();
    await expect(marks(page, 1)).toHaveCount(1);
    const before = await placeOf(page, 1);
    await pick(page, "Select and move");
    await drag(page, 1, [0.25, 0.5], [0.25, 0.7]);
    const after = await placeOf(page, 1);
    expect(after[1]! - before[1]!).toBeCloseTo(0.2, 1);
    expect(after[0]).toBeCloseTo(before[0]!, 2);
    await page.getByRole("region", { name: /^Pages of/ }).focus();
    await page.keyboard.press("Delete");
    await expect(marks(page, 1)).toHaveCount(0);
    await page.keyboard.press(`${process.platform === "darwin" ? "Meta" : "Control"}+z`);
    await expect(marks(page, 1)).toHaveCount(1);

    // Text, then a sticky note readable in view mode.
    await pick(page, "Text");
    await clickAt(page, 1, [0.15, 0.2]);
    await page.getByRole("textbox", { name: "Annotation text" }).fill("Totals checked");
    await page.keyboard.press("Enter");
    await expect(page.locator('[data-annotation-layer="1"] [data-kind="text"]')).toHaveText("Totals checked");
    await pick(page, "Sticky note");
    await clickAt(page, 1, [0.8, 0.15]);
    await page.getByRole("textbox", { name: "Note text" }).fill("Ask about row 4");
    await page.getByRole("dialog", { name: "Sticky note" }).getByRole("button", { name: "Done" }).click();
    await saved(page);

    expect((await new AxeBuilder({ page }).include("section[aria-label='Preview']").analyze()).violations).toEqual([]);

    await page.getByRole("radio", { name: "View" }).click();
    await expect(tools(page)).toBeHidden();
    await page.getByRole("button", { name: "Note: Ask about row 4" }).click();
    await expect(page.getByRole("dialog", { name: "Sticky note" })).toContainText("Ask about row 4");
  });

  test("a failed save is shown, keeps the work, and can be retried", async ({ page }) => {
    await open(page);
    await add(page, [await pdf("fragile.pdf", "Fragile")]);
    await view(page, "fragile.pdf");
    await annotate(page);
    await page.evaluate(() => {
      const put = IDBObjectStore.prototype.put;
      (window as unknown as { __restore: () => void }).__restore = () => (IDBObjectStore.prototype.put = put);
      IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...args: Parameters<typeof put>) {
        if (this.name === "annotations") throw new DOMException("Disk full", "QuotaExceededError");
        return put.apply(this, args);
      };
    });
    await pick(page, "Pen");
    await drag(page, 1, [0.2, 0.2], [0.6, 0.3]);
    await expect(status(page)).toHaveText("Not saved");
    await expect(marks(page, 1)).toHaveCount(1);
    await page.evaluate(() => (window as unknown as { __restore: () => void }).__restore());
    await tools(page).getByRole("button", { name: "Try again" }).click();
    await saved(page);
    await page.reload();
    await expect(marks(page, 1)).toHaveCount(1);
  });

  test("exports a separate annotated copy; the original is untouched", async ({ page }) => {
    const original = await pdf("contract.pdf", "Contract");
    await open(page);
    await add(page, [original]);
    await view(page, "contract.pdf");
    await annotate(page);
    await pick(page, "Rectangle");
    await drag(page, 1, [0.2, 0.3], [0.6, 0.5]);
    await pick(page, "Sticky note");
    await clickAt(page, 1, [0.8, 0.1]);
    await page.getByRole("textbox", { name: "Note text" }).fill("Sign here");
    await page.getByRole("dialog", { name: "Sticky note" }).getByRole("button", { name: "Done" }).click();
    await saved(page);

    await tools(page).getByRole("button", { name: "Copy…" }).click();
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("menuitem", { name: "Download a copy" }).click()]);
    expect(download.suggestedFilename()).toBe("contract (annotated).pdf");
    const copy = await PDFDocument.load(await readFile((await download.path())!));
    expect(copy.getPageCount()).toBe(2);
    expect(copy.getPage(0).node.Annots()?.size()).toBe(1);

    // The original's bytes are exactly what was imported.
    await page.getByRole("radio", { name: "View" }).click();
    const [orig] = await Promise.all([page.waitForEvent("download"), page.locator("main").getByRole("button", { name: "Download", exact: true }).first().click()]);
    expect(Buffer.from(await readFile((await orig.path())!)).equals(original.buffer)).toBe(true);

    // The copy saved to the library shows the rectangle when drawn by PDF.js.
    await annotate(page);
    await tools(page).getByRole("button", { name: "Copy…" }).click();
    await page.getByRole("menuitem", { name: "Save a copy to the library" }).click();
    await expect(page.getByText("Saved “contract (annotated).pdf” to the library.")).toBeVisible();
    await page.getByRole("link", { name: "Library" }).first().click();
    await view(page, "contract (annotated).pdf");
    await expect(marks(page, 1)).toHaveCount(0);
    await page.getByRole("button", { name: "Fit width" }).click();
    const red = await page.locator('[data-page="1"] canvas').evaluate(async (c: HTMLCanvasElement) => {
      // Wait for PDF.js to finish drawing, then look along the rectangle's left edge (x = 20 %).
      for (let i = 0; i < 50; i++) {
        const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
        if (d.some((v, j) => j % 4 === 0 && v < 200)) break;
        await new Promise((r) => setTimeout(r, 100));
      }
      const ctx = c.getContext("2d")!;
      const x = Math.round(c.width * 0.2);
      const y = Math.round(c.height * 0.4);
      const d = ctx.getImageData(x - 6, y, 12, 1).data;
      for (let i = 0; i < d.length; i += 4) if (d[i]! > 180 && d[i + 1]! < 120 && d[i + 2]! < 120) return true;
      return false;
    });
    expect(red).toBe(true);
  });
});
