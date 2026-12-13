"use client";

import { getFormat, type FileRecord } from "@crate/file-core";
import { Button, cx, Dialog, FileTypeIcon, IconButton, Menu, MenuContent, MenuItem, MenuTrigger, useToast } from "@crate/ui";
import {
  AlignHorizontalJustifyStart,
  AlignVerticalJustifyStart,
  ArrowRight,
  Copy,
  ExternalLink,
  FilePlus2,
  Frame,
  Link2,
  Map as MapIcon,
  Maximize,
  Minus,
  Plus,
  Redo2,
  Search,
  StickyNote,
  Trash2,
  Undo2,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useLibrary } from "@/components/library/library-context";
import { useShell } from "@/components/shell/shell-context";
import { Meta, Sep, ViewerError, ViewerFrame, ViewerNotice, type ViewerProps } from "@/components/viewers/frame";
import { useDecoded } from "@/components/viewers/text-viewer";
import { anchor, bestSides, bounds, colourOf, COLOURS, edgePath, groupMembers, isSafeUrl, newId, nodeText, parseCanvas, placeNew, RELATION_LABELS, serializeCanvas, SIDES, type CanvasDoc, type CanvasEdge, type CanvasNode, type Rect, type Side } from "@/lib/canvas/model";
import { fileActive, folderMap, folderPath } from "@/lib/library/ops";
import { fileHref } from "@/lib/places";
import { ConflictNotice, RecoveryPrompt, SaveStatus, useEditorSession } from "./session";

/** A canvas file: cards for notes, files, links and groups on a board you can pan and zoom, joined by labelled connections. */
export default function CanvasEditor({ file, blob, onReload }: ViewerProps & { onReload: () => void }) {
  const d = useDecoded(blob);
  const session = useEditorSession<string>({ file, kind: "text", serialize: (t) => new Blob([t], { type: "application/json" }) });
  const [restored, setRestored] = useState<string | null>(null);

  if (d === null || session.recovery === undefined) return <p className="p-6 text-sm text-ink-3" role="status">Reading…</p>;
  if ("error" in d) return <ViewerError file={file} title="Couldn't read this canvas">{d.error}</ViewerError>;
  if (session.recovery) return <RecoveryPrompt draft={session.recovery} file={file} onChoose={(restore) => void session.resolveRecovery(restore).then((v) => setRestored(typeof v === "string" ? v : d.text))} />;
  const parsed = parseCanvas(restored ?? d.text);
  if (!parsed.ok) return <ViewerError file={file} title="Couldn't open this canvas">{parsed.message}</ViewerError>;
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
const clampZ = (z: number) => Math.min(MAX_Z, Math.max(MIN_Z, z));

function Workspace({ file, initial, dropped, session, onReload }: { file: FileRecord; initial: CanvasDoc; dropped: number; session: ReturnType<typeof useEditorSession<string>>; onReload: () => void }) {
  const { snapshot } = useLibrary();
  const { navigate } = useShell();
  const toast = useToast();
  const [doc, setDoc] = useState<CanvasDoc>(initial);
  const [past, setPast] = useState<CanvasDoc[]>([]);
  const [future, setFuture] = useState<CanvasDoc[]>([]);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [edgeSel, setEdgeSel] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [size, setSize] = useState({ w: 1000, h: 640 });
  const [view, setView] = useState(() => fitView(initial.nodes, { w: typeof window === "undefined" ? 1000 : window.innerWidth - 320, h: typeof window === "undefined" ? 640 : window.innerHeight - 200 }));
  const [drag, setDrag] = useState<Drag | null>(null);
  const [picking, setPicking] = useState<{ at?: { x: number; y: number } } | null>(null);
  const [linking, setLinking] = useState(false);
  const [query, setQuery] = useState("");
  const [hit, setHit] = useState(0);
  const [minimap, setMinimap] = useState(true);
  const boxRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<Drag | null>(null);
  const viewRef = useRef(view);
  useEffect(() => {
    viewRef.current = view;
  });

  const byId = useMemo(() => new Map(doc.nodes.map((n) => [n.id, n])), [doc.nodes]);
  const fm = useMemo(() => folderMap(snapshot.folders), [snapshot.folders]);
  const fileFor = (n: CanvasNode): FileRecord | null => (n.type !== "file" ? null : (snapshot.files.find((f) => f.id === n.crateId) ?? snapshot.files.find((f) => f.name === n.file.split("/").pop() && !f.trashedAt) ?? null));

  const commit = (next: CanvasDoc, base: CanvasDoc = doc) => {
    setPast((p) => [...p.slice(-99), base]);
    setFuture([]);
    setDoc(next);
    session.change(serializeCanvas(next));
  };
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
    const ro = new ResizeObserver(([e]) => e && setSize({ w: e.contentRect.width, h: e.contentRect.height }));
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
    commit({ nodes: doc.nodes.filter((n) => !sel.has(n.id)), edges: doc.edges.filter((e) => !sel.has(e.fromNode) && !sel.has(e.toNode)) });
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
    commit({ nodes: [...doc.nodes, ...copies], edges: [...doc.edges, ...edges] });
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
  const fit = (nodes: CanvasNode[]) => setView(fitView(nodes, size));
  const jumpTo = (n: CanvasNode) => {
    const z = Math.max(view.z, 0.8);
    setView({ z, x: size.w / 2 - (n.x + n.width / 2) * z, y: size.h / 2 - (n.y + n.height / 2) * z });
    setSel(new Set([n.id]));
  };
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
  const connecting = drag?.kind === "connect" ? drag : null;
  const marquee = drag?.kind === "marquee" ? drag : null;

  return (
    <ViewerFrame
      toolbar={
        <>
          <SaveStatus session={session} />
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
          <Sep />
          <IconButton label="Zoom out (−)" size="sm" onClick={() => zoomBy(1 / 1.2)}>
            <Minus size={14} aria-hidden />
          </IconButton>
          <Meta>{Math.round(view.z * 100)}%</Meta>
          <IconButton label="Zoom in (+)" size="sm" onClick={() => zoomBy(1.2)}>
            <Plus size={14} aria-hidden />
          </IconButton>
          <Menu>
            <MenuTrigger asChild>
              <Button size="sm" variant="ghost" icon={<Maximize size={14} aria-hidden />}>
                Fit
              </Button>
            </MenuTrigger>
            <MenuContent label="Fit">
              <MenuItem onSelect={() => fit(doc.nodes)}>Zoom to fit everything (⇧1)</MenuItem>
              <MenuItem disabled={!sel.size} onSelect={() => fit(selected)}>
                Zoom to selection (⇧2)
              </MenuItem>
              <MenuItem onSelect={() => setView({ ...view, z: 1 })}>Actual size</MenuItem>
            </MenuContent>
          </Menu>
          <IconButton label={minimap ? "Hide the minimap" : "Show the minimap"} size="sm" aria-pressed={minimap} onClick={() => setMinimap((m) => !m)}>
            <MapIcon size={14} aria-hidden />
          </IconButton>
          <span className="flex-1" />
          <label className="flex h-7 items-center gap-1.5 rounded-sm border border-line bg-surface px-2">
            <Search size={13} aria-hidden className="text-ink-3" />
            <span className="sr-only">Search this canvas</span>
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
      <div className="flex h-full min-h-0 flex-col">
        <ConflictNotice session={session} onReload={onReload} />
        {dropped ? <ViewerNotice tone="warn">{dropped} card{dropped === 1 ? "" : "s"} or connection{dropped === 1 ? "" : "s"} in this file couldn&apos;t be read and will be left out when it&apos;s saved.</ViewerNotice> : null}
        <div
          ref={boxRef}
          tabIndex={0}
          role="application"
          aria-label={`Canvas ${file.name}: ${doc.nodes.length} cards, ${doc.edges.length} connections. Double-click to add a card, drag to pan, Shift-drag to select.`}
          onPointerDown={onBoardDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onDoubleClick={(e) => e.target === e.currentTarget && addText(toWorld(e.clientX, e.clientY))}
          onKeyDown={onKey}
          className={cx("relative min-h-0 flex-1 touch-none overflow-hidden bg-sunken/60 outline-none", drag?.kind === "pan" ? "cursor-grabbing" : "cursor-default")}
          style={{ backgroundImage: "radial-gradient(circle, var(--line) 1px, transparent 1px)", backgroundSize: `${24 * view.z}px ${24 * view.z}px`, backgroundPosition: `${view.x}px ${view.y}px` }}
        >
          <div className="pointer-events-none absolute left-0 top-0 origin-top-left" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }}>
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
                const colour = colourOf(e.color) ?? "var(--ink-3)";
                const on = edgeSel === e.id;
                return (
                  <g key={e.id}>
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
                  className={cx("pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full border bg-surface px-2 py-0.5 text-xs shadow-1", edgeSel === e.id ? "border-accent text-accent" : "border-line text-ink-2")}
                  style={{ left: mid.x, top: mid.y }}
                >
                  {e.label}
                </button>
              );
            })}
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
                  folder={n.type === "file" ? folderPath(fm, fileFor(n)?.folderId ?? null).map((x) => x.name).join(" / ") || "Library" : undefined}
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
          </div>

          {doc.nodes.length === 0 ? (
            <div className="pointer-events-none absolute inset-0 grid place-items-center">
              <div className="pointer-events-auto max-w-sm rounded-lg border border-line-subtle bg-surface p-5 text-center shadow-2">
                <p className="text-sm font-medium text-ink">An empty canvas</p>
                <p className="mt-1 text-xs text-ink-2">Double-click to add a note, add files from your library, then drag from a card&apos;s edge dot to another card to connect them.</p>
                <div className="mt-3 flex justify-center gap-2">
                  <Button size="sm" icon={<StickyNote size={13} aria-hidden />} onClick={() => addText()}>
                    Note
                  </Button>
                  <Button size="sm" variant="primary" icon={<FilePlus2 size={13} aria-hidden />} onClick={() => setPicking({})}>
                    Add files
                  </Button>
                </div>
              </div>
            </div>
          ) : null}

          {/* Actions for what's selected. */}
          {edge ? (
            <EdgeBar edge={edge} onChange={(p) => patchEdge(edge.id, p)} onDelete={removeSelection} />
          ) : selected.length ? (
            <div className="absolute left-1/2 top-3 flex -translate-x-1/2 items-center gap-1 rounded-md border border-line bg-surface px-1.5 py-1 shadow-2" onPointerDown={(e) => e.stopPropagation()}>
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
              <IconButton label="Remove from canvas (files stay in your library)" size="xs" onClick={removeSelection}>
                <Trash2 size={13} aria-hidden />
              </IconButton>
            </div>
          ) : null}

          {minimap && doc.nodes.length ? <Minimap doc={doc} view={view} size={size} onJump={(x, y) => setView({ ...view, x: size.w / 2 - x * view.z, y: size.h / 2 - y * view.z })} /> : null}
        </div>
      </div>
      {picking ? <FilePicker exclude={file.id} onClose={() => setPicking(null)} onPick={(files) => (addFiles(files, picking.at), setPicking(null))} /> : null}
      {linking ? <LinkDialog onClose={() => setLinking(false)} onAdd={(u) => (addLink(u), setLinking(false))} /> : null}
    </ViewerFrame>
  );
}

function fitView(nodes: readonly Rect[], size: { w: number; h: number }) {
  const b = bounds(nodes);
  if (!b) return { x: size.w / 2, y: size.h / 2, z: 1 };
  const z = clampZ(Math.min(1, (size.w - 80) / b.width, (size.h - 80) / b.height));
  return { z, x: size.w / 2 - (b.x + b.width / 2) * z, y: size.h / 2 - (b.y + b.height / 2) * z };
}

function Arrow({ at, colour }: { at: { x: number; y: number; angle: number }; colour: string }) {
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
    <div className="absolute left-1/2 top-3 flex -translate-x-1/2 flex-wrap items-center gap-1.5 rounded-md border border-line bg-surface px-2 py-1 shadow-2" onPointerDown={(e) => e.stopPropagation()}>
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

function Card({
  node: n,
  selected,
  editing,
  matched,
  file,
  folder,
  onDown,
  onEdit,
  onDone,
  onResize,
  onConnect,
  onOpen,
}: {
  node: CanvasNode;
  selected: boolean;
  editing: boolean;
  matched: boolean;
  file: FileRecord | null;
  folder?: string;
  onDown: (e: ReactPointerEvent, n: CanvasNode) => void;
  onEdit: () => void;
  onDone: (patch: Partial<CanvasNode> | null) => void;
  onResize: (e: ReactPointerEvent) => void;
  onConnect: (e: ReactPointerEvent, side: Side) => void;
  onOpen: () => void;
}) {
  const colour = colourOf(n.color);
  const group = n.type === "group";
  const [draft, setDraft] = useState(n.type === "text" ? n.text : group ? (n.label ?? "") : "");
  const ring = selected ? "ring-2 ring-accent" : matched ? "ring-2 ring-[rgb(245_165_36)]" : "";
  return (
    <div
      className={cx("pointer-events-auto absolute select-none rounded-lg", group ? "border-2 border-dashed" : "border bg-surface shadow-1", ring)}
      style={{ left: n.x, top: n.y, width: n.width, height: n.height, borderColor: colour ?? (group ? "var(--line)" : "var(--line-subtle)"), background: group ? (colour ? `color-mix(in srgb, ${colour} 6%, transparent)` : "color-mix(in srgb, var(--ink) 3%, transparent)") : undefined }}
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
            onBlur={() => onDone(draft !== n.text ? { text: draft } : null)}
            onKeyDown={(e) => e.key === "Escape" && (e.currentTarget as HTMLTextAreaElement).blur()}
            className="size-full resize-none rounded-lg bg-transparent p-3 text-sm text-ink outline-none"
          />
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
      className="absolute bottom-3 right-3 cursor-pointer rounded-md border border-line bg-surface/90 shadow-2"
      onPointerDown={(e) => {
        e.stopPropagation();
        const r = e.currentTarget.getBoundingClientRect();
        onJump((e.clientX - r.left - ox) / s, (e.clientY - r.top - oy) / s);
      }}
    >
      {doc.nodes.map((n) => (
        <rect key={n.id} x={n.x * s + ox} y={n.y * s + oy} width={Math.max(2, n.width * s)} height={Math.max(2, n.height * s)} rx={2} fill={n.type === "group" ? "none" : (colourOf(n.color) ?? "var(--ink-3)")} stroke={n.type === "group" ? "var(--ink-3)" : "none"} opacity={0.6} />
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
      title="Add files to the canvas"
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
              <span className="truncate text-xs text-ink-3">{folderPath(fm, f.folderId).map((x) => x.name).join(" / ") || "Library"}</span>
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

