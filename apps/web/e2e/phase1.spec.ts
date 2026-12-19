import { expect, test, type Page } from "@playwright/test";

const mod = process.platform === "darwin" ? "Meta" : "Control";

async function openLibrary(page: Page) {
  await page.goto("/app/library/");
  await expect(page.locator("main h2").first()).toHaveText("Library");
  await expect(page.getByText("Opening your library…")).toBeHidden();
}

async function addFiles(page: Page, files: { name: string; mimeType: string; buffer: Buffer }[]) {
  await page.getByTestId("file-input").setInputFiles(files);
  await expect(page.getByRole("region", { name: "Import" })).toContainText(`Added ${files.length}`);
}

const notes = { name: "Meeting notes.txt", mimeType: "text/plain", buffer: Buffer.from("Agenda\nWe agreed the Atlas Freight renewal at 4,200 a month.\n") };

test.describe("search inside files, Ask, share links", () => {
  test("finds a file by words inside it from the command palette", async ({ page }) => {
    await openLibrary(page);
    await addFiles(page, [notes]);
    await page.goto("/app/settings/ai/");
    await expect(page.getByRole("status").filter({ hasText: "files read" })).toContainText("1 of 1 files read");
    await page.keyboard.press(`${mod}+k`);
    await page.getByRole("combobox").fill("atlas freight");
    const hit = page.getByRole("option", { name: /Meeting notes\.txt/ });
    await expect(hit).toContainText("Atlas Freight");
    await hit.click();
    await expect(page).toHaveURL(/\/app\/file\/\?id=/);
  });

  test("Ask finds passages without an AI, and says written answers need your own", async ({ page }) => {
    await openLibrary(page);
    await addFiles(page, [notes]);
    await page.goto("/app/ask/");
    await expect(page.getByText(/1 of 1 files read/)).toBeVisible();
    await page.getByRole("textbox", { name: "Question" }).fill("when is the Atlas Freight renewal?");
    await page.getByRole("button", { name: "Find", exact: true }).click();
    await expect(page.getByRole("button", { name: /Meeting notes\.txt.*Atlas Freight/s })).toBeVisible();
    await expect(page.getByRole("button", { name: "Copy question and passages" })).toBeVisible();
    await page.getByRole("button", { name: "Connect an AI" }).click();
    await expect(page).toHaveURL(/\/app\/settings\/ai\/$/);
    await page.getByRole("radio", { name: "Claude" }).click();
    await expect(page.getByLabel("Anthropic API key")).toHaveAttribute("type", "password");
  });

  test("shares a file by link and opens it read-only", async ({ page }) => {
    await openLibrary(page);
    await addFiles(page, [notes]);
    await page.getByRole("button", { name: "Actions for Meeting notes.txt" }).click();
    await page.getByRole("menuitem", { name: "Share link…" }).click();
    await page.getByRole("button", { name: "Create link" }).click();
    const box = page.getByRole("textbox", { name: "Share link" });
    await expect(box).toHaveValue(/\/app\/shared\/#v2\./);
    const link = await box.inputValue();
    // Nothing of the file is in the part of the link a server would see.
    expect(link.split("#")[0]).toMatch(/\/app\/shared\/$/);

    await page.goto(link);
    await expect(page.getByRole("heading", { name: "Meeting notes.txt" })).toBeVisible();
    await expect(page.getByText("We agreed the Atlas Freight renewal")).toBeVisible();
    await page.getByRole("button", { name: "Save to my library" }).click();
    await page.getByRole("button", { name: "Open my copy" }).click();
    await expect(page).toHaveURL(/\/app\/file\/\?id=/);
  });

  test("a link with a password opens only with it", async ({ page }) => {
    await openLibrary(page);
    await addFiles(page, [notes]);
    await page.getByRole("button", { name: "Actions for Meeting notes.txt" }).click();
    await page.getByRole("menuitem", { name: "Share link…" }).click();
    await page.getByRole("checkbox", { name: /password/ }).check();
    await page.getByRole("textbox", { name: "Password for the link" }).fill("open sesame");
    await page.getByRole("button", { name: "Create link" }).click();
    const link = await page.getByRole("textbox", { name: "Share link" }).inputValue();
    await page.goto(link);
    await page.getByLabel("Password").fill("wrong one");
    await page.getByRole("button", { name: "Open the file" }).click();
    await expect(page.getByText("That password doesn't open this file.")).toBeVisible();
    await page.getByLabel("Password").fill("open sesame");
    await page.getByRole("button", { name: "Open the file" }).click();
    await expect(page.getByText("We agreed the Atlas Freight renewal")).toBeVisible();
  });

  test("a cut link explains itself", async ({ page }) => {
    await page.goto("/app/shared/#v1.abc");
    await expect(page.getByText("This link didn't open")).toBeVisible();
    await expect(page.getByText(/incomplete/)).toBeVisible();
  });
});
