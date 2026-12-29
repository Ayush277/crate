"use client";

import { Button, cx, Dialog, IconButton, inputClass, useToast } from "@crate/ui";
import { Camera, FileSpreadsheet, Loader2, MessageSquareText, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useLibrary } from "@/components/library/library-context";
import { dropMic, MicButton } from "@/components/voice/mic-button";
import { describeError } from "@/lib/library/import";
import { readBill } from "@/lib/money/bill";
import { looksLikeMessage, readMessages } from "@/lib/money/message";
import { billText, NeedsPassword, statementLines } from "@/lib/money/read-file";
import { readSpending, type Said } from "@/lib/money/say";
import { readStatement } from "@/lib/money/statement";
import { localDay, plain, toPaise } from "@/lib/tools/money";
import { PlacePicker } from "./place-picker";
import { ReviewDialog } from "./review-dialog";
import { entryOf, type Money } from "./use-money";

/** The entries about to be saved, each part of them easy to put right first. */
export function SaidRows({ list, onChange, show }: { list: Said[]; onChange: (list: Said[]) => void; show: (n: number) => string }) {
  const change = (i: number, patch: Partial<Said>) => onChange(list.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  return (
    <ul className="flex flex-col gap-2">
      {list.map((s, i) => (
        <li key={i} className="flex flex-wrap items-center gap-2 rounded-lg bg-sunken p-2">
          <span className={cx("min-w-[84px] px-1.5 text-lg font-semibold tabular-nums", s.type === "Received" && "text-ok")} title={plain(s.amount)}>
            {s.type === "Received" ? "+" : ""}
            {show(s.amount)}
          </span>
          <PlacePicker type={s.type} category={s.category} sub={s.sub} onChange={(category, sub) => change(i, { category, sub })} className="!w-auto min-w-[150px] flex-1" />
          <input aria-label="Shop or person" placeholder="Shop or person" value={s.shop} onChange={(e) => change(i, { shop: e.target.value })} className={cx(inputClass, "!w-auto min-w-[90px] flex-1")} />
          <input aria-label="Note" placeholder="Note" value={s.note} onChange={(e) => change(i, { note: e.target.value })} className={cx(inputClass, "!w-auto min-w-[90px] flex-1")} />
          <input aria-label="Date" type="date" value={s.date} onChange={(e) => e.target.value && change(i, { date: e.target.value })} className={cx(inputClass, "!w-[136px]")} />
          {list.length > 1 ? (
            <IconButton label="Leave this one out" size="sm" className="ml-auto" onClick={() => onChange(list.filter((_, j) => j !== i))}>
              <X size={14} aria-hidden />
            </IconButton>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/** A bill being checked: `first` is what Crate read, before any putting right. */
type Photo = { file: File; said: Said; first: Said; amount: string };
type Review = { found: Said[]; unsure: number; source: string; bill?: string };

/** Say it, type it, or hand over a photo, a payment message or a bank statement. */
export function AddMoney({ money, onAdded }: { money: Money; onAdded: (day: string) => void }) {
  const toast = useToast();
  const { createFile } = useLibrary();
  const [text, setText] = useState("");
  const [hearing, setHearing] = useState("");
  const [spoken, setSpoken] = useState(false);
  const [fixed, setFixed] = useState<{ of: string; list: Said[] } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [locked, setLocked] = useState<{ file: File; password: string; wrong: boolean } | null>(null);
  const [photo, setPhoto] = useState<Photo | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const today = localDay();

  // What's being said counts at once, so the entry builds up on screen while you talk.
  const words = `${text} ${hearing}`.trim();
  const heard = useMemo(() => (looksLikeMessage(words) ? readMessages(words, today, money.taught) : readSpending(words, today, money.taught)), [words, today, money.taught]);
  const list = fixed?.of === words ? fixed.list : heard;

  const save = async (said: Said[], source: string, first: Said[], bill = "") => {
    const rows = said.map((s) => entryOf(s, source, bill));
    try {
      await money.add(...rows);
      // Putting a category right teaches it: the same shop or words go there next time.
      for (const [i, s] of said.entries()) if (first[i] && (first[i].category !== s.category || first[i].sub !== s.sub)) await money.teach(s, s.category, s.sub);
      toast.show({
        message: rows.length === 1 ? `Saved ${money.show(rows[0]!.amount)}: ${rows[0]!.sub || rows[0]!.category}.` : `Saved ${rows.length} entries, ${money.show(rows.reduce((n, r) => n + r.amount, 0))}.`,
        action: { label: "Undo", onClick: () => void money.takeBack(rows).catch((e: unknown) => toast.show({ message: describeError(e), tone: "danger" })) },
      });
      onAdded(rows[0]!.date);
      return true;
    } catch (e) {
      toast.show({ message: `It wasn't saved. ${describeError(e)}`, tone: "danger" });
      return false;
    }
  };
  const saveText = async () => {
    if (!list.length || busy) return;
    dropMic();
    setText(words);
    setBusy("save");
    if (await save(list, spoken || hearing ? "Spoken" : looksLikeMessage(words) ? "Message" : "Typed", heard)) {
      setText("");
      setFixed(null);
      setSpoken(false);
      field.current?.focus();
    }
    setBusy(null);
  };

  const readPhoto = async (file: File) => {
    setBusy("photo");
    try {
      const b = readBill(await billText(file.name, file), today, money.taught);
      const said: Said = { date: b.date ?? today, type: "Spent", category: b.category, sub: b.sub, shop: b.shop, amount: b.amount ?? 0, note: "" };
      setPhoto({ file, amount: b.amount ? plain(b.amount) : "", said, first: said });
    } catch (e) {
      toast.show({ message: `That bill couldn't be read. ${describeError(e)}`, tone: "danger" });
    }
    setBusy(null);
  };
  const readFile = async (file: File, password?: string) => {
    setBusy("statement");
    try {
      const r = readStatement(await statementLines(file.name, file, password), today, money.taught);
      setLocked(null);
      if (!r.list.length) toast.show({ message: "No payments were found in that file. A statement has a date and an amount on each row.", tone: "danger" });
      else setReview({ found: r.list, unsure: r.unsure, source: "Statement" });
    } catch (e) {
      if (e instanceof NeedsPassword) setLocked({ file, password: "", wrong: e.wrong });
      else toast.show({ message: `That statement couldn't be read. ${describeError(e)}`, tone: "danger" });
    }
    setBusy(null);
  };
  const spin = <Loader2 size={14} aria-hidden className="animate-spin motion-reduce:animate-none" />;

  return (
    <section aria-label="Add money" className="rounded-xl bg-surface p-4 shadow-1">
      <form
        className="flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void saveText();
        }}
      >
        <div className="relative min-w-0 flex-1">
          <input
            ref={field}
            aria-label="What did you spend?"
            autoComplete="off"
            enterKeyHint="done"
            placeholder="I ate a burger for 390 at McDonald's"
            value={hearing ? words : text}
            onChange={(e) => {
              dropMic();
              setText(e.target.value);
              setHearing("");
            }}
            className={cx(inputClass, "h-12 pr-12 text-md")}
          />
          <MicButton
            label="Speak"
            once
            className="!absolute right-2 top-1/2 -translate-y-1/2"
            onInterim={setHearing}
            onText={(t) => {
              setHearing("");
              setSpoken(true);
              setText((old) => `${old} ${t}`.trim());
            }}
          />
        </div>
        <Button type="submit" variant="primary" size="lg" disabled={!list.length || !!busy || !money.ready}>
          Save
        </Button>
      </form>
      {list.length ? (
        <div className="mt-3">
          <SaidRows list={list} show={money.show} onChange={(l) => setFixed({ of: words, list: l })} />
        </div>
      ) : words.length > 3 ? (
        <p className="mt-2 text-xs text-ink-3">Add the amount, like “petrol 500” or “auto 80, tea 20”.</p>
      ) : null}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button icon={busy === "photo" ? spin : <Camera size={14} aria-hidden />} disabled={!!busy} onClick={() => photoInput.current?.click()}>
          {busy === "photo" ? "Reading the bill…" : "Photo of a bill"}
        </Button>
        <Button icon={<MessageSquareText size={14} aria-hidden />} disabled={!!busy} onClick={() => setMessage("")}>
          Payment message
        </Button>
        <Button icon={busy === "statement" ? spin : <FileSpreadsheet size={14} aria-hidden />} disabled={!!busy} onClick={() => fileInput.current?.click()}>
          {busy === "statement" ? "Reading the statement…" : "Bank statement"}
        </Button>
        <input ref={photoInput} type="file" accept="image/*,.heic,.heif,application/pdf" hidden data-testid="money-photo" onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ""; if (f) void readPhoto(f); }} />
        <input ref={fileInput} type="file" accept=".pdf,.csv,.tsv,.xlsx,.xls,.ods" hidden data-testid="money-statement" onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ""; if (f) void readFile(f); }} />
      </div>

      {message !== null ? (
        <Dialog
          open
          onOpenChange={(o) => !o && setMessage(null)}
          title="Paste payment messages"
          description="From your bank or UPI app, one or many. They're read on this device."
          footer={
            <>
              <Button onClick={() => setMessage(null)}>Cancel</Button>
              <Button
                variant="primary"
                disabled={!message.trim()}
                onClick={() => {
                  const found = readMessages(message, today, money.taught);
                  if (!found.length) return toast.show({ message: "No payment was found in that. Paste the whole message, with the amount in it.", tone: "danger" });
                  setMessage(null);
                  setReview({ found, unsure: 0, source: "Message" });
                }}
              >
                Read them
              </Button>
            </>
          }
        >
          <textarea data-autofocus aria-label="Payment messages" value={message} onChange={(e) => setMessage(e.target.value)} rows={7} placeholder="Rs.390.00 debited from A/c XX1234 on 24-12-26 to VPA mcdonalds@ybl…" className={cx(inputClass, "h-auto py-2")} />
        </Dialog>
      ) : null}

      {locked ? (
        <Dialog
          open
          onOpenChange={(o) => !o && setLocked(null)}
          title="This statement has a password"
          description="Your bank's email says what it is. It's used once, on this device, and not kept."
          footer={
            <>
              <Button onClick={() => setLocked(null)}>Cancel</Button>
              <Button variant="primary" disabled={!locked.password || !!busy} onClick={() => void readFile(locked.file, locked.password)}>
                Open it
              </Button>
            </>
          }
        >
          <input data-autofocus type="password" autoComplete="off" aria-label="Statement password" aria-invalid={locked.wrong || undefined} value={locked.password} onChange={(e) => setLocked({ ...locked, password: e.target.value, wrong: false })} onKeyDown={(e) => e.key === "Enter" && locked.password && void readFile(locked.file, locked.password)} className={inputClass} />
          {locked.wrong ? <p role="alert" className="mt-2 text-xs text-danger">That password didn&apos;t open it.</p> : null}
        </Dialog>
      ) : null}

      {photo ? (
        <PhotoDialog
          photo={photo}
          onChange={setPhoto}
          onClose={() => setPhoto(null)}
          onSave={async (keep) => {
            const paise = toPaise(photo.amount);
            if (!paise) return;
            setBusy("save");
            let bill = "";
            try {
              if (keep) bill = (await createFile(photo.file.name, null, photo.file)).id;
            } catch (e) {
              toast.show({ message: `The photo wasn't kept. ${describeError(e)}`, tone: "danger" });
            }
            if (await save([{ ...photo.said, amount: paise }], "Photo", [photo.first], bill)) setPhoto(null);
            setBusy(null);
          }}
          busy={!!busy}
        />
      ) : null}
      {review ? (
        <ReviewDialog
          {...review}
          money={money}
          onClose={() => setReview(null)}
          onDone={(month) => {
            setReview(null);
            onAdded(`${month}-01`);
          }}
        />
      ) : null}
    </section>
  );
}

function PhotoDialog({ photo, onChange, onSave, onClose, busy }: { photo: Photo; onChange: (p: Photo) => void; onSave: (keep: boolean) => Promise<void>; onClose: () => void; busy: boolean }) {
  const [keep, setKeep] = useState(true);
  const s = photo.said;
  const set = (patch: Partial<Said>) => onChange({ ...photo, said: { ...s, ...patch } });
  const ok = toPaise(photo.amount) !== null;
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Check the bill"
      description={ok ? "This is what Crate read. Put anything right, then save." : "The total couldn't be read. Type it in."}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!ok || busy} onClick={() => void onSave(keep)}>
            Save
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <label className="text-xs font-medium text-ink-2">
          Total
          <input data-autofocus inputMode="decimal" value={photo.amount} aria-invalid={!ok || undefined} onChange={(e) => onChange({ ...photo, amount: e.target.value })} className={cx(inputClass, "mt-1 h-11 text-lg font-semibold tabular-nums")} />
        </label>
        <label className="text-xs font-medium text-ink-2">
          Date
          <input type="date" value={s.date} onChange={(e) => e.target.value && set({ date: e.target.value })} className={cx(inputClass, "mt-1 h-11")} />
        </label>
        <label className="text-xs font-medium text-ink-2">
          Shop
          <input value={s.shop} onChange={(e) => set({ shop: e.target.value })} className={cx(inputClass, "mt-1")} />
        </label>
        <div className="text-xs font-medium text-ink-2">
          Category
          <PlacePicker type="Spent" category={s.category} sub={s.sub} onChange={(category, sub) => set({ category, sub })} className="mt-1" />
        </div>
      </div>
      <label className="mt-4 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} className="size-4 accent-[var(--accent)]" />
        Keep the bill in Files
      </label>
    </Dialog>
  );
}
