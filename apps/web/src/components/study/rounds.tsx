"use client";

import { Button, cx, inputClass } from "@crate/ui";
import { Check, CircleDashed, Loader2, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useAccount } from "@/components/account/account-context";
import { useAi } from "@/components/ai/use-ai";
import { useStopper } from "@/components/jobs/parts";
import { dictateInto, MicButton } from "@/components/voice/mic-button";
import type { Proof } from "@/lib/canvas/model";
import { learnCard, markAnswer, type Marked, type Pack } from "@/lib/study/pack";
import { isDue, shuffled } from "@/lib/tools/cards";
import { Source } from "./study-job";

interface Part {
  pack: Pack;
  onProof: (p: Proof) => void;
  /** Puts the open source away before the next one. */
  onNext: () => void;
  onChange: (fn: (p: Pack) => Pack) => void;
  onDone: () => void;
}

function Head({ at, of, onDone }: { at: number; of: number; onDone: () => void }) {
  return (
    <div className="flex items-center gap-3">
      <div role="progressbar" aria-label="How far you are" aria-valuemin={0} aria-valuemax={of} aria-valuenow={at} className="h-1.5 flex-1 overflow-hidden rounded-full bg-sunken">
        <div className="h-full rounded-full bg-accent transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${of ? (at / of) * 100 : 0}%` }} />
      </div>
      <span className="text-xs tabular-nums text-ink-2">
        {Math.min(at + 1, of)} of {of}
      </span>
      <Button size="sm" variant="ghost" onClick={onDone}>
        Stop
      </Button>
    </div>
  );
}

function End({ title, note, children, onDone }: { title: string; note: string; children?: ReactNode; onDone: () => void }) {
  return (
    <section role="status" className="mx-auto max-w-[560px] rounded-xl border border-line-subtle bg-surface px-6 py-12 text-center">
      <h3 className="text-xl font-semibold tracking-[-0.02em] text-ink">{title}</h3>
      <p className="mt-1.5 text-sm text-ink-2">{note}</p>
      <div className="mt-5 flex justify-center gap-2">
        {children}
        <Button variant="primary" autoFocus onClick={onDone}>
          Done
        </Button>
      </div>
    </section>
  );
}

/** Cards: think, turn, say whether you knew it. A missed one comes back before the round ends. */
export function CardRound({ pack, all, onProof, onNext, onChange, onDone }: Part & { all: boolean }) {
  const [first] = useState(() => shuffled(pack.cards.filter((c) => all || isDue(c)).map((c) => c.id)));
  const [queue, setQueue] = useState(first);
  const [missed, setMissed] = useState<ReadonlySet<string>>(new Set());
  const [open, setOpen] = useState(false);
  const card = pack.cards.find((c) => c.id === queue[0]);
  const known = first.length - queue.length;
  if (!card) return <End title="Done for now" note={`You knew ${first.length - missed.size} of ${first.length} at first sight. The ones you missed come back today, the rest in a few days.`} onDone={onDone} />;
  const say = (knew: boolean) => {
    // The first try of the round is the one that counts.
    if (!missed.has(card.id)) onChange((p) => ({ ...p, cards: p.cards.map((c) => (c.id === card.id ? learnCard(c, knew) : c)) }));
    if (!knew) setMissed(new Set([...missed, card.id]));
    onNext();
    setQueue(knew ? queue.slice(1) : [...queue.slice(1), card.id]);
    setOpen(false);
  };
  return (
    <div
      className="mx-auto flex max-w-[640px] flex-col gap-4"
      onKeyDown={(e) => {
        if (!open || e.metaKey || e.ctrlKey || e.altKey) return;
        if (e.key === "1") say(false);
        if (e.key === "2") say(true);
      }}
    >
      <Head at={known} of={first.length} onDone={onDone} />
      <div className="relative rounded-xl border border-line-subtle bg-surface shadow-1">
        <button key={`${card.id}${queue.length}${missed.size}`} type="button" autoFocus aria-expanded={open} onClick={() => setOpen(!open)} className="grid min-h-[300px] w-full place-items-center rounded-xl px-8 py-10 text-center outline-none focus-visible:shadow-focus">
          <span className="flex flex-col gap-5" aria-live="polite">
            <span className={cx("whitespace-pre-wrap text-balance", open ? "text-base text-ink-2" : "text-xl font-semibold tracking-[-0.015em] text-ink")}>{card.front}</span>
            {open ? <span className="whitespace-pre-wrap text-balance text-xl font-semibold tracking-[-0.015em] text-ink">{card.back}</span> : <span className="text-xs text-ink-3">Say it first, then press to see</span>}
          </span>
        </button>
        {open ? (
          <span className="absolute inset-x-0 bottom-3 flex justify-center">
            <Source proof={card.proof} onShow={onProof} />
          </span>
        ) : null}
      </div>
      <div className={cx("grid grid-cols-2 gap-2", open ? "" : "invisible")}>
        <Button size="lg" icon={<X size={15} aria-hidden />} onClick={() => say(false)}>
          Didn&apos;t know
        </Button>
        <Button size="lg" variant="primary" icon={<Check size={15} aria-hidden />} onClick={() => say(true)}>
          Knew it
        </Button>
      </div>
    </div>
  );
}

/** The quiz: the ones that went wrong last time come first. */
export function ChoiceRound({ pack, onProof, onNext, onChange, onDone }: Part) {
  const [round, setRound] = useState(() => order(pack.choices));
  const [at, setAt] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const q = pack.choices.find((c) => c.id === round[at]);
  if (!q)
    return (
      <End title={`${score} of ${round.length} right`} note={score === round.length ? "Every one. Come back in a few days and see if it's still true." : "What went wrong is listed on the pack's page, with the page to read again."} onDone={onDone}>
        {score < round.length ? (
          <Button
            onClick={() => {
              setRound(pack.choices.filter((c) => c.last === false).map((c) => c.id));
              setAt(0);
              setScore(0);
            }}
          >
            Try the wrong ones again
          </Button>
        ) : null}
      </End>
    );
  const pick = (i: number) => {
    if (picked !== null) return;
    setPicked(i);
    const good = i === q.right;
    if (good) setScore(score + 1);
    onChange((p) => ({ ...p, choices: p.choices.map((c) => (c.id === q.id ? { ...c, last: good } : c)) }));
  };
  return (
    <div
      className="mx-auto flex max-w-[640px] flex-col gap-4"
      onKeyDown={(e) => {
        const n = Number(e.key) - 1;
        if (!e.metaKey && !e.ctrlKey && !e.altKey && n >= 0 && n < q.options.length) pick(n);
      }}
    >
      <Head at={at} of={round.length} onDone={onDone} />
      <h3 className="whitespace-pre-wrap py-2 text-xl font-semibold leading-snug tracking-[-0.015em] text-ink">{q.q}</h3>
      <ul className="flex flex-col gap-2">
        {q.options.map((o, i) => {
          const good = picked !== null && i === q.right;
          const bad = picked === i && i !== q.right;
          return (
            <li key={`${q.id}${i}`}>
              <button type="button" autoFocus={i === 0} aria-disabled={picked !== null} onClick={() => pick(i)} className={cx("flex w-full items-center gap-3 rounded-lg border px-4 py-3 text-left text-base outline-none transition-colors focus-visible:shadow-focus", good ? "border-ok bg-ok/10" : bad ? "border-danger bg-danger/10" : cx("border-line-subtle bg-surface", picked === null ? "hover:border-accent" : "opacity-60"))}>
                <span className="grid size-6 shrink-0 place-items-center rounded-md bg-sunken text-xs font-medium text-ink-2">{good ? <Check size={14} aria-label="Right answer" className="text-ok" /> : bad ? <X size={14} aria-label="Your answer, wrong" className="text-danger" /> : i + 1}</span>
                <span className="min-w-0 flex-1 whitespace-pre-wrap">{o}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {picked !== null ? (
        <div role="status" className="flex flex-wrap items-center gap-3 rounded-lg bg-sunken px-4 py-3">
          <p className="min-w-0 flex-1 basis-[280px] text-sm text-ink">
            {q.why} <Source proof={q.proof} onShow={onProof} />
          </p>
          <Button
            variant="primary"
            autoFocus
            onClick={() => {
              onNext();
              setAt(at + 1);
              setPicked(null);
            }}
          >
            {at + 1 < round.length ? "Next" : "See how it went"}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
const order = (list: Pack["choices"]) => [...shuffled(list.filter((c) => c.last === false)), ...shuffled(list.filter((c) => c.last === undefined)), ...shuffled(list.filter((c) => c.last))].map((c) => c.id);

const VERDICT = { right: { label: "Complete", icon: Check, look: "text-ok" }, partly: { label: "Nearly", icon: CircleDashed, look: "text-warn" }, wrong: { label: "Not yet", icon: X, look: "text-danger" } } as const;

/** Answers in the person's own words, marked by the AI against their notes. */
export function OpenRound({ pack, onProof, onNext, onChange, onDone }: Part) {
  const ai = useAi();
  const { requireAccount } = useAccount();
  const { busy, run } = useStopper();
  const [round] = useState(() => [...pack.opens].sort((a, b) => Number(a.last === "right") - Number(b.last === "right")).map((o) => o.id));
  const [at, setAt] = useState(0);
  const [said, setSaid] = useState("");
  const [mark, setMark] = useState<Marked | "shown" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const q = pack.opens.find((o) => o.id === round[at]);
  useEffect(() => box.current?.focus(), [at]);
  if (!q) return <End title="That's all of them" note={`${pack.opens.filter((o) => o.last === "right").length} of ${pack.opens.length} complete.`} onDone={onDone} />;
  const note = (last: "right" | "partly" | "wrong") => onChange((p) => ({ ...p, opens: p.opens.map((o) => (o.id === q.id ? { ...o, last } : o)) }));
  const go = () =>
    run(async (signal) => {
      if (!requireAccount("ask")) return;
      const s = await ai.start();
      if (!s) return;
      setProblem(null);
      try {
        const got = await markAnswer(s, q, said, signal);
        setMark(got);
        note(got.verdict);
      } catch (e) {
        if (!signal.aborted) setProblem(e instanceof Error ? e.message : String(e));
      }
    });
  const v = mark && mark !== "shown" ? VERDICT[mark.verdict] : null;
  return (
    <div className="mx-auto flex max-w-[640px] flex-col gap-4">
      <Head at={at} of={round.length} onDone={onDone} />
      <h3 className="whitespace-pre-wrap py-2 text-xl font-semibold leading-snug tracking-[-0.015em] text-ink">{q.q}</h3>
      <div className="relative">
        <textarea ref={box} aria-label="Your answer" rows={5} value={said} readOnly={busy || mark !== null} maxLength={4000} onChange={(e) => setSaid(e.target.value)} placeholder="Explain it as you would to a friend" className={cx(inputClass, "h-auto resize-y py-3 pr-11 text-base leading-relaxed")} />
        <span className="absolute right-2 top-2">
          <MicButton onText={(t) => dictateInto(box, said, setSaid, t)} label="Say it instead" />
        </span>
      </div>
      {problem ? (
        <p role="alert" className="text-sm text-warn">
          {problem}
        </p>
      ) : null}
      {mark ? (
        <section role="status" className="space-y-3 rounded-xl border border-line-subtle bg-surface p-4">
          {v && mark !== "shown" ? (
            <div>
              <p className={cx("flex items-center gap-1.5 text-md font-semibold", v.look)}>
                <v.icon size={16} aria-hidden /> {v.label}
              </p>
              {mark.good ? <p className="mt-1 text-sm text-ink">{mark.good}</p> : null}
              {mark.missing ? <p className="mt-1 text-sm text-ink">{mark.missing}</p> : null}
            </div>
          ) : null}
          <div className={v ? "border-t border-line-subtle pt-3" : ""}>
            <p className="text-xs font-medium text-ink-2">A full answer</p>
            <p className="mt-1 text-base leading-relaxed text-ink">
              {q.answer} <Source proof={q.proof} onShow={onProof} />
            </p>
          </div>
        </section>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        {mark ? (
          <>
            {v && mark !== "shown" && mark.verdict !== "right" ? <Button onClick={() => setMark(null)}>Try again</Button> : null}
            <Button
              variant="primary"
              onClick={() => {
                onNext();
              setAt(at + 1);
                setSaid("");
                setMark(null);
              }}
            >
              {at + 1 < round.length ? "Next" : "Finish"}
            </Button>
          </>
        ) : (
          <>
            <Button variant="primary" disabled={busy || said.trim().length < 3} icon={busy ? <Loader2 size={14} aria-hidden className="animate-spin motion-reduce:animate-none" /> : undefined} onClick={() => void go()}>
              {busy ? "Marking…" : "Mark my answer"}
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => setMark("shown")}>
              Show the answer
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
