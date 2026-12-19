import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

type Fixture = { name: string; mimeType: string; buffer: Buffer };

/** A small, valid PDF with real xref offsets and one line of text per page. */
function makePdf(pages: string[]): Buffer {
  const objs: string[] = [];
  const kids = pages.map((_, i) => `${4 + i * 2} 0 R`).join(" ");
  objs.push("<< /Type /Catalog /Pages 2 0 R >>");
  objs.push(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
  objs.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  pages.forEach((text, i) => {
    const stream = `BT /F1 24 Tf 72 720 Td (${text}) Tj ET`;
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`);
    objs.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

/** Real PNG/JPEG/WebP bytes from the browser's own encoder. */
async function makeImages(page: Page): Promise<Fixture[]> {
  const encoded = await page.evaluate(async () => {
    const c = document.createElement("canvas");
    c.width = 120;
    c.height = 80;
    const g = c.getContext("2d")!;
    g.fillStyle = "#2c55b8";
    g.fillRect(0, 0, 120, 80);
    g.fillStyle = "#f59e6e";
    g.fillRect(20, 20, 40, 40);
    const out: Record<string, string> = {};
    for (const type of ["image/png", "image/jpeg", "image/webp"]) {
      const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), type, 0.9));
      const bytes = new Uint8Array(await blob.arrayBuffer());
      out[type] = btoa(String.fromCharCode(...bytes));
    }
    return out;
  });
  return [
    { name: "photo.png", mimeType: "image/png", buffer: Buffer.from(encoded["image/png"]!, "base64") },
    { name: "photo.jpg", mimeType: "image/jpeg", buffer: Buffer.from(encoded["image/jpeg"]!, "base64") },
    { name: "photo.webp", mimeType: "image/webp", buffer: Buffer.from(encoded["image/webp"]!, "base64") },
  ];
}

const GIF = Buffer.from("R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==", "base64");
const HOSTILE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="32" onload="window.__pwned=1"><script>window.__pwned=1</script><image href="http://127.0.0.1:9/beacon.png" width="1" height="1"/><rect width="64" height="32" fill="#2c55b8"/></svg>`;
const README = "# Project notes\n\n- [x] Import\n- [ ] Edit\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n<script>window.__pwned=1</script>\n\n![tracker](https://example.com/pixel.png)\n\n[link](https://example.com)\n";

const t = (name: string, mimeType: string, text: string): Fixture => ({ name, mimeType, buffer: Buffer.from(text) });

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
  const preview = page.getByRole("region", { name: "Preview" });
  await expect(preview.getByRole("status").filter({ hasText: /(Loading|Opening|Reading|Drawing).*…/ })).toHaveCount(0, { timeout: 15_000 });
  return preview;
}

test.describe("viewers", () => {
  test("PDF: renders pages, pages through and zooms", async ({ page }) => {
    await open(page);
    await add(page, [{ name: "two pages.pdf", mimeType: "application/pdf", buffer: makePdf(["First page", "Second page"]) }]);
    const p = await view(page, "two pages.pdf");
    await expect(p.getByText("of 2")).toBeVisible();
    const first = p.getByRole("img", { name: "Page 1" }).locator("canvas");
    await expect.poll(() => first.evaluate((c: HTMLCanvasElement) => c.width)).toBeGreaterThan(0);
    // Some ink was drawn: not every pixel is white.
    await expect
      .poll(() =>
        first.evaluate((c: HTMLCanvasElement) => {
          const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
          for (let i = 0; i < d.length; i += 4) if (d[i]! < 200) return true;
          return false;
        }),
      )
      .toBe(true);
    // The whole first page fits to begin with.
    await expect(p.getByRole("button", { name: "Fit page" })).toHaveAttribute("aria-pressed", "true");
    await p.getByRole("button", { name: "Next page" }).click();
    await expect(p.getByLabel("Page number")).toHaveValue("2");
    await p.getByRole("button", { name: "Zoom in" }).click();
    await expect(p.getByRole("button", { name: "Fit width" })).toHaveAttribute("aria-pressed", "false");
  });

  test("PDF: damaged and truncated files explain themselves", async ({ page }) => {
    await open(page);
    const good = makePdf(["Hello"]);
    await add(page, [
      { name: "garbage.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7\nthis is not a pdf at all") },
      { name: "cut.pdf", mimeType: "application/pdf", buffer: good.subarray(0, 40) },
    ]);
    for (const name of ["garbage.pdf", "cut.pdf"]) {
      const p = await view(page, name);
      await expect(p.getByRole("alert")).toContainText(/This PDF (is damaged|couldn't be opened)/);
      await expect(p.getByRole("button", { name: "Download original" })).toBeVisible();
      await page.goBack();
    }
  });

  test("images: PNG, JPEG, WebP and GIF decode with dimensions; corrupt ones explain", async ({ page }) => {
    await open(page);
    const images = await makeImages(page);
    await add(page, [...images, { name: "dot.gif", mimeType: "image/gif", buffer: GIF }, { name: "broken.png", mimeType: "image/png", buffer: images[0]!.buffer.subarray(0, 60) }]);
    for (const name of ["photo.png", "photo.jpg", "photo.webp"]) {
      const p = await view(page, name);
      await expect(p.getByRole("toolbar")).toContainText("120 × 80 px");
      await page.goBack();
    }
    let p = await view(page, "dot.gif");
    await expect(p.getByRole("toolbar")).toContainText("1 × 1 px");
    await page.goBack();
    p = await view(page, "broken.png");
    await expect(p.getByRole("alert")).toContainText("This image couldn't be decoded");
  });

  test("SVG: shown as an image, scripts and remote loads never run", async ({ page }) => {
    const remote: string[] = [];
    page.on("request", (r) => {
      if (!r.url().startsWith("http://localhost") && !r.url().startsWith("blob:") && !r.url().startsWith("data:")) remote.push(r.url());
    });
    await open(page);
    await add(page, [t("hostile.svg", "image/svg+xml", HOSTILE_SVG)]);
    const p = await view(page, "hostile.svg");
    await expect(p.getByRole("toolbar")).toContainText("64 × 32 px");
    expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
    await p.getByRole("button", { name: "Source" }).click();
    await expect(p.getByRole("note")).toContainText("Crate never runs them");
    await expect(p.getByRole("textbox", { name: "Source of hostile.svg" })).toContainText("<script>");
    expect(remote).toEqual([]);
  });

  test("Markdown: GFM preview without raw HTML or remote images; source view", async ({ page }) => {
    const remote: string[] = [];
    page.on("request", (r) => r.url().includes("example.com") && remote.push(r.url()));
    await open(page);
    await add(page, [t("README.md", "text/markdown", README)]);
    const p = await view(page, "README.md");
    const doc = p.getByRole("document", { name: "Preview of README.md" });
    await expect(doc.getByRole("heading", { name: "Project notes" })).toBeVisible();
    await expect(doc.getByRole("table")).toBeVisible();
    await expect(doc.getByRole("checkbox")).toHaveCount(2);
    await expect(doc.getByText("Remote image not loaded: tracker")).toBeVisible();
    await expect(doc.getByRole("link", { name: "link" })).toHaveAttribute("rel", /noopener/);
    await expect(doc.locator("script")).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
    await p.getByRole("button", { name: "Source" }).click();
    await expect(p.getByRole("textbox", { name: "Source of README.md" })).toContainText("# Project notes");
    expect(remote).toEqual([]);
  });

  test("text and code: open ready to edit; bad UTF-8 falls back", async ({ page }) => {
    await open(page);
    await add(page, [
      t("app.ts", "text/plain", "export const answer: number = 42;\n// done\n"),
      { name: "legacy.txt", mimeType: "text/plain", buffer: Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x0a]) },
    ]);
    let p = await view(page, "app.ts");
    const code = p.getByRole("textbox", { name: "Edit app.ts" });
    await expect(code).toContainText("export const answer");
    await expect(p.getByRole("toolbar")).toContainText("2 lines");
    await page.goBack();
    p = await view(page, "legacy.txt");
    await expect(p.getByRole("note")).toContainText("Windows-1252");
    await expect(p.getByRole("textbox", { name: "Edit legacy.txt" })).toContainText("café");
  });

  test("JSON, YAML, XML: keyboard tree for valid files, located errors for invalid ones", async ({ page }) => {
    await open(page);
    await add(page, [
      t("orders.json", "application/json", JSON.stringify({ orders: [{ id: 1, paid: true }, { id: 2, paid: null }], total: 2 })),
      t("broken.json", "application/json", '{\n  "a": 1,\n  "b": \n}'),
      t("config.yaml", "application/yaml", "name: crate\nports: [80, 443]\n"),
      t("broken.yaml", "application/yaml", "a: [1, 2\nb: 3\n"),
      t("feed.xml", "application/xml", '<feed version="2"><entry id="a">One</entry><entry id="b"/></feed>'),
      t("broken.xml", "application/xml", "<a>\n  <b>\n</a>\n"),
    ]);

    let p = await view(page, "orders.json");
    await expect(p.getByRole("toolbar")).toContainText("Valid JSON");
    const tree = p.getByRole("tree");
    const root = tree.getByRole("treeitem").first();
    await expect(root).toHaveAttribute("aria-expanded", "true");
    await root.focus();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowRight");
    await expect(tree.getByRole("treeitem", { name: /^0/ })).toBeVisible();
    await page.keyboard.press("ArrowLeft");
    await expect(tree.getByRole("treeitem", { name: /^orders/ })).toHaveAttribute("aria-expanded", "false");
    expect((await new AxeBuilder({ page }).include("section[aria-label='Preview']").analyze()).violations).toEqual([]);
    await page.goBack();

    p = await view(page, "broken.json");
    await expect(p.getByRole("toolbar")).toContainText("Not valid JSON");
    await expect(p.getByRole("alert")).toContainText("Line 4, column 1: Expected a value, found “}”.");
    await page.goBack();

    p = await view(page, "config.yaml");
    await expect(p.getByRole("tree").getByRole("treeitem", { name: /^ports/ })).toContainText("2 items");
    await page.goBack();

    p = await view(page, "broken.yaml");
    await expect(p.getByRole("alert")).toContainText(/Line \d+/);
    await page.goBack();

    p = await view(page, "feed.xml");
    await expect(p.getByRole("tree").getByRole("treeitem").first()).toContainText('version="2"');
    await page.goBack();

    p = await view(page, "broken.xml");
    await expect(p.getByRole("toolbar")).toContainText("Not valid XML");
  });

  test("CSV: virtualised grid with detection, header toggle and ragged-row warning", async ({ page }) => {
    await open(page);
    const big = ["id;name;amount", ...Array.from({ length: 5000 }, (_, i) => `${i + 1};Item ${i + 1};${(i * 1.5).toFixed(2)}`), "5001;short"].join("\n");
    await add(page, [t("big.csv", "text/csv", big), t("empty.csv", "text/csv", "\n\n")]);
    const p = await view(page, "big.csv");
    const toolbar = p.getByRole("toolbar");
    await expect(toolbar).toContainText("5,001 rows");
    await expect(toolbar).toContainText("Semicolon-separated");
    await expect(p.getByRole("note")).toContainText("1 row has a different number of columns");
    const grid = p.getByRole("grid", { name: "Table in big.csv" });
    await expect(grid.getByRole("columnheader", { name: "amount" })).toBeVisible();
    expect(await grid.getByRole("row").count()).toBeLessThan(200);
    await p.getByRole("button", { name: "First row is header" }).click();
    await expect(grid.getByRole("columnheader", { name: "A", exact: true })).toBeVisible();
    await page.goBack();
    const e = await view(page, "empty.csv");
    await expect(e.getByRole("alert")).toContainText("This file has no rows");
  });

  test("formats without a viewer keep the honest placeholder; damaged Word and PowerPoint files explain", async ({ page }) => {
    await open(page);
    const zip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0]);
    await add(page, [
      { name: "talk.odp", mimeType: "application/zip", buffer: zip },
      { name: "deck.pptx", mimeType: "application/zip", buffer: zip },
      { name: "notes.docx", mimeType: "application/zip", buffer: zip },
    ]);
    let p = await view(page, "talk.odp");
    await expect(p).toContainText("Crate can't show this kind of file");
    await page.goBack();
    p = await view(page, "deck.pptx");
    await expect(p.getByRole("alert")).toContainText("This presentation couldn't be read");
    await page.goBack();
    p = await view(page, "notes.docx");
    await expect(p.getByRole("alert")).toContainText("This Word document couldn't be read");
  });

});
