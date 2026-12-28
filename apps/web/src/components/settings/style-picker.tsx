"use client";

import { Check } from "lucide-react";
import type { CSSProperties } from "react";
import { cx } from "@crate/ui";
import { useShell } from "@/components/shell/shell-context";
import { useT } from "@/lib/i18n";
import { putOn, STYLES, type Style, type StyleId } from "@/lib/styles";
import { BASE, STYLE_PRESETS } from "@/lib/themes";

interface Drawing {
  /** The page behind the panes. */
  desk?: CSSProperties;
  /** A pane, a button on it, and a title. */
  pane: CSSProperties;
  button: CSSProperties;
  title?: CSSProperties;
  /** How the title is written. */
  words: string;
}
const line = (n: number) => `0 0 0 ${n}px var(--l)`;
const UP = "inset -1px -1px 0 #1A1A1A, inset 1px 1px 0 #FFF, inset -2px -2px 0 #86837A";
const pixels = (c: string, n = 2) => `0 -${n}px 0 0 ${c}, 0 ${n}px 0 0 ${c}, -${n}px 0 0 0 ${c}, ${n}px 0 0 0 ${c}`;
const grid = "color-mix(in srgb, var(--t) 14%, transparent)";

/** Each style in a few strokes. Drawn here rather than with the style itself, which only works on the whole page. */
const DRAWINGS: Record<StyleId, Drawing> = {
  glass: {
    desk: { background: "color-mix(in srgb, var(--a) 18%, var(--d))" },
    pane: { background: "color-mix(in srgb, var(--s) 58%, transparent)", borderRadius: 7, boxShadow: "inset 1px 1px 0 rgb(255 255 255 / 0.9), 0 0 0 1px color-mix(in srgb, var(--t) 9%, transparent)" },
    button: { borderRadius: 5 },
    title: { fontWeight: 600, letterSpacing: "-0.02em" },
    words: "Library",
  },
  pro: {
    pane: { boxShadow: "0 0 0 1px #D9D9D9", borderRadius: 4 },
    button: { borderRadius: 3 },
    title: { fontWeight: 600, letterSpacing: "-0.02em" },
    words: "Library",
  },
  terminal: { pane: { boxShadow: line(1) }, button: {}, title: { fontWeight: 700, fontSize: 11 }, words: "~/library█" },
  blocks: {
    pane: { borderRadius: 4, boxShadow: `${line(1.5)}, 3px 3px 0 1px var(--l)` },
    button: { borderRadius: 3, boxShadow: `${line(1.5)}, 2px 2px 0 1px var(--l)` },
    title: { fontWeight: 700, background: "#FF9AD5", color: "#141414", padding: "0 5px", boxShadow: line(1.5), rotate: "-2deg", borderRadius: 2 },
    words: "Library",
  },
  newspaper: {
    pane: { borderTop: "3px double var(--l)", background: "transparent" },
    button: { background: "var(--t)" },
    title: { fontFamily: `"Playfair Display Crate", Georgia, serif`, fontWeight: 900, fontSize: 17, lineHeight: "18px" },
    words: "Library",
  },
  retro: {
    pane: { boxShadow: UP, padding: 4 },
    button: { background: "var(--s)", boxShadow: UP },
    title: { alignSelf: "stretch", background: "var(--a)", color: "var(--i)", fontWeight: 700, fontSize: 10, lineHeight: "14px", padding: "0 4px" },
    words: "Library",
  },
  arcade: {
    pane: { boxShadow: pixels("var(--l)") },
    button: { boxShadow: `${pixels("var(--l)", 1.5)}, inset -1px -2px 0 rgb(0 0 0 / 0.25)` },
    title: { color: "var(--a)", fontSize: 14, fontWeight: 700, textShadow: "1.5px 1.5px 0 color-mix(in srgb, var(--a) 40%, #000)" },
    words: "LIBRARY",
  },
  sketch: {
    desk: { backgroundImage: "radial-gradient(circle at 1px 1px, color-mix(in srgb, var(--t) 22%, transparent) 1px, transparent 1.3px)", backgroundSize: "10px 10px" },
    pane: { borderRadius: "80px 7px 90px 8px / 8px 80px 7px 70px", boxShadow: line(1.4), rotate: "-0.6deg" },
    button: { borderRadius: "24px 5px 26px 5px / 5px 24px 5px 22px", boxShadow: line(1.2) },
    title: { fontWeight: 700, textDecoration: "underline wavy var(--a) 1px", textUnderlineOffset: 3 },
    words: "Library",
  },
  clay: {
    pane: { borderRadius: 13, boxShadow: "inset 0 -3px 5px -2px rgb(84 58 160 / 0.2), inset 0 3px 4px -2px #FFF, 0 6px 10px -5px rgb(84 58 160 / 0.45)" },
    button: { borderRadius: 99, boxShadow: "inset 0 -3px 4px -1px rgb(0 0 0 / 0.25), inset 0 2px 3px -1px rgb(255 255 255 / 0.55)" },
    title: { fontWeight: 900 },
    words: "Library",
  },
  blueprint: {
    desk: { backgroundImage: `linear-gradient(${grid} 1px, transparent 1px), linear-gradient(90deg, ${grid} 1px, transparent 1px)`, backgroundSize: "10px 10px" },
    pane: { background: "transparent", boxShadow: line(1) },
    button: { background: "transparent", boxShadow: "0 0 0 1px var(--a)" },
    title: { fontWeight: 600, fontSize: 10.5, letterSpacing: "0.1em", borderBottom: "1px solid currentColor" },
    words: "LIBRARY",
  },
  nightfall: {
    desk: { background: "linear-gradient(180deg, #081048, #2C50D0 46%, #E8956A 76%, #0B1136 77%)" },
    pane: { background: "color-mix(in srgb, var(--s) 86%, transparent)", backgroundImage: "radial-gradient(90% 60% at 50% 120%, rgb(60 108 255 / 0.75), transparent)", borderRadius: 9, boxShadow: "0 0 0 1px rgb(170 195 255 / 0.4)" },
    button: { borderRadius: 99, background: "linear-gradient(180deg, #5C86FF, #2850E6)", boxShadow: "0 0 9px rgb(80 130 255 / 0.95)" },
    title: { fontWeight: 600, letterSpacing: "-0.03em", color: "transparent", backgroundImage: "linear-gradient(90deg, #FFFFFF, #86A9FF)", WebkitBackgroundClip: "text", backgroundClip: "text" },
    words: "Library",
  },
};

/** The colours a style is drawn in: its own, in the light it's made for. */
function inkFor(s: Style): CSSProperties {
  const mode = s.best ?? "light";
  const v = { ...BASE[mode], "--border-strong": "#B0B3BD", "--desk": "", ...STYLE_PRESETS.find((p) => p.id === s.id)?.[mode] };
  return { "--d": v["--desk"] || v["--bg-app"], "--s": v["--bg-surface"], "--t": v["--text"], "--l": v["--border-strong"], "--a": v["--accent"], "--i": v["--accent-ink"] } as CSSProperties;
}

/** A small Crate window in the style: a sidebar, a title, a button and two files. */
export function StylePicture({ style, className }: { style: Style; className?: string }) {
  const d = DRAWINGS[style.id];
  const bar = (width: string) => <span className="block h-1 rounded-full" style={{ width, background: "color-mix(in srgb, var(--t) 34%, transparent)" }} />;
  const pane: CSSProperties = { background: "var(--s)", ...d.pane };
  return (
    <span aria-hidden className={cx("flex h-[92px] gap-2 overflow-hidden p-2.5", className)} style={{ ...inkFor(style), background: "var(--d)", color: "var(--t)", fontFamily: style.font, ...d.desk }}>
      <span className="flex w-[26%] flex-col gap-1.5 p-2" style={pane}>
        <span className="block h-1.5 rounded-full" style={{ width: "85%", background: "var(--a)" }} />
        {bar("70%")}
        {bar("90%")}
        {bar("60%")}
      </span>
      <span className="flex min-w-0 flex-1 flex-col items-start gap-1.5 p-2" style={pane}>
        <span className="whitespace-nowrap text-[13px] leading-4" style={d.title}>
          {d.words}
        </span>
        <span className="flex w-full items-center gap-1.5">
          <span className="block h-3 w-9 shrink-0" style={{ background: "var(--a)", ...d.button }} />
          {bar("40%")}
        </span>
        {bar("92%")}
        {bar("74%")}
      </span>
    </span>
  );
}

/** Settings → Appearance → Style. */
export function StylePicker() {
  const { prefs, setPrefs } = useShell();
  const t = useT();
  return (
    <div role="radiogroup" aria-label={t("Style")} className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {STYLES.map((s) => {
        const on = prefs.style === s.id;
        return (
          <button
            key={s.id}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => setPrefs((now) => putOn(s.id, now))}
            className={cx("flex min-w-0 flex-col overflow-hidden rounded-md border text-left outline-none transition-shadow focus-visible:shadow-focus", on ? "border-accent bg-selected" : "border-line-subtle hover:border-line-strong")}
          >
            <StylePicture style={s} />
            <span className="flex flex-col gap-0.5 p-2.5">
              <span className="flex items-center gap-1 text-sm font-medium text-ink">
                {on ? <Check size={13} aria-hidden className="shrink-0 text-accent" /> : null}
                {t(s.name)}
              </span>
              <span className="text-2xs text-ink-3">{t(s.note)}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
