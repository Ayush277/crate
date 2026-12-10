import { z } from "zod";
import { normalizeHref } from "./places.ts";

export const TABS_KEY = "crate.tabs.v1";

export interface Tab {
  id: string;
  href: string;
}

export interface TabsState {
  tabs: Tab[];
  activeId: string;
  /** Most recently closed last; capped. */
  closed: Tab[];
  seq: number;
}

export type TabsAction =
  | { type: "navigate"; href: string } // active tab moved to href (router changed)
  | { type: "open"; href: string } // new tab at href, becomes active
  | { type: "activate"; id: string }
  | { type: "close"; id: string }
  | { type: "closeOthers"; id: string } // keep only this tab
  | { type: "closeRight"; id: string }
  | { type: "reopen" }
  | { type: "cycle"; dir: 1 | -1 };

export const HOME = "/app/";
const MAX_CLOSED = 10;
const MAX_TABS = 20;

export function initialTabs(href: string = HOME): TabsState {
  return { tabs: [{ id: "t1", href: normalizeHref(href) }], activeId: "t1", closed: [], seq: 1 };
}

export function activeTab(s: TabsState): Tab {
  return s.tabs.find((t) => t.id === s.activeId) ?? s.tabs[0]!;
}

export function tabsReducer(s: TabsState, a: TabsAction): TabsState {
  switch (a.type) {
    case "navigate": {
      const href = normalizeHref(a.href);
      if (activeTab(s).href === href) return s;
      return { ...s, tabs: s.tabs.map((t) => (t.id === s.activeId ? { ...t, href } : t)) };
    }
    case "open": {
      if (s.tabs.length >= MAX_TABS) return s;
      const seq = s.seq + 1;
      const tab = { id: `t${seq}`, href: normalizeHref(a.href) };
      const at = s.tabs.findIndex((t) => t.id === s.activeId) + 1;
      const tabs = [...s.tabs.slice(0, at), tab, ...s.tabs.slice(at)];
      return { ...s, tabs, activeId: tab.id, seq };
    }
    case "activate":
      return s.tabs.some((t) => t.id === a.id) ? { ...s, activeId: a.id } : s;
    case "close": {
      const i = s.tabs.findIndex((t) => t.id === a.id);
      if (i < 0) return s;
      const closedTab = s.tabs[i]!;
      const closed = [...s.closed, closedTab].slice(-MAX_CLOSED);
      if (s.tabs.length === 1) {
        // Closing the last tab leaves a fresh Home tab so the workspace is never empty.
        const seq = s.seq + 1;
        return { tabs: [{ id: `t${seq}`, href: HOME }], activeId: `t${seq}`, closed, seq };
      }
      const tabs = s.tabs.filter((t) => t.id !== a.id);
      const activeId = s.activeId === a.id ? (tabs[Math.min(i, tabs.length - 1)]!.id) : s.activeId;
      return { ...s, tabs, activeId, closed };
    }
    case "closeOthers":
    case "closeRight": {
      const i = s.tabs.findIndex((t) => t.id === a.id);
      if (i < 0) return s;
      const keep = a.type === "closeOthers" ? [s.tabs[i]!] : s.tabs.slice(0, i + 1);
      const gone = s.tabs.filter((t) => !keep.includes(t));
      if (!gone.length) return s;
      const activeId = keep.some((t) => t.id === s.activeId) ? s.activeId : a.id;
      return { ...s, tabs: keep, activeId, closed: [...s.closed, ...gone].slice(-MAX_CLOSED) };
    }
    case "reopen": {
      const last = s.closed[s.closed.length - 1];
      if (!last) return s;
      const next = tabsReducer({ ...s, closed: s.closed.slice(0, -1) }, { type: "open", href: last.href });
      return next;
    }
    case "cycle": {
      const i = s.tabs.findIndex((t) => t.id === s.activeId);
      const n = s.tabs.length;
      return { ...s, activeId: s.tabs[(i + a.dir + n) % n]!.id };
    }
  }
}

const stored = z.object({
  tabs: z.array(z.object({ id: z.string(), href: z.string().startsWith("/app/") })).min(1).max(MAX_TABS),
  activeId: z.string(),
  closed: z.array(z.object({ id: z.string(), href: z.string().startsWith("/app/") })).max(MAX_CLOSED),
  seq: z.number().int().nonnegative(),
});

/** Restores saved tabs; falls back to a single tab at `currentHref` when data is missing or invalid. */
export function parseTabs(raw: string | null, currentHref: string): TabsState {
  try {
    const s = stored.parse(JSON.parse(raw ?? "null"));
    const tabs = s.tabs.map((t) => ({ ...t, href: normalizeHref(t.href) }));
    const activeId = tabs.some((t) => t.id === s.activeId) ? s.activeId : tabs[0]!.id;
    return tabsReducer({ ...s, tabs, activeId }, { type: "navigate", href: currentHref });
  } catch {
    return initialTabs(currentHref);
  }
}
