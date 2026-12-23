"use client";

import { Button } from "@crate/ui";
import { Share2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useAccount } from "@/components/account/account-context";
import { useLibrary } from "@/components/library/library-context";
import { useShell } from "@/components/shell/shell-context";
import { focusLog, howLong } from "@/lib/focus";
import { parseDay, type Task } from "@/lib/planner/model";
import { plannerStore } from "@/lib/planner/store";
import { quietWeek, weekOf, type WeekSummary } from "@/lib/week";
import { Field, panel, SaveResult, useBlobUrl } from "./common";

const W = 1080;
const H = 1350;
const BLACK = "#0A0A0A";
const PANEL = "#171717";
const WHITE = "#FAFAFA";
const GREY = "#A3A3A3";
const BLUE = "#3F5FF0";

const short = (day: string) => parseDay(day).toLocaleDateString(undefined, { day: "numeric", month: "short" });

/** The crate, exactly as it is everywhere else, `s` pixels wide. */
function logo(c: CanvasRenderingContext2D, x: number, y: number, s: number) {
  c.save();
  c.translate(x, y);
  c.scale(s / 20, s / 20);
  c.lineJoin = "round";
  c.lineCap = "round";
  c.lineWidth = 1.6;
  c.strokeStyle = WHITE;
  c.stroke(new Path2D("M3 6.5 10 3l7 3.5v7L10 17l-7-3.5v-7Z"));
  c.stroke(new Path2D("M3 6.5 10 10l7-3.5M10 10v7"));
  c.strokeStyle = BLUE;
  c.stroke(new Path2D("M6.5 4.75 13.5 8.25"));
  c.restore();
}

async function draw(w: WeekSummary, name: string): Promise<Blob> {
  await document.fonts.ready;
  const font = getComputedStyle(document.body).fontFamily;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext("2d")!;
  const text = (s: string, x: number, y: number, size: number, weight: number, colour: string, max = W - 160) => {
    let at = size;
    do c.font = `${weight} ${at}px ${font}`;
    while (c.measureText(s).width > max && (at -= 2) > 20);
    c.fillStyle = colour;
    c.fillText(s, x, y, max);
  };
  c.fillStyle = BLACK;
  c.fillRect(0, 0, W, H);
  logo(c, 74, 74, 72);
  text("Crate", 164, 124, 44, 600, WHITE);
  text(name ? `${name}'s week` : "My week", 80, 292, 92, 600, WHITE);
  text(`${short(w.from)} to ${short(w.to)}`, 80, 352, 36, 400, GREY);

  // Only what there is something to say about.
  const facts = [
    w.worked ? { n: String(w.worked), of: w.worked === 1 ? "file worked on" : "files worked on" } : null,
    w.tasks ? { n: String(w.tasks), of: w.tasks === 1 ? "task done" : "tasks done" } : null,
    w.focus >= 60 ? { n: howLong(w.focus), of: "in focus" } : null,
    w.added ? { n: String(w.added), of: w.added === 1 ? "new file" : "new files" } : null,
    w.opened ? { n: String(w.opened), of: w.opened === 1 ? "file opened" : "files opened" } : null,
  ].filter((x) => x !== null).slice(0, 4);
  const gap = 24;
  const wide = (W - 160 - gap) / 2;
  const tall = 266;
  facts.forEach((f, i) => {
    // An odd one out gets the whole row.
    const whole = i === facts.length - 1 && facts.length % 2 === 1;
    const x = 80 + (i % 2) * (wide + gap);
    const y = 432 + Math.floor(i / 2) * (tall + gap);
    c.fillStyle = PANEL;
    c.beginPath();
    c.roundRect(x, y, whole ? W - 160 : wide, tall, 36);
    c.fill();
    text(f.n, x + 40, y + 150, 104, 600, WHITE, (whole ? W - 160 : wide) - 80);
    text(f.of, x + 40, y + 212, 36, 400, GREY, (whole ? W - 160 : wide) - 80);
  });

  const y = 1096;
  const step = (W - 160) / 7;
  w.days.forEach((d, i) => {
    const x = 80 + step * i + step / 2;
    c.beginPath();
    c.arc(x, y, 34, 0, Math.PI * 2);
    c.fillStyle = d.on ? WHITE : PANEL;
    c.fill();
    c.textAlign = "center";
    text(parseDay(d.day).toLocaleDateString(undefined, { weekday: "narrow" }), x, y + 11, 30, 600, d.on ? BLACK : GREY, 60);
    c.textAlign = "left";
  });
  const active = w.days.filter((d) => d.on).length;
  text(`${active} of 7 days in Crate`, 80, 1206, 40, 500, WHITE);
  text("cratefiles.vercel.app", 80, 1270, 30, 400, GREY);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("no picture"))), "image/png"));
}

/** A card about the last seven days, to keep or share. It has numbers only: no file names. */
export default function WeekTool() {
  const { snapshot, status } = useLibrary();
  const { profile } = useAccount();
  const { prefs } = useShell();
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const name = (typed ?? (profile?.display_name || prefs.liveName || "").split(" ")[0] ?? "").trim();
  const [card, setCard] = useState<Blob | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    void plannerStore.allTasks().then(setTasks, () => setTasks([]));
  }, []);
  const ready = tasks !== null && status.state === "ready";
  const week = useMemo(() => (ready ? weekOf(snapshot.files, tasks, focusLog()) : null), [ready, snapshot.files, tasks]);
  useEffect(() => {
    if (!week || quietWeek(week)) return;
    let gone = false;
    const t = setTimeout(() => void draw(week, name).then((b) => !gone && setCard(b), () => !gone && setFailed(true)), 200);
    return () => {
      gone = true;
      clearTimeout(t);
    };
  }, [week, name]);
  const url = useBlobUrl(card);

  if (!week) return null;
  if (quietWeek(week)) return <p className="text-sm text-ink-2">Nothing has happened in Crate in the last seven days. Open or change a file, and your week starts here.</p>;
  const file = `My week in Crate ${week.to}.png`;
  const share = () => {
    if (card) void navigator.share({ files: [new File([card], file, { type: "image/png" })] }).catch(() => undefined);
  };
  const shares = !!card && typeof navigator.canShare === "function" && navigator.canShare({ files: [new File([card], file, { type: "image/png" })] });
  return (
    <div className="grid max-w-[860px] gap-4 md:grid-cols-[360px_1fr]">
      {url ? <img src={url} width={W} height={H} alt={`My week in Crate: ${week.worked} files worked on, ${week.tasks} tasks done`} className="h-auto w-full rounded-lg shadow-2" /> : <div className="aspect-[4/5] rounded-lg bg-[#0A0A0A]" />}
      <section className={`${panel} self-start`}>
        <Field label="Name on the card" maxLength={24} value={typed ?? name} onChange={(e) => setTyped(e.target.value)} />
        <p className="mb-4 mt-3 text-xs text-ink-2">Counted on this device, from the last seven days. The card has no file names, and nothing is sent unless you share it.</p>
        {failed ? (
          <p role="alert" className="text-sm text-danger">
            The card couldn&apos;t be drawn in this browser.
          </p>
        ) : card ? (
          <div className="flex flex-wrap items-center gap-2">
            {shares ? (
              <Button variant="primary" icon={<Share2 size={14} aria-hidden />} onClick={share}>
                Share
              </Button>
            ) : null}
            <SaveResult name={file} blob={card} />
          </div>
        ) : null}
      </section>
    </div>
  );
}
