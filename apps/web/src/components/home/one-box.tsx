"use client";

import { getFormat } from "@crate/file-core";
import { cx, FileTypeIcon, IconButton, NameText, useToast } from "@crate/ui";
import { ArrowUp, Bookmark, CalendarCheck, NotebookPen, Paperclip, Sparkles, Wallet, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useAccount } from "@/components/account/account-context";
import { useKeptFile } from "@/components/library/use-data-file";
import { useLibrary } from "@/components/library/library-context";
import { useLibraryUI } from "@/components/library/library-ui";
import { SaidRows } from "@/components/money/add-money";
import { entryOf, useMoney } from "@/components/money/use-money";
import { useSaved, videoCard } from "@/components/saved/use-saved";
import { useTextIndex } from "@/components/search/text-index";
import { useShell } from "@/components/shell/shell-context";
import { MicButton } from "@/components/voice/mic-button";
import { readBox, type BoxPlace } from "@/lib/box/read";
import { useT } from "@/lib/i18n";
import { describeError } from "@/lib/library/import";
import { fileActive, folderMap } from "@/lib/library/ops";
import { answerMoney } from "@/lib/money/answer";
import type { Said } from "@/lib/money/say";
import { fileHref } from "@/lib/places";
import { newTask, parseDay } from "@/lib/planner/model";
import { PLANNER_CHANGED, plannerStore } from "@/lib/planner/store";
import { changeItem, newItem, withItem } from "@/lib/saved/model";
import { localDay } from "@/lib/tools/money";

const PLACES: Record<BoxPlace, { label: string; icon: LucideIcon }> = {
  money: { label: "Money", icon: Wallet },
  plan: { label: "Plan", icon: CalendarCheck },
  saved: { label: "Saved", icon: Bookmark },
  ask: { label: "Ask my files", icon: Sparkles },
  note: { label: "Quick notes", icon: NotebookPen },
};
/** Which extra place each answer needs (Settings, Extras). Without any, the box is for questions. */
const NEEDS: Partial<Record<BoxPlace, string>> = { money: "money", plan: "planner", saved: "saved" };
const ASKS = ["When is the deposit returned?", "Which bills are still unpaid?", "What did we agree about the notice period?"];
const SAYS: Record<string, string> = { money: "petrol 500, chai 20", planner: "call Sam tomorrow 5pm", saved: "https://youtu.be/…" };
const dayName = (d: string, today: string) => (d === today ? "today" : parseDay(d).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }));
const clockOf = (t: string) => new Date(`2000-01-01T${t}`).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

/**
 * The one box on Home. It asks your files; with Money, Plan or Saved switched on it also takes a
 * spending, a task or a link, and shows where that will go before anything is kept.
 */
export function OneBox({ className }: { className?: string }) {
  const t = useT();
  const toast = useToast();
  const { navigate, prefs } = useShell();
  const { requireAccount } = useAccount();
  const ui = useLibraryUI();
  const { snapshot } = useLibrary();
  const index = useTextIndex();
  const money = useMoney();
  const { change: changeSaved } = useSaved();
  const notes = useKeptFile("notes", "Quick notes.md", "text/markdown");
  const [text, setText] = useState("");
  const [hearing, setHearing] = useState("");
  const [picked, setPicked] = useState<BoxPlace | null>(null);
  const [fixed, setFixed] = useState<{ of: string; list: Said[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [example, setExample] = useState(0);
  const box = useRef<HTMLTextAreaElement>(null);
  const today = localDay();
  const extras = useMemo(() => prefs.extraPlaces ?? [], [prefs.extraPlaces]);
  const examples = useMemo(() => [...ASKS, ...extras.flatMap((id) => SAYS[id] ?? [])], [extras]);
  const hint = t(extras.some((id) => id in SAYS) ? "Ask, say or paste anything" : "Ask your files anything");

  // The hint changes only while the box is empty and nobody asked for less motion.
  useEffect(() => {
    if (text || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setInterval(() => setExample((n) => n + 1), 4000);
    return () => clearInterval(id);
  }, [text]);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [text, hearing]);

  const read = useMemo(() => readBox(text, today, money.taught), [text, today, money.taught]);
  const places = useMemo(() => {
    const can = read.places.filter((p) => (p === "note" ? extras.length > 0 || read.best === "note" : !NEEDS[p] || extras.includes(NEEDS[p])));
    return can.length || !read.best ? can : (["ask"] as BoxPlace[]);
  }, [read, extras]);
  const place = picked && places.includes(picked) ? picked : (places[0] ?? null);
  const said = fixed?.of === text ? fixed.list : read.money;
  const sum = useMemo(() => (place === "ask" ? answerMoney(text, money.entries, today) : null), [place, text, money.entries, today]);

  const query = useDeferredValue(place === "ask" ? text.replace(/[?]/g, "").trim() : "");
  const found = useMemo(() => {
    if (query.length < 2) return [];
    const fm = folderMap(snapshot.folders);
    const live = snapshot.files.filter((f) => fileActive(fm, f));
    const q = query.toLowerCase();
    const byName = live.filter((f) => f.name.toLowerCase().includes(q)).slice(0, 4);
    const inside = index.search(query, 6).flatMap((h) => live.find((f) => f.id === h.fileId && !byName.includes(f)) ?? []);
    return [...byName, ...inside].slice(0, 4);
  }, [query, snapshot, index]);

  const failed = (e: unknown) => toast.show({ message: `It wasn't saved. ${describeError(e)}`, tone: "danger" });
  const clear = () => {
    setText("");
    setHearing("");
    setPicked(null);
    setFixed(null);
    requestAnimationFrame(() => box.current?.focus());
  };

  const go = async () => {
    if (!place || busy) return;
    if (place === "ask") return navigate(`/app/ask/?q=${encodeURIComponent(text.trim())}`);
    if (!requireAccount(place === "plan" ? "planner" : place === "note" ? "create" : place)) return;
    setBusy(true);
    try {
      if (place === "money") {
        const rows = said.map((s) => entryOf(s, "Typed"));
        await money.add(...rows);
        for (const [i, s] of said.entries()) if (read.money[i] && (read.money[i].category !== s.category || read.money[i].sub !== s.sub)) await money.teach(s, s.category, s.sub);
        toast.show({ message: rows.length === 1 ? `Saved ${money.show(rows[0]!.amount)}: ${rows[0]!.sub || rows[0]!.category}.` : `Saved ${rows.length} entries, ${money.show(rows.reduce((n, r) => n + r.amount, 0))}.`, action: { label: "Undo", onClick: () => void money.takeBack(rows).catch(failed) } });
      } else if (place === "plan" && read.task) {
        const task = newTask({ ...read.task, date: read.task.date ?? today });
        await plannerStore.putTask(task);
        window.dispatchEvent(new Event(PLANNER_CHANGED));
        toast.show({ message: `Added for ${dayName(task.date!, today)}: ${task.title}.`, action: { label: "Undo", onClick: () => void plannerStore.deleteTask(task.id).then(() => window.dispatchEvent(new Event(PLANNER_CHANGED))) } });
      } else if (place === "saved" && read.link) {
        const it = newItem(read.link.url, { note: read.link.words });
        await changeSaved((s) => withItem(s, it));
        toast.show({ message: "Saved for later.", action: { label: "Open Saved", onClick: () => navigate("/app/saved/") } });
        if (it.kind === "video") void videoCard(it.url).then((c) => c && changeSaved((s) => changeItem(s, it.id, c)).catch(() => undefined));
      } else {
        const words = text.trim();
        const line = `- ${today} ${words.includes("\n") ? `\n${words.split("\n").map((l) => `  ${l}`).join("\n")}` : words}`;
        await notes.update((old) => `${(old.trim() ? old : "# Quick notes\n").replace(/\s*$/, "")}\n${old.trim() ? "" : "\n"}${line}\n`);
        toast.show({ message: "Kept in Quick notes.", action: { label: "Open", onClick: () => { const f = snapshot.files.find((x) => x.name === "Quick notes.md" && x.trashedAt === null) ?? notes.file; navigate(f ? fileHref(f.id) : "/app/library/"); } } });
      }
      clear();
    } catch (e) {
      failed(e);
    }
    setBusy(false);
  };

  return (
    <section aria-label={t("Add or ask anything")} className={cx("crate-arrive rounded-2xl bg-surface p-2.5 shadow-2 transition-shadow focus-within:shadow-[0_0_0_1px_var(--border-strong),0_10px_30px_-18px_rgb(0_0_0/0.4)]", className)}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void go();
        }}
        className="flex items-end gap-1.5"
      >
        <IconButton label={t("Add files")} onClick={() => ui.openAdd()} className="mb-2">
          <Paperclip size={16} aria-hidden />
        </IconButton>
        <div className="relative min-w-0 flex-1">
          <textarea
            ref={box}
            rows={1}
            aria-label={hint}
            value={hearing ? `${text} ${hearing}`.trim() : text}
            onChange={(e) => {
              setText(e.target.value);
              setHearing("");
              setPicked(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void go();
              } else if (e.key === "Escape" && text) {
                e.stopPropagation();
                clear();
              }
            }}
            className="block min-h-11 w-full resize-none bg-transparent px-1 py-3 text-md text-ink outline-none"
          />
          {text || hearing ? null : (
            <span aria-hidden className="pointer-events-none absolute inset-x-1 top-3 truncate text-md text-ink-3">
              {hint}
              <span key={example} className="ml-2 animate-[crate-fade_400ms_ease-out] opacity-70 motion-reduce:animate-none max-sm:hidden">
                {examples[example % examples.length]}
              </span>
            </span>
          )}
        </div>
        <MicButton
          label={t("Speak")}
          className="mb-2"
          onInterim={setHearing}
          onText={(s) => {
            setHearing("");
            setText((old) => `${old} ${s}`.trim());
          }}
        />
        <button type="submit" aria-label={place ? `${t(PLACES[place].label)}: ${t("do it")}` : t("Do it")} disabled={!place || busy} className="mb-1 grid size-9 shrink-0 place-items-center rounded-full bg-accent text-accent-ink outline-none transition-[background-color,opacity] hover:bg-accent-hover focus-visible:shadow-focus disabled:opacity-35">
          <ArrowUp size={18} aria-hidden />
        </button>
      </form>

      {place && (places.length > 1 || sum || found.length || (place !== "ask" && place !== "note")) ? (
        <div className="mt-2 border-t border-line-subtle pt-2.5">
          {places.length > 1 ? <div role="radiogroup" aria-label={t("Where it goes")} className="flex flex-wrap gap-1.5">
            {places.map((p) => {
              const Icon = PLACES[p].icon;
              return (
                <button
                  key={p}
                  type="button"
                  role="radio"
                  aria-checked={p === place}
                  onClick={() => {
                    setPicked(p);
                    box.current?.focus();
                  }}
                  className={cx("flex h-8 items-center gap-1.5 rounded-full px-3 text-sm outline-none transition-colors focus-visible:shadow-focus", p === place ? "bg-accent text-accent-ink" : "bg-sunken text-ink-2 hover:text-ink")}
                >
                  <Icon size={14} aria-hidden />
                  {t(PLACES[p].label)}
                </button>
              );
            })}
          </div> : null}
          {place === "money" && said.length ? (
            <div className="mt-2.5">
              <SaidRows list={said} show={money.show} onChange={(list) => setFixed({ of: text, list })} />
            </div>
          ) : null}
          {place === "plan" && read.task ? (
            <p className="mt-2.5 px-1 text-sm text-ink-2">
              <span className="font-medium text-ink">{read.task.title}</span>, {dayName(read.task.date ?? today, today)}
              {read.task.time ? ` at ${clockOf(read.task.time)}` : ""}
              {read.task.repeat !== "none" ? `, ${read.task.repeat}` : ""}
            </p>
          ) : null}
          {sum ? (
            <button type="button" onClick={() => navigate("/app/money/")} className="mt-2.5 block rounded-lg bg-sunken px-3 py-2 text-left outline-none hover:bg-hover focus-visible:shadow-focus">
              <span className="block text-xs text-ink-2">{sum.lead}</span>
              <span className="text-xl font-semibold tracking-tight">{money.show(sum.amount)}</span>
              <span className="ml-2 text-xs text-ink-3">
                {sum.count} {sum.count === 1 ? "entry" : "entries"}
              </span>
            </button>
          ) : null}
          {found.length ? (
            <ul className="mt-2" aria-label={t("Matching files")}>
              {found.map((f) => (
                <li key={f.id}>
                  <Link href={fileHref(f.id)} className="flex h-9 items-center gap-2.5 rounded-md px-2 outline-none hover:bg-hover focus-visible:shadow-focus">
                    <FileTypeIcon ext={f.name.includes(".") ? f.name.slice(f.name.lastIndexOf(".") + 1) : f.formatId} family={getFormat(f.formatId).family} size={16} />
                    <NameText name={f.name} className="min-w-0 flex-1 text-sm" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
