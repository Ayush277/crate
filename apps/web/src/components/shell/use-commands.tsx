"use client";

import { openMeetingNotes } from "@/components/meetings/meeting-notes";
import { FileTypeIcon, type PaletteItem } from "@crate/ui";
import { getFormat } from "@crate/file-core";
import {
  BookOpen,
  Users,
  Clock,
  FilePlus2,
  NotebookPen,
  Waypoints,
  Folder,
  FolderPlus,
  PanelRight,
  Upload,
  Home,
  Keyboard,
  Library,
  Monitor,
  Moon,
  PanelLeft,
  Plus,
  RotateCcw,
  Settings,
  Sheet,
  Star,
  Sun,
  Trash2,
  X,
  TextSearch,
  MessageSquareText,
  MessageSquareHeart,
  Palette,
  UserRound,
  Archive,
  LayoutTemplate,
  CalendarDays,
  Presentation,
  CalendarCheck,
  DatabaseBackup,
  EyeOff,
  FolderHeart,
  LifeBuoy,
  Lock,
  Wrench,
  Wallet,
  Bookmark,
  SquareKanban,
  Sparkles,
} from "lucide-react";
import { useCallback, useEffect, useEffectEvent, useMemo } from "react";
import { translate } from "@/lib/i18n";
import { updateChecklist } from "@/lib/onboarding";
import { useBackup } from "@/components/backup/backup-context";
import { useSample } from "@/components/onboarding/sample";
import { fileHref, folderHref, markPage, places, settingsSections, type PlaceId } from "@/lib/places";
import { useTextIndex } from "@/components/search/text-index";
import { fileActive, folderHidden, folderMap, folderPath } from "@/lib/library/ops";
import { useLibrary } from "@/components/library/library-context";
import { PaletteFilePreview } from "@/components/library/file-preview";
import { useLibraryUI } from "@/components/library/library-ui";
import { useHrefTitle } from "@/components/library/use-href-title";
import { useHasDesk } from "@/lib/desktop/desk";
import { listenDesktop } from "@/lib/desktop/native";
import { createMatcher, getShortcut, shortcutKeys, shortcuts, type ShortcutId } from "@/lib/shortcuts";
import { putOn, STYLES } from "@/lib/styles";
import { activeTab, HOME } from "@/lib/tabs";
import { TOOLS, toolHref } from "@/lib/tools/list";
import { useShell } from "./shell-context";
import { useAccount } from "@/components/account/account-context";

export const placeIcons: Record<PlaceId, typeof Home> = {
  home: Home,
  recent: Clock,
  starred: Star,
  library: Library,
  ask: MessageSquareText,
  team: Users,
  archive: Archive,
  templates: LayoutTemplate,
  tools: Wrench,
  planner: CalendarDays,
  money: Wallet,
  saved: Bookmark,
  boards: SquareKanban,
  graph: Waypoints,
  trash: Trash2,
  settings: Settings,
};

/** What else people call a place. */
const PLACE_WORDS: Partial<Record<PlaceId, string[]>> = {
  library: ["library", "documents"],
  money: ["expenses", "spending", "budget", "bills", "limit"],
  planner: ["planner", "tasks", "calendar", "todo", "reminders"],
  saved: ["youtube", "watch later", "read later", "podcasts", "links", "playlists", "bookmarks"],
  boards: ["canvas", "mind map", "whiteboard", "ai board"],
  team: ["work together", "approvals"],
};

function isTyping(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (el as HTMLElement).isContentEditable;
}

/** Runs a shortcut's action. Shared by the keyboard handler and the palette. */
export function useShortcutActions(): Record<ShortcutId, () => void> {
  const { prefs, setPrefs, dispatchTabs, setOverlay, navigate, tabs, path, reading, setReading } = useShell();
  const ui = useLibraryUI();
  const { requireAccount } = useAccount();
  return useMemo(() => {
    const go = (id: PlaceId) => () => navigate(places.find((p) => p.id === id)!.href);
    return {
      palette: () => setOverlay("palette"),
      toggleSidebar: () => {
        if (window.matchMedia("(max-width: 767px)").matches) setOverlay("drawer");
        else setPrefs({ sidebarCollapsed: !prefs.sidebarCollapsed });
      },
      shortcuts: () => setOverlay("shortcuts"),
      // Home is one tab; when you are already on it, a new tab means "take me somewhere".
      newTab: () => (activeTab(tabs).href === HOME ? setOverlay("palette") : dispatchTabs({ type: "open", href: HOME })),
      closeTab: () => dispatchTabs({ type: "close", id: activeTab(tabs).id }),
      reopenTab: () => dispatchTabs({ type: "reopen" }),
      nextTab: () => dispatchTabs({ type: "cycle", dir: 1 }),
      prevTab: () => dispatchTabs({ type: "cycle", dir: -1 }),
      goHome: go("home"),
      goRecent: go("recent"),
      goStarred: go("starred"),
      goLibrary: go("library"),
      goTrash: go("trash"),
      goArchive: go("archive"),
      goTemplates: go("templates"),
      goTools: go("tools"),
      goPlanner: go("planner"),
      goGraph: go("graph"),
      goMoney: go("money"),
      goSaved: go("saved"),
      goBoards: go("boards"),
      goAsk: go("ask"),
    goTeam: go("team"),
      goSettings: go("settings"),
      addFiles: () => ui.openAdd(),
      newFolder: () => {
        if (window.location.pathname !== "/app/library/") navigate("/app/library/");
        ui.openNewFolder();
      },
      newDocument: () => ui.createNew("document"),
      toggleInspector: () => setPrefs({ inspector: !prefs.inspector }),
      readMode: () => setReading(path === "/app/file/" && !reading),
      askAi: () => {
        if (path !== "/app/file/") navigate("/app/ask/");
        else if (requireAccount("ask")) setPrefs({ assistant: !prefs.assistant, ...(prefs.assistant ? {} : { inspector: false }) });
      },
      quickLook: () => undefined, // The list of files does this itself (file-list.tsx).
    };
  }, [prefs.sidebarCollapsed, prefs.inspector, prefs.assistant, requireAccount, setPrefs, dispatchTabs, setOverlay, navigate, tabs, ui, path, reading, setReading]);
}

/** Global keyboard handling. Disabled while a modal overlay owns the keyboard. */
export function useGlobalShortcuts(): void {
  const { mac, overlay, setOverlay } = useShell();
  const actions = useShortcutActions();

  // Reads the latest overlay and actions without re-subscribing the listener.
  const onShortcut = useEffectEvent((id: ShortcutId, e: KeyboardEvent) => {
    if (overlay && id !== "palette") return;
    e.preventDefault();
    if (id === "palette" && overlay === "palette") return;
    actions[id]();
  });

  useEffect(() => {
    const matcher = createMatcher(shortcuts, mac);
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || e.repeat) return;
      const id = matcher.feed(e, performance.now(), isTyping(document.activeElement));
      if (id) onShortcut(id, e);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mac]);

  // Mac app: menu items carry shortcut ids and run the same actions.
  const onMenu = useEffectEvent((id: string) => {
    if (!(id in actions)) return;
    if (overlay && id !== "palette") setOverlay(null);
    actions[id as ShortcutId]();
  });
  useEffect(() => listenDesktop({ menu: (id) => onMenu(id) }), []);
}

/** Everything the ⌘K palette can do. Each item runs a real action. */
export function usePaletteItems(): PaletteItem[] {
  const { mac, prefs, setPrefs, navigate, tabs, dispatchTabs, path } = useShell();
  const actions = useShortcutActions();
  const { snapshot } = useLibrary();
  const ui = useLibraryUI();
  const titleFor = useHrefTitle();
  const account = useAccount();
  const { backUp, pickRestore } = useBackup();
  const { open: openSample, openBoard: openExample } = useSample();
  const menuBar = useHasDesk();
  return useMemo(() => {
    const keys = (id: ShortcutId) => shortcutKeys(getShortcut(id), mac);
    const fm = folderMap(snapshot.folders);
    const fileItems: PaletteItem[] = snapshot.files
      .filter((f) => fileActive(fm, f))
      // Every file is searchable; most recent first, and the palette caps how many it renders.
      .sort((a, b) => (b.openedAt ?? b.createdAt) - (a.openedAt ?? a.createdAt))
      .map((f) => {
        const where = folderPath(fm, f.folderId).map((x) => x.name).join(" / ") || "Files";
        return {
          id: `file-${f.id}`,
          group: "Files",
          bulk: true,
          label: f.name,
          hint: where,
          keywords: [getFormat(f.formatId).kind, where],
          icon: <FileTypeIcon ext={f.name.includes(".") ? f.name.slice(f.name.lastIndexOf(".") + 1) : f.formatId} family={getFormat(f.formatId).family} size={16} />,
          preview: () => <PaletteFilePreview file={f} where={where} />,
          run: () => navigate(fileHref(f.id)),
        };
      });
    const folderItems: PaletteItem[] = snapshot.folders
      .filter((f) => !folderHidden(fm, f.id))
      .map((f) => ({
        id: `folder-${f.id}`,
        group: "Folders",
        bulk: true,
        label: f.name,
        hint: folderPath(fm, f.parentId).map((x) => x.name).join(" / ") || "Files",
        icon: <Folder size={16} aria-hidden />,
        run: () => navigate(folderHref(f.id)),
      }));
    const items: PaletteItem[] = [
      { id: "add-files", group: "Files", label: "Add files…", keywords: ["import", "upload", "open"], icon: <Upload size={16} aria-hidden />, shortcut: keys("addFiles"), run: actions.addFiles },
      { id: "backup", group: "Files", label: "Back up everything", keywords: ["backup", "export", "zip", "download", "save", "copy"], icon: <DatabaseBackup size={16} aria-hidden />, run: () => void backUp() },
      { id: "restore-backup", group: "Files", label: "Restore from a backup…", keywords: ["backup", "import", "zip", "recover"], icon: <RotateCcw size={16} aria-hidden />, run: pickRestore },
      { id: "sample", group: "Help", label: "Open the sample workspace", keywords: ["demo", "example", "try", "tour"], icon: <FolderHeart size={16} aria-hidden />, run: () => void openSample() },
      { id: "example-board", group: "Help", label: "Open the example board", keywords: ["demo", "example", "sample", "ai", "canvas", "proof"], icon: <Waypoints size={16} aria-hidden />, run: () => void openExample() },
      { id: "new-folder", group: "Files", label: "New folder…", keywords: ["create", "directory"], icon: <FolderPlus size={16} aria-hidden />, shortcut: keys("newFolder"), run: actions.newFolder },
      { id: "new-document", group: "Files", label: "New document", keywords: ["create", "write", "doc", "text", "word"], icon: <FilePlus2 size={16} aria-hidden />, shortcut: keys("newDocument"), run: actions.newDocument },
      { id: "new-spreadsheet", group: "Files", label: "New spreadsheet", keywords: ["create", "sheet", "excel", "table", "xlsx"], icon: <Sheet size={16} aria-hidden />, run: () => ui.createNew("spreadsheet") },
      { id: "new-presentation", group: "Files", label: "New presentation", keywords: ["create", "slides", "powerpoint", "pptx", "deck"], icon: <Presentation size={16} aria-hidden />, run: () => ui.createNew("presentation") },
      { id: "new-organizer", group: "Files", label: "New organizer", keywords: ["create", "plan", "day", "planner", "calendar", "todo", "checklist", "notion", "organizer"], icon: <CalendarCheck size={16} aria-hidden />, run: () => ui.createNew("organizer") },
      { id: "new-canvas", group: "Files", label: "New board", keywords: ["create", "canvas", "mind map", "obsidian", "connect", "whiteboard"], icon: <Waypoints size={16} aria-hidden />, run: () => ui.createNew("canvas") },
      { id: "meeting-notes", group: "Files", label: "Meeting notes…", keywords: ["meeting", "notes", "transcript", "meet", "teams", "zoom", "minutes"], icon: <NotebookPen size={16} aria-hidden />, run: openMeetingNotes },
      { id: "new-text", group: "Files", label: "New text file", keywords: ["create", "txt", "plain"], icon: <FilePlus2 size={16} aria-hidden />, run: () => ui.createNew("text") },
      { id: "new-markdown", group: "Files", label: "New Markdown file", keywords: ["create", "md", "notes"], icon: <FilePlus2 size={16} aria-hidden />, run: () => ui.createNew("markdown") },
      { id: "new-json", group: "Files", label: "New JSON file", keywords: ["create", "data"], icon: <FilePlus2 size={16} aria-hidden />, run: () => ui.createNew("json") },
      { id: "new-lock", group: "Files", label: "New locked folder…", keywords: ["password", "private", "encrypt", "secret", "lock"], icon: <Lock size={16} aria-hidden />, run: () => ui.openLock() },
      ...TOOLS.map((x) => ({ id: `tool-${x.id}`, group: "Tools", label: x.label, keywords: [...x.words], icon: <Wrench size={16} aria-hidden />, run: () => navigate(toolHref(x.id)) })),
      ...places.map((p) => {
      const Icon = placeIcons[p.id];
      return {
        id: `go-${p.id}`,
        group: "Go to",
        // Translated, with the English name kept as a keyword so typing either finds it.
        label: translate(prefs.language, p.label),
        keywords: [p.label, ...(PLACE_WORDS[p.id] ?? [])],
        icon: <Icon size={16} aria-hidden />,
        shortcut: keys(p.shortcut),
        run: () => navigate(p.href),
      } satisfies PaletteItem;
      }),
    ];
    for (const s of settingsSections) {
      if (s.id === "mac" && !menuBar) continue;
      items.push({
        id: `settings-${s.id}`,
        group: "Settings",
        label: `${translate(prefs.language, "Settings")}: ${translate(prefs.language, s.label)}`,
        keywords: [s.label],
        icon: <Settings size={16} aria-hidden />,
        run: () => navigate(`/app/settings/${s.id}/`),
      });
    }
    const themes = [
      { v: "light", label: "Use light theme", icon: Sun },
      { v: "dark", label: "Use dark theme", icon: Moon },
      { v: "system", label: "Match system theme", icon: Monitor },
    ] as const;
    for (const t of themes) {
      items.push({
        id: `theme-${t.v}`,
        group: "Appearance",
        label: t.label,
        keywords: ["theme", "appearance", "mode"],
        icon: <t.icon size={16} aria-hidden />,
        ...(prefs.theme === t.v ? { hint: "current" } : {}),
        run: () => setPrefs({ theme: t.v }),
      });
    }
    for (const s of STYLES) {
      items.push({
        id: `style-${s.id}`,
        group: "Appearance",
        label: `${translate(prefs.language, "Style")}: ${translate(prefs.language, s.name)}`,
        keywords: ["theme", "look", "appearance", s.name],
        icon: <Palette size={16} aria-hidden />,
        ...(prefs.style === s.id ? { hint: "current" } : {}),
        run: () => setPrefs((now) => putOn(s.id, now)),
      });
    }
    for (const d of ["compact", "default", "comfortable"] as const) {
      items.push({
        id: `density-${d}`,
        group: "Appearance",
        label: `Density: ${d[0]!.toUpperCase()}${d.slice(1)}`,
        keywords: ["rows", "spacing"],
        ...(prefs.density === d ? { hint: "current" } : {}),
        run: () => setPrefs({ density: d }),
      });
    }
    items.push(
      { id: "tab-new", group: "Tabs", label: "New tab", icon: <Plus size={16} aria-hidden />, shortcut: keys("newTab"), run: actions.newTab },
      { id: "tab-close", group: "Tabs", label: "Close tab", icon: <X size={16} aria-hidden />, shortcut: keys("closeTab"), run: actions.closeTab },
    );
    if (tabs.closed.length) {
      items.push({ id: "tab-reopen", group: "Tabs", label: "Reopen closed tab", icon: <RotateCcw size={16} aria-hidden />, shortcut: keys("reopenTab"), run: actions.reopenTab });
    }
    if (tabs.tabs.length > 1) {
      for (const t of tabs.tabs) {
        items.push({
          id: `tab-switch-${t.id}`,
          group: "Tabs",
          label: `Switch to tab: ${titleFor(t.href)}`,
          ...(t.id === tabs.activeId ? { hint: "current" } : {}),
          run: () => dispatchTabs({ type: "activate", id: t.id }),
        });
      }
    }
    items.push(
      { id: "sidebar", group: "View", label: "Toggle sidebar", icon: <PanelLeft size={16} aria-hidden />, shortcut: keys("toggleSidebar"), run: actions.toggleSidebar },
      { id: "inspector", group: "View", label: "Show or hide details panel", icon: <PanelRight size={16} aria-hidden />, shortcut: keys("toggleInspector"), run: actions.toggleInspector },
      ...(path === "/app/file/" ? [{ id: "read", group: "View", label: "Read in full screen", icon: <BookOpen size={16} aria-hidden />, shortcut: keys("readMode"), run: actions.readMode }, { id: "ask-ai", group: "View", label: "Ask AI about this file", keywords: ["chat", "assistant", "explain", "change"], icon: <Sparkles size={16} aria-hidden />, shortcut: keys("askAi"), run: actions.askAi }] : []),
      { id: "blur", group: "View", label: prefs.blurPreviews ? "Show file previews" : "Blur file previews", keywords: ["privacy", "hide", "screen share"], icon: <EyeOff size={16} aria-hidden />, run: () => setPrefs({ blurPreviews: !prefs.blurPreviews }) },
      { id: "website", group: "Help", label: "Help and website", keywords: ["guide", "how to", "welcome", "support", "faq"], icon: <LifeBuoy size={16} aria-hidden />, run: () => window.open("/welcome/", "_blank", "noopener") },
      { id: "shortcuts", group: "Help", label: "Keyboard shortcuts", icon: <Keyboard size={16} aria-hidden />, shortcut: keys("shortcuts"), run: actions.shortcuts },
    );
    if (account.status === "signed-in")
      items.push({ id: "account", group: "Help", label: translate(prefs.language, "Profile"), keywords: ["account", "profile", "picture", "avatar", "sign out"], icon: <UserRound size={16} aria-hidden />, run: () => navigate("/app/account/") });
    else if (account.status === "signed-out")
      items.push({ id: "account", group: "Help", label: translate(prefs.language, "Sign in"), keywords: ["account", "sign up", "google", "login"], icon: <UserRound size={16} aria-hidden />, run: () => navigate("/app/account/") });
    if (account.canGiveFeedback)
      items.push({ id: "feedback", group: "Help", label: translate(prefs.language, "Give feedback"), keywords: ["review", "stars", "rate", "comment"], icon: <MessageSquareHeart size={16} aria-hidden />, run: account.openFeedback });
    return [...items, ...folderItems, ...fileItems];
  }, [mac, prefs.theme, prefs.style, prefs.density, prefs.language, prefs.blurPreviews, backUp, pickRestore, openSample, openExample, setPrefs, navigate, tabs, dispatchTabs, path, actions, snapshot, titleFor, ui, account.status, account.canGiveFeedback, account.openFeedback, menuBar]);
}

/** ⌘K results for words found inside files, with where they were found. */
export function useContentResults(): (query: string) => PaletteItem[] {
  const { navigate } = useShell();
  const { snapshot } = useLibrary();
  const index = useTextIndex();
  return useCallback(
    (query: string) => {
      if (query.trim().length < 2) return [];
      const fm = folderMap(snapshot.folders);
      const byId = new Map(snapshot.files.filter((f) => fileActive(fm, f)).map((f) => [f.id, f]));
      const words = query.toLowerCase().split(/\s+/).filter(Boolean);
      const found = index.search(query, 20);
      // Ticks "Search inside it" on Home, once this render is done.
      if (found.some((h) => byId.has(h.fileId))) queueMicrotask(() => updateChecklist({ searched: true }));
      return found.flatMap((hit) => {
        const f = byId.get(hit.fileId);
        // A file whose name already matches is listed by name; don't show it twice.
        if (!f || words.every((w) => f.name.toLowerCase().includes(w))) return [];
        return [
          {
            id: `text-${f.id}`,
            group: "Inside files",
            label: f.name,
            hint: hit.page ? `page ${hit.page}` : undefined,
            detail: (
              <>
                {hit.snippet.before}
                <mark className="rounded-[2px] bg-[var(--bg-selected)] px-0.5 text-ink">{hit.snippet.match}</mark>
                {hit.snippet.after}
              </>
            ),
            icon: <TextSearch size={16} aria-hidden />,
            run: () => {
              if (hit.page) markPage(f.id, hit.page);
              navigate(fileHref(f.id));
            },
          },
        ];
      });
    },
    [index, snapshot.files, snapshot.folders, navigate],
  );
}
