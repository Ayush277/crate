"use client";

import { Button, cx, IconButton, NameText, Tooltip } from "@crate/ui";
import { ChevronDown, Pin, RotateCcw, Search, X } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useHrefTitle } from "@/components/library/use-href-title";
import { useT } from "@/lib/i18n";
import { colourHex } from "@/lib/pins";
import { useShell } from "./shell-context";
import { TabIcon } from "./tab-icon";

/** From this many tabs on, the list has a box to find one by name. */
const SEARCH_FROM = 7;

/** Every open tab by its full name, however narrow the tabs themselves have become. */
export function TabList() {
  const t = useT();
  const { tabs, dispatchTabs } = useShell();
  const titleFor = useHrefTitle();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  const close = (back = true) => {
    setOpen(false);
    setQuery("");
    if (back) button.current?.focus();
  };
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (root.current?.contains(e.target as Node)) return;
      setOpen(false);
      setQuery("");
    };
    window.addEventListener("pointerdown", away);
    const first = root.current?.querySelector<HTMLElement>("input") ?? root.current?.querySelector<HTMLElement>("[data-row][aria-current]");
    first?.focus();
    root.current?.querySelector("[data-row][aria-current]")?.scrollIntoView({ block: "nearest" });
    return () => window.removeEventListener("pointerdown", away);
  }, [open]);

  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const list = tabs.tabs.map((x) => ({ tab: x, title: titleFor(x.href) })).filter((x) => words.every((w) => x.title.toLowerCase().includes(w)));

  const onKeyDown = (e: KeyboardEvent) => {
    const rows = [...(root.current?.querySelectorAll<HTMLButtonElement>("[data-row]") ?? [])];
    const at = rows.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const to = at + (e.key === "ArrowDown" ? 1 : -1);
      if (to < 0) root.current?.querySelector<HTMLElement>("input")?.focus();
      else rows[Math.min(rows.length - 1, to)]?.focus();
    } else if (e.key === "Enter" && at < 0 && (e.target as Element).tagName === "INPUT") {
      e.preventDefault();
      rows[0]?.click();
    } else if ((e.key === "Delete" || e.key === "Backspace") && at >= 0) {
      e.preventDefault();
      dispatchTabs({ type: "close", id: rows[at]!.dataset.row! });
      requestAnimationFrame(() => root.current?.querySelectorAll<HTMLElement>("[data-row]")[Math.min(at, rows.length - 2)]?.focus());
    }
  };

  return (
    <div ref={root} className="relative shrink-0" onKeyDown={open ? onKeyDown : undefined}>
      <Tooltip content={t("All open tabs")}>
        <button
          ref={button}
          type="button"
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-label={t("All open tabs: {n}", { n: tabs.tabs.length })}
          onClick={() => (open ? close(false) : setOpen(true))}
          className={cx("flex h-6 items-center gap-0.5 rounded-sm pl-2 pr-1 text-xs font-medium tabular-nums text-ink-2 outline-none transition-colors hover:bg-hover hover:text-ink focus-visible:shadow-focus", open && "bg-hover text-ink")}
        >
          {tabs.tabs.length}
          <ChevronDown size={13} aria-hidden className={cx("transition-transform duration-[var(--motion-fast)]", open && "rotate-180")} />
        </button>
      </Tooltip>
      {open ? (
        <div role="dialog" aria-label={t("All open tabs")} className="crate-float absolute right-0 top-[calc(100%+8px)] z-[var(--z-dialog)] w-[320px] max-w-[calc(100vw-24px)] animate-[crate-pop_var(--motion-base)_var(--ease-out)] rounded-lg p-1.5 text-sm text-ink shadow-2 motion-reduce:animate-none">
          {tabs.tabs.length >= SEARCH_FROM ? (
            <label className="mb-1 flex h-9 items-center gap-2 rounded-md bg-sunken px-2.5 text-ink-3 focus-within:shadow-focus">
              <Search size={14} aria-hidden />
              <input value={query} onChange={(e) => setQuery(e.target.value)} aria-label={t("Find a tab")} placeholder={t("Find a tab")} className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-ink-3" />
            </label>
          ) : null}
          <ul className="max-h-[min(420px,60vh)] overflow-y-auto overscroll-contain">
            {list.map(({ tab, title }) => {
              const active = tab.id === tabs.activeId;
              const group = tabs.groups.find((g) => g.id === tab.groupId);
              return (
                <li key={tab.id} className={cx("group flex items-center rounded-sm transition-colors hover:bg-hover", active && "bg-[var(--bg-selected)]")}>
                  <button
                    type="button"
                    data-row={tab.id}
                    aria-current={active || undefined}
                    onClick={() => {
                      dispatchTabs({ type: "activate", id: tab.id });
                      close(false);
                    }}
                    className={cx("flex h-9 min-w-0 flex-1 items-center gap-2.5 rounded-sm px-2 text-left outline-none focus-visible:shadow-focus", active && "font-medium")}
                  >
                    <TabIcon href={tab.href} active={active} />
                    <NameText name={title} />
                    {tab.pinned ? <Pin size={12} aria-label={t("Pinned")} className="ml-auto shrink-0 text-ink-3" /> : group ? <span title={group.name} className="ml-auto size-2 shrink-0 rounded-full" style={{ background: colourHex(group.colour) ?? undefined }} /> : null}
                  </button>
                  <IconButton label={t("Close {name}", { name: title })} size="xs" className="mr-1.5" onClick={() => dispatchTabs({ type: "close", id: tab.id })}>
                    <X size={13} aria-hidden />
                  </IconButton>
                </li>
              );
            })}
            {list.length ? null : <li className="px-2 py-3 text-center text-xs text-ink-3">{t("No open tab has that name.")}</li>}
          </ul>
          <div className="mt-1 flex items-center gap-1 border-t border-line-subtle pt-1.5">
            <Button
              size="sm"
              variant="ghost"
              disabled={tabs.tabs.length < 2}
              onClick={() => {
                dispatchTabs({ type: "closeOthers", id: tabs.activeId });
                close();
              }}
            >
              {t("Close other tabs")}
            </Button>
            <Button size="sm" variant="ghost" className="ml-auto" disabled={!tabs.closed.length} icon={<RotateCcw size={13} aria-hidden />} onClick={() => dispatchTabs({ type: "reopen" })}>
              {t("Reopen closed")}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
