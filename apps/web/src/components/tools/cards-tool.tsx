"use client";

import { splitName, type FileRecord } from "@crate/file-core";
import { Button, cx, IconButton, inputClass, useToast } from "@crate/ui";
import { ArrowLeft, Check, FileText, Loader2, Pencil, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useLibrary } from "@/components/library/library-context";
import { PickFiles } from "@/components/library/pick-files";
import { describeError } from "@/lib/library/import";
import { fileActive, folderMap } from "@/lib/library/ops";
import { extractable, extractText } from "@/lib/search/extract";
import { answered, canQuiz, cardsFrom, DECK_END, isDue, quizOf, readCards, shuffled, writeCards, type Card } from "@/lib/tools/cards";
import { localDay } from "@/lib/tools/money";
import { Field, panel } from "./common";

type Pair = { front: string; back: string };
type View = { at: "list" } | { at: "make"; name: string; pairs: Pair[]; from?: string } | { at: "deck"; id: string } | { at: "edit"; file: FileRecord; cards: Card[] };

/** Decks are CSV files ending in ".cards.csv", anywhere in the library. */
export default function CardsTool() {
  const lib = useLibrary();
  const toast = useToast();
  const [view, setView] = useState<View>({ at: "list" });
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const decks = useMemo(() => {
    const fm = folderMap(lib.snapshot.folders);
    return lib.snapshot.files.filter((f) => fileActive(fm, f) && f.name.toLowerCase().endsWith(DECK_END)).sort((a, b) => b.modifiedAt - a.modifiedAt);
  }, [lib.snapshot]);

  const fromFile = async (file: FileRecord) => {
    setBusy(true);
    try {
      const blob = await lib.getBytes(file);
      if (!blob) throw new Error("The file's contents are missing.");
      const { pages } = await extractText(file, blob, { ocr: true });
      const pairs = cardsFrom(pages.join("\n\n"));
      if (!pairs.length) toast.show({ message: "No questions or “Term: meaning” lines were found in it. You can still type cards yourself.", duration: 8000 });
      setView({ at: "make", name: splitName(file.name).base, pairs, from: file.name });
    } catch (e) {
      toast.show({ message: `It couldn't be read. ${describeError(e)}`, tone: "danger" });
    }
    setBusy(false);
  };

  if (view.at === "make" || view.at === "edit") {
    return (
      <Editor
        view={view}
        onBack={() => setView(view.at === "edit" ? { at: "deck", id: view.file.id } : { at: "list" })}
        onSave={async (name, pairs) => {
          try {
            if (view.at === "edit") {
              // What's already learned stays with a card as long as its question is the same.
              const old = new Map(view.cards.map((c) => [c.front, c]));
              const cards = pairs.map((p) => ({ level: 0, due: localDay(), ...old.get(p.front), ...p }));
              await lib.saveContent(view.file, new Blob([writeCards(cards)], { type: "text/csv" }), view.file.modifiedAt);
              setView({ at: "deck", id: view.file.id });
            } else {
              const made = await lib.createFile(`${name.trim() || "Flashcards"}${DECK_END}`, null, new Blob([writeCards(pairs.map((p) => ({ ...p, level: 0, due: localDay() })))], { type: "text/csv" }));
              setView({ at: "deck", id: made.id });
            }
          } catch (e) {
            toast.show({ message: `The cards couldn't be saved. ${describeError(e)}`, tone: "danger" });
          }
        }}
      />
    );
  }
  if (view.at === "deck") {
    const file = decks.find((d) => d.id === view.id);
    if (file) return <Deck key={file.id} file={file} onBack={() => setView({ at: "list" })} onEdit={(f, cards) => setView({ at: "edit", file: f, cards })} />;
  }
  return (
    <div className="flex max-w-[760px] flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" disabled={busy} icon={busy ? <Loader2 size={14} aria-hidden className="animate-spin motion-reduce:animate-none" /> : <FileText size={14} aria-hidden />} onClick={() => setPicking(true)}>
          {busy ? "Reading…" : "Make cards from a file"}
        </Button>
        <Button icon={<Plus size={14} aria-hidden />} onClick={() => setView({ at: "make", name: "", pairs: [] })}>
          Type cards
        </Button>
      </div>
      {decks.length ? (
        <ul aria-label="Your decks" className="grid gap-3 sm:grid-cols-2">
          {decks.map((d) => (
            <li key={d.id}>
              <button type="button" onClick={() => setView({ at: "deck", id: d.id })} className="w-full rounded-lg border border-line-subtle bg-surface p-4 text-left outline-none transition-shadow hover:shadow-2 focus-visible:shadow-focus">
                <span className="block truncate text-sm font-semibold">{d.name.slice(0, -DECK_END.length)}</span>
                <span className="text-xs text-ink-3">Used {new Date(d.modifiedAt).toLocaleDateString(undefined, { dateStyle: "medium" })}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="max-w-[62ch] text-sm text-ink-3">Crate looks for “Term: meaning” lines, Q: and A: lines, and headings with text under them. It doesn&apos;t make up questions: the cards are your own words, and you can change them before saving.</p>
      {picking ? <PickFiles title="Choose your notes" accept={readable} action="Make cards" onPick={([f]) => f && void fromFile(f)} onClose={() => setPicking(false)} /> : null}
    </div>
  );
}
const readable = (f: FileRecord) => extractable(f) !== null && !f.name.toLowerCase().endsWith(DECK_END);

function Editor({ view, onSave, onBack }: { view: Extract<View, { at: "make" | "edit" }>; onSave: (name: string, pairs: Pair[]) => Promise<void>; onBack: () => void }) {
  const [name, setName] = useState(view.at === "make" ? view.name : "");
  const [pairs, setPairs] = useState<(Pair & { key: number })[]>(() => {
    const start: Pair[] = view.at === "make" ? view.pairs : view.cards;
    return (start.length ? start : [{ front: "", back: "" }]).map((p, key) => ({ front: p.front, back: p.back, key }));
  });
  const [paste, setPaste] = useState("");
  const [busy, setBusy] = useState(false);
  const good = pairs.filter((p) => p.front.trim() && p.back.trim());
  const more = (list: Pair[]) => setPairs((l) => [...l.filter((p) => p.front || p.back), ...list.map((p, i) => ({ ...p, key: Math.max(-1, ...l.map((x) => x.key)) + 1 + i }))]);
  const set = (key: number, change: Partial<Pair>) => setPairs(pairs.map((p) => (p.key === key ? { ...p, ...change } : p)));
  return (
    <div className="flex max-w-[860px] flex-col gap-4">
      <Button size="sm" variant="ghost" className="self-start" icon={<ArrowLeft size={14} aria-hidden />} onClick={onBack}>
        Back
      </Button>
      {view.at === "make" ? (
        <>
          <Field label="Deck name" className="max-w-[360px]" placeholder="Biology, chapter 3" value={name} onChange={(e) => setName(e.target.value)} />
          <details className={panel} open={!view.from && !view.pairs.length}>
            <summary className="cursor-pointer text-sm font-medium">Paste notes to find cards in them</summary>
            <textarea aria-label="Notes" rows={5} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={"Osmosis: movement of water through a membrane\nQ: What is the powerhouse of the cell?\nA: The mitochondrion"} className={cx(inputClass, "mt-2 h-auto py-2")} />
            <Button
              size="sm"
              className="mt-2"
              disabled={!paste.trim()}
              onClick={() => {
                const found = cardsFrom(paste);
                if (!found.length) return;
                more(found);
                setPaste("");
              }}
            >
              Find cards
            </Button>
            {paste.trim() && !cardsFrom(paste).length ? <p className="mt-2 text-xs text-ink-3">No “Term: meaning” or Q: and A: lines in this yet.</p> : null}
          </details>
        </>
      ) : null}
      <ol aria-label="Cards" className="flex flex-col gap-2">
        {pairs.map((p, i) => (
          <li key={p.key} className="flex items-start gap-2">
            <span className="w-6 pt-2 text-right text-xs text-ink-3">{i + 1}</span>
            <textarea aria-label={`Front of card ${i + 1}`} placeholder="Question or term" rows={2} value={p.front} onChange={(e) => set(p.key, { front: e.target.value })} className={cx(inputClass, "h-auto py-1.5")} />
            <textarea aria-label={`Back of card ${i + 1}`} placeholder="Answer" rows={2} value={p.back} onChange={(e) => set(p.key, { back: e.target.value })} className={cx(inputClass, "h-auto py-1.5")} />
            <IconButton label={`Remove card ${i + 1}`} size="sm" onClick={() => setPairs(pairs.filter((x) => x.key !== p.key))}>
              <Trash2 size={14} aria-hidden />
            </IconButton>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2">
        <Button icon={<Plus size={14} aria-hidden />} onClick={() => setPairs([...pairs, { front: "", back: "", key: Math.max(-1, ...pairs.map((x) => x.key)) + 1 }])}>
          Add a card
        </Button>
        <Button
          variant="primary"
          disabled={!good.length || busy}
          onClick={() => {
            setBusy(true);
            void onSave(name, good.map((p) => ({ front: p.front.trim(), back: p.back.trim() }))).finally(() => setBusy(false));
          }}
        >
          Save {good.length} {good.length === 1 ? "card" : "cards"}
        </Button>
      </div>
    </div>
  );
}

function Deck({ file, onBack, onEdit }: { file: FileRecord; onBack: () => void; onEdit: (f: FileRecord, cards: Card[]) => void }) {
  const lib = useLibrary();
  const toast = useToast();
  const [cards, setCards] = useState<Card[] | null>(null);
  const [mode, setMode] = useState<{ on: "cards"; queue: number[]; all: boolean } | { on: "quiz"; questions: ReturnType<typeof quizOf> } | null>(null);
  useEffect(() => {
    let gone = false;
    void lib.getBytes(file).then(async (b) => {
      const text = b ? await b.text() : "";
      if (!gone) setCards(readCards(text));
    });
    return () => {
      gone = true;
    };
    // Read once: from then on this page holds the newest version and writes it back.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file.id]);
  const finish = async (next: Card[] | null) => {
    setMode(null);
    if (!next) return;
    setCards(next);
    try {
      await lib.saveContent(file, new Blob([writeCards(next)], { type: "text/csv" }), file.modifiedAt);
    } catch (e) {
      toast.show({ message: `Your progress wasn't saved. ${describeError(e)}`, tone: "danger" });
    }
  };
  if (!cards) return <p className="text-sm text-ink-3">Opening…</p>;
  if (mode?.on === "cards") return <Review cards={cards} queue={mode.queue} onDone={(c) => void finish(c)} />;
  if (mode?.on === "quiz") return <Quiz cards={cards} questions={mode.questions} onDone={() => void finish(null)} onAgain={() => setMode({ on: "quiz", questions: quizOf(cards) })} />;
  const due = cards.flatMap((c, i) => (isDue(c) ? [i] : []));
  const known = cards.filter((c) => c.level >= 3).length;
  return (
    <div className="flex max-w-[640px] flex-col gap-4">
      <Button size="sm" variant="ghost" className="self-start" icon={<ArrowLeft size={14} aria-hidden />} onClick={onBack}>
        All decks
      </Button>
      <section className={cx(panel, "flex flex-col gap-4")}>
        <div>
          <h3 className="text-md font-semibold">{file.name.slice(0, -DECK_END.length)}</h3>
          <p className="text-sm text-ink-2">
            {cards.length} {cards.length === 1 ? "card" : "cards"}, {due.length} to go through today, {known} known well
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" disabled={!cards.length} onClick={() => setMode({ on: "cards", all: !due.length, queue: shuffled(due.length ? due : cards.map((_, i) => i)) })}>
            {due.length ? `Review ${due.length}` : "Go through all again"}
          </Button>
          <Button disabled={!canQuiz(cards)} onClick={() => setMode({ on: "quiz", questions: quizOf(cards) })}>
            Quiz
          </Button>
          <Button variant="ghost" icon={<Pencil size={14} aria-hidden />} onClick={() => onEdit(file, cards)}>
            Change cards
          </Button>
        </div>
        {canQuiz(cards) ? null : <p className="text-xs text-ink-3">A quiz needs at least four cards with different answers.</p>}
        <p className="text-xs text-ink-3">Cards you know come back after 1, 3, 7, 16 and then 35 days. Ones you miss come back the same day.</p>
      </section>
    </div>
  );
}

function Review({ cards, queue: first, onDone }: { cards: Card[]; queue: number[]; onDone: (c: Card[] | null) => void }) {
  const [now, setNow] = useState(cards);
  const [queue, setQueue] = useState(first);
  const [open, setOpen] = useState(false);
  const [missed, setMissed] = useState<ReadonlySet<number>>(new Set());
  const [count, setCount] = useState(0);
  const i = queue[0];
  const answer = (knew: boolean) => {
    if (i === undefined) return;
    // A card missed in this round stays at the start, even once it's remembered a minute later.
    if (!missed.has(i)) setNow(now.map((c, j) => (j === i ? answered(c, knew) : c)));
    if (!knew) setMissed(new Set([...missed, i]));
    setQueue(knew ? queue.slice(1) : [...queue.slice(1), i]);
    setCount(count + 1);
    setOpen(false);
  };
  if (i === undefined) {
    const right = first.length - missed.size;
    return (
      <section className={cx(panel, "flex max-w-[560px] flex-col items-center gap-3 py-10 text-center")} role="status">
        <h3 className="text-lg font-semibold">Done for now</h3>
        <p className="text-sm text-ink-2">
          You knew {right} of {first.length} at first sight.
        </p>
        <Button variant="primary" autoFocus onClick={() => onDone(now)}>
          Finish
        </Button>
      </section>
    );
  }
  const card = now[i]!;
  return (
    <div
      className="flex max-w-[640px] flex-col gap-4"
      onKeyDown={(e) => {
        if (!open || e.metaKey || e.ctrlKey) return;
        if (e.key === "1") answer(false);
        if (e.key === "2") answer(true);
      }}
    >
      <div className="flex items-center justify-between text-xs text-ink-2">
        <Button size="sm" variant="ghost" icon={<ArrowLeft size={14} aria-hidden />} onClick={() => onDone(count ? now : null)}>
          Stop
        </Button>
        <span>{queue.length} left</span>
      </div>
      <button key={`${i}-${count}`} type="button" autoFocus onClick={() => setOpen(!open)} className="crate-enter grid min-h-[260px] place-items-center rounded-lg border border-line-subtle bg-surface p-6 text-center shadow-1 outline-none focus-visible:shadow-focus">
        <span className="flex flex-col gap-4" aria-live="polite">
          <span className={cx("whitespace-pre-wrap", open ? "text-sm text-ink-2" : "text-lg font-semibold")}>{card.front}</span>
          {open ? <span className="whitespace-pre-wrap border-t border-line-subtle pt-4 text-lg font-semibold">{card.back}</span> : <span className="text-xs text-ink-3">Tap or press Space to see the answer</span>}
        </span>
      </button>
      {open ? (
        <div className="grid grid-cols-2 gap-2">
          <Button icon={<X size={14} aria-hidden />} onClick={() => answer(false)}>
            Didn&apos;t know (1)
          </Button>
          <Button variant="primary" icon={<Check size={14} aria-hidden />} onClick={() => answer(true)}>
            Knew it (2)
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function Quiz({ cards, questions, onDone, onAgain }: { cards: Card[]; questions: ReturnType<typeof quizOf>; onDone: () => void; onAgain: () => void }) {
  const [at, setAt] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [wrong, setWrong] = useState<number[]>([]);
  const q = questions[at];
  if (!q) {
    return (
      <section className={cx(panel, "flex max-w-[640px] flex-col gap-3")} role="status">
        <h3 className="text-lg font-semibold">
          {questions.length - wrong.length} of {questions.length} right
        </h3>
        {wrong.length ? (
          <ul className="flex flex-col gap-2 text-sm">
            {wrong.map((i) => (
              <li key={i} className="rounded-sm bg-sunken p-3">
                <span className="block text-ink-2">{cards[i]!.front}</span>
                <strong>{cards[i]!.back}</strong>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="flex gap-2">
          <Button
            variant="primary"
            icon={<RotateCcw size={14} aria-hidden />}
            onClick={() => {
              setAt(0);
              setPicked(null);
              setWrong([]);
              onAgain();
            }}
          >
            Again
          </Button>
          <Button onClick={onDone}>Done</Button>
        </div>
      </section>
    );
  }
  const right = cards[q.card]!.back;
  return (
    <div className="flex max-w-[640px] flex-col gap-4">
      <div className="flex items-center justify-between text-xs text-ink-2">
        <Button size="sm" variant="ghost" icon={<ArrowLeft size={14} aria-hidden />} onClick={onDone}>
          Stop
        </Button>
        <span>
          Question {at + 1} of {questions.length}
        </span>
      </div>
      <h3 className="whitespace-pre-wrap text-lg font-semibold">{cards[q.card]!.front}</h3>
      <ul className="flex flex-col gap-2">
        {q.options.map((o) => {
          const good = picked !== null && o === right;
          const bad = picked === o && o !== right;
          return (
            <li key={o}>
              <button
                type="button"
                disabled={picked !== null}
                onClick={() => {
                  setPicked(o);
                  if (o !== right) setWrong([...wrong, q.card]);
                }}
                className={cx("flex w-full items-center gap-2 rounded-md border px-4 py-3 text-left text-sm outline-none focus-visible:shadow-focus", good ? "border-ok bg-ok/10" : bad ? "border-danger bg-danger/10" : "border-line-subtle bg-surface enabled:hover:bg-hover")}
              >
                <span className="min-w-0 flex-1 whitespace-pre-wrap">{o}</span>
                {good ? <Check size={16} aria-label="Right answer" className="text-ok" /> : bad ? <X size={16} aria-label="Wrong" className="text-danger" /> : null}
              </button>
            </li>
          );
        })}
      </ul>
      {picked !== null ? (
        <Button
          variant="primary"
          autoFocus
          className="self-start"
          onClick={() => {
            setAt(at + 1);
            setPicked(null);
          }}
        >
          {at + 1 < questions.length ? "Next" : "See the result"}
        </Button>
      ) : null}
    </div>
  );
}
