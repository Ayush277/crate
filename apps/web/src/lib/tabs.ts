import { z } from "zod";
import { normalizeHref } from "./places.ts";

export const TABS_KEY = "crate.tabs.v1";

export interface Tab {
  id: string;
  href: string;
  /** Pinned tabs sit first, show only their icon, and survive "close other tabs". */
  pinned?: boolean;
  groupId?: string;
}

/** A named, coloured cluster of tabs. Its tabs always sit next to each other. */
export interface TabGroup {
  id: string;
  name: string;
  /** A folder colour id (see pins.ts). */
  colour: string;
  collapsed: boolean;
}

export interface TabsState {
  tabs: Tab[];
  activeId: string;
  /** Most recently closed last; capped. */
  closed: Tab[];
  seq: number;
  groups: TabGroup[];
}

export type TabsAction =
  | { type: "navigate"; href: string } // active tab moved to href (router changed)
  | { type: "open"; href: string } // new tab at href, becomes active
  | { type: "activate"; id: string }
  | { type: "close"; id: string }
  | { type: "closeOthers"; id: string } // keep only this tab
  | { type: "closeRight"; id: string }
  | { type: "fit" } // close what is over the limit, keeping the active tab
  | { type: "reopen" }
  | { type: "cycle"; dir: 1 | -1 }
  | { type: "move"; id: string; before: string | null } // to just before that tab, or to the end
  | { type: "pin"; id: string; pinned: boolean }
  | { type: "group"; id: string; groupId?: string; name?: string } // into an existing group, or a new one
  | { type: "ungroup"; id: string }
  | { type: "renameGroup"; groupId: string; name: string }
  | { type: "colourGroup"; groupId: string; colour: string }
  | { type: "toggleGroup"; groupId: string }
  | { type: "ungroupAll"; groupId: string }
  | { type: "closeGroup"; groupId: string };

export const HOME = "/app/";
const MAX_CLOSED = 10;
/** Plenty: tabs shrink to share the room, and the list beside them has every one by name. */
export const MAX_TABS = 50;
export const MAX_GROUPS = 8;
const GROUP_COLOURS = ["blue", "green", "orange", "purple", "pink", "teal", "yellow", "red"];

export function initialTabs(href: string = HOME): TabsState {
  return { tabs: [{ id: "t1", href: normalizeHref(href) }], activeId: "t1", closed: [], seq: 1, groups: [] };
}

export const isFileHref = (href: string) => href.startsWith("/app/file/?");
/** Pages that only lead to a file: a link somebody sent. Once it's open there's nothing left to go back to. */
const isDoor = (href: string) => href === "/app/shared/" || href === "/app/live/";

/**
 * Keeps the invariants after any change: pinned tabs first and never grouped, each group's tabs
 * next to each other (where its first tab is), groups without tabs removed, and the active tab
 * never hidden inside a collapsed group.
 */
function tidy(s: TabsState): TabsState {
  const groupIds = new Set(s.groups.map((g) => g.id));
  const tabs = s.tabs.map((t) => {
    if (t.pinned && t.groupId) return { ...t, groupId: undefined };
    if (t.groupId && !groupIds.has(t.groupId)) return { ...t, groupId: undefined };
    return t;
  });
  const ordered: Tab[] = tabs.filter((t) => t.pinned);
  const placed = new Set<string>();
  for (const t of tabs) {
    if (t.pinned) continue;
    if (!t.groupId) ordered.push(t);
    else if (!placed.has(t.groupId)) {
      placed.add(t.groupId);
      ordered.push(...tabs.filter((x) => !x.pinned && x.groupId === t.groupId));
    }
  }
  const used = new Set(ordered.map((t) => t.groupId).filter(Boolean));
  const active = ordered.find((t) => t.id === s.activeId);
  const groups = s.groups.filter((g) => used.has(g.id)).map((g) => (active?.groupId === g.id && g.collapsed ? { ...g, collapsed: false } : g));
  return { ...s, tabs: ordered, groups };
}

const strip = (t: Tab): Tab => ({ id: t.id, href: t.href });

export function activeTab(s: TabsState): Tab {
  return s.tabs.find((t) => t.id === s.activeId) ?? s.tabs[0]!;
}

/** Whether a page is open already, or could have a tab of its own. */
export const hasRoom = (s: TabsState, href: string, max = MAX_TABS) =>
  s.tabs.length < max || s.tabs.some((t) => t.href === normalizeHref(href)) || (isFileHref(normalizeHref(href)) && isDoor(activeTab(s).href));

/** `max` is how many tabs may be open: fewer for someone without an account (lib/account/guest.ts). */
export function tabsReducer(s: TabsState, a: TabsAction, max = MAX_TABS): TabsState {
  switch (a.type) {
    case "navigate": {
      const href = normalizeHref(a.href);
      if (activeTab(s).href === href) return s;
      // The router changes the path a moment before the query, so a file's address first arrives without
      // its id. Following it would replace the page behind the file with an empty "File" tab.
      if (href === "/app/file/") return s;
      // Opening a file gets its own tab (or switches to the tab it's already open in), so Home or the
      // page you came from stays open behind it. If no more tabs fit, the current tab moves instead.
      if (isFileHref(href)) {
        const opened = tabsReducer(s, { type: "open", href }, max);
        if (opened !== s) return opened;
        if (max < MAX_TABS) return s;
      }
      // A page already open in another tab is switched to, so copies of it don't pile up.
      const twin = s.tabs.find((t) => t.href === href);
      if (twin) return tidy({ ...s, activeId: twin.id });
      return { ...s, tabs: s.tabs.map((t) => (t.id === s.activeId ? { ...t, href } : t)) };
    }
    case "open": {
      const href = normalizeHref(a.href);
      // One tab per file or page: opening one that is already open switches to it.
      const existing = s.tabs.find((t) => t.href === href);
      // A file opened from a link takes the link's own tab.
      const door = isFileHref(href) && isDoor(activeTab(s).href);
      if (existing) return tidy({ ...s, tabs: door ? s.tabs.filter((t) => t.id !== s.activeId) : s.tabs, activeId: existing.id });
      if (door) return { ...s, tabs: s.tabs.map((t) => (t.id === s.activeId ? { ...t, href } : t)) };
      if (s.tabs.length >= max) return s;
      const seq = s.seq + 1;
      // A new tab opened from a grouped tab joins its group; from a pinned tab, it goes after the pins.
      const from = activeTab(s);
      const tab: Tab = { id: `t${seq}`, href, ...(from.groupId ? { groupId: from.groupId } : {}) };
      const at = s.tabs.findIndex((t) => t.id === s.activeId) + 1;
      const tabs = [...s.tabs.slice(0, at), tab, ...s.tabs.slice(at)];
      return tidy({ ...s, tabs, activeId: tab.id, seq });
    }
    case "activate":
      return s.tabs.some((t) => t.id === a.id) ? tidy({ ...s, activeId: a.id }) : s;
    case "close": {
      const i = s.tabs.findIndex((t) => t.id === a.id);
      if (i < 0) return s;
      const closedTab = strip(s.tabs[i]!);
      const closed = [...s.closed, closedTab].slice(-MAX_CLOSED);
      if (s.tabs.length === 1) {
        // Closing the last tab leaves a fresh Home tab so the workspace is never empty.
        const seq = s.seq + 1;
        return { tabs: [{ id: `t${seq}`, href: HOME }], activeId: `t${seq}`, closed, seq, groups: [] };
      }
      const tabs = s.tabs.filter((t) => t.id !== a.id);
      const activeId = s.activeId === a.id ? (tabs[Math.min(i, tabs.length - 1)]!.id) : s.activeId;
      return tidy({ ...s, tabs, activeId, closed });
    }
    case "closeOthers":
    case "closeRight": {
      const i = s.tabs.findIndex((t) => t.id === a.id);
      if (i < 0) return s;
      // Pinned tabs stay, as in a browser.
      const keep = a.type === "closeOthers" ? s.tabs.filter((t, j) => j === i || t.pinned) : s.tabs.filter((t, j) => j <= i || t.pinned);
      const gone = s.tabs.filter((t) => !keep.includes(t));
      if (!gone.length) return s;
      const activeId = keep.some((t) => t.id === s.activeId) ? s.activeId : a.id;
      return tidy({ ...s, tabs: keep, activeId, closed: [...s.closed, ...gone.map(strip)].slice(-MAX_CLOSED) });
    }
    case "reopen": {
      const last = s.closed[s.closed.length - 1];
      if (!last) return s;
      if (!hasRoom(s, last.href, max)) return s;
      return tabsReducer({ ...s, closed: s.closed.slice(0, -1) }, { type: "open", href: last.href }, max);
    }
    case "fit": {
      if (s.tabs.length <= max) return s;
      const spare = s.tabs.filter((t) => t.id !== s.activeId).slice(0, max - 1);
      const tabs = s.tabs.filter((t) => t.id === s.activeId || spare.includes(t));
      const gone = s.tabs.filter((t) => !tabs.includes(t));
      return tidy({ ...s, tabs, closed: [...s.closed, ...gone.map(strip)].slice(-MAX_CLOSED) });
    }
    case "cycle": {
      const i = s.tabs.findIndex((t) => t.id === s.activeId);
      const n = s.tabs.length;
      return tidy({ ...s, activeId: s.tabs[(i + a.dir + n) % n]!.id });
    }
    case "move": {
      const t = s.tabs.find((x) => x.id === a.id);
      if (!t || a.before === a.id) return s;
      const rest = s.tabs.filter((x) => x.id !== a.id);
      const pins = rest.filter((x) => x.pinned).length;
      const wanted = a.before === null ? rest.length : rest.findIndex((x) => x.id === a.before);
      if (wanted < 0) return s;
      // Pinned tabs stay together at the front; the others stay after them.
      const at = t.pinned ? Math.min(wanted, pins) : Math.max(wanted, pins);
      // Between two tabs of a group it joins them; at the edge of its own group it stays; anywhere else it leaves.
      const before = rest[at - 1]?.groupId;
      const after = rest[at]?.groupId;
      const groupId = t.pinned ? undefined : before && before === after ? before : t.groupId && (t.groupId === before || t.groupId === after) ? t.groupId : undefined;
      const moved: Tab = { ...strip(t), ...(t.pinned ? { pinned: true } : {}), ...(groupId ? { groupId } : {}) };
      const tabs = [...rest.slice(0, at), moved, ...rest.slice(at)];
      return tabs.every((x, i) => x.id === s.tabs[i]!.id && x.groupId === s.tabs[i]!.groupId) ? s : tidy({ ...s, tabs });
    }
    case "pin": {
      const t = s.tabs.find((x) => x.id === a.id);
      if (!t || !!t.pinned === a.pinned) return s;
      // Unpinning puts the tab just after the pinned ones.
      const rest = s.tabs.filter((x) => x.id !== a.id);
      const changed: Tab = a.pinned ? { ...strip(t), pinned: true } : strip(t);
      const lastPin = rest.filter((x) => x.pinned).length;
      const tabs = a.pinned ? [changed, ...rest] : [...rest.slice(0, lastPin), changed, ...rest.slice(lastPin)];
      return tidy({ ...s, tabs });
    }
    case "group": {
      const t = s.tabs.find((x) => x.id === a.id);
      if (!t) return s;
      let groups = s.groups;
      let groupId = a.groupId;
      if (groupId && !groups.some((g) => g.id === groupId)) return s;
      if (!groupId) {
        if (groups.length >= MAX_GROUPS) return s;
        const seq = s.seq + 1;
        groupId = `g${seq}`;
        const colour = GROUP_COLOURS.find((c) => !groups.some((g) => g.colour === c)) ?? GROUP_COLOURS[0]!;
        groups = [...groups, { id: groupId, name: (a.name ?? "").trim().slice(0, 40) || `Group ${groups.length + 1}`, colour, collapsed: false }];
        s = { ...s, seq };
      }
      // Moving into a group places the tab after that group's last tab.
      const rest = s.tabs.filter((x) => x.id !== a.id);
      const lastIdx = rest.map((x) => x.groupId).lastIndexOf(groupId);
      const moved: Tab = { ...strip(t), groupId };
      const tabs = lastIdx < 0 ? [...s.tabs.map((x) => (x.id === a.id ? moved : x))] : [...rest.slice(0, lastIdx + 1), moved, ...rest.slice(lastIdx + 1)];
      return tidy({ ...s, tabs, groups });
    }
    case "ungroup": {
      const i = s.tabs.findIndex((x) => x.id === a.id);
      const t = s.tabs[i];
      if (!t?.groupId) return s;
      // The tab leaves to just after its old group.
      const rest = s.tabs.filter((x) => x.id !== a.id);
      const lastIdx = rest.map((x) => x.groupId).lastIndexOf(t.groupId);
      const tabs = [...rest.slice(0, lastIdx + 1), strip(t), ...rest.slice(lastIdx + 1)];
      return tidy({ ...s, tabs });
    }
    case "renameGroup": {
      const name = a.name.trim().slice(0, 40);
      if (!name) return s;
      return { ...s, groups: s.groups.map((g) => (g.id === a.groupId ? { ...g, name } : g)) };
    }
    case "colourGroup":
      return { ...s, groups: s.groups.map((g) => (g.id === a.groupId ? { ...g, colour: a.colour } : g)) };
    case "toggleGroup": {
      const g = s.groups.find((x) => x.id === a.groupId);
      if (!g) return s;
      const groups = s.groups.map((x) => (x.id === a.groupId ? { ...x, collapsed: !x.collapsed } : x));
      // Collapsing the group you're in moves you to the nearest tab outside it.
      const active = activeTab(s);
      if (!g.collapsed && active.groupId === g.id) {
        const outside = s.tabs.filter((t) => t.groupId !== g.id);
        if (!outside.length) return s;
        const i = s.tabs.findIndex((t) => t.id === active.id);
        const after = s.tabs.slice(i).find((t) => t.groupId !== g.id);
        const before = [...s.tabs.slice(0, i)].reverse().find((t) => t.groupId !== g.id);
        return { ...s, groups, activeId: (after ?? before)!.id };
      }
      return { ...s, groups };
    }
    case "ungroupAll":
      return tidy({ ...s, tabs: s.tabs.map((t) => (t.groupId === a.groupId ? strip(t) : t)) });
    case "closeGroup": {
      const gone = s.tabs.filter((t) => t.groupId === a.groupId);
      if (!gone.length) return s;
      let next = s;
      for (const t of gone) next = tabsReducer(next, { type: "close", id: t.id });
      return next;
    }
  }
}

const stored = z.object({
  tabs: z
    .array(z.object({ id: z.string(), href: z.string().startsWith("/app/"), pinned: z.boolean().optional(), groupId: z.string().max(20).optional() }))
    .min(1)
    .max(MAX_TABS),
  activeId: z.string(),
  closed: z.array(z.object({ id: z.string(), href: z.string().startsWith("/app/") })).max(MAX_CLOSED),
  seq: z.number().int().nonnegative(),
  groups: z
    .array(z.object({ id: z.string().max(20), name: z.string().min(1).max(40), colour: z.string().max(20), collapsed: z.boolean() }))
    .max(MAX_GROUPS)
    .default([]),
});

/** Restores saved tabs; falls back to a single tab at `currentHref` when data is missing or invalid. */
export function parseTabs(raw: string | null, currentHref: string): TabsState {
  try {
    const s = stored.parse(JSON.parse(raw ?? "null"));
    // Copies saved before tabs were one per page are dropped, keeping the active or pinned one.
    const rank = (t: { id: string; pinned?: boolean | undefined }) => (t.id === s.activeId ? 2 : t.pinned ? 1 : 0);
    const best = new Map<string, (typeof s.tabs)[number]>();
    for (const t of s.tabs) {
      const held = best.get(normalizeHref(t.href));
      if (!held || rank(t) > rank(held)) best.set(normalizeHref(t.href), t);
    }
    const tabs = s.tabs.filter((t) => best.get(normalizeHref(t.href)) === t).map((t): Tab => {
      const out: Tab = { id: t.id, href: normalizeHref(t.href) };
      if (t.pinned) out.pinned = true;
      if (t.groupId) out.groupId = t.groupId;
      return out;
    });
    const activeId = tabs.some((t) => t.id === s.activeId) ? s.activeId : tabs[0]!.id;
    return tabsReducer(tidy({ ...s, tabs, activeId }), { type: "navigate", href: currentHref });
  } catch {
    return initialTabs(currentHref);
  }
}
