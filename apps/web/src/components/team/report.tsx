"use client";

import { Button, IconButton, useToast } from "@crate/ui";
import { ChevronLeft, ChevronRight, Copy, FileText, Loader2, MessageCircle, Sparkles, Square, Users } from "lucide-react";
import { useState } from "react";
import { useAi } from "@/components/ai/use-ai";
import { AiNote, useStopper } from "@/components/jobs/parts";
import { useLibrary } from "@/components/library/library-context";
import { useShell } from "@/components/shell/shell-context";
import { describeError } from "@/lib/library/import";
import { fileHref } from "@/lib/places";
import { addDays, dayKey } from "@/lib/planner/model";
import { makeStore } from "@/lib/store";
import { put } from "@/lib/team/hub";
import { approvalState, isQuiet, mondayOf, nameOf, plainReport, timeNow, weekFacts } from "@/lib/team/model";
import { reportByAi, strayNumbers } from "@/lib/team/report";
import { niceDay, niceTime, type TeamProps } from "./common";

/** What's being written, kept while you look at something else. Keyed by team and week. */
const drafts = makeStore<Readonly<Record<string, string>>>({});

export function factsOf({ team }: Pick<TeamProps, "team">, from: string) {
  const rows = team.folders.flatMap((f) => f.rows.filter((r) => !r.gone));
  const files = rows.map((r) => ({ name: r.name, by: r.by, at: r.at, fresh: r.at === r.first }));
  return weekFacts(team.data, from, files, (a) => approvalState(a, rows.find((r) => r.key === a.file.key)?.sha ?? null, team.signed), dayKey(new Date()));
}

export function TeamReport(props: TeamProps) {
  const { team, me } = props;
  const toast = useToast();
  const ai = useAi();
  const { createFile } = useLibrary();
  const { navigate } = useShell();
  const { busy, run, stop } = useStopper();
  const today = dayKey(new Date());
  const thisWeek = mondayOf(today);
  // On Monday and Tuesday it's last week people want to read about.
  const [from, setFrom] = useState(today <= addDays(thisWeek, 1) ? addDays(thisWeek, -7) : thisWeek);
  const [problem, setProblem] = useState<string | null>(null);
  const key = `${team.id}:${from}`;
  const text = drafts.use()[key];
  const set = (t: string) => drafts.set((d) => ({ ...d, [key]: t }));
  const facts = factsOf(props, from);
  const quiet = isQuiet(facts);
  const stray = text && !busy ? strayNumbers(text, from, facts) : [];
  const counts: [string, number, string][] = [
    ["Finished", facts.done.length, "text-ok"],
    ["Late", facts.late.length, facts.late.length ? "text-danger" : ""],
    ["Coming up", facts.next.length, ""],
    ["Files", facts.files.length, ""],
    ["Approvals", facts.asked.length, ""],
  ];

  const write = async () => {
    const s = await ai.start();
    if (!s) return;
    setProblem(null);
    const before = text;
    await run(async (signal) => {
      try {
        set(`# ${team.data.name}, ${niceDay(from)} to ${niceDay(addDays(from, 6))}\n\n${await reportByAi(s, team.data.name, from, facts, set, signal)}`);
      } catch (e) {
        if (before !== undefined) set(before);
        if (!signal.aborted) setProblem(describeError(e));
      }
    });
  };
  const word = async () => {
    try {
      const { convert } = await import("@/lib/convert/convert");
      const out = await convert({ name: "report.md", formatId: "md" }, new Blob([text!], { type: "text/markdown" }), "docx");
      const made = await createFile(`${team.data.name.replace(/[/\\:*?"<>|]/g, " ")} report ${from}.docx`, null, out.outputs[0]!.blob);
      toast.show({ message: `Saved “${made.name}”.`, action: { label: "Open", onClick: () => navigate(fileHref(made.id)) } });
    } catch (e) {
      setProblem(describeError(e));
    }
  };
  const old = team.data.reports;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <IconButton label="The week before" onClick={() => setFrom(addDays(from, -7))}>
          <ChevronLeft size={16} aria-hidden />
        </IconButton>
        <span className="min-w-52 text-center text-sm font-medium text-ink">
          {niceDay(from)} to {niceDay(addDays(from, 6))}
        </span>
        <IconButton label="The week after" disabled={from >= thisWeek} onClick={() => setFrom(addDays(from, 7))}>
          <ChevronRight size={16} aria-hidden />
        </IconButton>
      </div>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {counts.map(([l, n, c]) => (
          <div key={l} className="rounded-xl bg-surface px-4 py-3 shadow-1">
            <dt className="text-xs text-ink-2">{l}</dt>
            <dd className={`text-xl font-semibold tabular-nums ${n ? c || "text-ink" : "text-ink-3"}`}>{n}</dd>
          </div>
        ))}
      </dl>
      {text === undefined ? (
        <div className="rounded-xl border border-dashed border-line px-4 py-8 text-center">
          <p className="text-sm text-ink-2">{quiet ? "Nothing happened in this week yet." : "Crate has counted the week. Turn it into a report, then change what you like."}</p>
          {quiet ? null : (
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <Button variant="primary" icon={<Sparkles size={14} aria-hidden />} onClick={() => void write()}>
                Write it with AI
              </Button>
              <Button onClick={() => set(plainReport(team.data.name, from, facts))}>Just the list</Button>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-xl bg-surface p-3 shadow-1">
          <textarea aria-label="The report" readOnly={busy} value={text} rows={18} onChange={(e) => set(e.target.value)} className="block w-full resize-y rounded-lg bg-transparent p-3 text-sm leading-relaxed text-ink outline-none focus-visible:shadow-focus" />
          {stray.length ? <p className="px-3 pb-2 text-xs text-warn">Not in the week&apos;s facts, so check: {stray.join(", ")}</p> : null}
          <div className="flex flex-wrap items-center gap-2 border-t border-line-subtle pt-3">
            {busy ? (
              <>
                <span role="status" className="flex items-center gap-2 px-2 text-sm text-ink-2">
                  <Loader2 size={14} aria-hidden className="animate-spin motion-reduce:animate-none" /> Writing…
                </span>
                <Button icon={<Square size={11} aria-hidden />} onClick={stop}>
                  Stop
                </Button>
              </>
            ) : (
              <>
                <Button
                  variant="primary"
                  icon={<Users size={14} aria-hidden />}
                  onClick={() => {
                    const have = old.find((r) => r.from === from);
                    put(team.id, "reports", have?.id ?? from, { id: have?.id ?? from, from, text, by: me.id, at: timeNow() });
                    toast.show({ message: "The team can read it here now." });
                  }}
                >
                  Give it to the team
                </Button>
                <Button icon={<FileText size={13} aria-hidden />} onClick={() => void word()}>
                  Save as Word
                </Button>
                <Button icon={<Copy size={13} aria-hidden />} onClick={() => void navigator.clipboard.writeText(text).then(() => toast.show({ message: "Copied." }))}>
                  Copy
                </Button>
                <Button icon={<MessageCircle size={13} aria-hidden />} onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(text.replace(/^#+ (.*)$/gm, "*$1*").slice(0, 3500))}`, "_blank", "noopener,noreferrer")}>
                  WhatsApp
                </Button>
                <Button variant="ghost" className="ml-auto" icon={<Sparkles size={13} aria-hidden />} onClick={() => void write()}>
                  Write again
                </Button>
              </>
            )}
          </div>
        </div>
      )}
      {problem ? (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      ) : null}
      <AiNote without="Crate counts everything itself. An AI only puts it in words." />
      {old.length ? (
        <section>
          <h3 className="mb-1.5 text-sm font-semibold text-ink">Earlier reports</h3>
          <ul className="divide-y divide-line-subtle rounded-xl bg-surface shadow-1">
            {old.map((r) => (
              <li key={r.id}>
                <details className="px-4 py-2.5">
                  <summary className="cursor-pointer text-sm text-ink">
                    Week of {niceDay(r.from)} <span className="text-xs text-ink-3">by {r.by === me.id ? "you" : nameOf(team.data, r.by)}, {niceTime(r.at)}</span>
                  </summary>
                  <p className="mt-2 max-w-[72ch] whitespace-pre-wrap text-sm text-ink-2">{r.text}</p>
                </details>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
