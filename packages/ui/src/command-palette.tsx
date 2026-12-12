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
        <RD.Overlay className="fixed inset-0 z-[var(--z-overlay)] bg-black/20" />
        <RD.Content
          aria-describedby={undefined}
          className="fixed left-1/2 top-[16%] z-[var(--z-palette)] w-[calc(100vw-32px)] max-w-[640px] -translate-x-1/2 overflow-hidden rounded-lg bg-raised text-ink shadow-3 focus:outline-none data-[state=open]:animate-[crate-pop_var(--motion-base)_var(--ease-out)]"
        >
          <VisuallyHidden>
            <RD.Title>Command palette</RD.Title>
          </VisuallyHidden>
          <Command label="Command palette" loop shouldFilter={false} value={value} onValueChange={(id) => setPicked({ query, id })}>
            <div className="flex items-center gap-2 border-b border-line-subtle px-4">
              <Search size={16} className="text-ink-3" aria-hidden />
              <Command.Input
                value={query}
                onValueChange={setQuery}
                placeholder={placeholder}
                className="h-12 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-ink-3"
              />
              <Kbd keys={["Esc"]} />
            </div>
            <Command.List className="max-h-[min(420px,60vh)] overflow-y-auto p-2">
              <Command.Empty className="px-3 py-8 text-center text-sm text-ink-2">
                No commands match “{query}”.
              </Command.Empty>
              {shown.map(([g, list]) => (
                <Command.Group
                  key={g}
                  heading={g}
                  className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:text-2xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-ink-3"
                >
                  {list.map((i) => (
                      <Command.Item
                        key={i.id}
                        value={i.id}
                        onSelect={() => {
                          close(false);
                          i.run();
                        }}
                        className={`flex cursor-default items-center gap-3 rounded-sm px-2 text-sm text-ink data-[selected=true]:bg-selected ${i.detail ? "py-1.5" : "h-9"}`}
                      >
                        <span className={`grid w-4 place-items-center text-ink-2 ${i.detail ? "self-start pt-0.5" : ""}`}>{i.icon}</span>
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
          </Command>
        </RD.Content>
      </RD.Portal>
    </RD.Root>
  );
}
