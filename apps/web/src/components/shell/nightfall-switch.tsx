"use client";

import { Tooltip } from "@crate/ui";
import { useRef } from "react";
import { useT } from "@/lib/i18n";
import { reveal } from "@/lib/reveal";
import { putOn, STYLE_IDS, type StyleId } from "@/lib/styles";
import { useShell } from "./shell-context";

/** The style to go back to when Nightfall is switched off. */
const BEFORE = "crate.before-nightfall";
function before(): StyleId {
  try {
    const id = window.localStorage.getItem(BEFORE);
    return STYLE_IDS.find((s) => s === id && s !== "nightfall") ?? "glass";
  } catch {
    return "glass";
  }
}
function remember(id: StyleId) {
  try {
    window.localStorage.setItem(BEFORE, id);
  } catch {
    // It goes back to Glass instead.
  }
}

/** A small night sky in the top bar. Pressing it moves the moon and the Nightfall style spreads out from it; pressing again brings back the look from before. */
export function NightfallSwitch() {
  const t = useT();
  const { prefs, setPrefs } = useShell();
  const button = useRef<HTMLButtonElement>(null);
  const on = prefs.style === "nightfall";
  const flip = () => {
    if (!on) remember(prefs.style);
    const to = on ? before() : "nightfall";
    reveal(button.current, () => setPrefs((now) => putOn(to, now)), () => (document.documentElement.dataset.style ?? "glass") === to);
  };
  return (
    <Tooltip content={on ? t("Turn Nightfall off") : t("Turn Nightfall on")}>
      <button ref={button} type="button" aria-pressed={on} aria-label={t("Nightfall")} onClick={flip} className="crate-moon">
        <i aria-hidden />
      </button>
    </Tooltip>
  );
}
