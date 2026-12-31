import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CURRENT_PHASE, formatPlan, statusLabel } from "./format-plan";
import { licences } from "./licences";
import { fileHref, folderHref, hrefParam, normalizeHref, normalizePath, placeForPath, titleForPath } from "./places";
import { defaultPrefs, parsePrefs, resolveTheme } from "./prefs";
import { chordKeys, createMatcher, shortcutKeys, shortcuts, type KeyLike } from "./shortcuts";
import { activeTab, hasRoom, HOME, initialTabs, parseTabs, tabsReducer, type TabsState } from "./tabs";

const key = (code: string, mods: Partial<KeyLike> = {}): KeyLike => ({
  code,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  ...mods,
});

describe("prefs", () => {
  it("falls back to defaults for missing or corrupt data", () => {
    expect(parsePrefs(null)).toEqual(defaultPrefs);
    expect(parsePrefs("{not json")).toEqual(defaultPrefs);
    expect(parsePrefs("42")).toEqual(defaultPrefs);
  });

  it("keeps valid fields and repairs invalid ones individually", () => {
    expect(parsePrefs(JSON.stringify({ theme: "dark", density: "huge", sidebarCollapsed: "yes", libraryView: "grid", sortKey: 3 }))).toEqual({
      ...defaultPrefs,
      theme: "dark",
      libraryView: "grid",
    });
  });

  it("resolves the system theme", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("light", true)).toBe("light");
  });
});

describe("shortcuts", () => {
  it("formats keys per platform", () => {
    expect(chordKeys({ mod: true, code: "KeyK" }, true)).toEqual(["⌘", "K"]);
    expect(chordKeys({ mod: true, code: "KeyK" }, false)).toEqual(["Ctrl", "K"]);
    expect(chordKeys({ alt: true, shift: true, code: "KeyT" }, true)).toEqual(["⌥", "⇧", "T"]);
    expect(chordKeys({ shift: true, code: "Slash" }, true)).toEqual(["?"]);
  });

  it("formats sequences with 'then'", () => {
    const s = shortcuts.find((x) => x.id === "goLibrary")!;
    expect(shortcutKeys(s, true)).toEqual(["G", "then", "L"]);
  });

  it("has no two shortcuts with the same keys", () => {
    const sigs = shortcuts.map((s) => shortcutKeys(s, true).join(" "));
    expect(new Set(sigs).size).toBe(sigs.length);
  });

  it("matches single chords with the platform modifier only", () => {
    const m = createMatcher(shortcuts, true);
    expect(m.feed(key("KeyK", { metaKey: true }), 0, false)).toBe("palette");
    expect(m.feed(key("KeyK", { ctrlKey: true }), 10, false)).toBeNull();
    const w = createMatcher(shortcuts, false);
    expect(w.feed(key("KeyK", { ctrlKey: true }), 0, false)).toBe("palette");
  });

  it("matches two-key sequences within the timeout", () => {
    const m = createMatcher(shortcuts, true, 1000);
    expect(m.feed(key("KeyG"), 0, false)).toBeNull();
    expect(m.pending).toBe(true);
    expect(m.feed(key("KeyL"), 500, false)).toBe("goLibrary");
    expect(m.feed(key("KeyG"), 600, false)).toBeNull();
    expect(m.feed(key("KeyL"), 2000, false)).toBeNull();
  });

  it("ignores non-global shortcuts while typing, but not ⌘K", () => {
    const m = createMatcher(shortcuts, true);
    expect(m.feed(key("KeyG"), 0, true)).toBeNull();
    expect(m.pending).toBe(false);
    expect(m.feed(key("Slash", { shiftKey: true }), 0, true)).toBeNull();
    expect(m.feed(key("KeyK", { metaKey: true }), 0, true)).toBe("palette");
  });
});

describe("places", () => {
  it("normalises paths to trailing slashes", () => {
    expect(normalizePath("/app/library")).toBe("/app/library/");
    expect(normalizePath("/app/library/?q=1#x")).toBe("/app/library/");
  });

  it("titles every route", () => {
    expect(titleForPath("/app/")).toBe("Home");
    expect(titleForPath("/app/trash")).toBe("Trash");
    expect(titleForPath("/app/settings/storage/")).toBe("Settings · Storage");
    expect(titleForPath("/app/settings/")).toBe("Settings");
    expect(placeForPath("/app/settings/about/")).toBe("settings");
    expect(placeForPath("/elsewhere/")).toBeNull();
    expect(placeForPath("/app/file/?id=1")).toBeNull();
    expect(titleForPath("/app/file/")).toBe("File");
  });

  it("keeps query strings for file and folder addresses", () => {
    expect(normalizeHref("/app/library?folder=a b#x")).toBe("/app/library/?folder=a b");
    expect(normalizeHref("/app/recent?")).toBe("/app/recent/");
    expect(fileHref("a/b")).toBe("/app/file/?id=a%2Fb");
    expect(folderHref(null)).toBe("/app/library/");
    expect(hrefParam(folderHref("x y"), "folder")).toBe("x y");
    expect(hrefParam("/app/", "id")).toBeNull();
  });
});

describe("tabs", () => {
  const open = (s: TabsState, href: string) => tabsReducer(s, { type: "open", href });

  it("moves the active tab when the URL changes", () => {
    const s = tabsReducer(initialTabs(), { type: "navigate", href: "/app/library" });
    expect(activeTab(s).href).toBe("/app/library/");
  });

  it("opens a tab after the active one and activates it", () => {
    let s = initialTabs();
    s = open(s, "/app/recent/");
    s = tabsReducer(s, { type: "activate", id: "t1" });
    s = open(s, "/app/trash/");
    expect(s.tabs.map((t) => t.href)).toEqual([HOME, "/app/trash/", "/app/recent/"]);
    expect(activeTab(s).href).toBe("/app/trash/");
  });

  it("activates the neighbour when the active tab closes", () => {
    let s = open(open(initialTabs(), "/app/recent/"), "/app/trash/");
    s = tabsReducer(s, { type: "activate", id: "t2" });
    s = tabsReducer(s, { type: "close", id: "t2" });
    expect(activeTab(s).href).toBe("/app/trash/");
    expect(s.closed.map((t) => t.href)).toEqual(["/app/recent/"]);
  });

  it("never leaves zero tabs", () => {
    const s = tabsReducer(tabsReducer(initialTabs(), { type: "navigate", href: "/app/trash/" }), { type: "close", id: "t1" });
    expect(s.tabs).toHaveLength(1);
    expect(activeTab(s).href).toBe(HOME);
    expect(s.closed.at(-1)?.href).toBe("/app/trash/");
  });

  it("reopens the most recently closed tab", () => {
    let s = open(initialTabs(), "/app/starred/");
    s = tabsReducer(s, { type: "close", id: activeTab(s).id });
    s = tabsReducer(s, { type: "reopen" });
    expect(activeTab(s).href).toBe("/app/starred/");
    expect(s.closed).toHaveLength(0);
    expect(tabsReducer(s, { type: "reopen" })).toBe(s);
  });

  it("gives a file opened from a link the link's own tab, also when no more would fit", () => {
    const door = tabsReducer(open(initialTabs(), "/app/recent/"), { type: "navigate", href: "/app/shared/" });
    expect(hasRoom(door, "/app/file/?id=a", 2)).toBe(true);
    const s = tabsReducer(door, { type: "navigate", href: "/app/file/?id=a" }, 2);
    expect(s.tabs.map((t) => t.href)).toEqual([HOME, "/app/file/?id=a"]);
    expect(activeTab(s).href).toBe("/app/file/?id=a");
    // Open already: that tab is used, and the link's goes.
    const again = tabsReducer(tabsReducer(tabsReducer(s, { type: "activate", id: s.tabs[0]!.id }), { type: "navigate", href: "/app/live/" }), { type: "navigate", href: "/app/file/?id=a" });
    expect(again.tabs.map((t) => t.href)).toEqual(["/app/file/?id=a"]);
  });

  it("cycles in both directions with wrap-around", () => {
    let s = open(open(initialTabs(), "/app/recent/"), "/app/trash/");
    s = tabsReducer(s, { type: "cycle", dir: 1 });
    expect(s.activeId).toBe("t1");
    s = tabsReducer(s, { type: "cycle", dir: -1 });
    expect(s.activeId).toBe("t3");
  });

  it("restores saved tabs and rejects tampered data", () => {
    const saved = open(initialTabs(), "/app/recent/");
    const restored = parseTabs(JSON.stringify(saved), "/app/trash/");
    expect(restored.tabs).toHaveLength(2);
    expect(activeTab(restored).href).toBe("/app/trash/");
    expect(parseTabs(JSON.stringify({ ...saved, tabs: [{ id: "x", href: "https://evil.example/" }] }), "/app/")).toEqual(initialTabs("/app/"));
    expect(parseTabs("garbage", "/app/recent")).toEqual(initialTabs("/app/recent/"));
  });
});

describe("format plan", () => {
  it("labels nothing as available beyond the current phase", () => {
    for (const f of formatPlan) {
      for (const s of Object.values(f.capabilities)) {
        const label = statusLabel(s, CURRENT_PHASE);
        if (s !== "unsupported" && s.phase > CURRENT_PHASE) expect(label).toMatch(/^Coming later/);
      }
    }
    expect(statusLabel({ phase: 3 }, 3)).toBe("Available");
    expect(statusLabel("unsupported", 9)).toBe("Unsupported");
  });
});

describe("licences", () => {
  it("lists every third-party runtime dependency of the shipped packages", () => {
    const root = join(__dirname, "../../../..");
    const manifests = [join(root, "apps/web/package.json"), ...readdirSync(join(root, "packages"), { withFileTypes: true }).filter((e) => e.isDirectory()).map(({ name: p }) => join(root, "packages", p, "package.json"))];
    const deps = new Set<string>();
    for (const m of manifests) {
      const pkg = JSON.parse(readFileSync(m, "utf8")) as { dependencies?: Record<string, string> };
      for (const d of Object.keys(pkg.dependencies ?? {})) if (!d.startsWith("@crate/")) deps.add(d);
    }
    const listed = new Set(licences.map((l) => l.name));
    // "@scope/*" covers every package in that scope.
    const covered = (d: string) => listed.has(d) || (d.startsWith("@") && listed.has(`${d.split("/")[0]}/*`));
    expect([...deps].filter((d) => !covered(d))).toEqual([]);
  });

  it("lists every crate the Mac app compiles in directly", () => {
    const cargo = readFileSync(join(__dirname, "../../../desktop/src-tauri/Cargo.toml"), "utf8");
    const section = cargo.split(/^\[dependencies\]$/m)[1]!.split(/^\[/m)[0]!;
    const crates = section.split("\n").map((l) => l.match(/^([a-z0-9_-]+)\s*=/)?.[1]).filter((c): c is string => Boolean(c));
    expect(crates.length).toBeGreaterThan(0);
    const listed = new Set(licences.map((l) => l.name));
    expect(crates.filter((c) => !listed.has(c))).toEqual([]);
  });
});

describe("version", () => {
  it("every manifest carries the app's version", async () => {
    const { APP_VERSION } = await import("./version");
    const root = join(__dirname, "../../../..");
    const json = (p: string) => (JSON.parse(readFileSync(join(root, p), "utf8")) as { version?: string }).version;
    for (const p of ["apps/web/package.json", "apps/desktop/package.json", "apps/desktop/src-tauri/tauri.conf.json", ...readdirSync(join(root, "packages"), { withFileTypes: true }).filter((e) => e.isDirectory()).map(({ name: d }) => `packages/${d}/package.json`)]) {
      expect(json(p), p).toBe(APP_VERSION);
    }
    const cargo = readFileSync(join(root, "apps/desktop/src-tauri/Cargo.toml"), "utf8");
    expect(cargo.match(/^version = "(.+)"$/m)?.[1]).toBe(APP_VERSION);
  });
});

describe("pinned tabs, groups and one tab per file", () => {
  const open = (s: TabsState, href: string) => tabsReducer(s, { type: "open", href });
  const hrefs = (s: TabsState) => s.tabs.map((t) => t.href);

  it("switches to the tab a file or page is already in instead of opening it twice", () => {
    let s = open(initialTabs(), "/app/file/?id=a");
    s = open(s, "/app/library/");
    const again = open(s, "/app/file/?id=a");
    expect(again.tabs).toHaveLength(3);
    expect(activeTab(again).href).toBe("/app/file/?id=a");
    expect(open(open(s, HOME), HOME).tabs).toHaveLength(3);
    const home = tabsReducer(s, { type: "navigate", href: HOME });
    expect(home.tabs).toHaveLength(3);
    expect(activeTab(home).href).toBe(HOME);
  });

  it("drops copies of a page saved by an older version, keeping the active one", () => {
    const tab = (id: string, href: string) => ({ id, href });
    const raw = JSON.stringify({ tabs: [tab("t1", HOME), tab("t2", "/app/library/"), tab("t3", HOME), tab("t4", "/app/library")], activeId: "t3", closed: [], seq: 4, groups: [] });
    const s = parseTabs(raw, HOME);
    expect(s.tabs.map((t) => t.id)).toEqual(["t2", "t3"]);
    expect(s.activeId).toBe("t3");
  });

  it("keeps pinned tabs first and through close other tabs", () => {
    let s = open(open(initialTabs(), "/app/library/"), "/app/recent/");
    const recent = activeTab(s).id;
    s = tabsReducer(s, { type: "pin", id: recent, pinned: true });
    expect(s.tabs[0]!.id).toBe(recent);
    s = tabsReducer(s, { type: "closeOthers", id: s.tabs[2]!.id });
    expect(s.tabs.map((t) => t.id)).toContain(recent);
    expect(s.tabs).toHaveLength(2);
    s = tabsReducer(s, { type: "pin", id: recent, pinned: false });
    expect(s.tabs.every((t) => !t.pinned)).toBe(true);
  });

  it("groups tabs next to each other, names and colours them, and removes empty groups", () => {
    let s = open(open(open(initialTabs(), "/app/file/?id=a"), "/app/library/"), "/app/file/?id=b");
    const [home, a, lib, b] = s.tabs.map((t) => t.id);
    s = tabsReducer(s, { type: "group", id: a!, name: "Report" });
    const g = s.groups[0]!;
    expect(g.name).toBe("Report");
    s = tabsReducer(s, { type: "group", id: b!, groupId: g.id });
    expect(s.tabs.map((t) => t.id)).toEqual([home, a, b, lib]);
    s = tabsReducer(s, { type: "renameGroup", groupId: g.id, name: "  Q4  " });
    s = tabsReducer(s, { type: "colourGroup", groupId: g.id, colour: "green" });
    expect(s.groups[0]).toMatchObject({ name: "Q4", colour: "green" });
    s = tabsReducer(s, { type: "ungroup", id: a! });
    s = tabsReducer(s, { type: "ungroup", id: b! });
    expect(s.groups).toEqual([]);
  });

  it("collapsing the group you're in moves you out; activating a tab inside expands it", () => {
    let s = open(open(initialTabs(), "/app/file/?id=a"), "/app/file/?id=b");
    const a = s.tabs[1]!.id;
    s = tabsReducer(s, { type: "group", id: a });
    s = tabsReducer(s, { type: "activate", id: a });
    const gid = s.groups[0]!.id;
    s = tabsReducer(s, { type: "toggleGroup", groupId: gid });
    expect(s.groups[0]!.collapsed).toBe(true);
    expect(activeTab(s).groupId).toBeUndefined();
    s = tabsReducer(s, { type: "activate", id: a });
    expect(s.groups[0]!.collapsed).toBe(false);
  });

  it("closes a whole group, and new tabs opened from a grouped tab join it", () => {
    let s = open(initialTabs(), "/app/file/?id=a");
    s = tabsReducer(s, { type: "group", id: activeTab(s).id });
    s = open(s, "/app/file/?id=b");
    expect(activeTab(s).groupId).toBe(s.groups[0]!.id);
    s = tabsReducer(s, { type: "closeGroup", groupId: s.groups[0]!.id });
    expect(hrefs(s)).toEqual([HOME]);
    expect(s.groups).toEqual([]);
  });

  it("restores pins and groups, and reads tabs saved before groups existed", () => {
    let s = open(open(initialTabs(), "/app/file/?id=a"), "/app/library/");
    s = tabsReducer(s, { type: "pin", id: s.tabs[2]!.id, pinned: true });
    s = tabsReducer(s, { type: "group", id: s.tabs[2]!.id, name: "Work" });
    const back = parseTabs(JSON.stringify(s), activeTab(s).href);
    expect(back.tabs).toEqual(s.tabs);
    expect(back.groups).toEqual(s.groups);
    const old = { tabs: [{ id: "t1", href: "/app/" }], activeId: "t1", closed: [], seq: 1 };
    expect(parseTabs(JSON.stringify(old), "/app/").groups).toEqual([]);
  });
});

describe("closing several tabs", () => {
  const open = (s: TabsState, href: string) => tabsReducer(s, { type: "open", href });
  const three = () => open(open(initialTabs("/app/library"), "/app/recent"), "/app/starred");

  it("keeps only the chosen tab and lets each closed one be reopened", () => {
    const s = three();
    const keep = s.tabs[1]!.id;
    const one = tabsReducer(s, { type: "closeOthers", id: keep });
    expect(one.tabs.map((t) => t.id)).toEqual([keep]);
    expect(one.activeId).toBe(keep);
    expect(one.closed).toHaveLength(2);
    expect(tabsReducer(one, { type: "reopen" }).tabs).toHaveLength(2);
  });

  it("closes the tabs to the right and keeps the active tab when it survives", () => {
    const s = tabsReducer(three(), { type: "activate", id: "t1" });
    const left = tabsReducer(s, { type: "closeRight", id: s.tabs[0]!.id });
    expect(left.tabs).toHaveLength(1);
    expect(left.activeId).toBe("t1");
    expect(tabsReducer(left, { type: "closeRight", id: left.tabs[0]!.id })).toBe(left);
  });
});

it("a file address that arrives without its id first leaves the page behind it alone", () => {
  let s = tabsReducer(initialTabs("/app/"), { type: "navigate", href: "/app/file/" });
  s = tabsReducer(s, { type: "navigate", href: "/app/file/?id=a" });
  expect(s.tabs.map((t) => t.href)).toEqual(["/app/", "/app/file/?id=a"]);
  s = tabsReducer(s, { type: "navigate", href: "/app/file/" });
  expect(s.tabs.map((t) => t.href)).toEqual(["/app/", "/app/file/?id=a"]);
});
