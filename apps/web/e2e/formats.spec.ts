import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import JSZip from "jszip";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

type Fixture = { name: string; mimeType: string; buffer: Buffer };

const fixture = (name: string) => readFileSync(resolve(__dirname, "fixtures", name));
const PPTX = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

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

/** A 440 Hz tone as 16-bit mono PCM WAV. */
function makeWav(seconds = 2, rate = 8000): Buffer {
  const n = seconds * rate;
  const b = Buffer.alloc(44 + n * 2);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + n * 2, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write("data", 36);
  b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * 8000), 44 + i * 2);
  return b;
}

test.describe("presentations", () => {
  test("PPTX: slides, keyboard navigation, outline with notes, Markdown export", async ({ page }) => {
    const external: string[] = [];
    page.on("request", (r) => {
      if (!r.url().startsWith("http://localhost") && !r.url().startsWith("data:") && !r.url().startsWith("blob:")) external.push(r.url());
    });
    await open(page);
    await add(page, [{ name: "deck.pptx", mimeType: PPTX, buffer: fixture("deck.pptx") }]);
    const p = await view(page, "deck.pptx");
    await page.getByRole("button", { name: /^PowerPoint editor/ }).click();

    await expect(p.getByText("of 6", { exact: true })).toBeVisible();
    await expect(p.getByText(/Approximate preview/)).toBeVisible();
    const rail = p.getByRole("navigation", { name: "Slides" });
    await expect(rail.getByRole("button", { name: /^Slide \d+:/ })).toHaveCount(6);

    // Slides are drawn in a sandboxed frame that can't run scripts or reach the network.
    const frame = p.locator("iframe[title='Slide preview']").first();
    await expect(frame).toHaveAttribute("sandbox", "");
    await expect.poll(() => frame.evaluate((f: HTMLIFrameElement) => f.srcdoc.includes("Quarterly review"))).toBe(true);

    const stage = p.getByRole("region", { name: /^Slide 1 of 6/ });
    await stage.focus();
    await page.keyboard.press("ArrowRight");
    await expect(p.getByRole("region", { name: "Slide 2 of 6: Highlights" })).toBeVisible();
    await expect(p.getByLabel("Slide number")).toHaveValue("2");
    await page.keyboard.press("End");
    await expect(p.getByRole("region", { name: /^Slide 6 of 6/ })).toBeVisible();
    await expect(p.getByText("Hidden in slideshows")).toBeVisible();
    await rail.getByRole("button", { name: "Slide 3: Numbers" }).click();
    await expect(p.getByLabel("Slide number")).toHaveValue("3");

    expect((await new AxeBuilder({ page }).include("section[aria-label='Preview']").analyze()).violations).toEqual([]);

    await p.getByRole("button", { name: "Outline", exact: true }).click();
    const outline = p.getByRole("region", { name: "Outline of deck.pptx" });
    await expect(outline).toContainText("Quarterly review");
    await expect(outline).toContainText("Mostly from renewals");
    // Text from the file is shown as text, never as markup.
    await expect(outline).toContainText("<script>alert(1)</script> & stuff");
    await expect(outline.getByRole("columnheader", { name: "Region" })).toBeVisible();
    await expect(outline).toContainText("Mention the renewals team.");
    await expect(outline.getByText("Hidden", { exact: true })).toBeVisible();

    const download = page.waitForEvent("download");
    await p.getByRole("button", { name: "Save outline" }).click();
    const d = await download;
    expect(d.suggestedFilename()).toBe("deck outline.md");
    const md = readFileSync((await d.path())!, "utf8");
    expect(md).toContain("Quarterly review");
    expect(md).toContain("Mention the renewals team.");

    expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
    expect(external).toEqual([]);
  });

  test("PPTX: truncated decks and other ZIPs explain themselves", async ({ page }) => {
    await open(page);
    const deck = fixture("deck.pptx");
    const other = new JSZip();
    other.file("readme.txt", "not a deck");
    await add(page, [
      { name: "cut.pptx", mimeType: PPTX, buffer: deck.subarray(0, 2000) },
      { name: "plain.pptx", mimeType: PPTX, buffer: Buffer.from(await other.generateAsync({ type: "uint8array" })) },
    ]);
    let p = await view(page, "cut.pptx");
    await expect(p.getByRole("alert")).toContainText("This presentation couldn't be read");
    await page.goBack();
    p = await view(page, "plain.pptx");
    await expect(p.getByRole("alert")).toContainText("This file has no slides");
  });
});

test.describe("archives", () => {
  async function makeZip(): Promise<Buffer> {
    const z = new JSZip();
    z.file("project/readme.txt", "hello from the archive");
    z.file("project/src/main.py", "print('never run')\n");
    z.file("project/data/table.csv", "a,b\n1,2\n");
    z.file("../escape.txt", "should never be written");
    return Buffer.from(await z.generateAsync({ type: "uint8array", compression: "DEFLATE" }));
  }

  test("ZIP: lists entries, marks unsafe paths, adds one file and extracts all", async ({ page }) => {
    await open(page);
    await add(page, [{ name: "bundle.zip", mimeType: "application/zip", buffer: await makeZip() }]);
    const p = await view(page, "bundle.zip");
    const table = p.getByRole("table", { name: "Contents of bundle.zip" });
    await expect(table).toContainText("readme.txt");
    await expect(table).toContainText("main.py");
    await expect(table.getByRole("row").filter({ hasText: "../escape.txt" })).toContainText("Unsafe path");
    await expect(p.getByText(/1 entry is skipped for safety/)).toBeVisible();

    await p.getByPlaceholder("Filter").fill("table");
    await expect(table).toContainText("table.csv");
    await expect(table).not.toContainText("readme.txt");
    await p.getByPlaceholder("Filter").fill("");

    expect((await new AxeBuilder({ page }).include("section[aria-label='Preview']").analyze()).violations).toEqual([]);

    await p.getByRole("button", { name: "Add to library: readme.txt" }).click();
    await expect(page.getByRole("region", { name: "Import" })).toContainText("Added 1");

    await p.getByRole("button", { name: "Extract all" }).click();
    await expect(page.getByRole("region", { name: "Import" })).toContainText("Added 3");

    await page.goto("/app/library/");
    const grid = page.getByRole("grid", { name: "Library" });
    await expect(grid.getByRole("row").filter({ hasText: "readme.txt" })).toHaveCount(1);
    await grid.getByRole("row").filter({ hasText: /^project/ }).dblclick();
    const folder = page.getByRole("grid", { name: "project" });
    await expect(folder.getByRole("row").filter({ hasText: /^src/ })).toBeVisible();
    await expect(folder.getByRole("row").filter({ hasText: /^data/ })).toBeVisible();
    await expect(folder.getByRole("row").filter({ hasText: "readme.txt" })).toBeVisible();
    await expect(folder).not.toContainText("escape.txt");

    await folder.getByRole("row").filter({ hasText: "readme.txt" }).dblclick();
    await page.waitForURL(/\/app\/file\//);
    const text = page.getByRole("region", { name: "Preview" });
    await expect(text).toContainText("hello from the archive");
  });

  test("ZIP: damaged archives explain themselves", async ({ page }) => {
    await open(page);
    const zip = await makeZip();
    await add(page, [{ name: "broken.zip", mimeType: "application/zip", buffer: zip.subarray(0, zip.length - 30) }]);
    const p = await view(page, "broken.zip");
    await expect(p.getByRole("alert")).toContainText("This archive couldn't be read");
  });
});

test.describe("media", () => {
  test("WAV plays in the browser's own player and shows its length", async ({ page }) => {
    await open(page);
    await add(page, [{ name: "tone.wav", mimeType: "audio/wav", buffer: makeWav() }]);
    const p = await view(page, "tone.wav");
    const audio = p.locator("audio[aria-label='Play tone.wav']");
    await expect(audio).toHaveAttribute("controls", "");
    await expect(p.getByText("0:02")).toBeVisible();
    await expect.poll(() => audio.evaluate((a: HTMLAudioElement) => a.readyState)).toBeGreaterThan(0);
    expect((await new AxeBuilder({ page }).include("section[aria-label='Preview']").analyze()).violations).toEqual([]);
  });

  test("WebM video recorded in the browser shows its size", async ({ page }) => {
    await open(page);
    const b64 = await page.evaluate(async () => {
      const c = document.createElement("canvas");
      c.width = 160;
      c.height = 90;
      const g = c.getContext("2d")!;
      const rec = new MediaRecorder(c.captureStream(15), { mimeType: "video/webm" });
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => chunks.push(e.data);
      const done = new Promise((r) => (rec.onstop = r));
      rec.start();
      for (let i = 0; i < 12; i++) {
        g.fillStyle = `hsl(${i * 30} 70% 50%)`;
        g.fillRect(0, 0, 160, 90);
        await new Promise((r) => setTimeout(r, 60));
      }
      rec.stop();
      await done;
      const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer());
      let s = "";
      for (const x of bytes) s += String.fromCharCode(x);
      return btoa(s);
    });
    await add(page, [{ name: "clip.webm", mimeType: "video/webm", buffer: Buffer.from(b64, "base64") }]);
    const p = await view(page, "clip.webm");
    await expect(p.locator("video[aria-label='Play clip.webm']")).toBeVisible();
    await expect(p.getByText("160 × 90")).toBeVisible();
  });

  test("files the browser can't decode say so", async ({ page }) => {
    await open(page);
    const fake = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypmp42"), Buffer.alloc(4000, 7)]);
    await add(page, [{ name: "broken.mp4", mimeType: "video/mp4", buffer: fake }]);
    const p = await view(page, "broken.mp4");
    await expect(p.getByRole("alert")).toContainText("Your browser can't play this video");
  });
});
