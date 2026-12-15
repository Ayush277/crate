"use client";

import * as RD from "@radix-ui/react-dialog";
import { VisuallyHidden } from "@radix-ui/react-visually-hidden";
import { Command, defaultFilter } from "cmdk";
import { Search } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { Kbd } from "./kbd.tsx";

export interface PaletteItem {
  id: string;
  label: string;
  group: string;
  icon?: ReactNode;
  shortcut?: readonly string[] | undefined;
  keywords?: readonly string[];
  /** Extra text shown after the label, e.g. "current". */
  hint?: string;
  /** A second line under the label, e.g. where a word was found in a file. */
  detail?: ReactNode;
  /**
   * One of possibly thousands of similar items (files, folders). Each group shows its first few
   * bulk items when the query is empty and its best matches otherwise, so the list stays fast.
   */
  bulk?: boolean;
  /** Shown beside the list while this item is highlighted, e.g. a file's preview. Built only when needed. */
  preview?: () => ReactNode;
  run: () => void;
}

export interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: readonly PaletteItem[];
  placeholder?: string;
  /** Extra results for a typed query (e.g. words found inside files), shown after the matches. */
  search?: (query: string) => readonly PaletteItem[];
}

const EMPTY_LIMIT = 12;
const MATCH_LIMIT = 50;

/** ⌘K palette: fuzzy search over commands, Enter runs, Esc closes. */
export function CommandPalette({ open, onOpenChange, items, placeholder = "Type a command or search…", search }: CommandPaletteProps) {
  const [query, setQuery] = useState("");

  // Filtering happens here rather than in cmdk, which renders every item and only hides the misses.
  const shown = useMemo(() => {
    const q = query.trim();
    const byGroup = new Map<string, { item: PaletteItem; score: number }[]>();
    for (const item of items) {
      const score = q ? defaultFilter(`${item.group} ${item.label}`, q, item.keywords ? [...item.keywords] : undefined) : 1;
      if (score <= 0) continue;
      const list = byGroup.get(item.group) ?? [];
      list.push({ item, score });
      byGroup.set(item.group, list);
    }
    const groups = [...byGroup.entries()];
    if (q) {
      // Best matches first, and the group holding the best match first, as cmdk's own filter does.
      groups.forEach(([, list]) => list.sort((a, b) => b.score - a.score));
      groups.sort((a, b) => b[1][0]!.score - a[1][0]!.score);
    }
    const out = groups.map(([group, list]) => {
      let bulk = 0;
      const limit = q ? MATCH_LIMIT : EMPTY_LIMIT;
      const kept = list.filter(({ item }) => !item.bulk || ++bulk <= limit);
      return [group, kept.map((x) => x.item)] as const;
    });
    const extra = q && search ? search(q) : [];
    const extraGroups = new Map<string, PaletteItem[]>();
    for (const item of extra) extraGroups.set(item.group, [...(extraGroups.get(item.group) ?? []), item]);
    return [...out, ...[...extraGroups.entries()].map(([g, list]) => [g, list] as const)];
  }, [items, query, search]);

  // cmdk would pick its first item before React renders the new results, so the selection is ours:
  // the user's pick while it is still shown, otherwise the first result.
  const [picked, setPicked] = useState<{ query: string; id: string } | null>(null);
  const first = shown[0]?.[1][0]?.id ?? "";
  const stillShown = picked !== null && picked.query === query && shown.some(([, list]) => list.some((i) => i.id === picked.id));
  const value = stillShown ? picked.id : first;
  const current = useMemo(() => {
    for (const [, list] of shown) for (const i of list) if (i.id === value) return i;
    return null;
  }, [shown, value]);
  const count = shown.reduce((n, [, list]) => n + list.length, 0);

  const close = (next: boolean) => {
    onOpenChange(next);
    if (!next) {
      setQuery("");
      setPicked(null);
    }
  };

  return (
    <RD.Root open={open} onOpenChange={close}>
      <RD.Portal>
        <RD.Overlay className="fixed inset-0 z-[var(--z-overlay)] bg-black/25 backdrop-blur-[3px] data-[state=open]:animate-[crate-fade_var(--motion-base)_ease-out]" />
        <RD.Content
          aria-describedby={undefined}
          className="fixed left-1/2 top-[14%] z-[var(--z-palette)] w-[calc(100vw-32px)] max-w-[760px] -translate-x-1/2 overflow-hidden rounded-xl border border-line-subtle bg-raised text-ink shadow-3 focus:outline-none data-[state=open]:animate-[crate-pop_var(--motion-base)_var(--ease-out)]"
        >
          <VisuallyHidden>
            <RD.Title>Command palette</RD.Title>
          </VisuallyHidden>
          <Command label="Command palette" loop shouldFilter={false} value={value} onValueChange={(id) => setPicked({ query, id })}>
            <div className="flex items-center gap-3 border-b border-line-subtle px-4">
              <span className="grid size-7 place-items-center rounded-md bg-accent/10 text-accent">
                <Search size={15} aria-hidden />
              </span>
              <Command.Input
                value={query}
                onValueChange={setQuery}
                placeholder={placeholder}
                className="h-14 flex-1 bg-transparent text-[16px] text-ink outline-none placeholder:text-ink-3"
              />
              <Kbd keys={["Esc"]} />
            </div>
            <div className="flex">
            <Command.List className="max-h-[min(440px,60vh)] min-w-0 flex-1 overflow-y-auto p-2">
              <Command.Empty className="px-3 py-8 text-center text-sm text-ink-2">
                No commands match “{query}”.
              </Command.Empty>
              {shown.map(([g, list]) => (
                <Command.Group
                  key={g}
                  heading={g}
                  className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:text-2xs [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-ink-3"
                >
                  {list.map((i) => (
                      <Command.Item
                        key={i.id}
                        value={i.id}
                        onSelect={() => {
                          close(false);
                          i.run();
                        }}
                        className={`group/item relative flex cursor-default items-center gap-3 rounded-md px-2 text-sm text-ink transition-colors duration-100 data-[selected=true]:bg-selected ${i.detail ? "py-1.5" : "h-10"}`}
                      >
                        <span aria-hidden className="absolute bottom-2 left-0 top-2 w-[2px] rounded-full bg-accent opacity-0 transition-opacity group-data-[selected=true]/item:opacity-100" />
                        <span className={`grid size-7 shrink-0 place-items-center rounded-md bg-sunken text-ink-2 transition-colors group-data-[selected=true]/item:bg-accent/10 group-data-[selected=true]/item:text-accent ${i.detail ? "self-start" : ""}`}>{i.icon}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate">
                            {i.label}
                            {i.hint ? <span className="ml-2 text-xs text-ink-3">{i.hint}</span> : null}
                          </span>
                          {i.detail ? <span className="mt-0.5 line-clamp-2 block text-xs text-ink-2">{i.detail}</span> : null}
                        </span>
                        {i.shortcut ? <Kbd keys={i.shortcut} /> : null}
                      </Command.Item>
                  ))}
                </Command.Group>
              ))}
            </Command.List>
            {current?.preview ? (
              <aside aria-hidden className="hidden w-[260px] shrink-0 border-l border-line-subtle bg-surface/60 md:block">
                {current.preview()}
              </aside>
            ) : null}
            </div>
            <div className="flex items-center gap-4 border-t border-line-subtle bg-surface/60 px-4 py-2 text-xs text-ink-3">
              <span className="flex items-center gap-1.5">
                <Kbd keys={["↑", "↓"]} /> move
              </span>
              <span className="flex items-center gap-1.5">
                <Kbd keys={["↵"]} /> open
              </span>
              <span className="ml-auto tabular-nums">{count === 1 ? "1 result" : `${count} results`}</span>
            </div>
          </Command>
        </RD.Content>
      </RD.Portal>
    </RD.Root>
  );
}
