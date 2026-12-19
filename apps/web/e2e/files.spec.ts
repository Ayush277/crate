import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const mod = process.platform === "darwin" ? "Meta" : "Control";
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

const sample = [
  { name: "Lease agreement.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7\n%%EOF\n") },
  { name: "Q3 vendor invoices.csv", mimeType: "text/csv", buffer: Buffer.from("name,amount\nA,1\nB,2\n") },
  { name: "orders.json", mimeType: "application/json", buffer: Buffer.from('{"ok":true}') },
  { name: "invoice.pdf", mimeType: "application/pdf", buffer: PNG },
];

async function openLibrary(page: Page) {
  await page.goto("/app/library/");
  await expect(page.locator("main h2").first()).toHaveText("Library");
  await expect(page.getByText("Opening your library…")).toBeHidden();
}

async function addFiles(page: Page, files = sample) {
  await page.getByTestId("file-input").setInputFiles(files);
  const tray = page.getByRole("region", { name: "Import" });
  await expect(tray).toContainText(`Added ${files.length}`);
  return tray;
}

const grid = (page: Page, name = "Library") => page.getByRole("grid", { name });
const row = (page: Page, name: string, g = grid(page)) => g.getByRole("row").filter({ hasText: name });


test.describe("library", () => {
  test("imports files, identifies them by content and keeps them after a reload", async ({ page }) => {
    await openLibrary(page);
    await expect(page.getByRole("heading", { name: "Add your first files" })).toBeVisible();
    const tray = await addFiles(page);
    await expect(tray).toContainText("Named .pdf but contains a PNG image.");

    await expect(row(page, "Lease agreement.pdf")).toContainText("PDF document");
    await expect(row(page, "Q3 vendor invoices.csv")).toContainText("CSV");
    await expect(row(page, "invoice.pdf")).toContainText("PNG image");

    await page.reload();
    await expect(grid(page).locator("[data-item-id]")).toHaveCount(4);
    await expect(page.locator("main")).toContainText("4 files");

    await page.getByRole("navigation", { name: "Workspace" }).getByRole("link", { name: "Home" }).click();
    await expect(page.getByRole("grid", { name: "Recently added" }).locator("[data-item-id]")).toHaveCount(4);
  });

  test("renames with F2, refusing names already in use", async ({ page }) => {
    await openLibrary(page);
    await addFiles(page);
    await row(page, "orders.json").click();
    await page.keyboard.press("F2");
    const dialog = page.getByRole("dialog", { name: "Rename file" });
    const input = dialog.getByLabel("Name");
    await expect(input).toHaveValue("orders.json");
    await input.fill("invoice.pdf");
    await dialog.getByRole("button", { name: "Rename" }).click();
    await expect(dialog.getByRole("alert")).toHaveText("Something named “invoice.pdf” is already here.");
    await input.fill("orders-2026.json");
    await page.keyboard.press("Enter");
    await expect(dialog).toBeHidden();
    await expect(row(page, "orders-2026.json")).toBeVisible();
    await expect(row(page, "orders-2026.json")).toBeFocused();
  });

  test("folders: create, move into, open, and navigate back with the breadcrumb", async ({ page }) => {
    await openLibrary(page);
    await addFiles(page);
    await page.keyboard.press("Alt+Shift+KeyN");
    const dialog = page.getByRole("dialog", { name: "New folder" });
    await dialog.getByLabel("Folder name").fill("Contracts");
    await page.keyboard.press("Enter");
    await expect(row(page, "Contracts")).toContainText("Folder");

    // Select two files with Shift+Arrow, then move them from the actions menu.
    await row(page, "Lease agreement.pdf").click();
    await page.keyboard.press("Shift+ArrowDown");
    await expect(page.getByRole("toolbar", { name: "Selection" })).toContainText("2 selected");
    await page.keyboard.press("Shift+F10");
    await page.getByRole("menuitem", { name: "Move to…" }).click();
    const move = page.getByRole("dialog", { name: "Move 2 items" });
    await move.getByText("Contracts").click();
    await move.getByRole("button", { name: "Move here" }).click();
    await expect(page.getByRole("status")).toContainText("Moved 2 items to Contracts.");
    await expect(grid(page).locator("[data-item-id]")).toHaveCount(3);

    await row(page, "Contracts").click();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/app\/library\/\?folder=/);
    await expect(page.locator("header h1")).toHaveText("Contracts");
    await expect(page.getByRole("tab", { name: "Contracts" })).toHaveAttribute("aria-selected", "true");
    await expect(grid(page, "Contracts").locator("[data-item-id]")).toHaveCount(2);

    await page.getByRole("navigation", { name: "Folder path" }).getByRole("link", { name: "Library" }).click();
    await expect(page).toHaveURL(/\/app\/library\/$/);
  });

  test("trash: undo, restore, delete forever and empty", async ({ page }) => {
    await openLibrary(page);
    await addFiles(page);
    await row(page, "orders.json").click();
    await page.keyboard.press("Delete");
    await expect(page.getByRole("status")).toContainText("Moved “orders.json” to Trash.");
    await page.getByRole("status").getByRole("button", { name: "Undo" }).click();
    await expect(row(page, "orders.json")).toBeVisible();

    await row(page, "orders.json").click();
    await page.keyboard.press("Delete");
    await row(page, "invoice.pdf").click();
    await page.keyboard.press("Delete");
    await expect(grid(page).locator("[data-item-id]")).toHaveCount(2);

    await page.goto("/app/trash/");
    const trash = grid(page, "Trash");
    await expect(trash.locator("[data-item-id]")).toHaveCount(2);
    await row(page, "orders.json", trash).click();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("status")).toContainText("Restored 1 item.");
    await expect(trash.locator("[data-item-id]")).toHaveCount(1);

    await row(page, "invoice.pdf", trash).click();
    await page.keyboard.press("Delete");
    const confirm = page.getByRole("dialog", { name: "Delete “invoice.pdf” forever?" });
    await expect(confirm).toContainText("can't be undone");
    await confirm.getByRole("button", { name: "Cancel" }).click();
    await expect(trash.locator("[data-item-id]")).toHaveCount(1);

    await page.getByRole("button", { name: "Empty Trash" }).click();
    await page.getByRole("dialog", { name: "Empty Trash?" }).getByRole("button", { name: "Empty Trash" }).click();
    await expect(page.getByRole("heading", { name: "Trash is empty" })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { name: "Trash is empty" })).toBeVisible();
  });

  test("star, open, recent and download the original bytes", async ({ page }) => {
    await openLibrary(page);
    await addFiles(page);
    await row(page, "Q3 vendor invoices.csv").click({ button: "right" });
    await page.getByRole("menuitem", { name: "Star" }).click();
    // The star is saved once the row shows it; a full page load before then could cut the write short.
    await expect(row(page, "Q3 vendor invoices.csv").getByLabel("Starred")).toBeVisible();
    await page.goto("/app/starred/");
    await expect(grid(page, "Starred").locator("[data-item-id]")).toHaveCount(1);

    await row(page, "Q3 vendor invoices.csv", grid(page, "Starred")).dblclick();
    await expect(page).toHaveURL(/\/app\/file\/\?id=/);
    await expect(page.locator("main h2").first()).toHaveText("Q3 vendor invoices.csv");
    const preview = page.getByRole("region", { name: "Preview" });
    await expect(preview.getByRole("grid", { name: "Table in Q3 vendor invoices.csv" })).toContainText("amount");
    await page.getByRole("button", { name: "Details", exact: true }).click();
    await expect(page.getByRole("complementary", { name: "Details" })).toContainText("SHA-256");

    const [download] = await Promise.all([page.waitForEvent("download"), page.locator("main").getByRole("button", { name: "Download", exact: true }).first().click()]);
    expect(download.suggestedFilename()).toBe("Q3 vendor invoices.csv");
    const body = await (await download.createReadStream()).toArray();
    expect(Buffer.concat(body).toString()).toBe("name,amount\nA,1\nB,2\n");

    await page.goto("/app/recent/");
    await expect(row(page, "Q3 vendor invoices.csv", grid(page, "Recent"))).toBeVisible();
  });

  test("duplicate and open in a new tab", async ({ page }) => {
    await openLibrary(page);
    await addFiles(page);
    await row(page, "orders.json").click({ button: "right" });
    await page.getByRole("menuitem", { name: "Duplicate" }).click();
    await expect(page.getByRole("status")).toContainText("Created “orders copy.json”.");
    await expect(row(page, "orders copy.json")).toContainText("JSON");

    await row(page, "orders copy.json").click({ button: "right" });
    await page.getByRole("menuitem", { name: "Open in new tab" }).click();
    const tabs = page.getByRole("tablist", { name: "Open tabs" });
    await expect(tabs.getByRole("tab")).toHaveCount(2);
    await expect(tabs.getByRole("tab", { name: "orders copy.json" })).toHaveAttribute("aria-selected", "true");
    await expect(page).toHaveURL(/\/app\/file\/\?id=/);
  });

  test("search, type filter and sorting", async ({ page }) => {
    await openLibrary(page);
    await addFiles(page);
    await page.getByRole("searchbox", { name: "Search all files" }).fill("invoice");
    const results = page.getByRole("grid", { name: "Search results" });
    await expect(results.locator("[data-item-id]")).toHaveCount(2);
    await page.getByRole("searchbox", { name: "Search all files" }).fill("nothing-like-this");
    await expect(page.getByRole("heading", { name: "Nothing found for “nothing-like-this”" })).toBeVisible();
    await page.getByRole("searchbox", { name: "Search all files" }).fill("");

    await page.getByRole("button", { name: "Filter by type" }).click();
    await page.getByRole("menuitemcheckbox", { name: "Spreadsheets" }).click();
    await page.keyboard.press("Escape");
    await expect(grid(page).locator("[data-item-id]")).toHaveCount(1);
    await page.getByRole("button", { name: /Filter by type, 1 selected/ }).click();
    await page.getByRole("menuitemcheckbox", { name: "Clear filter" }).click();
    await page.keyboard.press("Escape");
    await expect(grid(page).locator("[data-item-id]")).toHaveCount(4);

    await grid(page).getByRole("button", { name: "Size" }).click();
    await expect(grid(page).getByRole("columnheader", { name: "Size" })).toHaveAttribute("aria-sort", "descending");
    await expect(grid(page).locator("[data-item-id]").first()).toContainText("Q3 vendor invoices.csv");
  });

  test("drop and paste add files; the palette finds and opens them", async ({ page }) => {
    await openLibrary(page);
    await page.evaluate(() => {
      const dt = new DataTransfer();
      dt.items.add(new File(["dropped"], "dropped.txt", { type: "text/plain" }));
      window.dispatchEvent(new DragEvent("dragenter", { dataTransfer: dt, bubbles: true }));
      window.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
    });
    await expect(row(page, "dropped.txt")).toBeVisible();
    await page.locator("main").click({ position: { x: 5, y: 5 } });
    await page.evaluate(() => {
      const dt = new DataTransfer();
      dt.items.add(new File(["pasted"], "pasted.md", { type: "text/markdown" }));
      window.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    await expect(row(page, "pasted.md")).toContainText("Markdown");

    await page.keyboard.press(`${mod}+k`);
    await page.keyboard.type("pasted");
    await expect(page.getByRole("option", { name: /pasted\.md/ })).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/app\/file\/\?id=/);
    await expect(page.getByRole("tab", { name: "pasted.md" })).toHaveAttribute("aria-selected", "true");
  });

  test("Settings shows library usage and can erase everything", async ({ page }) => {
    await openLibrary(page);
    await addFiles(page);
    await page.goto("/app/settings/storage/");
    await expect(page.getByTestId("library-usage")).toContainText("4 files");
    await page.getByRole("button", { name: "Erase…" }).click();
    const dialog = page.getByRole("dialog", { name: "Erase all files?" });
    await expect(dialog).toContainText("4 files and 0 folders");
    await dialog.getByRole("button", { name: "Erase everything" }).click();
    await expect(page.getByTestId("library-usage")).toContainText("0 files");
    await page.goto("/app/library/");
    await expect(page.getByRole("heading", { name: "Add your first files" })).toBeVisible();
  });
});

test.describe("accessibility with files", () => {
  for (const view of ["list", "grid"] as const) {
    for (const theme of ["light", "dark"] as const) {
      test(`library ${view} view (${theme})`, async ({ page }) => {
        await page.goto("/app/library/");
        await page.evaluate(([t, v]) => localStorage.setItem("crate.prefs.v1", JSON.stringify({ theme: t, libraryView: v })), [theme, view] as const);
        await openLibrary(page);
        await addFiles(page);
        await row(page, "orders.json").click();
        const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
        const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
        expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
      });
    }
  }

  test("file page and trash", async ({ page }) => {
    await openLibrary(page);
    await addFiles(page);
    await row(page, "invoice.pdf").dblclick();
    await expect(page.getByRole("region", { name: "Preview" })).toBeVisible();
    for (const path of [page.url(), "/app/trash/"]) {
      await page.goto(path);
      if (path === "/app/trash/") await expect(page.getByRole("heading", { name: "Trash is empty" })).toBeVisible();
      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
      const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
      expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), path).toEqual([]);
    }
  });
});

test.describe("library on mobile @mobile", () => {
  test("import and open a file on a phone", async ({ page }) => {
    await openLibrary(page);
    await addFiles(page, sample.slice(0, 2));
    await page.getByRole("button", { name: "Dismiss import summary" }).click();
    await row(page, "Lease agreement.pdf").dblclick();
    // This sample is only a PDF header, so the viewer explains it can't be opened.
    await expect(page.getByRole("region", { name: "Preview" }).getByRole("alert")).toContainText("This PDF");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
