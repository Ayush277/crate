"use client";

import type { FileRecord } from "@crate/file-core";
import { Button, cx, IconButton, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, Segmented, Tooltip, useToast } from "@crate/ui";
import { ArrowLeft, BookOpenCheck, Brain, FileType2, GraduationCap, Layers, Loader2, MessageSquareText, MoreHorizontal, Quote, RotateCcw, Square, Trash2, TriangleAlert } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useAccount } from "@/components/account/account-context";
import { useAi } from "@/components/ai/use-ai";
import { useReadings } from "@/components/ai/use-chat";
import { AiNote, DropFiles, FileChip, Progress, useProof, useStartFiles, useStopper } from "@/components/jobs/parts";
import { useLibrary } from "@/components/library/library-context";
import { useDataFile } from "@/components/library/use-data-file";
import { useShell } from "@/components/shell/shell-context";
import { seesPictures } from "@/lib/ai/ai";
import { readableByAi } from "@/lib/ai/readable";
import type { Proof } from "@/lib/canvas/model";
import { describeError } from "@/lib/library/import";
import { fileHref, hrefParam } from "@/lib/places";
import { spotLabel } from "@/lib/spot";
import { makePack, MAX_PARTS, packMarkdown, packsSchema, standing, weakSpots, type Pack, type Size } from "@/lib/study/pack";
import { localDay } from "@/lib/tools/money";
import { CardRound, ChoiceRound, OpenRound } from "./rounds";

const canUse = (f: FileRecord) => f.formatId !== "canvas" && readableByAi(f);
const HREF = "/app/tools/?t=study";

/** Where something in the notes is, or a plain word that it isn't there. */
export function Source({ proof, onShow }: { proof?: Proof | undefined; onShow: (p: Proof) => void }) {
  if (!proof)
    return (
      <Tooltip content="These words weren't found in your notes. Check it before you learn it.">
        <span tabIndex={0} className="cursor-help rounded-xs bg-warn/12 px-1.5 py-0.5 text-2xs font-medium text-warn outline-none focus-visible:shadow-focus">
          No source
        </span>
      </Tooltip>
    );
  return (
    <Tooltip content={<span className="line-clamp-6 max-w-[320px]">“{proof.quote}”</span>}>
      <button type="button" onClick={() => onShow(proof)} className="inline-flex items-center gap-1 whitespace-nowrap rounded-xs bg-accent/10 px-1.5 py-0.5 text-2xs font-medium text-accent outline-none hover:bg-accent/20 focus-visible:shadow-focus">
        <Quote size={10} aria-hidden />
        {spotLabel({ ...(proof.page ? { page: proof.page } : {}) }) || "In your notes"}
      </button>
    </Tooltip>
  );
}

export default function StudyJob() {
  const start = useStartFiles();
  const { href, navigate } = useShell();
  const { value, problem: broken, change } = useDataFile("study", "Study packs.json", packsSchema);
  const open = value?.packs.find((p) => p.id === hrefParam(href, "p"));
  if (broken) return <p className="text-sm text-warn">{broken}</p>;
  if (!value)
    return (
      <p role="status" className="text-sm text-ink-3">
        Opening…
      </p>
    );
  const set = (id: string, fn: (p: Pack) => Pack) => change((v) => ({ ...v, packs: v.packs.map((p) => (p.id === id ? fn(p) : p)) }));
  if (open) return <PackPage key={open.id} pack={open} onChange={(fn) => set(open.id, fn)} onRemove={() => change((v) => ({ ...v, packs: v.packs.filter((p) => p.id !== open.id) })).then(() => navigate(HREF))} onBack={() => navigate(HREF)} />;
  return (
    <div className="space-y-8">
      <NewPack
        start={start}
        onMade={async (p) => {
          await change((v) => ({ ...v, packs: [p, ...v.packs] }));
          navigate(`${HREF}&p=${p.id}`);
        }}
      />
      {value.packs.length ? (
        <section aria-label="Your study packs">
          <h3 className="mb-3 text-md font-semibold tracking-[-0.01em] text-ink">Your study packs</h3>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {value.packs.map((p) => {
              const s = standing(p, localDay());
              return (
                <li key={p.id}>
                  <button type="button" onClick={() => navigate(`${HREF}&p=${p.id}`)} className="crate-tile flex h-full w-full items-center gap-3 rounded-lg bg-surface p-4 text-left shadow-0 outline-none hover:shadow-2 focus-visible:shadow-focus">
                    <Ring known={s.known} all={s.all} size={44} />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-ink">{p.name}</span>
                      <span className="mt-0.5 block text-xs text-ink-2">{s.due ? `${s.due} ${s.due === 1 ? "card" : "cards"} for today` : "Nothing due today"}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

/** How much of a pack is known. */
function Ring({ known, all, size }: { known: number; all: number; size: number }) {
  const part = all ? known / all : 0;
  const r = size / 2 - 3;
  const round = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${known} of ${all} known`} className="shrink-0">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--sunken, rgba(128,128,150,0.2))" strokeWidth={5} />
      {part ? <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--accent)" strokeWidth={5} strokeLinecap="round" strokeDasharray={`${round * part} ${round}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} className="transition-[stroke-dasharray] duration-500 motion-reduce:transition-none" /> : null}
      <text x="50%" y="50%" dy="0.35em" textAnchor="middle" fontSize={size * 0.26} fontWeight={600} fill="currentColor" className="tabular-nums text-ink">
        {Math.round(part * 100)}%
      </text>
    </svg>
  );
}

function NewPack({ start, onMade }: { start: FileRecord[]; onMade: (p: Pack) => Promise<void> }) {
  const { snapshot } = useLibrary();
  const { navigate } = useShell();
  const { requireAccount } = useAccount();
  const ai = useAi();
  const read = useReadings();
  const { busy, run, stop } = useStopper();
  const [picked, setPicked] = useState<string[] | null>(null);
  const [size, setSize] = useState<Size>("full");
  const [step, setStep] = useState<[number, number]>([0, 0]);
  const [problem, setProblem] = useState<string | null>(null);
  const files = (picked ?? start.filter(canUse).map((f) => f.id)).flatMap((id) => snapshot.files.find((f) => f.id === id) ?? []);
  const go = () =>
    run(async (signal) => {
      if (!files.length || !requireAccount("ask")) return;
      const settings = await ai.start();
      if (!settings) return;
      setProblem(null);
      setStep([0, 0]);
      try {
        const readings = await Promise.all(files.map((f) => read(f.id)));
        const got = await makePack(settings, seesPictures(settings) ? readings : readings.map((r) => ({ ...r, picture: undefined })), size, localDay(), signal, (d, n) => setStep([d, n]));
        await onMade({ ...got, id: crypto.randomUUID(), name: files[0]!.name.replace(/\.[^.]+$/, "") + (files.length > 1 ? ` and ${files.length - 1} more` : ""), at: Date.now() });
      } catch (e) {
        if (!signal.aborted) setProblem(e instanceof Error ? e.message : String(e));
      }
    });
  if (!files.length) return <DropFiles many title="What are you studying?" note="Your notes, a chapter, slides or a photo of the board. You get what matters, cards that come back before you forget them, and questions. Every answer opens the page it's from." accept={canUse} icon={<Brain size={22} aria-hidden />} onFiles={(f) => setPicked(f.map((x) => x.id))} />;
  return (
    <section className="space-y-4 rounded-xl border border-line-subtle bg-surface p-5" aria-label="New study pack">
      <div className="flex flex-wrap items-center gap-2">
        {files.map((f) => (
          <FileChip
            key={f.id}
            file={f}
            onRemove={
              busy
                ? undefined
                : () => {
                    const left = files.filter((x) => x.id !== f.id).map((x) => x.id);
                    setPicked(left);
                    if (!left.length && start.length) navigate(HREF);
                  }
            }
          />
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Segmented<Size>
          label="How much"
          value={size}
          onValueChange={setSize}
          options={[
            { value: "short", label: "Quick" },
            { value: "full", label: "Full" },
          ]}
        />
        {busy ? (
          <Button icon={<Square size={11} fill="currentColor" aria-hidden />} onClick={stop}>
            Stop
          </Button>
        ) : (
          <Button variant="primary" icon={<Brain size={14} aria-hidden />} onClick={() => void go()}>
            Make the study pack
          </Button>
        )}
      </div>
      {busy ? (
        <div role="status" className="max-w-[420px] space-y-2">
          <p className="flex items-center gap-2 text-sm text-ink-2">
            <Loader2 size={14} aria-hidden className="animate-spin text-accent motion-reduce:animate-none" /> {step[1] > 1 ? `Reading part ${Math.min(step[0] + 1, step[1])} of ${step[1]}…` : "Reading your notes and writing questions…"}
          </p>
          {step[1] > 1 ? <Progress done={step[0]} of={step[1]} label="Making the study pack" /> : null}
        </div>
      ) : null}
      {problem ? (
        <p role="alert" className="flex items-start gap-2 text-sm text-ink">
          <TriangleAlert size={15} aria-hidden className="mt-0.5 shrink-0 text-warn" /> {problem}
        </p>
      ) : null}
      <AiNote without="A study pack needs an AI. Flashcards & quiz, also under Study, makes cards from your notes without one." />
    </section>
  );
}

type Round = "cards" | "all" | "choices" | "opens" | null;

function PackPage({ pack, onChange, onRemove, onBack }: { pack: Pack; onChange: (fn: (p: Pack) => Pack) => Promise<unknown>; onRemove: () => Promise<unknown>; onBack: () => void }) {
  const { snapshot, createFile } = useLibrary();
  const { navigate } = useShell();
  const toast = useToast();
  const { show, close, pane } = useProof();
  const [round, setOpenRound] = useState<Round>(null);
  // A page left open from before could give an answer away.
  const setRound = (r: Round) => (close(), setOpenRound(r));
  const [saving, setSaving] = useState(false);
  const today = localDay();
  const s = standing(pack, today);
  const weak = weakSpots(pack);
  const keep = (fn: (p: Pack) => Pack) => void onChange(fn).catch((e: unknown) => toast.show({ message: `Your progress wasn't saved. ${describeError(e)}`, tone: "danger" }));

  const save = async () => {
    setSaving(true);
    try {
      const { convert } = await import("@/lib/convert/convert");
      const out = await convert({ name: `${pack.name}.md`, formatId: "md" }, new Blob([packMarkdown(pack)], { type: "text/markdown" }), "docx");
      const beside = snapshot.files.find((f) => f.id === pack.files[0]?.id);
      navigate(fileHref((await createFile(`${pack.name} – study pack.docx`, beside?.folderId ?? null, out.outputs[0]!.blob)).id));
    } catch (e) {
      toast.show({ message: `It couldn't be saved. ${describeError(e)}`, tone: "danger" });
    }
    setSaving(false);
  };

  if (round) {
    const done = () => setRound(null);
    return (
      <div className="flex gap-4">
        <div className="min-w-0 flex-1">
          {round === "cards" || round === "all" ? <CardRound pack={pack} all={round === "all"} onProof={show} onNext={close} onChange={keep} onDone={done} /> : round === "choices" ? <ChoiceRound pack={pack} onProof={show} onNext={close} onChange={keep} onDone={done} /> : <OpenRound pack={pack} onProof={show} onNext={close} onChange={keep} onDone={done} />}
        </div>
        {pane}
      </div>
    );
  }
  const right = pack.choices.filter((c) => c.last).length;
  const told = pack.opens.filter((o) => o.last === "right").length;
  return (
    <div className="flex gap-4">
      <div className="min-w-0 flex-1 space-y-6">
        <div className="flex flex-wrap items-center gap-4">
          <IconButton label="All study packs" size="sm" onClick={onBack}>
            <ArrowLeft size={15} aria-hidden />
          </IconButton>
          <Ring known={s.known} all={s.all} size={64} />
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-lg font-semibold tracking-[-0.015em] text-ink">{pack.name}</h3>
            <p className="text-sm text-ink-2">
              You know {s.known} of {s.all}. {s.due ? `${s.due} ${s.due === 1 ? "card is" : "cards are"} for today.` : "No cards are left for today."}
            </p>
          </div>
          <Menu>
            <MenuTrigger asChild>
              <Button size="sm" variant="ghost" disabled={saving} icon={<MoreHorizontal size={14} aria-hidden />}>
                More
              </Button>
            </MenuTrigger>
            <MenuContent align="end" label="More">
              <MenuItem icon={<FileType2 size={14} aria-hidden />} onSelect={() => void save()}>
                Save as a Word document
              </MenuItem>
              <MenuItem icon={<RotateCcw size={14} aria-hidden />} onSelect={() => keep((p) => ({ ...p, cards: p.cards.map((c) => ({ ...c, level: 0, due: today })), choices: p.choices.map(({ last: _, ...c }) => c), opens: p.opens.map(({ last: _, ...o }) => o) }))}>
                Start over
              </MenuItem>
              <MenuSeparator />
              <MenuItem icon={<Trash2 size={14} aria-hidden />} danger onSelect={() => void onRemove()}>
                Delete this pack
              </MenuItem>
            </MenuContent>
          </Menu>
        </div>

        <ul className="grid gap-3 sm:grid-cols-3">
          <Way icon={<Layers size={18} aria-hidden />} label="Cards" note={s.due ? `${s.due} for today` : `All ${pack.cards.length} again`} main={s.due > 0} off={!pack.cards.length} onClick={() => setRound(s.due ? "cards" : "all")} />
          <Way icon={<GraduationCap size={18} aria-hidden />} label="Quiz" note={pack.choices.some((c) => c.last !== undefined) ? `${right} of ${pack.choices.length} right last time` : `${pack.choices.length} questions`} main={!s.due && right < pack.choices.length} off={!pack.choices.length} onClick={() => setRound("choices")} />
          <Way icon={<MessageSquareText size={18} aria-hidden />} label="In your own words" note={pack.opens.some((o) => o.last) ? `${told} of ${pack.opens.length} complete` : "Type or say it, and it's marked"} off={!pack.opens.length} onClick={() => setRound("opens")} />
        </ul>

        {weak.length ? (
          <section aria-label="Read these again" className="rounded-xl bg-surface p-4 shadow-1">
            <h4 className="text-sm font-semibold text-ink">Read these again</h4>
            <ul className="mt-2 space-y-2">
              {weak.slice(0, 5).map((w) => (
                <li key={`${w.proof.id}${w.proof.page}${w.what[0]}`} className="flex items-start gap-2 text-sm text-ink-2">
                  <Source proof={w.proof} onShow={show} />
                  <span className="min-w-0">{w.what.slice(0, 2).join(" · ")}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {pack.points.length ? (
          <section aria-label="What matters">
            <h4 className="mb-2 flex items-center gap-2 text-md font-semibold tracking-[-0.01em] text-ink">
              <BookOpenCheck size={16} aria-hidden className="text-accent" /> What matters
            </h4>
            <ol className="divide-y divide-line-subtle rounded-xl border border-line-subtle bg-surface">
              {pack.points.map((p, i) => (
                <li key={p.id} className="flex items-start gap-3 px-4 py-3">
                  <span className="mt-0.5 w-5 shrink-0 text-right text-xs tabular-nums text-ink-3">{i + 1}</span>
                  <p className="min-w-0 flex-1 text-base leading-relaxed text-ink">{p.text}</p>
                  <span className="mt-0.5">
                    <Source proof={p.proof} onShow={show} />
                  </span>
                </li>
              ))}
            </ol>
          </section>
        ) : null}
        <p className="text-xs text-ink-3">
          Made from {pack.files.map((f) => f.name).join(", ")}.{pack.cut ? ` That's a lot to read at once, so it covers the first ${MAX_PARTS} parts. Make another pack for the rest.` : ""} AI can be wrong; press a source to check.
        </p>
      </div>
      {pane}
    </div>
  );
}

function Way({ icon, label, note, main = false, off, onClick }: { icon: ReactNode; label: string; note: string; main?: boolean; off: boolean; onClick: () => void }) {
  return (
    <li>
      <button type="button" disabled={off} onClick={onClick} className={cx("flex h-full w-full flex-col items-start gap-3 rounded-xl p-4 text-left outline-none transition-shadow focus-visible:shadow-focus disabled:opacity-50", main ? "bg-accent text-accent-ink shadow-1 enabled:hover:shadow-2" : "border border-line-subtle bg-surface text-ink enabled:hover:shadow-2")}>
        <span className={cx("grid size-9 place-items-center rounded-lg", main ? "bg-white/18" : "bg-accent/10 text-accent")}>{icon}</span>
        <span>
          <span className="block text-md font-semibold tracking-[-0.01em]">{label}</span>
          <span className={cx("block text-xs", main ? "opacity-85" : "text-ink-2")}>{note}</span>
        </span>
      </button>
    </li>
  );
}
