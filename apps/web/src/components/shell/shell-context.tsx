"use client";

import { applyStyle } from "@/lib/styles";
import { applyThemeVars, atOnce, themeVars } from "@/lib/themes";
import { applyFontVars, fontVars } from "@/lib/fonts";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  Suspense,
  type Dispatch,
  type ReactNode,
} from "react";
import { defaultPrefs, loadPrefs, resolveTheme, savePrefs, type Prefs } from "@/lib/prefs";
import { isMacPlatform } from "@/lib/shortcuts";
import { activeTab, hasRoom, HOME, initialTabs, isFileHref, MAX_TABS, parseTabs, TABS_KEY, tabsReducer, type TabsAction, type TabsState } from "@/lib/tabs";
import { hrefParam, normalizeHref, normalizePath, placeForPath } from "@/lib/places";
import { growInto, shrinkFrom } from "@/lib/grow";

type Overlay = "palette" | "shortcuts" | "drawer" | null;

interface ShellValue {
  prefs: Prefs;
  setPrefs: (patch: Partial<Prefs> | ((now: Prefs) => Partial<Prefs>)) => void;
  /** The saved preferences are in; before that they are the defaults. */
  prefsReady: boolean;
  /** False if preferences could not be written (storage blocked). */
  prefsPersisted: boolean;
  tabs: TabsState;
  dispatchTabs: Dispatch<TabsAction>;
  /** How many tabs may be open at once: fewer for someone without an account. */
  setTabLimit: (most: number) => void;
  /** The page that was asked for when no more tabs may be open; the account says so (sign-up-wall.tsx). */
  noRoomFor: string | null;
  setNoRoomFor: (href: string | null) => void;
  overlay: Overlay;
  setOverlay: (o: Overlay) => void;
  mac: boolean;
  /** Current path without query, e.g. /app/library/. */
  path: string;
  /** Current path with query, e.g. /app/library/?folder=… */
  href: string;
  navigate: (href: string) => void;
  /** Focus mode: only the open file and its tools; the sidebar, title bar and tabs are hidden. */
  focus: boolean;
  setFocus: (on: boolean) => void;
  /** Read mode: only the file's page, with controls that fade away. */
  reading: boolean;
  setReading: (on: boolean) => void;
}

const ShellContext = createContext<ShellValue | null>(null);

export function useShell(): ShellValue {
  const v = useContext(ShellContext);
  if (!v) throw new Error("useShell must be used inside <ShellProvider>");
  return v;
}

function readTabs(path: string): TabsState {
  try {
    return parseTabs(window.localStorage.getItem(TABS_KEY), path);
  } catch {
    return initialTabs(path);
  }
}

const fileIn = (href: string) => (normalizePath(href) === "/app/file/" ? hrefParam(href, "id") : null);
/** Pages that list files, so a file closing can shrink back into its place on them. */
const listsFiles = (href: string) => ["home", "library", "recent", "starred"].includes(placeForPath(href) ?? "");

/** Changes page: a file opened from a list grows out of its card, and closing it goes back the other way. */
function change(from: string, to: string, go: () => void) {
  const opening = fileIn(to);
  const closing = fileIn(from);
  if (opening && !closing) growInto(opening, go);
  else if (closing && listsFiles(to)) shrinkFrom(closing, go);
  else go();
}

const OPENED = "crate.opened";

/**
 * The page left open last time, when Crate is being opened afresh: a new window or browser tab, not a
 * reload of Home or a link to Home from inside Crate. Null when that page was Home.
 */
function leftOpen(): string | null {
  try {
    if (sessionStorage.getItem(OPENED)) return null;
    if (document.referrer.startsWith(`${window.location.origin}/app/`)) return null;
    const saved = JSON.parse(window.localStorage.getItem(TABS_KEY) ?? "null") as Pick<TabsState, "tabs" | "activeId"> | null;
    const last = saved?.tabs.find((t) => t.id === saved.activeId)?.href;
    if (typeof last !== "string" || !last.startsWith("/app/")) return null;
    return normalizeHref(last) === HOME ? null : normalizeHref(last);
  } catch {
    return null;
  }
}

export function ShellProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const path = normalizePath(usePathname() ?? "/app/");
  const [search, setSearch] = useState("");
  const href = normalizeHref(search ? `${path}?${search}` : path);
  const [prefs, setPrefsState] = useState<Prefs>(defaultPrefs);
  const [prefsPersisted, setPrefsPersisted] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [focus, setFocus] = useState(false);
  const [reading, setReading] = useState(false);
  const [mac, setMac] = useState(true);
  const [tabLimit, setTabLimit] = useState(MAX_TABS);
  const [noRoomFor, setNoRoomFor] = useState<string | null>(null);
  const [tabs, changeTabs] = useReducer(
    (s: TabsState, a: TabsAction | { type: "replace"; state: TabsState }) =>
      a.type === "replace" ? tabsReducer(a.state, { type: "fit" }, tabLimit) : tabsReducer(s, a, tabLimit),
    path,
    initialTabs,
  );

  // The tabs as they'll be once everything asked for so far has been done.
  const tabsRef = useRef(tabs);
  const limitRef = useRef(tabLimit);
  useEffect(() => {
    tabsRef.current = tabs;
  }, [tabs]);
  useEffect(() => {
    limitRef.current = tabLimit;
    changeTabs({ type: "fit" });
  }, [tabLimit]);
  const dispatchTabs = useCallback((a: TabsAction) => {
    const wanted = a.type === "open" ? a.href : a.type === "reopen" ? tabsRef.current.closed.at(-1)?.href : undefined;
    if (wanted && limitRef.current < MAX_TABS && !hasRoom(tabsRef.current, wanted, limitRef.current)) return setNoRoomFor(normalizeHref(wanted));
    tabsRef.current = tabsReducer(tabsRef.current, a, limitRef.current);
    changeTabs(a);
  }, []);

  const lastActive = useRef(tabs.activeId);
  const hrefNow = useRef(href);
  useEffect(() => {
    hrefNow.current = href;
  }, [href]);
  /** Leaving Home for the page left open last time: until that shows, Home isn't the active tab's page. */
  const resuming = useRef(false);

  // Load stored state once, after hydration (the static HTML is identical for everyone, so
  // browser-only state cannot be read during render without a hydration mismatch).
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect -- one-time sync from localStorage after hydration */
    const saved = loadPrefs();
    setPrefsState(saved);
    setMac(isMacPlatform());
    const initialSearch = window.location.search.slice(1);
    setSearch(initialSearch);
    const here = normalizeHref(initialSearch ? `${path}?${initialSearch}` : path);
    const last = here === HOME && saved.startAt === "last" ? leftOpen() : null;
    const restored = readTabs(last ?? here);
    if (last) {
      resuming.current = true;
      router.replace(last);
    }
    lastActive.current = restored.activeId; // restoring is not a tab switch
    changeTabs({ type: "replace", state: restored });
    try {
      sessionStorage.setItem(OPENED, "1");
    } catch {
      /* storage blocked: Crate starts on Home */
    }
    setLoaded(true);
    /* eslint-enable react-hooks/set-state-in-effect */
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once on mount
  }, []);

  // Apply theme and density to <html>; follow the OS while the preference is "system".
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () =>
      atOnce(() => {
        const mode = resolveTheme(prefs.theme, mq.matches);
        document.documentElement.dataset.theme = mode;
        document.documentElement.dataset.density = prefs.density;
        applyThemeVars(mode, themeVars(prefs.themePreset, mode, prefs.accent, prefs.look));
      });
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [prefs.theme, prefs.density, prefs.themePreset, prefs.accent, prefs.look]);

  // Typefaces and text size, taken off again when leaving the app for the website.
  const { appFont, docFont, codeFont, textSize, style } = prefs;
  useEffect(() => {
    if (loaded) return applyFontVars(fontVars({ appFont, docFont, codeFont, textSize, style }));
  }, [loaded, appFont, docFont, codeFont, textSize, style]);
  // So is the style: the website has its own look.
  useEffect(() => {
    if (loaded) return applyStyle(style);
  }, [loaded, style]);

  const setPrefs = useCallback((patch: Partial<Prefs> | ((now: Prefs) => Partial<Prefs>)) => {
    setPrefsState((p) => {
      const next = { ...p, ...(typeof patch === "function" ? patch(p) : patch) };
      setPrefsPersisted(savePrefs(next));
      return next;
    });
  }, []);

  // The URL drives the active tab…
  useEffect(() => {
    // The path changes a moment before the query, so for one render `href` mixes the new page with the old
    // query. Following that would leave a stray tab behind; the address bar already has the real one.
    if (resuming.current) {
      if (href === HOME) return;
      resuming.current = false;
    }
    const real = window.location;
    const settled = normalizePath(real.pathname) === path && new URLSearchParams(real.search).toString() === new URLSearchParams(search).toString();
    if (!loaded || !settled) return;
    // A link to a file when no more tabs may be open: back to the tab it was followed from.
    if (isFileHref(href) && limitRef.current < MAX_TABS && !hasRoom(tabsRef.current, href, limitRef.current)) {
      setNoRoomFor(href);
      router.replace(activeTab(tabsRef.current).href);
      return;
    }
    dispatchTabs({ type: "navigate", href });
  }, [href, path, search, loaded, router, dispatchTabs]);

  // …and switching tabs drives the URL. Always push, even if the URL already matches, so a
  // navigation still in flight from the previous tab cannot land in the newly active one.
  const current = activeTab(tabs);
  useEffect(() => {
    if (lastActive.current === current.id) return;
    const before = lastActive.current;
    lastActive.current = current.id;
    // Closing a file's tab shrinks the file away; switching tabs is instant.
    const closed = !tabs.tabs.some((x) => x.id === before);
    if (closed) change(hrefNow.current, current.href, () => router.push(current.href));
    else router.push(current.href);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only react to tab switches
  }, [current.id]);

  useEffect(() => {
    if (!loaded) return;
    try {
      window.localStorage.setItem(TABS_KEY, JSON.stringify(tabs));
    } catch {
      /* storage unavailable: tabs simply won't survive a reload */
    }
  }, [tabs, loaded]);

  const navigate = useCallback(
    (href: string) => {
      setOverlay((o) => (o === "drawer" ? null : o));
      const to = normalizeHref(href);
      // A file or page already open in another tab is switched to, not opened a second time.
      const s = tabsRef.current;
      if (isFileHref(to) && limitRef.current < MAX_TABS && !hasRoom(s, to, limitRef.current)) return setNoRoomFor(to);
      const other = activeTab(s).href === to ? undefined : s.tabs.find((t) => t.href === to);
      change(hrefNow.current, to, () => (other ? dispatchTabs({ type: "activate", id: other.id }) : router.push(to)));
    },
    [router, dispatchTabs],
  );

  const value = useMemo<ShellValue>(
    () => ({ prefs, prefsReady: loaded, setPrefs, prefsPersisted, tabs, dispatchTabs, setTabLimit, noRoomFor, setNoRoomFor, overlay, setOverlay, mac, path, href, navigate, focus, setFocus, reading, setReading }),
    [prefs, loaded, setPrefs, prefsPersisted, tabs, dispatchTabs, noRoomFor, overlay, mac, path, href, navigate, focus, reading],
  );

  return (
    <ShellContext.Provider value={value}>
      {/* useSearchParams needs a Suspense boundary in a static export; keep it out of the page tree. */}
      <Suspense fallback={null}>
        <SearchSync onChange={setSearch} />
      </Suspense>
      {children}
    </ShellContext.Provider>
  );
}

function SearchSync({ onChange }: { onChange: (search: string) => void }) {
  const search = useSearchParams().toString();
  useEffect(() => onChange(search), [search, onChange]);
  return null;
}
