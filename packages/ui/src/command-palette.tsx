"use client";

import * as RD from "@radix-ui/react-dialog";
import { VisuallyHidden } from "@radix-ui/react-visually-hidden";
import { Command } from "cmdk";
import { Search } from "lucide-react";
import { useState, type ReactNode } from "react";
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
  run: () => void;
}

export interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: readonly PaletteItem[];
  placeholder?: string;
}

/** ⌘K palette: fuzzy search over commands, Enter runs, Esc closes. */
export function CommandPalette({ open, onOpenChange, items, placeholder = "Type a command or search…" }: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const groups = [...new Set(items.map((i) => i.group))];

  const close = (next: boolean) => {
    onOpenChange(next);
    if (!next) setQuery("");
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
          <Command label="Command palette" loop>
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
              {groups.map((g) => (
                <Command.Group
                  key={g}
                  heading={g}
                  className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:text-2xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-ink-3"
                >
                  {items
                    .filter((i) => i.group === g)
                    .map((i) => (
                      <Command.Item
                        key={i.id}
                        value={`${i.group} ${i.label}`}
                        keywords={i.keywords ? [...i.keywords] : []}
                        onSelect={() => {
                          close(false);
                          i.run();
                        }}
                        className="flex h-9 cursor-default items-center gap-3 rounded-sm px-2 text-sm text-ink data-[selected=true]:bg-selected"
                      >
                        <span className="grid w-4 place-items-center text-ink-2">{i.icon}</span>
                        <span className="flex-1 truncate">
                          {i.label}
                          {i.hint ? <span className="ml-2 text-xs text-ink-3">{i.hint}</span> : null}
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
