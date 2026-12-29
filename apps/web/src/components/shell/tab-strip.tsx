"use client";

import { cx, IconButton, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, Tooltip } from "@crate/ui";
import { Plus, SquareX, X } from "lucide-react";
import { Fragment, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { colourHex, FOLDER_COLOURS } from "@/lib/pins";
import { MAX_GROUPS, type Tab, type TabGroup } from "@/lib/tabs";
import { useHrefTitle } from "@/components/library/use-href-title";
import { getShortcut, shortcutKeys } from "@/lib/shortcuts";
import { useShell } from "./shell-context";
import { TabIcon } from "./tab-icon";
import { TabList } from "./tab-list";
import { useShortcutActions } from "./use-commands";
import { useT } from "@/lib/i18n";

/**
 * Open workspaces. Tabs share the room there is: they get narrower as more are opened, then keep only
 * their icon, and the list button at the end always has every one of them by name. Arrow keys move between tabs (roving focus); Delete closes the focused tab.
 * Pinned tabs sit first and show only their icon. Grouped tabs follow a coloured label that
 * collapses and expands the group; right-click a tab or a label for its options. Drag a tab to move
 * it, or use Control+Shift+arrow on it, or Move left and Move right in its menu.
 */
export function TabStrip({ className }: { className?: string }) {
  const t = useT();
  const { tabs, dispatchTabs, mac } = useShell();
  const actions = useShortcutActions();
  const listRef = useRef<HTMLDivElement>(null);
  const titleFor = useHrefTitle();

  // The open tab is always in sight, and a mouse wheel moves the strip when it is fuller than the window.
  const activeId = tabs.activeId;
  const count = tabs.tabs.length;
  useEffect(() => {
    listRef.current?.querySelector(`[data-tab="${activeId}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeId, count]);
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || el.scrollWidth <= el.clientWidth) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);

  const collapsed = new Set(tabs.groups.filter((g) => g.collapsed).map((g) => g.id));
  const visible = tabs.tabs.filter((x) => !x.groupId || !collapsed.has(x.groupId));

  const focusTab = (i: number) => {
    const els = listRef.current?.querySelectorAll<HTMLButtonElement>("[role=tab]");
    if (!els?.length) return;
    const n = els.length;
    const el = els[((i % n) + n) % n];
    el?.focus();
    el?.click();
  };

  /** One place left or right among the tabs that show. */
  const nudge = (id: string, dir: 1 | -1) => {
    const i = visible.findIndex((x) => x.id === id);
    const to = i + dir;
    if (i < 0 || to < 0 || to >= visible.length || !!visible[to]!.pinned !== !!visible[i]!.pinned) return;
    dispatchTabs({ type: "move", id, before: dir < 0 ? visible[to]!.id : (visible[to + 1]?.id ?? null) });
  };

  const { drag, startDrag, dragged } = useTabDrag(listRef, visible, (id, before) => dispatchTabs({ type: "move", id, before }));

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, i: number, id: string) => {
    if (e.ctrlKey && e.shiftKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
      e.preventDefault();
      nudge(id, e.key === "ArrowLeft" ? -1 : 1);
      return;
    }
    const moves: Record<string, number> = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: visible.length - 1 };
    const to = moves[e.key];
    if (to !== undefined) {
      e.preventDefault();
      focusTab(to);
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      dispatchTabs({ type: "close", id });
    }
  };

  const [menuFor, setMenuFor] = useState<{ id: string; x: number; y: number } | null>(null);
  const [groupMenu, setGroupMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const menuTab = menuFor ? tabs.tabs.find((x) => x.id === menuFor.id) : undefined;
  const menuGroup = groupMenu ? tabs.groups.find((g) => g.id === groupMenu.id) : undefined;
  const many = tabs.tabs.length > 1;
  const newTab = (
    <Tooltip content={t("New tab")} shortcut={shortcutKeys(getShortcut("newTab"), mac)}>
      <IconButton label={t("New tab")} size="xs" className="shrink-0" onClick={actions.newTab}>
        <Plus size={14} aria-hidden />
      </IconButton>
    </Tooltip>
  );

  const renderTab = (tab: Tab, group: TabGroup | undefined) => {
    const i = visible.findIndex((x) => x.id === tab.id);
    const active = tab.id === tabs.activeId;
    const pinned = !!tab.pinned;
    const title = titleFor(tab.href);
    return (
      <div
        key={tab.id}
        role="presentation"
        data-tab={tab.id}
        data-on={active || undefined}
        onPointerDown={(e) => startDrag(e, tab.id)}
        style={drag ? (drag.id === tab.id ? { transform: `translateX(${drag.dx}px)`, zIndex: 5, background: "var(--bg-surface)" } : { transform: `translateX(${drag.shift[tab.id] ?? 0}px)`, transition: "transform 160ms var(--ease-out)" }) : undefined}
        className={cx(
          drag?.id === tab.id && "shadow-2",
          "crate-tab group relative flex h-8 items-center rounded-md text-sm transition-colors duration-[var(--motion-fast)]",
          // Every tab has the same width, and they all give way together. The open one keeps room for its name.
          pinned ? "w-9 shrink-0 justify-center" : cx("@container w-[176px] shrink", active ? "min-w-[116px]" : "min-w-[38px]"),
          active ? "font-medium text-ink" : "text-ink-2 hover:text-ink",
        )}
      >
        {group ? <span aria-hidden className="absolute inset-x-2.5 bottom-0 h-[2px] rounded-full" style={{ background: colourHex(group.colour) ?? undefined }} /> : null}
        <button
          type="button"
          role="tab"
          id={`tab-${tab.id}`}
          aria-selected={active}
          aria-keyshortcuts="Delete"
          aria-label={pinned ? `${title} (pinned)` : group ? `${title}, in ${group.name}` : undefined}
          title={title}
          tabIndex={active ? 0 : -1}
          onClick={() => !dragged.current && dispatchTabs({ type: "activate", id: tab.id })}
          onAuxClick={(e) => e.button === 1 && dispatchTabs({ type: "close", id: tab.id })}
          onContextMenu={(e) => {
            e.preventDefault();
            setMenuFor({ id: tab.id, x: e.clientX, y: e.clientY });
          }}
          onKeyDown={(e) => onKeyDown(e, i, tab.id)}
          className={cx(
            "flex h-full min-w-0 flex-1 items-center gap-2 rounded-sm text-left outline-none focus-visible:shadow-focus",
            pinned ? "justify-center px-0" : "justify-center px-0 @min-[64px]:justify-start @min-[64px]:pl-2.5 @min-[64px]:pr-1",
          )}
        >
          <TabIcon href={tab.href} active={active} />
          {pinned ? null : <span data-full-name={title} className="min-w-0 truncate @max-[64px]:hidden">{title}</span>}
        </button>
        {/* Mouse affordance only; keyboard and screen-reader users close with Delete or the Close tab shortcut. Pinned tabs close from their menu. */}
        {pinned ? null : (
          <button
            type="button"
            aria-hidden="true"
            data-close
            title={`Close ${title}`}
            tabIndex={-1}
            onClick={() => dispatchTabs({ type: "close", id: tab.id })}
            className={cx(
              "mr-1 grid size-5 shrink-0 place-items-center rounded-xs text-ink-3 hover:bg-hover hover:text-ink @max-[92px]:hidden",
              active ? "opacity-100" : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100",
            )}
          >
            <X size={13} aria-hidden />
          </button>
        )}
      </div>
    );
  };

  return (
    <div className={cx("flex min-w-0 items-center gap-1", className)}>
      <div className="flex min-w-0 flex-1 items-center gap-1">
        <div ref={listRef} role="tablist" aria-label={t("Open tabs")} className="-my-1 flex min-w-0 items-center gap-1 overflow-x-auto px-0.5 py-1 [scrollbar-width:none]">
          {tabs.tabs.map((tab) => {
            const group = tab.groupId ? tabs.groups.find((g) => g.id === tab.groupId) : undefined;
            const first = group && tabs.tabs.find((x) => x.groupId === group.id)?.id === tab.id;
            const chip =
              group && first ? (
                <GroupChip
                  group={group}
                  count={tabs.tabs.filter((x) => x.groupId === group.id).length}
                  renaming={renaming === group.id}
                  onToggle={() => dispatchTabs({ type: "toggleGroup", groupId: group.id })}
                  onMenu={(x, y) => setGroupMenu({ id: group.id, x, y })}
                  onRename={(name) => {
                    setRenaming(null);
                    if (name !== null) dispatchTabs({ type: "renameGroup", groupId: group.id, name });
                  }}
                />
              ) : null;
            return (
              <Fragment key={tab.id}>
                {chip}
                {group?.collapsed ? null : renderTab(tab, group)}
              </Fragment>
            );
          })}
        </div>
        {newTab}
        {many ? (
          <Tooltip content={t("Close other tabs: keep only this one")}>
            <IconButton label={t("Close other tabs")} size="xs" className="shrink-0" onClick={() => dispatchTabs({ type: "closeOthers", id: tabs.activeId })}>
              <SquareX size={14} aria-hidden />
            </IconButton>
          </Tooltip>
        ) : null}
        {many ? <TabList /> : null}
      </div>
      <Menu open={menuFor !== null} onOpenChange={(o) => !o && setMenuFor(null)}>
        <MenuTrigger asChild>
          <span aria-hidden className="pointer-events-none fixed size-0" style={{ left: menuFor?.x ?? 0, top: menuFor?.y ?? 0 }} />
        </MenuTrigger>
        <MenuContent label={t("Tab")}>
          {menuTab ? (
            <>
              <MenuItem onSelect={() => dispatchTabs({ type: "pin", id: menuTab.id, pinned: !menuTab.pinned })}>{menuTab.pinned ? t("Unpin tab") : t("Pin tab")}</MenuItem>
              {menuTab.pinned ? null : (
                <>
                  <MenuItem disabled={tabs.groups.length >= MAX_GROUPS} onSelect={() => dispatchTabs({ type: "group", id: menuTab.id })}>
                    {t("Add to new group")}
                  </MenuItem>
                  {tabs.groups
                    .filter((g) => g.id !== menuTab.groupId)
                    .map((g) => (
                      <MenuItem key={g.id} onSelect={() => dispatchTabs({ type: "group", id: menuTab.id, groupId: g.id })}>
                        <span className="inline-flex items-center gap-2">
                          <span aria-hidden className="size-2.5 rounded-full" style={{ background: colourHex(g.colour) ?? undefined }} />
                          {t("Move to {name}", { name: g.name })}
                        </span>
                      </MenuItem>
                    ))}
                  {menuTab.groupId ? <MenuItem onSelect={() => dispatchTabs({ type: "ungroup", id: menuTab.id })}>{t("Remove from group")}</MenuItem> : null}
                </>
              )}
              {many ? (
                <>
                  <MenuItem disabled={!canNudge(visible, menuTab.id, -1)} onSelect={() => nudge(menuTab.id, -1)}>{t("Move left")}</MenuItem>
                  <MenuItem disabled={!canNudge(visible, menuTab.id, 1)} onSelect={() => nudge(menuTab.id, 1)}>{t("Move right")}</MenuItem>
                </>
              ) : null}
              <MenuSeparator />
            </>
          ) : null}
          <MenuItem onSelect={() => menuFor && dispatchTabs({ type: "close", id: menuFor.id })}>{t("Close tab")}</MenuItem>
          <MenuItem disabled={!many} onSelect={() => menuFor && dispatchTabs({ type: "closeOthers", id: menuFor.id })}>
            Close other tabs
          </MenuItem>
          <MenuItem disabled={!menuFor || tabs.tabs.at(-1)?.id === menuFor.id} onSelect={() => menuFor && dispatchTabs({ type: "closeRight", id: menuFor.id })}>
            Close tabs to the right
          </MenuItem>
          <MenuSeparator />
          <MenuItem onSelect={actions.newTab}>{t("New tab")}</MenuItem>
        </MenuContent>
      </Menu>
      <Menu open={groupMenu !== null} onOpenChange={(o) => !o && setGroupMenu(null)}>
        <MenuTrigger asChild>
          <span aria-hidden className="pointer-events-none fixed size-0" style={{ left: groupMenu?.x ?? 0, top: groupMenu?.y ?? 0 }} />
        </MenuTrigger>
        <MenuContent label={t("Tab group")}>
          {menuGroup ? (
            <>
              <MenuItem onSelect={() => setRenaming(menuGroup.id)}>{t("Rename group")}</MenuItem>
              <div role="group" aria-label={t("Group colour")} className="flex items-center gap-1 px-2 py-1.5">
                {FOLDER_COLOURS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    aria-label={`${c.name} group`}
                    aria-pressed={menuGroup.colour === c.id}
                    onClick={() => dispatchTabs({ type: "colourGroup", groupId: menuGroup.id, colour: c.id })}
                    className={cx(
                      "size-4 rounded-full outline-none transition-transform focus-visible:shadow-focus",
                      menuGroup.colour === c.id && "ring-2 ring-ink ring-offset-1 ring-offset-raised",
                    )}
                    style={{ background: c.hex }}
                  />
                ))}
              </div>
              <MenuItem onSelect={() => dispatchTabs({ type: "toggleGroup", groupId: menuGroup.id })}>
                {menuGroup.collapsed ? t("Expand group") : t("Collapse group")}
              </MenuItem>
              <MenuSeparator />
              <MenuItem onSelect={() => dispatchTabs({ type: "ungroupAll", groupId: menuGroup.id })}>{t("Ungroup")}</MenuItem>
              <MenuItem onSelect={() => dispatchTabs({ type: "closeGroup", groupId: menuGroup.id })}>{t("Close group")}</MenuItem>
            </>
          ) : null}
        </MenuContent>
      </Menu>
    </div>
  );
}

function canNudge(tabs: Tab[], id: string, dir: 1 | -1): boolean {
  const i = tabs.findIndex((x) => x.id === id);
  const other = tabs[i + dir];
  return i >= 0 && !!other && !!other.pinned === !!tabs[i]!.pinned;
}

interface Drag {
  id: string;
  dx: number;
  /** How far each other tab has moved aside. */
  shift: Record<string, number>;
  /** The tab it would land in front of; null for the end. */
  before: string | null;
}

/** Dragging a tab with a mouse or pen: it follows the pointer and the others make room. A finger still scrolls the strip. */
function useTabDrag(list: React.RefObject<HTMLDivElement | null>, tabs: Tab[], onMove: (id: string, before: string | null) => void) {
  const [drag, setDrag] = useState<Drag | null>(null);
  /** True from the first movement until just after letting go, so the release isn't also a click. */
  const dragged = useRef(false);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  const startDrag = (e: ReactPointerEvent<HTMLDivElement>, id: string) => {
    if (e.button !== 0 || e.pointerType === "touch" || tabs.length < 2 || (e.target as Element).closest("[data-close]")) return;
    const x0 = e.clientX;
    const scroll0 = list.current?.scrollLeft ?? 0;
    const pinned = !!tabs.find((x) => x.id === id)?.pinned;
    const boxes = tabs
      .filter((x) => !!x.pinned === pinned)
      .flatMap((x) => {
        const el = list.current?.querySelector(`[data-tab="${x.id}"]`);
        if (!el) return [];
        const r = el.getBoundingClientRect();
        return [{ id: x.id, left: r.left, width: r.width, mid: r.left + r.width / 2 }];
      });
    const from = boxes.findIndex((b) => b.id === id);
    const me = boxes[from];
    if (!me || boxes.length < 2) return;
    const step = me.width + 4;
    let now: Drag | null = null;
    const move = (ev: PointerEvent) => {
      const raw = ev.clientX - x0;
      if (!now && Math.abs(raw) < 6) return;
      dragged.current = true;
      const edge = list.current?.getBoundingClientRect();
      if (edge && list.current) list.current.scrollLeft += ev.clientX > edge.right - 24 ? 8 : ev.clientX < edge.left + 24 ? -8 : 0;
      const last = boxes[boxes.length - 1]!;
      const dx = Math.max(boxes[0]!.left - me.left, Math.min(last.left + last.width - me.left - me.width, raw + (list.current?.scrollLeft ?? 0) - scroll0));
      let to = from;
      const shift: Record<string, number> = {};
      boxes.forEach((b, i) => {
        // A tab moves aside once the dragged one's leading edge passes its middle.
        if (i > from && me.left + me.width + dx > b.mid) {
          shift[b.id] = -step;
          to = i;
        } else if (i < from && me.left + dx < b.mid) {
          shift[b.id] = step;
          to = Math.min(to, i);
        }
      });
      const all = tabs.findIndex((x) => x.id === boxes[to]!.id);
      now = { id, dx, shift, before: to > from ? (tabs[all + 1]?.id ?? null) : boxes[to]!.id };
      setDrag(now);
    };
    const end = (cancel: boolean) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", off);
      window.removeEventListener("keydown", esc, true);
      stop.current = null;
      setDrag(null);
      if (now && !cancel && now.before !== id) onMove(id, now.before);
      setTimeout(() => (dragged.current = false), 0);
    };
    const up = () => end(false);
    const off = () => end(true);
    const esc = (ev: globalThis.KeyboardEvent) => ev.key === "Escape" && now && (ev.stopPropagation(), end(true));
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", off);
    window.addEventListener("keydown", esc, true);
    stop.current = off;
  };
  return { drag, startDrag, dragged };
}

/** The coloured label in front of a tab group: click to collapse or expand, right-click for its menu. */
function GroupChip({
  group,
  count,
  renaming,
  onToggle,
  onMenu,
  onRename,
}: {
  group: TabGroup;
  count: number;
  renaming: boolean;
  onToggle: () => void;
  onMenu: (x: number, y: number) => void;
  onRename: (name: string | null) => void;
}) {
  const tabsWord = `${count} ${count === 1 ? "tab" : "tabs"}`;
  const hex = colourHex(group.colour) ?? "#8b8d98";
  const inputRef = useRef<HTMLInputElement>(null);
  // The menu that started the rename hands focus back as it closes, so take it a moment later.
  useEffect(() => {
    if (!renaming) return;
    const id = window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 60);
    return () => window.clearTimeout(id);
  }, [renaming]);
  if (renaming) {
    return (
      <input
        ref={inputRef}
        aria-label="Group name"
        defaultValue={group.name}
        maxLength={40}
        onBlur={(e) => onRename(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") onRename(e.currentTarget.value);
          if (e.key === "Escape") onRename(null);
        }}
        className="h-6 w-28 shrink-0 rounded-sm border border-line bg-surface px-2 text-xs text-ink outline-none focus-visible:shadow-focus"
      />
    );
  }
  return (
    <button
      type="button"
      aria-expanded={!group.collapsed}
      aria-label={`${group.name} group, ${tabsWord}`}
      title={group.collapsed ? `Show ${tabsWord}. Right-click for options.` : "Collapse. Right-click for options."}
      onClick={onToggle}
      onContextMenu={(e) => {
        e.preventDefault();
        onMenu(e.clientX, e.clientY);
      }}
      className="flex h-6 max-w-[140px] shrink-0 items-center gap-1.5 rounded-sm px-2 text-xs font-medium text-ink outline-none transition-opacity hover:opacity-80 focus-visible:shadow-focus"
      style={{ background: `color-mix(in srgb, ${hex} 22%, transparent)` }}
    >
      <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: hex }} />
      <span className="truncate">{group.name}</span>
      {group.collapsed ? <span className="rounded-full bg-hover px-1.5 text-2xs leading-4 text-ink-2">{count}</span> : null}
    </button>
  );
}
