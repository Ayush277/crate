"use client";

import { Button } from "@crate/ui";
import { ArrowLeft, BellRing, Bookmark, Landmark, ListTodo, Users, Brain, ClipboardCheck, FileSpreadsheet, GitCompareArrows, Languages, PenLine, Presentation, CalendarCheck, CalendarClock, CalendarRange, Crop, Files, FolderInput, GraduationCap, ImageDown, Inbox, Loader2, Mic, QrCode, ReceiptText, ScanLine, Smartphone, Timer, WalletCards, WandSparkles } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useRef, type ComponentType } from "react";
import { AppPage } from "@/components/shell/page";
import { useShell } from "@/components/shell/shell-context";
import { hrefParam } from "@/lib/places";
import { useT } from "@/lib/i18n";
import { mostUsed, TOOL_GROUPS, TOOLS, toolHref, type ToolId } from "@/lib/tools/list";

const loading = () => <Loader2 size={18} aria-label="Loading" className="m-8 animate-spin text-ink-3 motion-reduce:animate-none" />;
const views: Partial<Record<ToolId, ComponentType>> = {
  bills: dynamic(() => import("@/components/jobs/bills-job"), { ssr: false, loading }),
  check: dynamic(() => import("@/components/jobs/check-job"), { ssr: false, loading }),
  compare: dynamic(() => import("@/components/jobs/compare-job"), { ssr: false, loading }),
  fill: dynamic(() => import("@/components/jobs/fill-job"), { ssr: false, loading }),
  translate: dynamic(() => import("@/components/jobs/translate-job"), { ssr: false, loading }),
  slides: dynamic(() => import("@/components/jobs/slides-job"), { ssr: false, loading }),
  study: dynamic(() => import("@/components/study/study-job"), { ssr: false, loading }),
  match: dynamic(() => import("@/components/jobs/match-job"), { ssr: false, loading }),
  clients: dynamic(() => import("@/components/jobs/clients-job"), { ssr: false, loading }),
  meeting: dynamic(() => import("@/components/jobs/meeting-job"), { ssr: false, loading }),
  renewals: dynamic(() => import("@/components/jobs/renewals-job"), { ssr: false, loading }),
  phone: dynamic(() => import("./phone-tool"), { ssr: false, loading }),
  collect: dynamic(() => import("./collect-tool"), { ssr: false, loading }),
  focus: dynamic(() => import("./focus-tool"), { ssr: false, loading }),
  exam: dynamic(() => import("./exam-tool"), { ssr: false, loading }),
  week: dynamic(() => import("./week-tool"), { ssr: false, loading }),
  scan: dynamic(() => import("./scan-tool"), { ssr: false, loading }),
  photo: dynamic(() => import("./photo-tool"), { ssr: false, loading }),
  passport: dynamic(() => import("./passport-tool"), { ssr: false, loading }),
  qr: dynamic(() => import("./qr-tool"), { ssr: false, loading }),
  voice: dynamic(() => import("./voice-tool"), { ssr: false, loading }),
  invoice: dynamic(() => import("./invoice-tool"), { ssr: false, loading }),
  cards: dynamic(() => import("./cards-tool"), { ssr: false, loading }),
  names: dynamic(() => import("./names-tool"), { ssr: false, loading }),
  sort: dynamic(() => import("./sort-tool"), { ssr: false, loading }),
  dates: dynamic(() => import("./dates-tool"), { ssr: false, loading }),
  duplicates: dynamic(() => import("./duplicates-tool"), { ssr: false, loading }),
};
export const toolIcons: Record<ToolId, typeof ScanLine> = { bills: FileSpreadsheet, match: Landmark, clients: Users, meeting: ListTodo, renewals: BellRing, check: ClipboardCheck, compare: GitCompareArrows, fill: PenLine, translate: Languages, slides: Presentation, study: Brain, phone: Smartphone, collect: Inbox, focus: Timer, exam: CalendarCheck, week: CalendarRange, scan: ScanLine, photo: ImageDown, passport: Crop, qr: QrCode, voice: Mic, links: Bookmark, invoice: ReceiptText, money: WalletCards, cards: GraduationCap, duplicates: Files, names: WandSparkles, sort: FolderInput, dates: CalendarClock };

/** One tool as a card. */
function Card({ id }: { id: ToolId }) {
  const { navigate } = useShell();
  const tool = TOOLS.find((x) => x.id === id)!;
  const Icon = toolIcons[id];
  return (
    <li>
      <Link
        href={toolHref(id)}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
          e.preventDefault();
          navigate(toolHref(id));
        }}
        className="crate-tile flex h-full items-start gap-3 rounded-lg bg-surface p-4 shadow-0 outline-none hover:shadow-2 focus-visible:shadow-focus"
      >
        <span className="grid size-9 shrink-0 place-items-center rounded-md bg-accent/12 text-accent">
          <Icon size={18} aria-hidden />
        </span>
        <span className="min-w-0">
          <span className="block text-sm font-semibold text-ink">{tool.label}</span>
          <span className="mt-0.5 block text-xs text-ink-2">{tool.note}</span>
        </span>
      </Link>
    </li>
  );
}

/** Small everyday jobs, each on its own page. */
export function ToolsPage() {
  const t = useT();
  const { href, navigate, prefs, setPrefs } = useShell();
  const tool = TOOLS.find((x) => x.id === hrefParam(href, "t"));
  const id = tool?.id;
  // Counted on this device only, to put the tools you use most on top.
  const uses = useRef(prefs.toolUses);
  useEffect(() => {
    uses.current = prefs.toolUses;
  }, [prefs.toolUses]);
  useEffect(() => {
    if (!id) return;
    // A moment later, so passing through doesn't count and the saved settings are in.
    const timer = setTimeout(() => setPrefs({ toolUses: { ...uses.current, [id]: (uses.current[id] ?? 0) + 1 } }), 1500);
    return () => clearTimeout(timer);
  }, [id, setPrefs]);

  // An address from before Money and Saved had places of their own.
  const moved = tool && !views[tool.id] ? toolHref(tool.id) : null;
  useEffect(() => {
    if (moved) navigate(moved);
  }, [moved, navigate]);

  const View = tool ? views[tool.id] : undefined;
  if (moved) return null;
  if (tool && View) {
    return (
      <AppPage
        title={tool.label}
        description={tool.note}
        actions={
          <Button size="sm" variant="ghost" icon={<ArrowLeft size={14} aria-hidden />} onClick={() => navigate("/app/tools/")}>
            All tools
          </Button>
        }
      >
        <View key={tool.id} />
      </AppPage>
    );
  }
  const often = mostUsed(prefs.toolUses);
  const groups = [...(often.length ? [{ label: "Most used", tools: often }] : []), ...TOOL_GROUPS];
  return (
    <AppPage title="Tools" description="Everyday jobs, done on this device. The ones that can use an AI say where your words go before anything is sent. What they make is saved with your files, as ordinary files.">
      <div className="flex flex-col gap-8">
        {groups.map((g) => (
          <section key={g.label} aria-label={t(g.label)}>
            <h3 className="mb-3 text-md font-semibold tracking-[-0.01em] text-ink">{t(g.label)}</h3>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {g.tools.map((x) => (
                <Card key={x} id={x} />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </AppPage>
  );
}
