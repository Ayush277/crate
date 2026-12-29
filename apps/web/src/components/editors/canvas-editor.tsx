"use client";

import { getFormat, type FileRecord } from "@crate/file-core";
import { Button, cx, Dialog, FileTypeIcon, IconButton, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, useToast } from "@crate/ui";
import {
  AlignHorizontalJustifyStart,
  AlignVerticalJustifyStart,
  ArrowRight,
  ChevronDown,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  FileType2,
  GitCompareArrows,
  GitFork,
  LayoutGrid,
  Presentation,
  Sparkles,
  Tags,
  FilePlus2,
  Frame,
  Link2,
  Map as MapIcon,
  Maximize,
  MessageCircleQuestion,
  Minus,
  Plus,
  Redo2,
  Search,
  StickyNote,
  Trash2,
  Undo2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { readableByAi } from "@/lib/ai/readable";
import { CardProof, kindIcon, NamesPane, ProofPane, proofSpot, WorkStrip } from "@/components/boards/board-parts";
import { useBoardAi } from "@/components/boards/use-board-ai";
import { useLibrary } from "@/components/library/library-context";
import { PickFiles } from "@/components/library/pick-files";
import { useShell } from "@/components/shell/shell-context";
import { Sep, ViewerError, ViewerFrame, ViewerNotice, type ViewerProps } from "@/components/viewers/frame";
import { useDecoded } from "@/components/viewers/text-viewer";
import { anchor, bestSides, bounds, cardText, cardWords, colourOf, COLOURS, edgePath, groupMembers, isSafeUrl, newId, nodeText, parseCanvas, placeNew, RELATION_LABELS, serializeCanvas, SIDES, type CanvasDoc, type CanvasEdge, type CanvasNode, type Proof, type Rect, type Side } from "@/lib/canvas/model";
import { cardHeight, cardsOn, namesOn, rectOf } from "@/lib/ai/board";
import { strangeNumbers } from "@/lib/ai/reading";
import { setOpenBoard, takeStart } from "@/lib/canvas/open-board";
import { fileActive, folderMap, folderPath } from "@/lib/library/ops";
import { fileHref } from "@/lib/places";
import { SHEET_FORMATS } from "@/lib/sheets/book";
import { askSpot } from "@/lib/spot";
import { ConflictNotice, RecoveryPrompt, SaveStatus, useEditorSession } from "./session";

/** A canvas file: cards for notes, files, links and groups on a board you can pan and zoom, joined by labelled connections. */
export default function CanvasEditor({ file, blob, onReload }: ViewerProps & { onReload: () => void }) {
  const d = useDecoded(blob);
  const session = useEditorSession<string>({ file, kind: "text", serialize: (t) => new Blob([t], { type: "application/json" }) });
  const [restored, setRestored] = useState<string | null>(null);

  if (d === null || session.recovery === undefined) return <p className="p-6 text-sm text-ink-3" role="status">Reading…</p>;
  if ("error" in d) return <ViewerError file={file} title="Couldn't read this board">{d.error}</ViewerError>;
  if (session.recovery) return <RecoveryPrompt draft={session.recovery} file={file} onChoose={(restore) => void session.resolveRecovery(restore).then((v) => setRestored(typeof v === "string" ? v : d.text))} />;
  const parsed = parseCanvas(restored ?? d.text);
  if (!parsed.ok) return <ViewerError file={file} title="Couldn't open this board">{parsed.message}</ViewerError>;
  return <Workspace file={file} initial={parsed.doc} dropped={parsed.dropped} session={session} onReload={onReload} />;
}

type Drag =
  | { kind: "pan"; sx: number; sy: number; vx: number; vy: number }
  | { kind: "move"; sx: number; sy: number; base: CanvasDoc; ids: string[]; moved: boolean }
  | { kind: "resize"; sx: number; sy: number; base: CanvasDoc; id: string }
  | { kind: "connect"; from: string; side: Side; x: number; y: number }
  | { kind: "marquee"; x0: number; y0: number; x: number; y: number; add: boolean };

const MIN_Z = 0.1;
const MAX_Z = 3;
export const clampZ = (z: number) => Math.min(MAX_Z, Math.max(MIN_Z, z));

function Workspace({ file, initial, dropped, session, onReload }: { file: FileRecord; initial: CanvasDoc; dropped: number; session: ReturnType<typeof useEditorSession<string>>; onReload: () => void }) {
  const { snapshot } = useLibrary();
  const { navigate, setPrefs } = useShell();
  const toast = useToast();
  const [doc, setDoc] = useState<CanvasDoc>(initial);
  const [past, setPast] = useState<CanvasDoc[]>([]);
  const [future, setFuture] = useState<CanvasDoc[]>([]);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [edgeSel, setEdgeSel] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [size, setSize] = useState({ w: 1000, h: 640 });
  const [view, setView] = useState(() => openingView(initial.nodes, { w: typeof window === "undefined" ? 1000 : window.innerWidth - 320, h: typeof window === "undefined" ? 640 : window.innerHeight - 200 }));
  const [drag, setDrag] = useState<Drag | null>(null);
  const [picking, setPicking] = useState<{ at?: { x: number; y: number } } | null>(null);
  const [linking, setLinking] = useState(false);
  const [query, setQuery] = useState("");
  const [hit, setHit] = useState(0);
  const [minimap, setMinimap] = useState(true);
  // AI on the board: what it's asked to read, the file open as proof, and the cards lit up.
  const [asking, setAsking] = useState<"cards" | "map" | null>(null);
  const [proof, setProof] = useState<Proof | null>(null);
  const [names, setNames] = useState(false);
  const [lit, setLit] = useState<{ key: string | null; ids: Set<string> } | null>(null);
  const [glide, setGlide] = useState(false);
  const follow = useRef(false);
  /** Nobody has moved the view yet, so it may still settle to the size of the window. */
  const untouched = useRef(true);
  const glideOn = () => {
    untouched.current = false;
    setGlide(true);
  };
  const boxRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<Drag | null>(null);
  const viewRef = useRef(view);
  useEffect(() => {
    viewRef.current = view;
  });

  const byId = useMemo(() => new Map(doc.nodes.map((n) => [n.id, n])), [doc.nodes]);
  const fm = useMemo(() => folderMap(snapshot.folders), [snapshot.folders]);
  const fileFor = (n: CanvasNode): FileRecord | null => (n.type !== "file" ? null : (snapshot.files.find((f) => f.id === n.crateId) ?? snapshot.files.find((f) => f.name === n.file.split("/").pop() && !f.trashedAt) ?? null));

  const latest = useRef(doc);
  const save = useRef(session.change);
  useEffect(() => {
    latest.current = doc;
    save.current = session.change;
  });
  const commit = (next: CanvasDoc, base: CanvasDoc = doc) => {
    setPast((p) => [...p.slice(-99), base]);
    setFuture([]);
    latest.current = next;
    setDoc(next);
    session.change(serializeCanvas(next));
  };
  /** A change from outside the pointer, such as cards arriving from AI. It waits for a drag to end. */
  const change = useCallback(async (f: (d: CanvasDoc) => CanvasDoc) => {
    while (dragRef.current) await new Promise((go) => window.setTimeout(go, 80));
    const base = latest.current;
    const next = f(base);
    if (next === base) return base;
    latest.current = next;
    setPast((p) => [...p.slice(-99), base]);
    setFuture([]);
    setDoc(next);
    save.current(serializeCanvas(next));
    return next;
  }, []);
  const now = useCallback(() => latest.current, []);
  const pathOf = useCallback((f: FileRecord) => [...folderPath(fm, f.folderId).map((x) => x.name), f.name].join("/"), [fm]);
  const ai = useBoardAi({ file, now, change, pathOf });
  const undo = () => {
    const prev = past.at(-1);
    if (!prev) return;
    setPast((p) => p.slice(0, -1));
    setFuture((f) => [doc, ...f]);
    setDoc(prev);
    session.change(serializeCanvas(prev));
  };
  const redo = () => {
    const next = future[0];
    if (!next) return;
    setFuture((f) => f.slice(1));
    setPast((p) => [...p, doc]);
    setDoc(next);
    session.change(serializeCanvas(next));
  };

  const toWorld = (clientX: number, clientY: number) => {
    const r = boxRef.current?.getBoundingClientRect();
    const v = viewRef.current;
    return { x: (clientX - (r?.left ?? 0) - v.x) / v.z, y: (clientY - (r?.top ?? 0) - v.y) / v.z };
  };
  const centre = () => ({ x: (size.w / 2 - view.x) / view.z, y: (size.h / 2 - view.y) / view.z });

  // Size of the board, for fitting and the minimap.
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      if (!e) return;
      const next = { w: e.contentRect.width, h: e.contentRect.height };
      setSize(next);
      if (untouched.current) setView(openingView(latest.current.nodes, next));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Wheel pans; with ⌘/Ctrl (or a trackpad pinch) it zooms around the pointer.
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement).closest("textarea,[data-scroll]")) return;
      e.preventDefault();
      follow.current = false;
      untouched.current = false;
      setGlide(false);
      const v = viewRef.current;
      if (e.ctrlKey || e.metaKey) {
        const r = el.getBoundingClientRect();
        const z = clampZ(v.z * Math.exp(-e.deltaY * 0.01));
        const px = e.clientX - r.left;
        const py = e.clientY - r.top;
        setView({ z, x: px - ((px - v.x) / v.z) * z, y: py - ((py - v.y) / v.z) * z });
      } else setView({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const startDrag = (e: ReactPointerEvent, d: Drag) => {
    dragRef.current = d;
    setDrag(d);
    boxRef.current?.setPointerCapture(e.pointerId);
  };

  const onBoardDown = (e: ReactPointerEvent) => {
    if (e.button !== 0 && e.button !== 1) return;
    boxRef.current?.focus({ preventScroll: true });
    setEditing(null);
    setEdgeSel(null);
    setLit(null);
    follow.current = false;
    untouched.current = false;
    setGlide(false);
    if (e.shiftKey) {
      const p = toWorld(e.clientX, e.clientY);
      startDrag(e, { kind: "marquee", x0: p.x, y0: p.y, x: p.x, y: p.y, add: true });
    } else {
      setSel(new Set());
      startDrag(e, { kind: "pan", sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y });
    }
  };

  const onNodeDown = (e: ReactPointerEvent, n: CanvasNode) => {
    if (e.button !== 0 || editing === n.id) return;
    e.stopPropagation();
    boxRef.current?.focus({ preventScroll: true });
    setEdgeSel(null);
    let next = sel;
    if (e.shiftKey || e.metaKey) {
      next = new Set(sel);
      if (next.has(n.id)) next.delete(n.id);
      else next.add(n.id);
    } else if (!sel.has(n.id)) next = new Set([n.id]);
    setSel(next);
    const ids = new Set(next);
    for (const id of next) if (byId.get(id)?.type === "group") for (const m of groupMembers(doc, id)) ids.add(m);
    startDrag(e, { kind: "move", sx: e.clientX, sy: e.clientY, base: doc, ids: [...ids], moved: false });
  };

  const onPointerMove = (e: ReactPointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const v = viewRef.current;
    if (d.kind === "pan") setView({ ...v, x: d.vx + e.clientX - d.sx, y: d.vy + e.clientY - d.sy });
    else if (d.kind === "move") {
      const dx = (e.clientX - d.sx) / v.z;
      const dy = (e.clientY - d.sy) / v.z;
      if (!d.moved && Math.hypot(dx, dy) * v.z < 3) return;
      d.moved = true;
      const ids = new Set(d.ids);
      setDoc({ ...d.base, nodes: d.base.nodes.map((n) => (ids.has(n.id) ? { ...n, x: Math.round(n.x + dx), y: Math.round(n.y + dy) } : n)) });
    } else if (d.kind === "resize") {
      const dx = (e.clientX - d.sx) / v.z;
      const dy = (e.clientY - d.sy) / v.z;
      setDoc({ ...d.base, nodes: d.base.nodes.map((n) => (n.id === d.id ? { ...n, width: Math.max(80, Math.round(n.width + dx)), height: Math.max(40, Math.round(n.height + dy)) } : n)) });
    } else {
      const p = toWorld(e.clientX, e.clientY);
      const next = { ...d, x: p.x, y: p.y };
      dragRef.current = next;
      setDrag(next);
    }
  };

  const nodeAt = (p: { x: number; y: number }, except?: string) => {
    const hits = doc.nodes.filter((n) => n.id !== except && p.x >= n.x && p.x <= n.x + n.width && p.y >= n.y && p.y <= n.y + n.height);
    return hits.reverse().find((n) => n.type !== "group") ?? hits[0] ?? null;
  };

  const onPointerUp = () => {
    const d = dragRef.current;
    dragRef.current = null;
    setDrag(null);
    if (!d) return;
    if (d.kind === "move" && d.moved) commit(doc, d.base);
    else if (d.kind === "resize") commit(doc, d.base);
    else if (d.kind === "marquee") {
      const r = { x: Math.min(d.x0, d.x), y: Math.min(d.y0, d.y), width: Math.abs(d.x - d.x0), height: Math.abs(d.y - d.y0) };
      const ids = doc.nodes.filter((n) => n.x < r.x + r.width && n.x + n.width > r.x && n.y < r.y + r.height && n.y + n.height > r.y).map((n) => n.id);
      setSel(new Set([...(d.add ? sel : []), ...ids]));
    } else if (d.kind === "connect") {
      const from = byId.get(d.from);
      if (!from) return;
      const target = nodeAt({ x: d.x, y: d.y }, d.from);
      if (target) {
        const [, toSide] = bestSides(from, target);
        const edge: CanvasEdge = { id: newId(), fromNode: from.id, fromSide: d.side, toNode: target.id, toSide };
        commit({ ...doc, edges: [...doc.edges, edge] });
        setEdgeSel(edge.id);
        setSel(new Set());
      } else if (Math.hypot(d.x - anchor(from, d.side).x, d.y - anchor(from, d.side).y) > 30) {
        // Dropped on empty board: a new card there, already connected.
        const n: CanvasNode = { id: newId(), type: "text", text: "", x: Math.round(d.x - 130), y: Math.round(d.y - 50), width: 260, height: 100 };
        const [, toSide] = bestSides(from, n);
        commit({ ...doc, nodes: [...doc.nodes, n], edges: [...doc.edges, { id: newId(), fromNode: from.id, fromSide: d.side, toNode: n.id, toSide }] });
        setSel(new Set([n.id]));
        setEditing(n.id);
      }
    }
  };

  const add = (nodes: CanvasNode[]) => {
    commit({ ...doc, nodes: [...doc.nodes, ...nodes] });
    setSel(new Set(nodes.map((n) => n.id)));
    setEdgeSel(null);
  };
  const addText = (at?: { x: number; y: number }) => {
    const p = placeNew(doc, 260, 120, at ?? centre());
    const n: CanvasNode = { id: newId(), type: "text", text: "", ...p, width: 260, height: 120 };
    add([n]);
    setEditing(n.id);
  };
  const addFiles = (files: FileRecord[], at?: { x: number; y: number }) => {
    const c = at ?? centre();
    add(files.map((f, i) => ({ id: newId(), type: "file", file: [...folderPath(fm, f.folderId).map((x) => x.name), f.name].join("/"), crateId: f.id, x: Math.round(c.x - 140 + (i % 4) * 300), y: Math.round(c.y - 50 + Math.floor(i / 4) * 140), width: 280, height: 100 })));
  };
  const addLink = (url: string) => {
    const p = placeNew(doc, 300, 90, centre());
    add([{ id: newId(), type: "link", url: url.trim(), ...p, width: 300, height: 90 }]);
  };
  const groupSelection = () => {
    const nodes = doc.nodes.filter((n) => sel.has(n.id));
    const b = bounds(nodes);
    if (!b) return;
    const g: CanvasNode = { id: newId(), type: "group", label: "Group", x: b.x - 30, y: b.y - 50, width: b.width + 60, height: b.height + 80 };
    commit({ ...doc, nodes: [g, ...doc.nodes] });
    setSel(new Set([g.id]));
    setEditing(g.id);
  };
  const removeSelection = () => {
    if (edgeSel) {
      commit({ ...doc, edges: doc.edges.filter((e) => e.id !== edgeSel) });
      setEdgeSel(null);
      return;
    }
    if (!sel.size) return;
    commit({ ...doc, nodes: doc.nodes.filter((n) => !sel.has(n.id)), edges: doc.edges.filter((e) => !sel.has(e.fromNode) && !sel.has(e.toNode)) });
    const files = doc.nodes.filter((n) => sel.has(n.id) && n.type === "file").length;
    setSel(new Set());
    if (files) toast.show({ message: `Removed ${files === 1 ? "the card" : `${files} cards`}. The file${files === 1 ? " is" : "s are"} still in your library.`, action: { label: "Undo", onClick: undo } });
  };
  const duplicate = () => {
    const map = new Map<string, string>();
    const copies = doc.nodes.filter((n) => sel.has(n.id)).map((n) => {
      const id = newId();
      map.set(n.id, id);
      return { ...n, id, x: n.x + 40, y: n.y + 40 };
    });
    const edges = doc.edges.filter((e) => map.has(e.fromNode) && map.has(e.toNode)).map((e) => ({ ...e, id: newId(), fromNode: map.get(e.fromNode)!, toNode: map.get(e.toNode)! }));
    commit({ ...doc, nodes: [...doc.nodes, ...copies], edges: [...doc.edges, ...edges] });
    setSel(new Set(copies.map((c) => c.id)));
  };
  const patchNodes = (ids: Set<string>, patch: (n: CanvasNode) => CanvasNode) => commit({ ...doc, nodes: doc.nodes.map((n) => (ids.has(n.id) ? patch(n) : n)) });
  const patchEdge = (id: string, patch: Partial<CanvasEdge>) => commit({ ...doc, edges: doc.edges.map((e) => (e.id === id ? { ...e, ...patch } : e)) });
  const align = (how: "left" | "top" | "hspace" | "vspace") => {
    const nodes = doc.nodes.filter((n) => sel.has(n.id));
    if (nodes.length < 2) return;
    const b = bounds(nodes)!;
    const pos = new Map<string, Partial<Rect>>();
    if (how === "left") nodes.forEach((n) => pos.set(n.id, { x: b.x }));
    else if (how === "top") nodes.forEach((n) => pos.set(n.id, { y: b.y }));
    else {
      const horiz = how === "hspace";
      const sorted = [...nodes].sort((a, c) => (horiz ? a.x - c.x : a.y - c.y));
      const total = sorted.reduce((s, n) => s + (horiz ? n.width : n.height), 0);
      const gap = ((horiz ? b.width : b.height) - total) / (sorted.length - 1);
      let at = horiz ? b.x : b.y;
      for (const n of sorted) {
        pos.set(n.id, horiz ? { x: Math.round(at) } : { y: Math.round(at) });
        at += (horiz ? n.width : n.height) + gap;
      }
    }
    patchNodes(new Set(pos.keys()), (n) => ({ ...n, ...pos.get(n.id) }));
  };

  const zoomBy = (f: number) => {
    const z = clampZ(view.z * f);
    setView({ z, x: size.w / 2 - ((size.w / 2 - view.x) / view.z) * z, y: size.h / 2 - ((size.h / 2 - view.y) / view.z) * z });
  };
  const fit = (nodes: readonly Rect[]) => {
    glideOn();
    setView(fitView(nodes, size));
  };
  const jumpTo = (n: CanvasNode) => {
    const z = Math.max(view.z, 0.8);
    glideOn();
    setView({ z, x: size.w / 2 - (n.x + n.width / 2) * z, y: size.h / 2 - (n.y + n.height / 2) * z });
    setSel(new Set([n.id]));
  };
  /** Goes to some cards and lights them up; the rest step back. */
  const showCards = (ids: Iterable<string>, key: string | null = null) => {
    const want = new Set(ids);
    const b = rectOf(latest.current, want);
    if (!b) return;
    setLit({ key, ids: want });
    setSel(new Set());
    setEdgeSel(null);
    const pane = proof && size.w > 700 ? Math.min(560, size.w * 0.56) : 0;
    const room = { w: size.w - pane, h: size.h };
    glideOn();
    setView(fitView([b], { w: Math.max(300, room.w), h: room.h }));
  };
  const showEdges = (ids: readonly string[]) => showCards(doc.edges.filter((e) => ids.includes(e.id)).flatMap((e) => [e.fromNode, e.toNode]));
  /** Opens the file at the place a card came from, with the card still in view beside it. */
  const showProof = (p: Proof, n: CanvasNode) => {
    setProof(p);
    setLit(null);
    if (size.w > 700) {
      const free = size.w - Math.min(560, size.w * 0.56);
      const right = (n.x + n.width) * view.z + view.x;
      const left = n.x * view.z + view.x;
      if (right > free - 16 || left < 16) {
        glideOn();
        setView({ ...view, x: view.x + Math.max(20, (free - n.width * view.z) / 2) - left });
      }
    } else {
      glideOn();
      const z = Math.max(0.7, view.z);
      setView({ z, x: size.w / 2 - (n.x + n.width / 2) * z, y: size.h * 0.16 - (n.y + n.height / 2) * z });
    }
  };
  /** Goes to some cards without changing how the rest look. */
  const goTo = (ids: Iterable<string>) => {
    const b = rectOf(latest.current, new Set(ids));
    if (!b) return;
    setLit(null);
    setSel(new Set());
    glideOn();
    setView(fitView([b], size));
  };
  const putAnswer = (title: string, words: string, from: string[]) => {
    setLit(null);
    const body = words.replace(/^#+\s*/gm, "").replace(/\*\*/g, "").trim();
    const w = 320;
    const h = Math.min(420, cardHeight(title, body, w));
    const b = bounds(doc.nodes);
    const n: CanvasNode = { id: newId(), type: "text", text: cardText(title, body), x: b ? b.x + b.width + 90 : 0, y: b ? b.y : 0, width: w, height: h, color: "6" };
    commit({ ...doc, nodes: [...doc.nodes, n], edges: [...doc.edges, ...from.filter((id) => byId.has(id)).slice(0, 12).map((id): CanvasEdge => ({ id: newId(), fromNode: n.id, toNode: id, toEnd: "none", style: "dotted" }))] });
    glideOn();
    const z = Math.max(0.6, Math.min(1, view.z));
    setView({ z, x: size.w / 2 - (n.x + w / 2) * z, y: size.h / 2 - (n.y + h / 2) * z });
    setSel(new Set([n.id]));
  };
  const start = (list: FileRecord[], begin = true) => {
    follow.current = true;
    setLit(null);
    void ai.makeCards(list, begin);
  };
  const board = useRef({ showCards, goTo, putAnswer, start });
  useEffect(() => {
    board.current = { showCards, goTo, putAnswer, start };
  });
  useEffect(
    () =>
      setOpenBoard(file.id, {
        doc: () => latest.current,
        show: (ids) => board.current.showCards(ids),
        put: (t, w, from) => board.current.putAnswer(t, w, from),
        take: (files) => {
          const good = files.filter(readableByAi);
          if (good.length) board.current.start(good, ai.ready);
        },
      }),
    [file.id, ai.ready],
  );
  const seen = ai.news?.see;
  useEffect(() => {
    if (seen) board.current.goTo(seen);
  }, [seen]);
  // A board just made from files starts reading them at once.
  const { carryOn } = ai;
  useEffect(() => {
    if (!takeStart(file.id)) return;
    follow.current = true;
    void carryOn();
  }, [file.id, carryOn]);
  // While cards arrive the whole board stays in sight, until the person moves it themselves.
  const count = doc.nodes.length;
  useEffect(() => {
    if (!follow.current || !count) return;
    glideOn();
    setView(fitView(latest.current.nodes, size));
  }, [count, size]);

  const cards = useMemo(() => cardsOn(doc), [doc]);
  const allNames = useMemo(() => (names ? namesOn(cards) : []), [names, cards]);
  const clashes = useMemo(() => doc.edges.filter((e) => e.found === "clash"), [doc.edges]);
  const clashing = useMemo(() => new Set(clashes.flatMap((e) => [e.fromNode, e.toNode])), [clashes]);
  /** Files on the board that nobody has read into cards yet. */
  const unread = useMemo(() => {
    const read = new Set(cards.flatMap((c) => (c.info?.proof ? [c.info.proof.id] : [])));
    return doc.nodes.flatMap((n) => (n.type === "file" && n.crateId && !read.has(n.crateId) ? (snapshot.files.find((f) => f.id === n.crateId && !f.trashedAt && readableByAi(f)) ?? []) : []));
  }, [cards, doc.nodes, snapshot.files]);
  const matches = query.trim() ? doc.nodes.filter((n) => nodeText(n).toLowerCase().includes(query.trim().toLowerCase()) || (n.type === "file" && (fileFor(n)?.name ?? "").toLowerCase().includes(query.trim().toLowerCase()))) : [];

  const onKey = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).closest("input,textarea")) return;
    const mod = e.metaKey || e.ctrlKey;
    if (e.key === "Delete" || e.key === "Backspace") removeSelection();
    else if (mod && e.key.toLowerCase() === "z") (e.shiftKey ? redo : undo)();
    else if (mod && e.key.toLowerCase() === "y") redo();
    else if (mod && e.key.toLowerCase() === "d") duplicate();
    else if (mod && e.key.toLowerCase() === "a") setSel(new Set(doc.nodes.map((n) => n.id)));
    else if (mod && e.key.toLowerCase() === "g") groupSelection();
    else if (e.key === "Escape") {
      setLit(null);
      setSel(new Set());
      setEdgeSel(null);
    }
    else if (e.key === "Enter" && sel.size === 1) setEditing([...sel][0]!);
    else if (e.key.startsWith("Arrow") && sel.size) {
      const step = e.shiftKey ? 40 : 10;
      const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
      const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
      patchNodes(sel, (n) => ({ ...n, x: n.x + dx, y: n.y + dy }));
    } else if (e.key === "1" && e.shiftKey) fit(doc.nodes);
    else if (e.key === "2" && e.shiftKey) fit(doc.nodes.filter((n) => sel.has(n.id)));
    else if ((e.key === "=" || e.key === "+") && !mod) zoomBy(1.2);
    else if (e.key === "-" && !mod) zoomBy(1 / 1.2);
    else return;
    e.preventDefault();
  };

  const selected = doc.nodes.filter((n) => sel.has(n.id));
  const edge = edgeSel ? doc.edges.find((e) => e.id === edgeSel) : undefined;
  /** Some of the board is out of sight, so the small map is of use. */
  const beyond = (() => {
    const b = bounds(doc.nodes);
    return !!b && (b.x * view.z + view.x < -8 || b.y * view.z + view.y < -8 || (b.x + b.width) * view.z + view.x > size.w + 8 || (b.y + b.height) * view.z + view.y > size.h + 8);
  })();
  // Far out, the dots are spaced wider so they stay a quiet background.
  const dots = view.z < 0.2 ? 192 : view.z < 0.36 ? 96 : view.z < 0.7 ? 48 : 24;
  const connecting = drag?.kind === "connect" ? drag : null;
  const marquee = drag?.kind === "marquee" ? drag : null;

  return (
    <ViewerFrame
      toolbar={
        <>
          <SaveStatus session={session} sep />
          <Menu>
            <MenuTrigger asChild>
              <Button size="sm" variant="primary" icon={<Sparkles size={14} aria-hidden />}>
                Make cards
              </Button>
            </MenuTrigger>
            <MenuContent align="start" label="Make cards">
              {unread.length ? (
                <MenuItem icon={<LayoutGrid size={14} aria-hidden />} disabled={!!ai.work} onSelect={() => start(unread)}>
                  {unread.length === 1 ? `Cards from ${unread[0]!.name.length > 26 ? `${unread[0]!.name.slice(0, 24)}…` : unread[0]!.name}` : `Cards from the ${unread.length} files here`}
                </MenuItem>
              ) : null}
              <MenuItem icon={<FilePlus2 size={14} aria-hidden />} disabled={!!ai.work} onSelect={() => setAsking("cards")}>
                Cards from files…
              </MenuItem>
              <MenuItem icon={<GitFork size={14} aria-hidden />} disabled={!!ai.work} onSelect={() => setAsking("map")}>
                Mind map of a file…
              </MenuItem>
              {cards.length > 2 ? (
                <>
                  <MenuSeparator />
                  <MenuItem icon={<MessageCircleQuestion size={14} aria-hidden />} onSelect={() => setPrefs({ assistant: true, inspector: false })}>
                    Ask this board
                  </MenuItem>
                  <MenuItem icon={<GitFork size={14} aria-hidden />} disabled={!!ai.work} onSelect={() => void ai.mapAll()}>
                    Mind map of this board
                  </MenuItem>
                  <MenuItem icon={<GitCompareArrows size={14} aria-hidden />} disabled={!!ai.work} onSelect={() => void ai.compare()}>
                    Compare the cards again
                  </MenuItem>
                  <MenuItem icon={<LayoutGrid size={14} aria-hidden />} onSelect={() => (ai.tidy(), window.setTimeout(() => fit(latest.current.nodes), 60))}>
                    Tidy up
                  </MenuItem>
                </>
              ) : null}
            </MenuContent>
          </Menu>
          {cards.length ? (
            <Menu>
              <MenuTrigger asChild>
                <Button size="sm" variant="ghost">
                  Turn into <ChevronDown size={12} aria-hidden />
                </Button>
              </MenuTrigger>
              <MenuContent align="start" label="Turn this board into">
                <MenuItem icon={<FileType2 size={14} aria-hidden />} disabled={!!ai.work} onSelect={() => void ai.turnInto("docx")}>
                  Word report
                </MenuItem>
                <MenuItem icon={<Presentation size={14} aria-hidden />} disabled={!!ai.work} onSelect={() => void ai.turnInto("pptx")}>
                  PowerPoint slides
                </MenuItem>
                <MenuItem icon={<FileSpreadsheet size={14} aria-hidden />} onSelect={() => void ai.turnInto("xlsx")}>
                  Excel list
                </MenuItem>
              </MenuContent>
            </Menu>
          ) : null}
          {cards.some((c) => c.info) ? (
            <IconButton label="People, amounts and dates" size="sm" aria-pressed={names} onClick={() => setNames((v) => !v)}>
              <Tags size={14} aria-hidden />
            </IconButton>
          ) : null}
          <Sep />
          <IconButton label="Add a note card (or double-click the board)" size="sm" onClick={() => addText()}>
            <StickyNote size={14} aria-hidden />
          </IconButton>
          <IconButton label="Add files from your library" size="sm" onClick={() => setPicking({})}>
            <FilePlus2 size={14} aria-hidden />
          </IconButton>
          <IconButton label="Add a web link" size="sm" onClick={() => setLinking(true)}>
            <Link2 size={14} aria-hidden />
          </IconButton>
          <IconButton label="Group the selected cards (⌘G)" size="sm" disabled={!sel.size} onClick={groupSelection}>
            <Frame size={14} aria-hidden />
          </IconButton>
          <Sep />
          <IconButton label="Undo (⌘Z)" size="sm" disabled={!past.length} onClick={undo}>
            <Undo2 size={14} aria-hidden />
          </IconButton>
          <IconButton label="Redo (⇧⌘Z)" size="sm" disabled={!future.length} onClick={redo}>
            <Redo2 size={14} aria-hidden />
          </IconButton>
          <span className="flex-1" />
          <label className="flex h-7 items-center gap-1.5 rounded-sm border border-line bg-surface px-2">
            <Search size={13} aria-hidden className="text-ink-3" />
            <span className="sr-only">Search this board</span>
            <input
              value={query}
              onChange={(e) => (setQuery(e.target.value), setHit(0))}
              onKeyDown={(e) => {
                if (e.key === "Enter" && matches.length) {
                  jumpTo(matches[hit % matches.length]!);
                  setHit((h) => h + 1);
                }
              }}
              placeholder="Search cards"
              className="w-32 bg-transparent text-xs outline-none"
            />
            {query.trim() ? <span className="text-2xs text-ink-3">{matches.length}</span> : null}
          </label>
        </>
      }
    >
      <div className="relative flex h-full min-h-0 flex-col">
        <ConflictNotice session={session} onReload={onReload} />
        {dropped ? <ViewerNotice tone="warn">{dropped} card{dropped === 1 ? "" : "s"} or connection{dropped === 1 ? "" : "s"} in this file couldn&apos;t be read and will be left out when it&apos;s saved.</ViewerNotice> : null}
        <div
          ref={boxRef}
          tabIndex={0}
          role="application"
          data-board={file.id}
          aria-label={`Board ${file.name}: ${doc.nodes.length} cards, ${doc.edges.length} connections. Double-click to add a card, drag to pan, Shift-drag to select.`}
          onPointerDown={onBoardDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onDoubleClick={(e) => e.target === e.currentTarget && addText(toWorld(e.clientX, e.clientY))}
          onKeyDown={onKey}
          className={cx("relative min-h-0 flex-1 touch-none overflow-hidden bg-sunken/60 outline-none", drag?.kind === "pan" ? "cursor-grabbing" : "cursor-default")}
          style={{ backgroundImage: "radial-gradient(circle, var(--border-strong) 1px, transparent 1px)", backgroundSize: `${dots * view.z}px ${dots * view.z}px`, backgroundPosition: `${view.x}px ${view.y}px`, ...(glide ? { transition: "background-position 520ms cubic-bezier(0.22,1,0.36,1), background-size 520ms cubic-bezier(0.22,1,0.36,1)" } : {}) }}
        >
          <div className={cx("pointer-events-none absolute left-0 top-0 origin-top-left", glide && "transition-transform duration-[520ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none")} style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }}>
            {/* Groups first, under everything. */}
            {doc.nodes
              .filter((n) => n.type === "group")
              .map((n) => (
                <Card key={n.id} node={n} selected={sel.has(n.id)} editing={editing === n.id} matched={!!query.trim() && matches.includes(n)} file={null} onDown={onNodeDown} onEdit={() => setEditing(n.id)} onDone={(patch) => (setEditing(null), patch && patchNodes(new Set([n.id]), (x) => ({ ...x, ...patch }) as CanvasNode))} onResize={(e) => (e.stopPropagation(), startDrag(e, { kind: "resize", sx: e.clientX, sy: e.clientY, base: doc, id: n.id }))} onConnect={(e, side) => (e.stopPropagation(), startDrag(e, { kind: "connect", from: n.id, side, ...anchor(n, side) }))} onOpen={() => {}} />
              ))}
            <svg className="pointer-events-none absolute left-0 top-0 overflow-visible" width="1" height="1" aria-hidden>
              {doc.edges.map((e) => {
                const a = byId.get(e.fromNode);
                const b = byId.get(e.toNode);
                if (!a || !b) return null;
                const [fs, ts] = bestSides(a, b);
                const p = edgePath(a, e.fromSide ?? fs, b, e.toSide ?? ts);
                const colour = colourOf(e.color) ?? "var(--text-3)";
                const on = edgeSel === e.id;
                return (
                  <g key={e.id} className="transition-opacity" opacity={lit && !(lit.ids.has(e.fromNode) && lit.ids.has(e.toNode)) ? 0.15 : 1}>
                    <path
                      d={p.d}
                      stroke="transparent"
                      strokeWidth={14 / view.z}
                      fill="none"
                      className="pointer-events-auto cursor-pointer"
                      onPointerDown={(ev) => {
                        ev.stopPropagation();
                        setEdgeSel(e.id);
                        setSel(new Set());
                        boxRef.current?.focus({ preventScroll: true });
                      }}
                    />
                    <path d={p.d} stroke={on ? "var(--accent)" : colour} strokeWidth={on ? 3 : 2} fill="none" strokeDasharray={e.style === "dashed" ? "8 6" : e.style === "dotted" ? "2 5" : undefined} strokeLinecap="round" />
                    {(e.toEnd ?? "arrow") === "arrow" ? <Arrow at={p.end} colour={on ? "var(--accent)" : colour} /> : null}
                    {e.fromEnd === "arrow" ? <Arrow at={p.start} colour={on ? "var(--accent)" : colour} /> : null}
                  </g>
                );
              })}
              {connecting ? (
                <path d={`M${anchor(byId.get(connecting.from)!, connecting.side).x},${anchor(byId.get(connecting.from)!, connecting.side).y} L${connecting.x},${connecting.y}`} stroke="var(--accent)" strokeWidth={2} strokeDasharray="6 4" fill="none" />
              ) : null}
              {marquee ? <rect x={Math.min(marquee.x0, marquee.x)} y={Math.min(marquee.y0, marquee.y)} width={Math.abs(marquee.x - marquee.x0)} height={Math.abs(marquee.y - marquee.y0)} fill="color-mix(in srgb, var(--accent) 10%, transparent)" stroke="var(--accent)" strokeWidth={1 / view.z} /> : null}
            </svg>
            {doc.nodes
              .filter((n) => n.type !== "group")
              .map((n) => (
                <Card
                  key={n.id}
                  node={n}
                  selected={sel.has(n.id)}
                  editing={editing === n.id}
                  matched={!!query.trim() && matches.includes(n)}
                  file={fileFor(n)}
                  dim={!!lit && !lit.ids.has(n.id)}
                  clash={clashing.has(n.id)}
                  onProof={(p) => showProof(p, n)}
                  folder={n.type === "file" ? folderPath(fm, fileFor(n)?.folderId ?? null).map((x) => x.name).join(" / ") || "Files" : undefined}
                  onDown={onNodeDown}
                  onEdit={() => setEditing(n.id)}
                  onDone={(patch) => {
                    setEditing(null);
                    if (patch) patchNodes(new Set([n.id]), (x) => ({ ...x, ...patch }) as CanvasNode);
                  }}
                  onResize={(e) => (e.stopPropagation(), startDrag(e, { kind: "resize", sx: e.clientX, sy: e.clientY, base: doc, id: n.id }))}
                  onConnect={(e, side) => (e.stopPropagation(), startDrag(e, { kind: "connect", from: n.id, side, ...anchor(n, side) }))}
                  onOpen={() => {
                    const f = fileFor(n);
                    if (f && fileActive(fm, f)) navigate(fileHref(f.id));
                    else toast.show({ message: "That file isn't in your library any more.", tone: "danger" });
                  }}
                />
              ))}
            {doc.edges.map((e) => {
              if (!e.label) return null;
              const a = byId.get(e.fromNode);
              const b = byId.get(e.toNode);
              if (!a || !b) return null;
              const [fs, ts] = bestSides(a, b);
              const { mid } = edgePath(a, e.fromSide ?? fs, b, e.toSide ?? ts);
              return (
                <button
                  key={e.id}
                  type="button"
                  onPointerDown={(ev) => (ev.stopPropagation(), setEdgeSel(e.id), setSel(new Set()))}
                  className={cx("pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full border bg-surface px-2 py-0.5 text-xs shadow-1", edgeSel === e.id ? "border-accent text-accent" : e.found === "clash" ? "border-danger/50 font-medium text-danger" : "border-line text-ink-2", lit && !(lit.ids.has(e.fromNode) && lit.ids.has(e.toNode)) && "opacity-15")}
                  style={{ left: mid.x, top: mid.y }}
                >
                  {e.label}
                </button>
              );
            })}
          </div>

          {doc.nodes.length === 0 ? (
            <div className="pointer-events-none absolute inset-0 grid place-items-center">
              <div className="pointer-events-auto mx-4 max-w-md rounded-xl bg-surface p-6 text-center shadow-2" onPointerDown={(e) => e.stopPropagation()}>
                <span className="mx-auto grid size-11 place-items-center rounded-xl bg-accent/10 text-accent">
                  <LayoutGrid size={21} aria-hidden />
                </span>
                <p className="mt-3 text-lg font-semibold tracking-[-0.015em] text-ink">Drop your files here</p>
                <p className="mx-auto mt-1.5 max-w-[42ch] text-sm leading-relaxed text-ink-2">AI breaks each one into short cards. Press a card and the file opens at the exact place it came from. Things that don&apos;t agree are marked in red.</p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  <Button variant="primary" icon={<Sparkles size={14} aria-hidden />} onClick={() => setAsking("cards")}>
                    Choose files
                  </Button>
                  <Button icon={<StickyNote size={14} aria-hidden />} onClick={() => addText()}>
                    Write a note
                  </Button>
                </div>
              </div>
            </div>
          ) : null}

          {/* Actions for what's selected. */}
          {edge ? (
            <EdgeBar edge={edge} onChange={(p) => patchEdge(edge.id, p)} onDelete={removeSelection} />
          ) : selected.length ? (
            <div className="absolute left-1/2 top-3 flex -translate-x-1/2 items-center gap-1 rounded-md bg-surface px-1.5 py-1 shadow-2" onPointerDown={(e) => e.stopPropagation()}>
              <span className="px-1 text-xs text-ink-3">{selected.length} selected</span>
              <Swatches value={selected[0]?.color} onPick={(c) => patchNodes(sel, (n) => ({ ...n, color: c }))} />
              {selected.length > 1 ? (
                <>
                  <IconButton label="Align left edges" size="xs" onClick={() => align("left")}>
                    <AlignHorizontalJustifyStart size={13} aria-hidden />
                  </IconButton>
                  <IconButton label="Align top edges" size="xs" onClick={() => align("top")}>
                    <AlignVerticalJustifyStart size={13} aria-hidden />
                  </IconButton>
                  <Menu>
                    <MenuTrigger asChild>
                      <Button size="xs" variant="ghost">
                        Distribute
                      </Button>
                    </MenuTrigger>
                    <MenuContent label="Distribute">
                      <MenuItem disabled={selected.length < 3} onSelect={() => align("hspace")}>
                        Space evenly across
                      </MenuItem>
                      <MenuItem disabled={selected.length < 3} onSelect={() => align("vspace")}>
                        Space evenly down
                      </MenuItem>
                    </MenuContent>
                  </Menu>
                </>
              ) : null}
              <IconButton label="Group (⌘G)" size="xs" onClick={groupSelection}>
                <Frame size={13} aria-hidden />
              </IconButton>
              <IconButton label="Duplicate (⌘D)" size="xs" onClick={duplicate}>
                <Copy size={13} aria-hidden />
              </IconButton>
              <IconButton label="Remove from the board (files stay in your library)" size="xs" onClick={removeSelection}>
                <Trash2 size={13} aria-hidden />
              </IconButton>
            </div>
          ) : null}

          {names ? <NamesPane names={allNames} clashes={clashes.map((e) => ({ id: e.id, label: e.label ?? "Two cards" }))} picked={lit?.key ?? null} onPick={(key, ids) => (key ? showCards(ids, key) : setLit(null))} onClash={(id) => showEdges([id])} onClose={() => setNames(false)} /> : null}
          <WorkStrip ai={ai} todo={doc.todo ?? []} onShow={showEdges} {...(proof && size.w > 700 ? { free: size.w - Math.min(560, size.w * 0.56) } : {})} />

          <div className={cx("crate-solid absolute bottom-3 z-10 flex items-center gap-0.5 rounded-lg bg-raised px-1 py-1 text-xs text-ink-2 shadow-2", proof ? "left-3" : "right-3")} onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
            <IconButton label="Zoom out (−)" size="sm" onClick={() => zoomBy(1 / 1.2)}>
              <Minus size={14} aria-hidden />
            </IconButton>
            <Menu>
              <MenuTrigger asChild>
                <Button size="sm" variant="ghost" className="min-w-[52px] tabular-nums" aria-label={`Zoom: ${Math.round(view.z * 100)}%`}>
                  {Math.round(view.z * 100)}%
                </Button>
              </MenuTrigger>
              <MenuContent align="end" label="Zoom">
                <MenuItem icon={<Maximize size={14} aria-hidden />} onSelect={() => fit(doc.nodes)}>
                  Show everything (⇧1)
                </MenuItem>
                <MenuItem disabled={!sel.size} onSelect={() => fit(selected)}>
                  Zoom to selection (⇧2)
                </MenuItem>
                <MenuItem onSelect={() => zoomBy(1 / view.z)}>Actual size</MenuItem>
                <MenuItem icon={<MapIcon size={14} aria-hidden />} onSelect={() => setMinimap((m) => !m)}>
                  {minimap ? "Hide the small map" : "Show the small map"}
                </MenuItem>
              </MenuContent>
            </Menu>
            <IconButton label="Zoom in (+)" size="sm" onClick={() => zoomBy(1.2)}>
              <Plus size={14} aria-hidden />
            </IconButton>
          </div>
          {minimap && !proof && beyond ? <Minimap doc={doc} view={view} size={size} onJump={(x, y) => setView({ ...view, x: size.w / 2 - x * view.z, y: size.h / 2 - y * view.z })} /> : null}
        </div>
        {proof ? (
          <ProofPane
            proof={proof}
            file={snapshot.files.find((f) => f.id === proof.id && !f.trashedAt) ?? snapshot.files.find((f) => f.name === proof.name && !f.trashedAt) ?? null}
            onOpen={() => {
              const f = snapshot.files.find((x) => x.id === proof.id && !x.trashedAt) ?? snapshot.files.find((x) => x.name === proof.name && !x.trashedAt);
              if (!f) return;
              askSpot(f.id, proofSpot(proof));
              navigate(fileHref(f.id));
            }}
            onClose={() => setProof(null)}
          />
        ) : null}
      </div>
      {asking ? (
        <PickFiles
          title={asking === "map" ? "Make a mind map of a file" : "Make cards from files"}
          many={asking === "cards"}
          action={asking === "map" ? "Make a mind map" : "Make cards"}
          accept={asking === "map" ? mappable : readableByAi}
          onPick={(fs) => {
            if (asking === "cards") start(fs);
            else if (fs[0]) {
              follow.current = true;
              void ai.makeMap(fs[0]);
            }
          }}
          onClose={() => setAsking(null)}
        />
      ) : null}
      {picking ? <FilePicker exclude={file.id} onClose={() => setPicking(null)} onPick={(files) => (addFiles(files, picking.at), setPicking(null))} /> : null}
      {linking ? <LinkDialog onClose={() => setLinking(false)} onAdd={(u) => (addLink(u), setLinking(false))} /> : null}
    </ViewerFrame>
  );
}

const mappable = (f: FileRecord) => readableByAi(f) && !(f.formatId in SHEET_FORMATS);

/** Everything at once, or, where that would be too small to read, the first frame at a size that can be read. */
export function openingView(nodes: readonly CanvasNode[], size: { w: number; h: number }) {
  const all = fitView(nodes, size);
  if (all.z >= 0.34 || size.w > 700) return all;
  const first = [...(nodes.some((n) => n.type === "group") ? nodes.filter((n) => n.type === "group") : nodes)].sort((a, b) => a.x + a.y - b.x - b.y)[0]!;
  const z = clampZ(Math.min(1, Math.max(0.5, (size.w - 24) / first.width)));
  return { z, x: 12 - first.x * z, y: 40 - first.y * z };
}
export function fitView(nodes: readonly Rect[], size: { w: number; h: number }) {
  const b = bounds(nodes);
  if (!b) return { x: size.w / 2, y: size.h / 2, z: 1 };
  const z = clampZ(Math.min(1, (size.w - 80) / b.width, (size.h - 80) / b.height));
  return { z, x: size.w / 2 - (b.x + b.width / 2) * z, y: size.h / 2 - (b.y + b.height / 2) * z };
}

export function Arrow({ at, colour }: { at: { x: number; y: number; angle: number }; colour: string }) {
  const s = 10;
  const a = at.angle;
  const p = (da: number) => `${at.x - s * Math.cos(a + da)},${at.y - s * Math.sin(a + da)}`;
  return <polygon points={`${at.x},${at.y} ${p(0.45)} ${p(-0.45)}`} fill={colour} />;
}

function Swatches({ value, onPick }: { value?: string; onPick: (c: string | undefined) => void }) {
  return (
    <span className="flex items-center gap-0.5 px-1" role="group" aria-label="Colour">
      <button type="button" aria-label="No colour" aria-pressed={!value} onClick={() => onPick(undefined)} className={cx("size-4 rounded-full border border-line bg-surface", !value && "ring-2 ring-accent/50")} />
      {COLOURS.map((c) => (
        <button key={c} type="button" aria-label={`Colour ${c}`} aria-pressed={value === c} onClick={() => onPick(c)} className={cx("size-4 rounded-full", value === c && "ring-2 ring-accent/50 ring-offset-1")} style={{ background: colourOf(c)! }} />
      ))}
    </span>
  );
}

function EdgeBar({ edge, onChange, onDelete }: { edge: CanvasEdge; onChange: (p: Partial<CanvasEdge>) => void; onDelete: () => void }) {
  const [label, setLabel] = useState(edge.label ?? "");
  const dir = edge.fromEnd === "arrow" && (edge.toEnd ?? "arrow") === "arrow" ? "both" : (edge.toEnd ?? "arrow") === "arrow" ? "one" : "none";
  return (
    <div className="absolute left-1/2 top-3 flex -translate-x-1/2 flex-wrap items-center gap-1.5 rounded-md bg-surface px-2 py-1 shadow-2" onPointerDown={(e) => e.stopPropagation()}>
      <input
        aria-label="Connection label"
        list="crate-relations"
        value={label}
        placeholder="Label, e.g. depends on"
        onChange={(e) => setLabel(e.target.value)}
        onBlur={() => label !== (edge.label ?? "") && onChange({ label: label.trim() || undefined })}
        onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
        className="h-7 w-44 rounded-sm border border-line bg-surface px-2 text-xs outline-none focus-visible:shadow-focus"
      />
      <datalist id="crate-relations">
        {RELATION_LABELS.map((l) => (
          <option key={l} value={l} />
        ))}
      </datalist>
      <select aria-label="Direction" value={dir} onChange={(e) => onChange(e.target.value === "both" ? { fromEnd: "arrow", toEnd: "arrow" } : e.target.value === "one" ? { fromEnd: "none", toEnd: "arrow" } : { fromEnd: "none", toEnd: "none" })} className="h-7 rounded-sm border border-line bg-surface px-1 text-xs">
        <option value="one">→ One way</option>
        <option value="both">↔ Both ways</option>
        <option value="none">— No arrows</option>
      </select>
      <select aria-label="Line style" value={edge.style ?? "solid"} onChange={(e) => onChange({ style: e.target.value === "solid" ? undefined : (e.target.value as CanvasEdge["style"]) })} className="h-7 rounded-sm border border-line bg-surface px-1 text-xs">
        <option value="solid">Solid</option>
        <option value="dashed">Dashed</option>
        <option value="dotted">Dotted</option>
      </select>
      <Swatches value={edge.color} onPick={(c) => onChange({ color: c })} />
      <IconButton label="Delete connection" size="xs" onClick={onDelete}>
        <Trash2 size={13} aria-hidden />
      </IconButton>
    </div>
  );
}

export function Card({
  node: n,
  selected,
  editing,
  matched,
  file,
  folder,
  dim = false,
  clash = false,
  onDown,
  onEdit,
  onDone,
  onResize,
  onConnect,
  onOpen,
  onProof,
}: {
  node: CanvasNode;
  selected: boolean;
  editing: boolean;
  matched: boolean;
  file: FileRecord | null;
  folder?: string;
  /** Other cards are lit up. */
  dim?: boolean;
  /** Another card says something else. */
  clash?: boolean;
  onDown: (e: ReactPointerEvent, n: CanvasNode) => void;
  onEdit: () => void;
  onDone: (patch: Partial<CanvasNode> | null) => void;
  onResize: (e: ReactPointerEvent) => void;
  onConnect: (e: ReactPointerEvent, side: Side) => void;
  onOpen: () => void;
  onProof?: (p: Proof) => void;
}) {
  const colour = colourOf(n.color);
  const group = n.type === "group";
  const [draft, setDraft] = useState(n.type === "text" ? n.text : group ? (n.label ?? "") : "");
  const words = cardWords(n.type === "text" ? n.text : "");
  const ring = selected ? "ring-2 ring-accent" : matched ? "ring-2 ring-[rgb(245_165_36)]" : "";
  return (
    <div
      className={cx("pointer-events-auto absolute select-none rounded-lg", group ? "border-2 border-dashed" : "crate-card border bg-surface shadow-1 transition-opacity duration-200", dim && "opacity-20", ring)}
      style={{ left: n.x, top: n.y, width: n.width, height: n.height, borderColor: colour ?? (group ? "var(--border-strong)" : clash ? "color-mix(in srgb, var(--danger) 45%, transparent)" : "var(--border-subtle)"), background: group ? (colour ? `color-mix(in srgb, ${colour} 6%, transparent)` : "color-mix(in srgb, var(--text) 3%, transparent)") : undefined }}
      onPointerDown={(e) => onDown(e, n)}
      onDoubleClick={(e) => {
        e.stopPropagation();
        if (n.type === "file") onOpen();
        else if (n.type === "text" || group) onEdit();
      }}
    >
      {colour && !group ? <span aria-hidden className="absolute inset-x-0 top-0 h-1 rounded-t-lg" style={{ background: colour }} /> : null}
      {group ? (
        editing ? (
          <input
            autoFocus
            aria-label="Group name"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onPointerDown={(e) => e.stopPropagation()}
            onBlur={() => onDone({ label: draft.trim() || undefined })}
            onKeyDown={(e) => (e.key === "Enter" || e.key === "Escape") && (e.currentTarget as HTMLInputElement).blur()}
            className="absolute -top-8 left-0 h-7 rounded-sm border border-line bg-surface px-2 text-sm outline-none"
          />
        ) : (
          <span className="absolute -top-7 left-1 whitespace-nowrap text-sm font-medium text-ink-2">{n.label || "Group"}</span>
        )
      ) : n.type === "text" ? (
        editing ? (
          <textarea
            autoFocus
            aria-label="Card text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onPointerDown={(e) => e.stopPropagation()}
            onBlur={() => onDone(draft === n.text ? null : { text: draft, ...(n.card ? { card: { ...n.card, odd: [...strangeNumbers(draft, `${n.text} ${n.card.proof?.quote ?? ""}`)] } } : {}) })}
            onKeyDown={(e) => e.key === "Escape" && (e.currentTarget as HTMLTextAreaElement).blur()}
            className="size-full resize-none rounded-lg bg-transparent p-3 text-sm text-ink outline-none"
          />
        ) : n.text && (n.card || /^\*\*[^\n]+\*\*(\n|$)/.test(n.text)) ? (
          <div className="flex size-full flex-col gap-1 p-3 pt-2.5">
            <div data-scroll className="min-h-0 flex-1 overflow-auto break-words text-sm leading-[19px]">
              <p className="flex items-start gap-1.5 font-semibold leading-5 text-ink">
                {n.card && kindIcon(n.card.kind) ? <span className="mt-1 shrink-0 text-accent">{kindIcon(n.card.kind)}</span> : null}
                <span className="min-w-0">{words.title}</span>
              </p>
              {words.body ? <p className="mt-1 whitespace-pre-wrap text-ink-2">{words.body}</p> : null}
            </div>
            {n.card ? <CardProof info={n.card} clash={clash} onProof={(p) => onProof?.(p)} /> : null}
          </div>
        ) : (
          <div data-scroll className="size-full overflow-auto whitespace-pre-wrap break-words p-3 text-sm text-ink">{n.text || <span className="text-ink-3">Double-click to write</span>}</div>
        )
      ) : n.type === "file" ? (
        <div className="flex size-full flex-col justify-center gap-1 p-3">
          <div className="flex min-w-0 items-center gap-2">
            {file ? <FileTypeIcon ext={file.name.split(".").pop() ?? ""} family={getFormat(file.formatId).family} size={28} /> : null}
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium text-ink">{file?.name ?? n.file.split("/").pop()}</span>
              <span className="block truncate text-xs text-ink-3">{file ? `${folder} · ${getFormat(file.formatId).kind}` : "Not in your library"}</span>
            </span>
          </div>
          <span className="text-2xs text-ink-3">Double-click to open</span>
        </div>
      ) : (
        <div className="flex size-full flex-col justify-center gap-1 p-3">
          <span className="truncate text-sm font-medium text-ink">{hostOf(n.url)}</span>
          <span className="truncate text-xs text-ink-3">{n.url}</span>
          {isSafeUrl(n.url) ? (
            <a href={n.url} target="_blank" rel="noopener noreferrer" onPointerDown={(e) => e.stopPropagation()} className="inline-flex items-center gap-1 text-xs text-accent hover:underline">
              Open <ExternalLink size={11} aria-hidden />
            </a>
          ) : null}
        </div>
      )}
      {selected && !editing ? (
        <>
          {SIDES.map((s) => (
            <span
              key={s}
              role="button"
              aria-label={`Connect from the ${s} edge`}
              title="Drag to another card to connect, or to empty space for a new card"
              onPointerDown={(e) => onConnect(e, s)}
              className={cx(
                "absolute z-10 size-3 cursor-crosshair rounded-full border-2 border-accent bg-surface",
                s === "top" && "-top-1.5 left-1/2 -translate-x-1/2",
                s === "bottom" && "-bottom-1.5 left-1/2 -translate-x-1/2",
                s === "left" && "-left-1.5 top-1/2 -translate-y-1/2",
                s === "right" && "-right-1.5 top-1/2 -translate-y-1/2",
              )}
            />
          ))}
          <span role="button" aria-label="Resize" onPointerDown={onResize} className="absolute -bottom-1 -right-1 z-10 size-3 cursor-nwse-resize rounded-sm border-2 border-accent bg-surface" />
        </>
      ) : null}
    </div>
  );
}

const hostOf = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return u;
  }
};

function Minimap({ doc, view, size, onJump }: { doc: CanvasDoc; view: { x: number; y: number; z: number }; size: { w: number; h: number }; onJump: (x: number, y: number) => void }) {
  const W = 180;
  const H = 120;
  const vp = { x: -view.x / view.z, y: -view.y / view.z, width: size.w / view.z, height: size.h / view.z };
  const b = bounds([...doc.nodes, vp])!;
  const s = Math.min(W / b.width, H / b.height);
  const ox = (W - b.width * s) / 2 - b.x * s;
  const oy = (H - b.height * s) / 2 - b.y * s;
  return (
    <svg
      width={W}
      height={H}
      role="img"
      aria-label="Minimap. Click to move there."
      className="absolute bottom-14 right-3 cursor-pointer rounded-md bg-surface/90 shadow-2 max-md:hidden"
      onPointerDown={(e) => {
        e.stopPropagation();
        const r = e.currentTarget.getBoundingClientRect();
        onJump((e.clientX - r.left - ox) / s, (e.clientY - r.top - oy) / s);
      }}
    >
      {doc.nodes.map((n) => (
        <rect key={n.id} x={n.x * s + ox} y={n.y * s + oy} width={Math.max(2, n.width * s)} height={Math.max(2, n.height * s)} rx={2} fill={n.type === "group" ? "none" : (colourOf(n.color) ?? "var(--text-3)")} stroke={n.type === "group" ? "var(--text-3)" : "none"} opacity={0.6} />
      ))}
      <rect x={vp.x * s + ox} y={vp.y * s + oy} width={vp.width * s} height={vp.height * s} fill="none" stroke="var(--accent)" strokeWidth={1.5} />
    </svg>
  );
}

function FilePicker({ exclude, onClose, onPick }: { exclude: string; onClose: () => void; onPick: (files: FileRecord[]) => void }) {
  const { snapshot } = useLibrary();
  const fm = useMemo(() => folderMap(snapshot.folders), [snapshot.folders]);
  const [q, setQ] = useState("");
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const files = snapshot.files.filter((f) => f.id !== exclude && fileActive(fm, f) && f.name.toLowerCase().includes(q.trim().toLowerCase())).sort((a, b) => b.modifiedAt - a.modifiedAt).slice(0, 200);
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Add files to the board"
      description="Cards point at your files; nothing is moved or copied."
      width={560}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!chosen.size} onClick={() => onPick(snapshot.files.filter((f) => chosen.has(f.id)))}>
            Add {chosen.size || ""}
          </Button>
        </>
      }
    >
      <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search files" aria-label="Search files" className="mb-2 h-8 w-full rounded-sm border border-line bg-surface px-2 text-sm outline-none focus-visible:shadow-focus" />
      <ul className="max-h-[50vh] divide-y divide-line-subtle overflow-auto rounded-md border border-line-subtle">
        {files.map((f) => (
          <li key={f.id}>
            <label className="flex cursor-pointer items-center gap-2 px-3 py-1.5 text-sm hover:bg-sunken">
              <input type="checkbox" checked={chosen.has(f.id)} onChange={() => setChosen((c) => (c.has(f.id) ? new Set([...c].filter((x) => x !== f.id)) : new Set([...c, f.id])))} className="accent-[var(--accent)]" />
              <FileTypeIcon ext={f.name.split(".").pop() ?? ""} family={getFormat(f.formatId).family} size={18} />
              <span className="min-w-0 flex-1 truncate">{f.name}</span>
              <span className="truncate text-xs text-ink-3">{folderPath(fm, f.folderId).map((x) => x.name).join(" / ") || "Files"}</span>
            </label>
          </li>
        ))}
        {!files.length ? <li className="p-3 text-xs text-ink-3">No files match.</li> : null}
      </ul>
    </Dialog>
  );
}

function LinkDialog({ onClose, onAdd }: { onClose: () => void; onAdd: (url: string) => void }) {
  const [url, setUrl] = useState("https://");
  const ok = isSafeUrl(url) && url.trim().length > 10;
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Add a web link"
      description="Shown as a card with the address; the page isn't loaded into Crate."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!ok} icon={<ArrowRight size={14} aria-hidden />} onClick={() => onAdd(url)}>
            Add
          </Button>
        </>
      }
    >
      <input autoFocus value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === "Enter" && ok && onAdd(url)} aria-label="Web address" className="h-9 w-full rounded-sm border border-line bg-surface px-2 text-sm outline-none focus-visible:shadow-focus" />
    </Dialog>
  );
}

