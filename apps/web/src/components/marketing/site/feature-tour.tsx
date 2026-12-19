"use client";

import { cx } from "@crate/ui";
import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { DEMOS } from "./demos";

const SECONDS = 8;

/**
 * The website's product tour: pick a feature on the left, watch it work on the right. It plays
 * through every feature on its own while on screen (about a minute in all), pauses when scrolled
 * away or when asked, and stays still for people who prefer reduced motion.
 */
export function FeatureTour() {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(false);
  const [still, setStill] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setStill(window.matchMedia("(prefers-reduced-motion: reduce)").matches); // eslint-disable-line react-hooks/set-state-in-effect
    const el = ref.current;
    if (!el || !("IntersectionObserver" in window)) return setVisible(true);
    const io = new IntersectionObserver(([e]) => setVisible(!!e?.isIntersecting), { threshold: 0.25 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const playing = visible && !paused && !still;
  const { Demo } = DEMOS[active]!;

  return (
    <div ref={ref} className={cx("grid md:grid-cols-[300px_1fr]", !playing && "cs-paused")}>
      <div className="flex border-white/[0.07] max-md:overflow-x-auto max-md:border-b md:flex-col md:border-r">
      <div role="tablist" aria-label="Features" aria-orientation="vertical" className="flex md:flex-col">
        {DEMOS.map((d, i) => {
          const on = i === active;
          return (
            <button
              key={d.id}
              id={`tour-tab-${d.id}`}
              role="tab"
              type="button"
              aria-selected={on}
              aria-controls="tour-panel"
              onClick={() => setActive(i)}
              className={cx(
                "relative shrink-0 border-white/[0.07] px-6 py-4 text-left outline-none transition-colors focus-visible:bg-white/[0.06] max-md:border-r md:border-b",
                on ? "bg-white/[0.04] text-white" : "text-white/55 hover:text-white/80",
              )}
            >
              <span className="block text-[15px]">{d.label}</span>
              {on ? <span className="mt-1 block text-[13px] leading-snug text-white/50 max-md:hidden">{d.line}</span> : null}
              <span aria-hidden className="absolute inset-y-0 left-0 w-[2px] bg-white/[0.06] max-md:inset-x-0 max-md:bottom-0 max-md:top-auto max-md:h-[2px] max-md:w-auto">
                {on ? (
                  <span
                    key={`${active}-${still}`}
                    className="cs-progress-tab block h-full w-full bg-[#4A66F0]"
                    style={{ "--d": `${SECONDS}s` } as CSSProperties}
                    onAnimationEnd={() => setActive((a) => (a + 1) % DEMOS.length)}
                  />
                ) : null}
              </span>
            </button>
          );
        })}
      </div>
        <button type="button" onClick={() => setPaused((p) => !p)} disabled={still} className="flex shrink-0 items-center gap-2 px-6 py-4 text-[13px] text-white/55 outline-none hover:text-white disabled:hidden focus-visible:text-white">
          {paused ? <Play size={14} aria-hidden /> : <Pause size={14} aria-hidden />}
          {paused ? "Play the tour" : "Pause the tour"}
        </button>
      </div>
      <div id="tour-panel" role="tabpanel" aria-labelledby={`tour-tab-${DEMOS[active]!.id}`} className="relative p-4 md:p-8">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(70%_60%_at_60%_40%,rgb(39_71_217/0.16),transparent_70%)]" />
        <div key={active} className="cs-stage relative h-[440px]">
          <Demo />
        </div>
        <p className="relative mt-3 text-center font-mono text-[10.5px] uppercase tracking-[0.14em] text-white/55">Drawn from the real app · {DEMOS[active]!.label}</p>
      </div>
    </div>
  );
}
