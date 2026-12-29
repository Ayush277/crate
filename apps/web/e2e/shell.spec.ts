import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const mod = process.platform === "darwin" ? "Meta" : "Control";

async function freshApp(page: Page, path = "/app/") {
  await page.goto(path);
  await page.evaluate(() => localStorage.clear());
  await page.goto(path);
  await expect(page.getByRole("tablist", { name: "Open tabs" })).toBeVisible();
}

const heading = (page: Page) => page.locator("main h2").first();

test.describe("marketing site", () => {
  test("home links into the app and the format plan", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Can’t open the file they sent you?");
    await page.getByRole("contentinfo").getByRole("link", { name: "Supported files" }).click();
    await expect(page).toHaveURL(/\/formats\/$/);
    const plan = page.getByRole("table");
    await expect(plan.getByRole("row").filter({ hasText: "PowerPoint" })).toContainText("Available");
    await expect(plan.getByRole("row").filter({ hasText: "OpenDocument text & slides" })).toContainText("Unsupported");
    // Open Crate goes to sign-in on copies with accounts, straight into the app otherwise.
    await page.getByRole("banner").getByRole("link", { name: "Open Crate" }).click();
    await expect(page).toHaveURL(/\/(app|login)\/$/);
  });

  test("the product tour switches demos and the site pages load", async ({ page }) => {
    await page.goto("/");
    const tour = page.getByRole("tablist", { name: "Features" });
    await tour.getByRole("tab", { name: /Planner/ }).click();
    await expect(tour.getByRole("tab", { name: /Planner/ })).toHaveAttribute("aria-selected", "true");
    for (const [path, h1] of [
      ["/features/", /What can one app really do/],
      ["/guide/", /Get going in a minute/],
      ["/why/", /How many apps does one job need/],
    ] as const) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(h1);
    }
  });

  test("the first visit shows a welcome note that stays closed", async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, "webdriver", { get: () => false }));
    await page.goto("/app/");
    const note = page.getByRole("dialog", { name: /Welcome/ });
    await expect(note).toBeVisible();
    await note.getByRole("button", { name: "Get started" }).click();
    await expect(note).toBeHidden();
    await page.reload();
    await page.waitForTimeout(1200);
    await expect(note).toBeHidden();
  });
});

test.describe("app shell", () => {
  test("sidebar navigation updates the page, breadcrumb and current item", async ({ page }) => {
    await freshApp(page);
    const nav = page.getByRole("navigation", { name: "Workspace" });
    for (const place of ["Files", "Boards", "Home"]) {
      await nav.getByRole("link", { name: place }).click();
      await expect(heading(page)).toHaveText(place);
      await expect(page.locator("header h1")).toHaveText(place);
      await expect(nav.getByRole("link", { name: place })).toHaveAttribute("aria-current", "page");
    }
    // Recent, Starred and Archived are views at the top of Files.
    await nav.getByRole("link", { name: "Files" }).click();
    const views = page.getByRole("navigation", { name: "Library views" });
    for (const view of ["Recent", "Starred", "Archived"]) {
      await views.getByRole("link", { name: view }).click();
      await expect(heading(page)).toHaveText(view);
      await expect(views.getByRole("link", { name: view })).toHaveAttribute("aria-current", "page");
    }
    // Money, Plan, Saved and Team are extras: off until somebody adds them.
    await expect(nav.getByRole("link", { name: "Plan" })).toHaveCount(0);
    await page.goto("/app/settings/extras/");
    await page.getByRole("switch", { name: "Plan" }).click();
    await expect(nav.getByRole("link", { name: "Plan" })).toBeVisible();
  });

  test("two-key shortcuts navigate (G then S)", async ({ page }) => {
    await freshApp(page);
    await page.keyboard.press("g");
    await page.keyboard.press("s");
    await expect(page).toHaveURL(/\/app\/starred\/$/);
    await page.keyboard.press("g");
    await page.keyboard.press("Comma");
    await expect(page).toHaveURL(/\/app\/settings\/$/);
  });

  test("command palette runs commands and the theme persists across reloads", async ({ page }) => {
    await freshApp(page);
    await page.keyboard.press(`${mod}+k`);
    const palette = page.getByRole("dialog", { name: "Command palette" });
    await expect(palette).toBeVisible();
    await page.keyboard.type("dark theme");
    await page.keyboard.press("Enter");
    await expect(palette).toBeHidden();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

    await page.getByRole("button", { name: "Search files and commands" }).click();
    await page.keyboard.type("files");
    await page.keyboard.press("Enter");
    await expect(heading(page)).toHaveText("Files");
  });

  test("tabs open, switch, close, reopen and survive a reload", async ({ page }) => {
    await freshApp(page);
    const tabs = page.getByRole("tablist", { name: "Open tabs" });
    await page.getByRole("navigation", { name: "Workspace" }).getByRole("link", { name: "Boards" }).click();
    await page.goto("/app/trash/");
    await expect(tabs.getByRole("tab", { name: "Trash" })).toHaveAttribute("aria-selected", "true");

    await page.getByRole("button", { name: "New tab" }).click();
    await expect(tabs.getByRole("tab")).toHaveCount(2);
    await expect(heading(page)).toHaveText("Home");

    await tabs.getByRole("tab", { name: "Trash" }).click();
    await expect(page).toHaveURL(/\/app\/trash\/$/);

    await page.reload();
    await expect(tabs.getByRole("tab")).toHaveCount(2);
    await expect(tabs.getByRole("tab", { name: "Trash" })).toHaveAttribute("aria-selected", "true");

    await page.getByTitle("Close Trash").click();
    await expect(tabs.getByRole("tab")).toHaveCount(1);
    await expect(page).toHaveURL(/\/app\/$/);

    await page.locator("main").click();
    await page.keyboard.press("Alt+Shift+KeyT");
    await expect(tabs.getByRole("tab")).toHaveCount(2);
    await expect(page).toHaveURL(/\/app\/trash\/$/);

    // Arrow keys move between tabs.
    await tabs.getByRole("tab", { name: "Trash" }).focus();
    await page.keyboard.press("ArrowLeft");
    await expect(page).toHaveURL(/\/app\/$/);
  });

  test("sidebar collapses to a rail and remembers it", async ({ page }) => {
    await freshApp(page);
    const sidebar = page.getByTestId("sidebar");
    await expect(sidebar).toHaveAttribute("data-collapsed", "false");
    await page.keyboard.press(`${mod}+Backslash`);
    await expect(sidebar).toHaveAttribute("data-collapsed", "true");
    await expect.poll(async () => (await sidebar.boundingBox())?.width).toBeLessThan(60);
    await page.reload();
    await expect(sidebar).toHaveAttribute("data-collapsed", "true");
  });

  test("shortcuts dialog opens with ? and closes with Escape", async ({ page }) => {
    await freshApp(page);
    await page.keyboard.press("Shift+Slash");
    const dialog = page.getByRole("dialog", { name: "Keyboard shortcuts" });
    await expect(dialog).toContainText("Open command palette");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });

  test("skip link is the first stop for keyboard users", async ({ page, browserName }) => {
    await freshApp(page);
    // Safari moves through links with Option-Tab unless "Press Tab to highlight each item" is on.
    await page.keyboard.press(browserName === "webkit" ? "Alt+Tab" : "Tab");
    await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("#main")).toBeFocused();
  });
});

test.describe("settings", () => {
  test("theme and density segmented controls work with the keyboard", async ({ page }) => {
    await freshApp(page, "/app/settings/appearance/");
    const theme = page.getByRole("radiogroup", { name: "Theme" });
    await theme.getByRole("radio", { name: "Light" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await page.keyboard.press("ArrowRight");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

    await page.getByRole("radiogroup", { name: "Density" }).getByRole("radio", { name: "Comfortable" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-density", "comfortable");
    const rowHeight = await page.getByRole("list", { name: "Density preview" }).locator("li").first().evaluate((el) => el.getBoundingClientRect().height);
    expect(rowHeight).toBe(40);
  });

  test("storage shows real browser figures and reset asks first", async ({ page }) => {
    await freshApp(page, "/app/settings/storage/");
    await expect(page.getByTestId("storage-usage")).toContainText("of");
    await page.getByRole("radiogroup").count(); // no-op: page settled
    await page.evaluate(() => localStorage.setItem("crate.prefs.v1", JSON.stringify({ theme: "dark" })));
    await page.getByRole("button", { name: "Reset…" }).click();
    const dialog = page.getByRole("dialog", { name: "Reset preferences?" });
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
    await page.getByRole("button", { name: "Reset…" }).click();
    await dialog.getByRole("button", { name: "Reset preferences" }).click();
    await expect(page.getByRole("status")).toContainText("Preferences and tabs were reset.");
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("crate.prefs.v1") ?? "{}"));
    expect(stored.theme).toBe("system");
  });

  test("every settings section is reachable", async ({ page }) => {
    await freshApp(page, "/app/settings/");
    const nav = page.getByRole("navigation", { name: "Settings sections" });
    for (const [label, text] of [
      ["Storage", "Crate keeps everything in this browser"],
      ["Shortcuts", "Open command palette"],
      ["Formats", "Excel workbook"],
      ["About & licences", "lucide-react"],
    ] as const) {
      await nav.getByRole("link", { name: label }).click();
      await expect(page.locator("main")).toContainText(text);
    }
  });
});

test.describe("accessibility", () => {
  for (const path of [
    "/",
    "/formats/",
    "/open-source/",
    "/shortcuts/",
    "/app/",
    "/app/recent/",
    "/app/starred/",
    "/app/library/",
    "/app/trash/",
    "/app/settings/appearance/",
    "/app/settings/storage/",
    "/app/settings/shortcuts/",
    "/app/settings/formats/",
    "/app/settings/about/",
  ]) {
    for (const theme of ["light", "dark"] as const) {
      test(`${path} has no serious axe violations (${theme})`, async ({ page }) => {
        // Measure the settled page, not its entrance: text that is still fading in is see-through.
        await page.emulateMedia({ reducedMotion: "reduce" });
        await page.goto(path);
        await page.evaluate((t) => localStorage.setItem("crate.prefs.v1", JSON.stringify({ theme: t })), theme);
        await page.reload();
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
        const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
        expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
      });
    }
  }

  test("open overlays have no serious axe violations", async ({ page }) => {
    const check = async (label: string) => {
      // Measure the settled dialog, not its fade-in: mid-animation text is semi-transparent.
      await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
      const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
      expect(serious.map((v) => `${label} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
    };
    await freshApp(page);
    await page.keyboard.press(`${mod}+k`);
    const palette = page.getByRole("dialog", { name: "Command palette" });
    await expect(palette).toBeVisible();
    await check("palette");
    await page.keyboard.press("Escape");
    await expect(palette).toBeHidden();
    await page.keyboard.press("Shift+Slash");
    await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeVisible();
    await check("shortcuts");
  });
});

test.describe("mobile @mobile", () => {
  test("sidebar becomes a drawer that navigates and closes", async ({ page }) => {
    await freshApp(page);
    await expect(page.getByTestId("sidebar")).toBeHidden();
    await page.getByRole("button", { name: "Open navigation" }).click();
    const drawer = page.getByRole("dialog", { name: "Navigation" });
    await drawer.getByRole("link", { name: "Files" }).click();
    await expect(drawer).toBeHidden();
    await expect(heading(page)).toHaveText("Files");
  });

  test("no horizontal page scroll on app and marketing pages", async ({ page }) => {
    for (const path of ["/", "/formats/", "/app/", "/app/settings/formats/"]) {
      await page.goto(path);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, path).toBeLessThanOrEqual(0);
    }
  });
});

test("the page's security policy blocks other sites and nothing on the page breaks it", async ({ page }) => {
  const violations: string[] = [];
  page.on("console", (m) => /Content Security Policy|Refused to/i.test(m.text()) && violations.push(m.text()));
  await page.goto("/app/");
  await expect(page.locator("main")).toBeVisible();
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute("content");
  expect(csp).toContain("connect-src 'self'");
  expect(csp).toContain("object-src 'none'");
  const blocked = await page.evaluate(() =>
    fetch("https://example.com/").then(
      () => false,
      () => true,
    ),
  );
  expect(blocked).toBe(true);
  expect(violations.filter((v) => !v.includes("example.com"))).toEqual([]);
});
