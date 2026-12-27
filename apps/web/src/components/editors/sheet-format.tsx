"use client";

import { Button, cx, Dialog, Glide, GLIDE_OVER, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@crate/ui";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDownToLine,
  ArrowUpToLine,
  Bold,
  ChevronDown,
  FoldVertical,
  Grid2x2,
  Highlighter,
  Italic,
  ListChecks,
  Paintbrush,
  PaintBucket,
  RemoveFormatting,
  Smile,
  SquareCheck,
  Strikethrough,
  Table2,
  Trash2,
  Type,
  Underline,
  WrapText,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { EMOJI_GROUPS, recentEmoji, rememberEmoji, searchEmoji } from "@/lib/emoji";
import type { PivotFn, PivotSpec } from "@/lib/sheets/pivot";
import {
  CELL_OPS,
  DEFAULT_SIZE,
  describeRule,
  describeValidation,
  FONT_CHOICES,
  newId,
  parseSqref,
  sqref,
  TEXT_OPS,
  type BorderKind,
  type CellOp,
  type CellStyle,
  type CfRule,
  type CfStyle,
  type Rect,
  type TextOp,
  type Validation,
} from "@/lib/sheets/styles";

// ---------------------------------------------------------------------------------------------
// A small popover: fixed to its trigger so a scrolling toolbar can't clip it.

export function Popover({ trigger, children, label, width = 248 }: { trigger: (p: { open: boolean; toggle: () => void }) => ReactNode; children: (close: () => void) => ReactNode; label: string; width?: number }) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLSpanElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: 0, top: 0 });
  useLayoutEffect(() => {
    if (!open || !anchor.current) return;
    const r = anchor.current.getBoundingClientRect();
    setPos({ left: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)), top: r.bottom + 4 });
  }, [open, width]);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      if (!panel.current?.contains(e.target as Node) && !anchor.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("pointerdown", down);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointerdown", down);
      window.removeEventListener("keydown", key);
    };
  }, [open]);
  return (
    <span ref={anchor} className="relative inline-flex">
      {trigger({ open, toggle: () => setOpen((o) => !o) })}
      {open ? (
        <div ref={panel} role="dialog" aria-label={label} className="fixed z-[var(--z-dialog)] rounded-md bg-raised p-2 text-sm text-ink shadow-2 animate-[crate-pop_var(--motion-base)_var(--ease-out)]" style={{ ...pos, width }}>
          {children(() => setOpen(false))}
        </div>
      ) : null}
    </span>
  );
}

const SWATCHES = [
  "#000000", "#434343", "#666666", "#999999", "#B7B7B7", "#D9D9D9", "#EFEFEF", "#FFFFFF",
  "#980000", "#FF0000", "#FF9900", "#FFFF00", "#00FF00", "#00FFFF", "#4A86E8", "#9900FF",
  "#E6B8AF", "#F4CCCC", "#FCE5CD", "#FFF2CC", "#D9EAD3", "#D0E0E3", "#C9DAF8", "#D9D2E9",
  "#DD7E6B", "#EA9999", "#F9CB9C", "#FFE599", "#B6D7A8", "#A2C4C9", "#A4C2F4", "#B4A7D6",
  "#A61C00", "#CC0000", "#E69138", "#F1C232", "#6AA84F", "#45818E", "#3C78D8", "#674EA7",
];

function Swatches({ value, onPick, resetLabel }: { value: string | undefined; onPick: (c: string | undefined) => void; resetLabel: string }) {
  return (
    <div>
      <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => onPick(undefined)} className="mb-2 flex h-7 w-full items-center gap-2 rounded-sm px-2 text-xs hover:bg-hover">
        <span className="size-4 rounded-full border border-line bg-[linear-gradient(135deg,transparent_45%,#e5484d_45%,#e5484d_55%,transparent_55%)]" /> {resetLabel}
      </button>
      <div className="crate-swatches grid grid-cols-8 gap-1">
        {SWATCHES.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={c}
            title={c}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onPick(c)}
            className={cx("size-6 rounded-full border border-black/10 focus-visible:shadow-focus", value?.toUpperCase() === c && "ring-2 ring-accent ring-offset-1 ring-offset-raised")}
            style={{ background: c }}
          />
        ))}
      </div>
      <label className="mt-2 flex h-7 items-center gap-2 rounded-sm px-2 text-xs text-ink-2 hover:bg-hover">
        <input type="color" value={value ?? "#000000"} onChange={(e) => onPick(e.target.value.toUpperCase())} className="size-5 cursor-pointer rounded border-0 bg-transparent p-0" />
        Custom colour…
      </label>
    </div>
  );
}

export function ColorButton({ label, icon, value, onPick, resetLabel }: { label: string; icon: ReactNode; value: string | undefined; onPick: (c: string | undefined) => void; resetLabel: string }) {
  return (
    <Popover
      label={label}
      trigger={({ toggle, open }) => (
        <button type="button" title={label} aria-label={label} aria-expanded={open} onMouseDown={(e) => e.preventDefault()} onClick={toggle} className="flex h-7 flex-col items-center justify-center rounded-sm px-1.5 text-ink-2 hover:bg-hover hover:text-ink">
          {icon}
          <span className="mt-0.5 h-[3px] w-4 rounded-full border border-black/10" style={{ background: value ?? "transparent" }} />
        </button>
      )}
    >
      {(close) => (
        <Swatches
          value={value}
          resetLabel={resetLabel}
          onPick={(c) => {
            onPick(c);
            close();
          }}
        />
      )}
    </Popover>
  );
}

// ---------------------------------------------------------------------------------------------
// Emoji

export function EmojiPicker({ onPick }: { onPick: (e: string) => void }) {
  return (
    <Popover
      label="Emoji"
      width={320}
      trigger={({ toggle, open }) => (
        <button type="button" title="Insert emoji" aria-label="Insert emoji" aria-expanded={open} onMouseDown={(e) => e.preventDefault()} onClick={toggle} className="grid size-7 place-items-center rounded-sm text-ink-2 hover:bg-hover hover:text-ink">
          <Smile size={15} aria-hidden />
        </button>
      )}
    >
      {(close) => (
        <EmojiPanel
          onPick={(e, keep) => {
            rememberEmoji(e);
            onPick(e);
            if (!keep) close();
          }}
        />
      )}
    </Popover>
  );
}

function EmojiPanel({ onPick }: { onPick: (e: string, keepOpen: boolean) => void }) {
  const [q, setQ] = useState("");
  const [tab, setTab] = useState(0);
  const [recent] = useState(recentEmoji);
  const groups = recent.length ? [{ label: "Recent", items: recent.map((e) => ({ e, name: "recent" })) }, ...EMOJI_GROUPS] : EMOJI_GROUPS;
  const list = q.trim() ? searchEmoji(q) : (groups[tab]?.items ?? []);
  return (
    <div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search emoji (tick, money, up…)" aria-label="Search emoji" className="mb-2 h-8 w-full rounded-sm border border-line bg-surface px-2 text-xs outline-none focus:shadow-focus" />
      {!q.trim() ? (
        <div role="tablist" aria-label="Emoji groups" className="mb-1.5 flex gap-0.5 overflow-x-auto pb-1">
          {groups.map((g, i) => (
            <button key={g.label} type="button" role="tab" aria-selected={tab === i} title={g.label} onMouseDown={(e) => e.preventDefault()} onClick={() => setTab(i)} className={cx("grid size-7 shrink-0 place-items-center rounded-sm text-base", tab === i ? "bg-selected" : "hover:bg-hover")}>
              {g.label === "Recent" ? "🕘" : g.items[0]?.e}
            </button>
          ))}
        </div>
      ) : null}
      <p className="px-0.5 pb-1 text-2xs font-medium uppercase tracking-wider text-ink-3">{q.trim() ? `${list.length} found` : groups[tab]?.label}</p>
      <div className="crate-swatches grid max-h-56 grid-cols-8 gap-0.5 overflow-y-auto" data-lenis-prevent>
        {list.map((it) => (
          <button
            key={it.e}
            type="button"
            title={it.name === "recent" ? it.e : it.name}
            onMouseDown={(e) => e.preventDefault()}
            onClick={(ev) => onPick(it.e, ev.shiftKey)}
            className="grid size-8 place-items-center rounded-sm text-lg hover:bg-hover"
          >
            {it.e}
          </button>
        ))}
        {!list.length ? <p className="col-span-8 py-6 text-center text-xs text-ink-3">No match. Your system picker has every emoji: Ctrl ⌘ Space on a Mac, Win + . on Windows.</p> : null}
      </div>
      <p className="mt-2 text-2xs text-ink-3">Shift-click to add several.</p>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// The formatting bar

const SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36];

function Tog({ on, label, onClick, children, disabled }: { on?: boolean; label: string; onClick: () => void; children: ReactNode; disabled?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={on}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cx("grid size-7 shrink-0 place-items-center rounded-sm outline-none transition-colors focus-visible:shadow-focus disabled:opacity-40", on ? "bg-selected text-ink" : "text-ink-2 hover:bg-hover hover:text-ink")}
    >
      {children}
    </button>
  );
}

const Bar = () => <span aria-hidden className="mx-1 h-4 w-px shrink-0 bg-line" />;

export interface FormatBarProps {
  style: CellStyle | undefined;
  workbook: boolean;
  painter: boolean;
  onStyle: (patch: Partial<CellStyle>) => void;
  onBorders: (kind: BorderKind) => void;
  onClear: () => void;
  onPainter: () => void;
  onEmoji: (e: string) => void;
  onCheckbox: () => void;
  onRules: () => void;
  onValidation: () => void;
  onPivot: () => void;
}

/** Formatting tools, as in Excel's Home tab and the Sheets toolbar. CSV files only get emoji. */
export function FormatBar(p: FormatBarProps) {
  const st = p.style ?? {};
  const mod = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl+";
  if (!p.workbook) {
    return (
      <div className="flex h-9 shrink-0 items-center gap-0.5 border-b border-line-subtle bg-app px-2 text-xs text-ink-3">
        <EmojiPicker onPick={p.onEmoji} />
        <span className="ml-2">Formatting, drop-downs and colours need a workbook. CSV files keep text only; export as .xlsx to format.</span>
      </div>
    );
  }
  return (
    <div role="toolbar" aria-label="Format" className="crate-tools relative flex h-10 shrink-0 items-center gap-0.5 overflow-x-auto border-b border-line-subtle bg-app px-2">
      <Glide hover={GLIDE_OVER} />
      <Tog label={p.painter ? "Paint format: select cells to apply (Esc to stop)" : "Paint format: copy this cell's look to others"} on={p.painter} onClick={p.onPainter}>
        <Paintbrush size={15} aria-hidden />
      </Tog>
      <Bar />
      <Menu>
        <MenuTrigger asChild>
          <button type="button" onMouseDown={(e) => e.preventDefault()} className="flex h-7 w-[104px] shrink-0 items-center justify-between rounded-sm px-2 text-xs text-ink-2 hover:bg-hover hover:text-ink" aria-label="Font">
            <span className="truncate">{st.font ?? "Default"}</span> <ChevronDown size={12} aria-hidden />
          </button>
        </MenuTrigger>
        <MenuContent label="Font">
          <MenuItem onSelect={() => p.onStyle({ font: undefined })}>Default (Calibri)</MenuItem>
          <MenuSeparator />
          {FONT_CHOICES.map((f) => (
            <MenuItem key={f} onSelect={() => p.onStyle({ font: f })}>
              <span style={{ fontFamily: f }}>{f}</span>
            </MenuItem>
          ))}
        </MenuContent>
      </Menu>
      <Menu>
        <MenuTrigger asChild>
          <button type="button" onMouseDown={(e) => e.preventDefault()} className="flex h-7 w-12 shrink-0 items-center justify-between rounded-sm px-1.5 text-xs tabular-nums text-ink-2 hover:bg-hover hover:text-ink" aria-label="Font size">
            {st.sz ?? DEFAULT_SIZE} <ChevronDown size={12} aria-hidden />
          </button>
        </MenuTrigger>
        <MenuContent label="Font size" className="min-w-[80px]">
          {SIZES.map((n) => (
            <MenuItem key={n} onSelect={() => p.onStyle({ sz: n === DEFAULT_SIZE ? undefined : n })}>
              {n}
            </MenuItem>
          ))}
        </MenuContent>
      </Menu>
      <Bar />
      <Tog label={`Bold (${mod}B)`} on={!!st.b} onClick={() => p.onStyle({ b: !st.b })}>
        <Bold size={15} aria-hidden />
      </Tog>
      <Tog label={`Italic (${mod}I)`} on={!!st.i} onClick={() => p.onStyle({ i: !st.i })}>
        <Italic size={15} aria-hidden />
      </Tog>
      <Tog label={`Underline (${mod}U)`} on={!!st.u} onClick={() => p.onStyle({ u: !st.u })}>
        <Underline size={15} aria-hidden />
      </Tog>
      <Tog label={`Strikethrough (${mod}Shift+X)`} on={!!st.s} onClick={() => p.onStyle({ s: !st.s })}>
        <Strikethrough size={15} aria-hidden />
      </Tog>
      <ColorButton label="Text colour" icon={<Type size={14} aria-hidden />} value={st.color} onPick={(c) => p.onStyle({ color: c })} resetLabel="Automatic" />
      <ColorButton label="Fill colour" icon={<PaintBucket size={14} aria-hidden />} value={st.fill} onPick={(c) => p.onStyle({ fill: c })} resetLabel="No fill" />
      <Menu>
        <MenuTrigger asChild>
          <button type="button" onMouseDown={(e) => e.preventDefault()} title="Borders" aria-label="Borders" className="flex h-7 shrink-0 items-center gap-0.5 rounded-sm px-1.5 text-ink-2 hover:bg-hover hover:text-ink">
            <Grid2x2 size={15} aria-hidden /> <ChevronDown size={11} aria-hidden />
          </button>
        </MenuTrigger>
        <MenuContent label="Borders">
          {(
            [
              ["all", "All borders"],
              ["outer", "Outside border"],
              ["thick", "Thick outside border"],
              ["inner", "Inside borders"],
              ["top", "Top border"],
              ["bottom", "Bottom border"],
              ["left", "Left border"],
              ["right", "Right border"],
            ] as [BorderKind, string][]
          ).map(([k, l]) => (
            <MenuItem key={k} onSelect={() => p.onBorders(k)}>
              {l}
            </MenuItem>
          ))}
          <MenuSeparator />
          <MenuItem onSelect={() => p.onBorders("none")}>No borders</MenuItem>
        </MenuContent>
      </Menu>
      <Bar />
      <Tog label="Align left" on={st.h === "left"} onClick={() => p.onStyle({ h: st.h === "left" ? undefined : "left" })}>
        <AlignLeft size={15} aria-hidden />
      </Tog>
      <Tog label="Align centre" on={st.h === "center"} onClick={() => p.onStyle({ h: st.h === "center" ? undefined : "center" })}>
        <AlignCenter size={15} aria-hidden />
      </Tog>
      <Tog label="Align right" on={st.h === "right"} onClick={() => p.onStyle({ h: st.h === "right" ? undefined : "right" })}>
        <AlignRight size={15} aria-hidden />
      </Tog>
      <Menu>
        <MenuTrigger asChild>
          <button type="button" onMouseDown={(e) => e.preventDefault()} title="Vertical alignment" aria-label="Vertical alignment" className="flex h-7 shrink-0 items-center gap-0.5 rounded-sm px-1.5 text-ink-2 hover:bg-hover hover:text-ink">
            {st.v === "top" ? <ArrowUpToLine size={15} aria-hidden /> : st.v === "bottom" ? <ArrowDownToLine size={15} aria-hidden /> : <FoldVertical size={15} aria-hidden />}
            <ChevronDown size={11} aria-hidden />
          </button>
        </MenuTrigger>
        <MenuContent label="Vertical alignment">
          <MenuItem icon={<ArrowUpToLine size={14} aria-hidden />} onSelect={() => p.onStyle({ v: "top" })}>
            Top
          </MenuItem>
          <MenuItem icon={<FoldVertical size={14} aria-hidden />} onSelect={() => p.onStyle({ v: undefined })}>
            Middle
          </MenuItem>
          <MenuItem icon={<ArrowDownToLine size={14} aria-hidden />} onSelect={() => p.onStyle({ v: "bottom" })}>
            Bottom
          </MenuItem>
        </MenuContent>
      </Menu>
      <Tog label="Wrap text" on={!!st.wrap} onClick={() => p.onStyle({ wrap: !st.wrap })}>
        <WrapText size={15} aria-hidden />
      </Tog>
      <Bar />
      <EmojiPicker onPick={p.onEmoji} />
      <Tog label="Insert checkboxes in the selected cells" onClick={p.onCheckbox}>
        <SquareCheck size={15} aria-hidden />
      </Tog>
      <Bar />
      <Button size="sm" variant="ghost" icon={<Highlighter size={14} aria-hidden />} onMouseDown={(e) => e.preventDefault()} onClick={p.onRules}>
        Conditional
      </Button>
      <Button size="sm" variant="ghost" icon={<ListChecks size={14} aria-hidden />} onMouseDown={(e) => e.preventDefault()} onClick={p.onValidation}>
        Drop-downs
      </Button>
      <Button size="sm" variant="ghost" icon={<Table2 size={14} aria-hidden />} onMouseDown={(e) => e.preventDefault()} onClick={p.onPivot}>
        Pivot
      </Button>
      <Bar />
      <Tog label={`Clear formatting (${mod}\\)`} onClick={p.onClear}>
        <RemoveFormatting size={15} aria-hidden />
      </Tog>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Conditional formatting

const PRESETS: { label: string; style: CfStyle }[] = [
  { label: "Light red fill, dark red text", style: { fill: "#FFC7CE", color: "#9C0006" } },
  { label: "Yellow fill, dark yellow text", style: { fill: "#FFEB9C", color: "#9C5700" } },
  { label: "Green fill, dark green text", style: { fill: "#C6EFCE", color: "#006100" } },
  { label: "Blue fill", style: { fill: "#C9DAF8" } },
  { label: "Bold red text", style: { b: true, color: "#C00000" } },
  { label: "Strikethrough grey text", style: { s: true, color: "#808080" } },
];
const SCALES = [
  { label: "Red → yellow → green", colors: ["#F8696B", "#FFEB84", "#63BE7B"] },
  { label: "Green → yellow → red", colors: ["#63BE7B", "#FFEB84", "#F8696B"] },
  { label: "White → green", colors: ["#FFFFFF", "#63BE7B"] },
  { label: "White → blue", colors: ["#FFFFFF", "#5A8AC6"] },
];

type Cond = "cell" | "text" | "blank" | "notBlank" | "dup" | "unique" | "formula" | "scale";

const field = "h-8 w-full rounded-sm border border-line bg-surface px-2 text-sm outline-none focus:shadow-focus";
const Label = ({ children }: { children: ReactNode }) => <span className="mb-1 block text-xs font-medium text-ink-2">{children}</span>;

export function RulesDialog({ rules, selection, onChange, onClose }: { rules: CfRule[]; selection: Rect[]; onChange: (r: CfRule[]) => void; onClose: () => void }) {
  const [range, setRange] = useState(sqref(selection));
  const [cond, setCond] = useState<Cond>("cell");
  const [op, setOp] = useState<CellOp>("gt");
  const [top, setTop] = useState<TextOp>("contains");
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [preset, setPreset] = useState(0);
  const [scale, setScale] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const two = CELL_OPS.find((x) => x.op === op)?.two;

  const add = () => {
    const ranges = parseSqref(range);
    if (!ranges.length) return setError("Type a range such as B2:B50.");
    const style = PRESETS[preset]!.style;
    const base = { id: newId(), ranges };
    let rule: CfRule;
    if (cond === "cell") {
      if (!a.trim() || (two && !b.trim())) return setError("Fill in the value to compare with.");
      const val = (x: string) => (x.trim().startsWith("=") ? x.trim().slice(1) : Number.isFinite(Number(x)) ? x.trim() : `"${x.replace(/"/g, '""')}"`);
      rule = { ...base, kind: "cell", op, a: val(a), ...(two ? { b: val(b) } : {}), style };
    } else if (cond === "text") {
      if (!a) return setError("Type the text to look for.");
      rule = { ...base, kind: "text", op: top, text: a, style };
    } else if (cond === "blank" || cond === "notBlank") rule = { ...base, kind: "blank", not: cond === "notBlank", style };
    else if (cond === "dup" || cond === "unique") rule = { ...base, kind: "dup", unique: cond === "unique", style };
    else if (cond === "formula") {
      if (!a.trim()) return setError("Type a formula, such as =$C2>100.");
      rule = { ...base, kind: "formula", formula: a.trim().replace(/^=/, ""), style };
    } else rule = { ...base, kind: "scale", colors: SCALES[scale]!.colors };
    onChange([...rules, rule]);
    setA("");
    setB("");
    setError(null);
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title="Conditional formatting" description="Colour cells automatically by their value. Rules are saved in the file and work in Excel and Google Sheets too." width={520} footer={<Button onClick={onClose}>Done</Button>}>
      {rules.length ? (
        <ul className="mb-4 space-y-1.5" aria-label="Rules on this sheet">
          {rules.map((r) => (
            <li key={r.id} className="flex items-center gap-2 rounded-md border border-line-subtle px-2.5 py-1.5">
              <RuleSwatch rule={r} />
              <span className="min-w-0 flex-1 truncate text-sm">{describeRule(r)}</span>
              <span className="font-mono text-xs text-ink-3">{sqref(r.ranges)}</span>
              <button type="button" aria-label={`Delete rule: ${describeRule(r)}`} onClick={() => onChange(rules.filter((x) => x.id !== r.id))} className="grid size-7 place-items-center rounded-sm text-ink-3 hover:bg-hover hover:text-danger">
                <Trash2 size={14} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="grid gap-3 rounded-md bg-sunken p-3">
        <p className="text-xs font-semibold uppercase tracking-wider text-ink-3">Add a rule</p>
        <label>
          <Label>Apply to range</Label>
          <input className={cx(field, "font-mono")} value={range} onChange={(e) => setRange(e.target.value)} />
        </label>
        <label>
          <Label>Format cells if…</Label>
          <select className={field} value={cond} onChange={(e) => setCond(e.target.value as Cond)}>
            <option value="cell">Value is…</option>
            <option value="text">Text…</option>
            <option value="blank">Is empty</option>
            <option value="notBlank">Is not empty</option>
            <option value="dup">Is a duplicate</option>
            <option value="unique">Is unique</option>
            <option value="formula">Custom formula is true</option>
            <option value="scale">Colour scale</option>
          </select>
        </label>
        {cond === "cell" ? (
          <div className="grid grid-cols-[1.3fr_1fr] gap-2">
            <select className={field} aria-label="Comparison" value={op} onChange={(e) => setOp(e.target.value as CellOp)}>
              {CELL_OPS.map((o) => (
                <option key={o.op} value={o.op}>
                  {o.label}
                </option>
              ))}
            </select>
            <div className="flex gap-2">
              <input className={field} aria-label="Value" placeholder="Value or =B1" value={a} onChange={(e) => setA(e.target.value)} />
              {two ? <input className={field} aria-label="Second value" placeholder="and" value={b} onChange={(e) => setB(e.target.value)} /> : null}
            </div>
          </div>
        ) : null}
        {cond === "text" ? (
          <div className="grid grid-cols-[1.3fr_1fr] gap-2">
            <select className={field} aria-label="Text test" value={top} onChange={(e) => setTop(e.target.value as TextOp)}>
              {TEXT_OPS.map((o) => (
                <option key={o.op} value={o.op}>
                  {o.label}
                </option>
              ))}
            </select>
            <input className={field} aria-label="Text" value={a} onChange={(e) => setA(e.target.value)} />
          </div>
        ) : null}
        {cond === "formula" ? <input className={cx(field, "font-mono")} aria-label="Formula" placeholder="=$C2>100" value={a} onChange={(e) => setA(e.target.value)} /> : null}
        {cond === "scale" ? (
          <div className="grid grid-cols-2 gap-1.5">
            {SCALES.map((s, i) => (
              <button key={s.label} type="button" aria-pressed={scale === i} onClick={() => setScale(i)} className={cx("rounded-md border p-2 text-left text-xs", scale === i ? "border-accent bg-surface" : "border-line-subtle hover:bg-hover")}>
                <span className="mb-1 block h-3 rounded-sm" style={{ background: `linear-gradient(90deg, ${s.colors.join(",")})` }} />
                {s.label}
              </button>
            ))}
          </div>
        ) : (
          <div>
            <Label>Formatting style</Label>
            <div className="grid grid-cols-2 gap-1.5">
              {PRESETS.map((s, i) => (
                <button
                  key={s.label}
                  type="button"
                  aria-pressed={preset === i}
                  onClick={() => setPreset(i)}
                  className={cx("rounded-md border px-2 py-1.5 text-left text-xs", preset === i ? "border-accent ring-1 ring-accent" : "border-line-subtle")}
                  style={{ background: s.style.fill, color: s.style.color, fontWeight: s.style.b ? 600 : undefined, textDecoration: s.style.s ? "line-through" : undefined }}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        )}
        {error ? (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        ) : null}
        <div className="flex justify-end">
          <Button variant="primary" size="sm" onClick={add}>
            Add rule
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

function RuleSwatch({ rule }: { rule: CfRule }) {
  if (rule.kind === "scale") return <span aria-hidden className="h-4 w-6 shrink-0 rounded-sm" style={{ background: `linear-gradient(90deg, ${rule.colors.join(",")})` }} />;
  return (
    <span aria-hidden className="grid h-5 w-6 shrink-0 place-items-center rounded-sm border border-line-subtle text-[10px]" style={{ background: rule.style.fill, color: rule.style.color, fontWeight: rule.style.b ? 700 : 400 }}>
      Aa
    </span>
  );
}

// ---------------------------------------------------------------------------------------------
// Drop-downs, checkboxes and input rules

type VKind = "list" | "listRange" | "checkbox" | "number" | "date";

const serial = (iso: string) => (Date.parse(`${iso}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86_400_000;

export function ValidationDialog({ rules, selection, suggest, onChange, onClose }: { rules: Validation[]; selection: Rect[]; suggest: string[]; onChange: (v: Validation[]) => void; onClose: () => void }) {
  const [range, setRange] = useState(sqref(selection));
  const [kind, setKind] = useState<VKind>("list");
  const [items, setItems] = useState(suggest.slice(0, 12).join("\n"));
  const [source, setSource] = useState("");
  const [op, setOp] = useState<CellOp>("between");
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [whole, setWhole] = useState(false);
  const [strict, setStrict] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const two = CELL_OPS.find((x) => x.op === op)?.two;

  const add = () => {
    const ranges = parseSqref(range);
    if (!ranges.length) return setError("Type a range such as C2:C100.");
    const base = { id: newId(), ranges, strict };
    let rule: Validation;
    if (kind === "list") {
      const list = items.split(/\n|,/).map((s) => s.trim()).filter(Boolean);
      if (!list.length) return setError("Add at least one choice.");
      rule = { ...base, kind: "list", items: [...new Set(list)] };
    } else if (kind === "listRange") {
      if (!parseSqref(source.replace(/^.*!/, "")).length) return setError("Type the cells that hold the choices, such as $F$2:$F$20 or Lists!A1:A9.");
      rule = { ...base, kind: "listRange", source: source.trim().replace(/^=/, "") };
    } else if (kind === "checkbox") rule = { ...base, kind: "checkbox" };
    else {
      const parse = (x: string) => (kind === "date" ? serial(x) : Number(x));
      const x = parse(a);
      const y = parse(b);
      if (!Number.isFinite(x) || (two && !Number.isFinite(y))) return setError(kind === "date" ? "Pick the dates." : "Type the numbers.");
      rule = { ...base, kind, op, a: x, ...(two ? { b: y } : {}), ...(kind === "number" && whole ? { whole: true } : {}) };
    }
    onChange([...rules, rule]);
    setError(null);
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title="Drop-downs and input rules" description="Limit what can be typed in cells: a list to pick from, checkboxes, or numbers and dates in a range. Saved in the file for Excel and Sheets." width={520} footer={<Button onClick={onClose}>Done</Button>}>
      {rules.length ? (
        <ul className="mb-4 space-y-1.5" aria-label="Rules on this sheet">
          {rules.map((r) => (
            <li key={r.id} className="flex items-center gap-2 rounded-md border border-line-subtle px-2.5 py-1.5">
              <span className="min-w-0 flex-1 truncate text-sm">{describeValidation(r)}</span>
              <span className="text-2xs text-ink-3">{r.strict ? "Rejects others" : "Warns"}</span>
              <span className="font-mono text-xs text-ink-3">{sqref(r.ranges)}</span>
              <button type="button" aria-label={`Delete rule: ${describeValidation(r)}`} onClick={() => onChange(rules.filter((x) => x.id !== r.id))} className="grid size-7 place-items-center rounded-sm text-ink-3 hover:bg-hover hover:text-danger">
                <Trash2 size={14} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="grid gap-3 rounded-md bg-sunken p-3">
        <p className="text-xs font-semibold uppercase tracking-wider text-ink-3">Add a rule</p>
        <label>
          <Label>Cells</Label>
          <input className={cx(field, "font-mono")} value={range} onChange={(e) => setRange(e.target.value)} />
        </label>
        <label>
          <Label>Allow</Label>
          <select className={field} value={kind} onChange={(e) => setKind(e.target.value as VKind)}>
            <option value="list">Drop-down: these choices</option>
            <option value="listRange">Drop-down: values from cells</option>
            <option value="checkbox">Checkbox</option>
            <option value="number">Number</option>
            <option value="date">Date</option>
          </select>
        </label>
        {kind === "list" ? (
          <label>
            <Label>Choices, one per line</Label>
            <textarea className={cx(field, "h-24 py-1.5")} value={items} onChange={(e) => setItems(e.target.value)} placeholder={"To do\nIn progress\nDone ✅"} />
          </label>
        ) : null}
        {kind === "listRange" ? <input className={cx(field, "font-mono")} aria-label="Cells with the choices" placeholder="$F$2:$F$20 or Lists!A1:A9" value={source} onChange={(e) => setSource(e.target.value)} /> : null}
        {kind === "number" || kind === "date" ? (
          <div className="grid grid-cols-[1.3fr_1fr] gap-2">
            <select className={field} aria-label="Comparison" value={op} onChange={(e) => setOp(e.target.value as CellOp)}>
              {CELL_OPS.map((o) => (
                <option key={o.op} value={o.op}>
                  {o.label}
                </option>
              ))}
            </select>
            <div className="flex gap-2">
              <input className={field} type={kind === "date" ? "date" : "number"} aria-label="Value" value={a} onChange={(e) => setA(e.target.value)} />
              {two ? <input className={field} type={kind === "date" ? "date" : "number"} aria-label="Second value" value={b} onChange={(e) => setB(e.target.value)} /> : null}
            </div>
          </div>
        ) : null}
        {kind === "number" ? (
          <label className="flex items-center gap-2 text-xs text-ink-2">
            <input type="checkbox" checked={whole} onChange={(e) => setWhole(e.target.checked)} /> Whole numbers only
          </label>
        ) : null}
        {kind !== "checkbox" ? (
          <label className="flex items-center gap-2 text-xs text-ink-2">
            <input type="checkbox" checked={strict} onChange={(e) => setStrict(e.target.checked)} /> Reject anything else (otherwise mark it and keep it)
          </label>
        ) : null}
        {error ? (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        ) : null}
        <div className="flex justify-end">
          <Button variant="primary" size="sm" onClick={add}>
            Add rule
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------------------------
// Pivot summary

export function PivotDialog({ headers, onCreate, onClose }: { headers: string[]; onCreate: (s: PivotSpec) => void; onClose: () => void }) {
  const [group, setGroup] = useState(0);
  const [split, setSplit] = useState(-1);
  const [value, setValue] = useState(Math.min(1, headers.length - 1));
  const [fn, setFn] = useState<PivotFn>("SUM");
  const opts = headers.map((h, i) => (
    <option key={i} value={i}>
      {h}
    </option>
  ));
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Pivot summary"
      description="Groups this sheet by a column and totals another, on a new sheet. It's built from SUMIFS-style formulas, so it updates as the data changes, here and in Excel or Sheets."
      width={460}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!headers.length} onClick={() => onCreate({ group, split: split < 0 ? null : split, value, fn })}>
            Create on a new sheet
          </Button>
        </>
      }
    >
      <div className="grid gap-3">
        <label>
          <Label>Rows: one per value of</Label>
          <select className={field} value={group} onChange={(e) => setGroup(Number(e.target.value))}>
            {opts}
          </select>
        </label>
        <label>
          <Label>Columns (optional): one per value of</Label>
          <select className={field} value={split} onChange={(e) => setSplit(Number(e.target.value))}>
            <option value={-1}>None</option>
            {opts}
          </select>
        </label>
        <div className="grid grid-cols-[1fr_1.4fr] gap-2">
          <label>
            <Label>Calculate</Label>
            <select className={field} value={fn} onChange={(e) => setFn(e.target.value as PivotFn)}>
              <option value="SUM">Sum</option>
              <option value="COUNT">Count</option>
              <option value="AVERAGE">Average</option>
              <option value="MIN">Minimum</option>
              <option value="MAX">Maximum</option>
            </select>
          </label>
          <label>
            <Label>Of</Label>
            <select className={field} value={value} disabled={fn === "COUNT"} onChange={(e) => setValue(Number(e.target.value))}>
              {opts}
            </select>
          </label>
        </div>
        <p className="text-xs text-ink-3">Row 1 is read as the header. Turn on “Freeze header row” if your data has one.</p>
      </div>
    </Dialog>
  );
}
