"use client";

import { cx, IconButton, Tooltip } from "@crate/ui";
import { FileText, Folder, Plus, X } from "lucide-react";
import { useRef, type KeyboardEvent } from "react";
import { hrefParam, normalizePath, placeForPath } from "@/lib/places";
import { useHrefTitle } from "@/components/library/use-href-title";
import { getShortcut, shortcutKeys } from "@/lib/shortcuts";
import { useShell } from "./shell-context";
import { placeIcons } from "./use-commands";

/** Open workspaces. Arrow keys move between tabs (roving focus); Delete closes the focused tab. */
export function TabStrip() {
  const { tabs, dispatchTabs, mac } = useShell();
  const listRef = useRef<HTMLDivElement>(null);
  const titleFor = useHrefTitle();

  const focusTab = (i: number) => {
    const els = listRef.current?.querySelectorAll<HTMLButtonElement>("[role=tab]");
    if (!els?.length) return;
    const n = els.length;
    const el = els[((i % n) + n) % n];
    el?.focus();
    el?.click();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, i: number, id: string) => {
    const moves: Record<string, number> = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.tabs.length - 1 };
    const to = moves[e.key];
    if (to !== undefined) {
      e.preventDefault();
      focusTab(to);
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      dispatchTabs({ type: "close", id });
    }
  };

  return (
    <div className="flex h-[var(--tabstrip-h)] items-end gap-1 border-b border-line-subtle px-2">
      <div ref={listRef} role="tablist" aria-label="Open tabs" className="flex min-w-0 flex-1 items-end gap-0.5 overflow-x-auto [scrollbar-width:none]">
        {tabs.tabs.map((t, i) => {
          const active = t.id === tabs.activeId;
          const place = placeForPath(t.href);
          const isFile = normalizePath(t.href) === "/app/file/";
          const isFolder = place === "library" && hrefParam(t.href, "folder") !== null;
          const Icon = isFile ? FileText : isFolder ? Folder : place ? placeIcons[place] : null;
          const title = titleFor(t.href);
          return (
            <div
              key={t.id}
              role="presentation"
              className={cx(
                "group relative flex h-[30px] min-w-[120px] max-w-[220px] shrink-0 items-center rounded-t-sm border border-b-0 text-sm",
                active ? "border-line-subtle bg-surface text-ink" : "border-transparent text-ink-2 hover:bg-hover hover:text-ink",
              )}
            >
              <button
                type="button"
                role="tab"
                id={`tab-${t.id}`}
                aria-selected={active}
                aria-keyshortcuts="Delete"
                tabIndex={active ? 0 : -1}
                onClick={() => dispatchTabs({ type: "activate", id: t.id })}
                onAuxClick={(e) => e.button === 1 && dispatchTabs({ type: "close", id: t.id })}
                onKeyDown={(e) => onKeyDown(e, i, t.id)}
                className="flex h-full min-w-0 flex-1 items-center gap-2 rounded-t-sm pl-2.5 pr-1 text-left outline-none focus-visible:shadow-focus"
              >
                {Icon ? <Icon size={14} aria-hidden className={active ? "text-accent" : "text-ink-3"} /> : null}
                <span className="truncate">{title}</span>
              </button>
              {/* Mouse affordance only; keyboard and screen-reader users close with Delete or the Close tab shortcut. */}
              <button
                type="button"
                aria-hidden="true"
                title={`Close ${title}`}
                tabIndex={-1}
                onClick={() => dispatchTabs({ type: "close", id: t.id })}
                className={cx(
                  "mr-1 grid size-5 shrink-0 place-items-center rounded-xs text-ink-3 hover:bg-hover hover:text-ink",
                  active ? "opacity-100" : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100",
                )}
              >
                <X size={13} aria-hidden />
              </button>
            </div>
          );
        })}
      </div>
      <Tooltip content="New tab" shortcut={shortcutKeys(getShortcut("newTab"), mac)}>
        <IconButton label="New tab" size="xs" className="mb-[3px]" onClick={() => dispatchTabs({ type: "open", href: "/app/" })}>
          <Plus size={14} aria-hidden />
        </IconButton>
      </Tooltip>
    </div>
  );
}
