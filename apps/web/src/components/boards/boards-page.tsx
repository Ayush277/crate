"use client";

import { splitName, type FileRecord } from "@crate/file-core";
import { Button } from "@crate/ui";
import { Plus, Sparkles, Waypoints } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useLibrary } from "@/components/library/library-context";
import { useLibraryUI } from "@/components/library/library-ui";
import { PickFiles } from "@/components/library/pick-files";
import { readableByAi } from "@/lib/ai/readable";
import { useSample } from "@/components/onboarding/sample";
import { AppPage } from "@/components/shell/page";
import { colourOf, parseCanvas, type CanvasDoc } from "@/lib/canvas/model";
import { setOpenBoard } from "@/lib/canvas/open-board";
import { useT } from "@/lib/i18n";
import { fileActive, folderMap } from "@/lib/library/ops";
import { fileHref } from "@/lib/places";
import { useNewBoard } from "./use-new-board";

const day = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" });

/** The board itself, drawn small: every card where it lies, and the lines between them. */
export function BoardPicture({ doc }: { doc: CanvasDoc }) {
  const box = useMemo(() => {
    const [x0, y0] = [Math.min(...doc.nodes.map((n) => n.x)), Math.min(...doc.nodes.map((n) => n.y))];
    const [x1, y1] = [Math.max(...doc.nodes.map((n) => n.x + n.width)), Math.max(...doc.nodes.map((n) => n.y + n.height))];
    const pad = Math.max(40, (x1 - x0) * 0.05);
    return { x: x0 - pad, y: y0 - pad, w: Math.max(400, x1 - x0 + pad * 2), h: Math.max(240, y1 - y0 + pad * 2) };
  }, [doc]);
  const at = new Map(doc.nodes.map((n) => [n.id, { x: n.x + n.width / 2, y: n.y + n.height / 2 }]));
  const line = box.w / 260;
  return (
    <svg aria-hidden viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} preserveAspectRatio="xMidYMid meet" className="size-full">
      {doc.edges.slice(0, 200).map((e) => {
        const [a, b] = [at.get(e.fromNode), at.get(e.toNode)];
        return a && b ? <line key={e.id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--border-strong, var(--text-3))" strokeOpacity={0.6} strokeWidth={line} /> : null;
      })}
      {doc.nodes.slice(0, 200).map((n) => {
        const c = colourOf(n.color);
        const group = n.type === "group";
        return <rect key={n.id} x={n.x} y={n.y} width={n.width} height={n.height} rx={line * 4} fill={group ? "none" : (c ?? (n.type === "file" ? "var(--accent)" : "var(--text-3)"))} fillOpacity={c || n.type === "file" ? 0.55 : 0.3} stroke={group ? (c ?? "var(--text-3)") : "none"} strokeWidth={line} strokeDasharray={group ? `${line * 4}` : undefined} />;
      })}
    </svg>
  );
}

function BoardCard({ file }: { file: FileRecord }) {
  const { getBytes } = useLibrary();
  const [doc, setDoc] = useState<CanvasDoc | null>(null);
  useEffect(() => {
    let gone = false;
    void getBytes(file).then(async (b) => {
      const r = b ? parseCanvas(await b.text()) : null;
      if (!gone && r?.ok) setDoc(r.doc);
    }, () => undefined);
    return () => {
      gone = true;
    };
  }, [file, getBytes]);
  const cards = doc?.nodes.filter((n) => n.type !== "group").length ?? 0;
  return (
    <li>
      <Link href={fileHref(file.id)} className="crate-tile block overflow-hidden rounded-xl bg-surface shadow-1 outline-none hover:shadow-2 focus-visible:shadow-focus">
        <span className="block h-[150px] bg-sunken p-2">{doc?.nodes.length ? <BoardPicture doc={doc} /> : null}</span>
        <span className="block px-3.5 py-3">
          <span className="block truncate text-sm font-semibold text-ink">{splitName(file.name).base}</span>
          <span className="block text-xs text-ink-3">
            {doc ? `${cards} ${cards === 1 ? "card" : "cards"} · ` : ""}
            {day.format(file.modifiedAt)}
          </span>
        </span>
      </Link>
    </li>
  );
}

/** Boards: ideas and files laid out as cards, and the map of how every file is connected. */
export function BoardsPage() {
  const t = useT();
  const { snapshot, status } = useLibrary();
  const ui = useLibraryUI();
  const make = useNewBoard();
  const sample = useSample();
  const [choosing, setChoosing] = useState(false);
  // Files dropped anywhere on this page make a board.
  useEffect(() => setOpenBoard("new", { doc: () => ({ nodes: [], edges: [] }), show: () => undefined, put: () => undefined, take: (files) => void make(files.filter(readableByAi)) }), [make]);
  const boards = useMemo(() => {
    const fm = folderMap(snapshot.folders);
    return snapshot.files.filter((f) => f.formatId === "canvas" && fileActive(fm, f)).sort((a, b) => b.modifiedAt - a.modifiedAt);
  }, [snapshot]);
  return (
    <AppPage
      title={t("Boards")}
      description={t("Drop your files here. AI turns them into cards, each with its proof, and marks what doesn't match.")}
      actions={
        <>
          <Button icon={<Plus size={14} aria-hidden />} onClick={() => ui.createNew("canvas", null)}>
            {t("Blank board")}
          </Button>
          <Button variant="primary" icon={<Sparkles size={14} aria-hidden />} onClick={() => setChoosing(true)}>
            {t("From files")}
          </Button>
        </>
      }
    >
      <div data-board="new">
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {boards.map((f) => (
          <BoardCard key={f.id} file={f} />
        ))}
        {status.state === "ready" && !boards.length ? (
          <li>
            <button type="button" disabled={sample.busy} onClick={() => void sample.openBoard()} className="crate-tile grid h-full min-h-[212px] w-full place-items-center rounded-xl bg-surface p-5 text-center shadow-1 outline-none hover:shadow-2 focus-visible:shadow-focus">
              <span>
                <Sparkles size={26} aria-hidden className="mx-auto text-accent" />
                <span className="mt-3 block text-sm font-semibold text-ink">{sample.busy ? t("Making it…") : t("See an example")}</span>
                <span className="mt-0.5 block text-xs text-ink-2">{t("A rent agreement, its bills and a video, joined where they explain each other.")}</span>
              </span>
            </button>
          </li>
        ) : null}
        <li>
          <Link href="/app/graph/" className="crate-tile grid h-full min-h-[212px] place-items-center rounded-xl bg-surface p-5 text-center shadow-1 outline-none hover:shadow-2 focus-visible:shadow-focus">
            <span>
              <Waypoints size={26} aria-hidden className="crate-duo mx-auto text-accent" />
              <span className="mt-3 block text-sm font-semibold text-ink">{t("Graph")}</span>
              <span className="mt-0.5 block text-xs text-ink-2">{t("Every file as a dot, with lines to what it's connected to.")}</span>
            </span>
          </Link>
        </li>
      </ul>
      {status.state === "ready" && !boards.length ? <p className="mt-5 max-w-[56ch] text-sm text-ink-3">{t("Your boards will be here. They're ordinary files, so they're in Files too, and Obsidian opens them.")}</p> : null}
      </div>
      {choosing ? <PickFiles title={t("Make a board from files")} many action={t("Make the board")} accept={readableByAi} onPick={(files) => void make(files)} onClose={() => setChoosing(false)} /> : null}
    </AppPage>
  );
}
