"use client";

import * as DM from "@radix-ui/react-dropdown-menu";
import { Check, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { cx } from "./cx.ts";
import { Glide } from "./glide.tsx";
import { Kbd } from "./kbd.tsx";

export const Menu = DM.Root;
export const MenuTrigger = DM.Trigger;

const panel =
  "relative z-[var(--z-dialog)] max-h-[var(--radix-dropdown-menu-content-available-height)] min-w-[216px] overflow-y-auto overscroll-contain crate-float rounded-lg p-1.5 text-sm text-ink shadow-2 " +
  "data-[state=open]:animate-[crate-pop_var(--motion-base)_var(--ease-out)] data-[state=closed]:animate-[crate-pop-out_110ms_ease-in_forwards]";

const item =
  "crate-choice relative flex h-[30px] cursor-default select-none items-center gap-2.5 rounded-sm px-2 outline-none data-[disabled]:opacity-50";

/** Marks what was picked, so it fills with colour for a moment as the menu closes. */
const chose = (e: Event) => {
  const el = e.target;
  if (!(el instanceof HTMLElement)) return;
  el.dataset.chosen = "";
  const menu = el.closest<HTMLElement>('[role="menu"]');
  if (menu) menu.dataset.chosen = "";
};

export function MenuContent({
  children,
  align = "start",
  label,
  onCloseAutoFocus,
  className,
}: {
  children: ReactNode;
  align?: "start" | "center" | "end";
  label?: string;
  onCloseAutoFocus?: (e: Event) => void;
  className?: string;
}) {
  return (
    <DM.Portal>
      <DM.Content align={align} sideOffset={6} collisionPadding={10} className={cx(panel, className)} aria-label={label} {...(onCloseAutoFocus ? { onCloseAutoFocus } : {})}>
        <Glide />
        {children}
      </DM.Content>
    </DM.Portal>
  );
}

export interface MenuItemProps {
  onSelect: () => void;
  icon?: ReactNode;
  shortcut?: readonly string[] | undefined;
  danger?: boolean;
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}

export function MenuItem({ onSelect, icon, shortcut, danger, disabled, className, children }: MenuItemProps) {
  return (
    <DM.Item
      onSelect={(e) => {
        chose(e);
        onSelect();
      }}
      disabled={disabled ?? false}
      data-danger={danger ? "" : undefined}
      className={cx(item, danger && "text-danger", className)}
    >
      <span className="grid w-4 place-items-center text-ink-2">{icon}</span>
      <span className="flex-1">{children}</span>
      {shortcut ? <Kbd keys={shortcut} /> : null}
    </DM.Item>
  );
}

export interface MenuRadioProps<T extends string> {
  value: T;
  onValueChange: (v: T) => void;
  options: ReadonlyArray<{ value: T; label: string }>;
}

export function MenuRadioGroup<T extends string>({ value, onValueChange, options }: MenuRadioProps<T>) {
  return (
    <DM.RadioGroup value={value} onValueChange={(v) => onValueChange(v as T)}>
      {options.map((o) => (
        <DM.RadioItem key={o.value} value={o.value} onSelect={chose} className={item}>
          <span className="grid w-4 place-items-center">
            <DM.ItemIndicator className="crate-tick">
              <Check size={14} aria-hidden />
            </DM.ItemIndicator>
          </span>
          <span className="flex-1">{o.label}</span>
        </DM.RadioItem>
      ))}
    </DM.RadioGroup>
  );
}

/** A line that opens a second menu beside it. On a phone, tapping it does the same. */
export function MenuSub({ label, icon, hint, children }: { label: string; icon?: ReactNode; /** What is chosen inside, when that's worth seeing. */ hint?: string | undefined; children: ReactNode }) {
  return (
    <DM.Sub>
      <DM.SubTrigger className={item}>
        <span className="grid w-4 place-items-center text-ink-2">{icon}</span>
        <span className="flex-1">{label}</span>
        {hint ? <span className="max-w-[96px] truncate text-xs text-ink-3">{hint}</span> : null}
        <ChevronRight size={14} aria-hidden className="-mr-0.5 text-ink-3" />
      </DM.SubTrigger>
      <DM.Portal>
        <DM.SubContent sideOffset={4} alignOffset={-6} collisionPadding={10} className={panel}>
          <Glide />
          {children}
        </DM.SubContent>
      </DM.Portal>
    </DM.Sub>
  );
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <DM.Label className="px-2 pb-1 pt-1.5 text-2xs font-medium text-ink-3">{children}</DM.Label>;
}

export function MenuSeparator() {
  return <DM.Separator className="mx-2 my-1.5 h-px bg-line-subtle" />;
}

/** A toggle inside a menu. The menu stays open so several can be changed in a row. */
export function MenuCheckboxItem({ checked, onCheckedChange, children }: { checked: boolean; onCheckedChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <DM.CheckboxItem checked={checked} onCheckedChange={onCheckedChange} onSelect={(e) => e.preventDefault()} className={item}>
      <span className="grid w-4 place-items-center">
        <DM.ItemIndicator className="crate-tick">
          <Check size={14} aria-hidden />
        </DM.ItemIndicator>
      </span>
      <span className="flex-1">{children}</span>
    </DM.CheckboxItem>
  );
}
