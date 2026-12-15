"use client";

import { useEffect, useRef, useState } from "react";

/**
 * "Lighter than an office suite": memory and install size beside the alternatives. Every other
 * app's figure is the minimum its maker publishes (linked below the chart); Crate's are measured
 * (the Mac app on a MacBook Air M3 with 8 GB, December 2026). Bars grow in when scrolled into view.
 */

interface Entry {
  name: string;
  ram: number; // GB
  ramLabel: string;
  disk: number; // GB
  diskLabel: string;
  crate?: boolean;
}

const ENTRIES: Entry[] = [
  { name: "Crate", ram: 0.2, ramLabel: "≈0.2 GB in use", disk: 0.009, diskLabel: "9 MB app · 0 in a browser", crate: true },
  { name: "LibreOffice", ram: 0.5, ramLabel: "512 MB minimum", disk: 1.55, diskLabel: "up to 1.55 GB" },
  { name: "WPS Office", ram: 2, ramLabel: "2 GB minimum", disk: 2, diskLabel: "2 GB" },
  { name: "ONLYOFFICE", ram: 2, ramLabel: "2 GB minimum", disk: 2, diskLabel: "2 GB" },
  { name: "Microsoft 365", ram: 4, ramLabel: "4 GB minimum", disk: 10, diskLabel: "10 GB (Mac)" },
];

const SOURCES: [string, string][] = [
  ["Microsoft 365", "https://support.microsoft.com/en-us/office/system-requirements/system-requirements-for-microsoft-365-for-home-use"],
  ["WPS Office", "https://help.wps.com/articles/system-requirements-for-wps-office/"],
  ["ONLYOFFICE", "https://helpcenter.onlyoffice.com/installation/desktop-sys-reqs-windows.aspx"],
  ["LibreOffice", "https://www.libreoffice.org/get-help/system-requirements/"],
];

function useInView<T extends Element>(): [React.RefObject<T | null>, boolean] {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) {
      setSeen(true); // eslint-disable-line react-hooks/set-state-in-effect
      return;
    }
    const io = new IntersectionObserver(([e]) => {
      if (e?.isIntersecting) {
        setSeen(true);
        io.disconnect();
      }
    }, { threshold: 0.25 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, seen];
}

/** A number that counts up once the chart is on screen. */
function CountUp({ to, run, decimals = 0, suffix = "" }: { to: number; run: boolean; decimals?: number; suffix?: string }) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (!run) return;
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / 1100);
      setV(to * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [run, to]);
  return (
    <>
      {v.toFixed(decimals)}
      {suffix}
    </>
  );
}

function Chart({ title, unit, pick, label, max, run }: { title: string; unit: string; pick: (e: Entry) => number; label: (e: Entry) => string; max: number; run: boolean }) {
  return (
    <figure className="rounded-[18px] border border-black/[0.07] bg-white p-6">
      <figcaption className="flex items-baseline justify-between gap-3">
        <span className="text-[15px] font-semibold text-[#0A0A0A]">{title}</span>
        <span className="text-[12px] text-[#737373]">{unit}</span>
      </figcaption>
      <ul className="mt-5 grid gap-3.5">
        {ENTRIES.map((e, i) => {
          const pct = Math.max(1.2, (pick(e) / max) * 100);
          return (
            <li key={e.name} className="grid grid-cols-[110px_minmax(0,1fr)] items-center gap-3 text-[13px]">
              <span className={e.crate ? "font-semibold text-[#2747D9]" : "text-[#404040]"}>{e.name}</span>
              <span className="relative flex h-7 items-center">
                <span
                  aria-hidden
                  className={`absolute inset-y-0 left-0 rounded-[7px] transition-[width] duration-[1200ms] ease-[cubic-bezier(.2,.8,.2,1)] ${e.crate ? "bg-[#2747D9] shadow-[0_0_0_4px_rgb(39_71_217/0.12)]" : "bg-[#E7E5DF]"}`}
                  style={{ width: run ? `${pct}%` : "0%", transitionDelay: `${i * 90}ms` }}
                />
                <span className={`relative whitespace-nowrap pl-2 font-mono text-[12px] ${e.crate ? "font-semibold text-[#2747D9]" : "text-[#525252]"}`} style={{ marginLeft: run ? `${Math.min(pct, 70)}%` : 0, transition: "margin-left 1200ms cubic-bezier(.2,.8,.2,1)", transitionDelay: `${i * 90}ms` }}>
                  {label(e)}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    </figure>
  );
}

export function LighterSection() {
  const [ref, run] = useInView<HTMLDivElement>();
  return (
    <section data-reveal id="lighter" aria-labelledby="lighter-title">
      <div ref={ref} className="mx-auto max-w-[1180px] px-5 py-24 md:px-8">
        <div className="grid gap-10 md:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] md:items-end">
          <div>
            <p className="text-[13px] font-medium uppercase tracking-[0.08em] text-[#2747D9]">Light on your computer</p>
            <h2 id="lighter-title" className="mt-3 text-[clamp(32px,4vw,48px)] font-semibold leading-[1.02] tracking-[-0.035em] text-balance text-[#0A0A0A]">
              A whole office in a fraction of the memory
            </h2>
            <p className="mt-4 max-w-[46ch] text-[16px] leading-[1.5] text-[#525252]">
              Office suites ask for gigabytes before you open a file. Crate runs in a browser tab you already have (a 9 MB Mac app is coming soon) and opens documents, sheets, slides and PDFs in one window.
            </p>
          </div>
          <dl className="grid grid-cols-3 gap-3 text-center">
            {[
              { n: 9, s: " MB", l: "Mac app, coming soon" },
              { n: 20, s: "×", l: "less memory than Microsoft 365’s 4 GB minimum" },
              { n: 1100, s: "×", l: "smaller than the 10 GB Microsoft 365 needs on a Mac" },
            ].map((x) => (
              <div key={x.l} className="rounded-[16px] border border-black/[0.07] bg-white px-3 py-5">
                <dt className="sr-only">{x.l}</dt>
                <dd className="font-mono text-[clamp(24px,3vw,34px)] font-semibold tracking-[-0.03em] text-[#0A0A0A]">
                  <CountUp to={x.n} run={run} suffix={x.s} />
                </dd>
                <dd className="mt-1 text-[12px] leading-[1.35] text-[#737373]">{x.l}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="mt-10 grid gap-4 lg:grid-cols-2">
          <Chart title="Memory" unit="GB, shorter is lighter" pick={(e) => e.ram} label={(e) => e.ramLabel} max={4} run={run} />
          <Chart title="Space to install" unit="GB, shorter is lighter" pick={(e) => e.disk} label={(e) => e.diskLabel} max={10} run={run} />
        </div>
        <p className="mt-5 max-w-[90ch] text-[12px] leading-[1.5] text-[#737373]">
          Other apps: the minimum memory and disk space each maker lists (
          {SOURCES.map(([n, href], i) => (
            <span key={n}>
              <a href={href} target="_blank" rel="noopener noreferrer" className="underline decoration-black/20 underline-offset-2 hover:text-[#0A0A0A]">
                {n}
              </a>
              {i < SOURCES.length - 1 ? ", " : ""}
            </span>
          ))}
          ); WPS lists 2 GB for Windows, LibreOffice 512 MB for macOS. Crate lists no minimum: the figures shown are measured, the Mac app right after launch on a MacBook Air (M3, 8 GB). Real use grows with the files you open, for every app.
        </p>
      </div>
    </section>
  );
}
