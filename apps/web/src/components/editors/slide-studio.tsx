"use client";

import { Button, cx, Dialog, IconButton, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, useToast } from "@crate/ui";
import {
  AlignCenter, AlignLeft, AlignRight, AlignVerticalJustifyCenter, AlignVerticalJustifyEnd, AlignVerticalJustifyStart, ArrowDown, ArrowUp, Baseline, Bold, BringToFront, Check, ChevronDown, Circle, ChartColumn, Copy, Crop, Diamond, Eye, EyeOff, Image as ImageIcon, Italic, Layers, List, ListOrdered, Minus, MoveRight, PaintBucket, Palette, PenLine, Plus, Redo2, RotateCw, Sparkles, SendToBack, Shapes, Square, Star, Table2, Trash2, Triangle, Type, Underline, Undo2, Ungroup,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { applyPatch, DeckStudio, PPTX_MIME, THEMES, type Box, type Clipping, type DeckPatch, type FoundText, type LayoutRef, type RichText, type SlideObject, type SlideRef, type StyleChange } from "@/lib/slides/studio";
import { saveLeft } from "@/lib/left-at";
import type { ChartSpec } from "@/lib/slides/charts";
import type { Motion } from "@/lib/slides/motion";
import { outlineOf } from "@/lib/slides/shapes";
import { findPattern, NO_OPTIONS, type FindOptions } from "@/lib/find";
import { FindBar } from "@/components/find/find-bar";
import { ChartDialog, CropDialog, MotionPanel, NEW_CHART } from "./slide-dialogs";
import { TextBox, type LiveLook, type TextBoxHandle } from "./slide-text";
import { Sep, ViewerFrame, type ViewerProps } from "@/components/viewers/frame";
import { SlideFrame, useNear, useSize, type SlideSize } from "@/components/viewers/slide-frame";
import { ConflictNotice, RecoveryPrompt, SaveStatus, useEditorSession } from "./session";
import { useSpot } from "@/lib/spot";

const FONTS = ["Arial", "Calibri", "Cambria", "Courier New", "Georgia", "Helvetica", "Tahoma", "Times New Roman", "Trebuchet MS", "Verdana"];
const SIZES = [10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 44, 54, 60, 72, 96];
const PALETTE = ["#000000", "#404040", "#7F7F7F", "#BFBFBF", "#FFFFFF", "#C0392B", "#E8793A", "#F2B632", "#4FA65B", "#14A3A8", "#2F6FED", "#1B2A6B", "#6C63C7", "#B0277E", "#8D6E63", "#FDEBD0", "#E3F0F8", "#E6F4EA", "#F7E8F3", "#FFF9DB"];
const SHAPES = [
  ["rect", "Rectangle", Square], ["roundRect", "Rounded rectangle", Square], ["ellipse", "Circle", Circle], ["triangle", "Triangle", Triangle], ["diamond", "Diamond", Diamond], ["rightArrow", "Block arrow", MoveRight], ["star5", "Star", Star],
] as const;
const MORE_SHAPES: [string, string][] = [
  ["rtTriangle", "Right triangle"], ["parallelogram", "Parallelogram"], ["trapezoid", "Trapezoid"], ["pentagon", "Pentagon"], ["hexagon", "Hexagon"], ["octagon", "Octagon"], ["plus", "Cross"], ["heart", "Heart"], ["cloud", "Cloud"], ["teardrop", "Teardrop"],
  ["homePlate", "Arrow tag"], ["chevron", "Chevron"], ["leftArrow", "Left arrow"], ["upArrow", "Up arrow"], ["downArrow", "Down arrow"], ["leftRightArrow", "Two-way arrow"], ["star4", "4-point star"], ["star6", "6-point star"], ["star8", "8-point star"], ["wedgeRectCallout", "Speech box"],
  ["wedgeRoundRectCallout", "Rounded speech box"], ["wedgeEllipseCallout", "Speech bubble"], ["flowChartTerminator", "Flowchart: start or end"], ["flowChartInputOutput", "Flowchart: input or output"], ["flowChartDocument", "Flowchart: document"],
];
const HANDLES = [[0, 0], [0.5, 0], [1, 0], [1, 0.5], [1, 1], [0.5, 1], [0, 1], [0, 0.5]] as const;
const CURSORS = ["nwse", "ns", "nesw", "ew", "nwse", "ns", "nesw", "ew"];
const SNAP = 6;

type Drag = { kind: "move" | "size" | "turn"; at: { x: number; y: number }; from: Record<string, Box>; handle?: readonly [number, number]; moved: boolean };
/** The slide editor: click to select, drag to move, double-click to type. Saves by itself. */
export function SlideStudio({ file, blob, start, onDone }: Pick<ViewerProps, "file" | "blob"> & { start: number; onDone: (slide: number) => void }) {
  // Read once and kept: saving replaces the stored file this blob points at.
  const [base] = useState(() => blob.arrayBuffer());
  const [deck, setDeck] = useState<DeckStudio | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const serialize = useCallback(async (patch: DeckPatch) => new Blob([await applyPatch(await base, patch)], { type: PPTX_MIME }), [base]);
  const session = useEditorSession<DeckPatch>({ file, kind: "slides", serialize });
  const [opened] = useState(file.modifiedAt);
  const { recovery, resolveRecovery } = session;
  // A draft only fits the exact file it was made from; for any other it's dropped.
  const stale = recovery != null && recovery.baseModifiedAt !== opened;

  const open = useCallback(
    (patch: DeckPatch | null) => {
      base.then((b) => DeckStudio.open(b, patch ?? {})).then(setDeck, (e: unknown) => setFailed(e instanceof Error ? e.message : String(e)));
    },
    [base],
  );
  useEffect(() => {
    if (recovery === undefined || deck) return;
    if (recovery === null) open(null);
    else if (stale) void resolveRecovery(false);
  }, [recovery, stale, resolveRecovery, open, deck]);

  if (failed)
    return (
      <div role="alert" className="mx-auto flex max-w-[460px] flex-col gap-3 p-8 text-sm">
        <p>This deck can&apos;t be edited here. {failed}</p>
        <Button onClick={() => onDone(start)}>Back to viewing</Button>
      </div>
    );
  if (recovery && !stale && !deck) return <RecoveryPrompt draft={recovery} file={file} onChoose={(keep) => void resolveRecovery(keep).then(open)} />;
  if (!deck) return <p role="status" className="p-6 text-sm text-ink-3">Opening the editor…</p>;
  return <Studio fileId={file.id} deck={deck} start={start} onDone={onDone} onChange={session.change} status={<SaveStatus session={session} />} notice={<ConflictNotice session={session} onReload={() => onDone(start)} />} />;
}

function Studio({ fileId, deck, start, onDone, onChange, status, notice }: { fileId: string; deck: DeckStudio; start: number; onDone: (slide: number) => void; onChange: (p: DeckPatch) => void; status: ReactNode; notice: ReactNode }) {
  const toast = useToast();
  const [size, setSize] = useState<SlideSize | null>(null);
  const [slides, setSlides] = useState<SlideRef[]>([]);
  const [layouts, setLayouts] = useState<LayoutRef[]>([]);
  const [current, setCurrent] = useState(start);
  useEffect(() => saveLeft(fileId, { slide: current }), [fileId, current]);
  const [objects, setObjects] = useState<SlideObject[]>([]);
  const [html, setHtml] = useState<string | null>(null);
  const [notes, setNotes] = useState({ text: "", canEdit: false });
  const [version, setVersion] = useState(0);
  const [picked, setPicked] = useState<string[]>([]);
  const [typing, setTyping] = useState<({ id: string } & RichText) | null>(null);
  const [look, setLook] = useState<LiveLook | null>(null);
  const [chart, setChart] = useState<{ id: string | null; spec: ChartSpec } | null>(null);
  const [crop, setCrop] = useState<{ id: string; blob: Blob; crop: { l: number; t: number; r: number; b: number } } | null>(null);
  const [motion, setMotion] = useState<Motion | null>(null);
  const [moving, setMoving] = useState(false);
  const [finding, setFinding] = useState(false);
  const [query, setQuery] = useState("");
  const [options, setOptions] = useState<FindOptions>(NO_OPTIONS);
  const [swap, setSwap] = useState("");
  const [found, setFound] = useState<FoundText[]>([]);
  const [hit, setHit] = useState(0);
  const box = useRef<TextBoxHandle>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [live, setLive] = useState<Record<string, Box>>({});
  const [guides, setGuides] = useState<{ x: number | null; y: number | null }>({ x: null, y: null });
  const [table, setTable] = useState<{ id: string; cells: (string | null)[][] } | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [rail, setRail] = useState<HTMLElement | null>(null);
  const [stageRef, stage] = useSize<HTMLDivElement>();
  const canvas = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLInputElement>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const clip = useRef<Clipping | null>(null);
  const drawn = useRef(new Map<string, { from: unknown[]; html: Promise<string> }>());

  const part = slides[current]?.part ?? null;

  /** A slide's picture, drawn again only when something it shows has changed. */
  const draw = useCallback(
    (p: string) => {
      const from = deck.drawnFrom(p);
      const known = drawn.current.get(p);
      if (known && known.from.length === from.length && known.from.every((v, i) => v === from[i])) return known.html;
      const next = deck.preview([p]).then((h) => h[0] ?? "");
      drawn.current.set(p, { from, html: next });
      return next;
    },
    [deck],
  );

  // One change at a time, in the order they were made.
  const run = useCallback(
    <T,>(op: () => Promise<T>, then?: (v: T) => void) => {
      queue.current = queue.current.then(async () => {
        try {
          const v = await op();
          setSlides(await deck.slides());
          setVersion((n) => n + 1);
          onChange({ ...deck.changes });
          then?.(v);
        } catch (e) {
          toast.show({ message: `That didn't work. ${e instanceof Error ? e.message : ""}`, tone: "danger" });
        }
      });
      return queue.current;
    },
    [deck, onChange, toast],
  );

  useEffect(() => {
    void Promise.all([deck.size(), deck.slides(), deck.layouts()]).then(([s, l, y]) => {
      setSize(s);
      setSlides(l);
      setLayouts(y);
    });
  }, [deck]);

  const typingId = typing?.id;
  useEffect(() => {
    if (!part) return;
    let off = false;
    void Promise.all([deck.objects(part), deck.notes(part), typingId ? deck.preview([part], typingId).then((h) => h[0] ?? "") : draw(part), deck.motion(part)]).then(
      ([o, n, h, m]) => {
        if (off) return;
        setObjects(o);
        setNotes(n);
        setMotion(m);
        setHtml(h);
        setLive({});
      },
      (e: unknown) => !off && toast.show({ message: `This slide couldn't be drawn. ${e instanceof Error ? e.message : ""}`, tone: "danger" }),
    );
    return () => {
      off = true;
    };
  }, [deck, part, version, typingId, draw, toast]);

  useEffect(() => {
    rail?.querySelector(`[data-slide="${current}"]`)?.scrollIntoView({ block: "nearest" });
  }, [current, rail, slides.length]);

  const width = size ? Math.max(0, Math.min(stage.w - 48, ((stage.h - 48) * size.width) / size.height)) : 0;
  const scale = size && width ? width / size.width : 1;
  const chosen = useMemo(() => objects.filter((o) => picked.includes(o.id)), [objects, picked]);
  const lead = chosen.find((o) => o.style) ?? null;
  const boxFor = (o: SlideObject): Box => live[o.id] ?? o;

  /** Puts typed words into the deck. */
  const commit = (close = true) => {
    if (!typing || !part) return;
    const { id, source } = typing;
    const paras = box.current?.read() ?? null;
    if (close) {
      setTyping(null);
      setLook(null);
    }
    if (paras) void run(() => deck.setRich(part, id, paras, source));
  };
  const goTo = (i: number) => {
    commit();
    setPicked([]);
    setCurrent(Math.max(0, Math.min(slides.length - 1, i)));
  };
  useSpot(fileId, slides.length > 0, (s) => {
    if (!s.page) return false;
    goTo(s.page - 1);
    return true;
  });
  const style = (c: StyleChange) => {
    if (!part || !picked.length) return;
    if (typing) {
      // Words belong to the open box; the rest is the shape's own.
      const { anchor, fill, line, lineWidth, ...words } = c;
      const shape = Object.fromEntries(Object.entries({ anchor, fill, line, lineWidth }).filter(([, v]) => v !== undefined)) as StyleChange;
      if (Object.keys(words).length) box.current?.apply(words);
      if (Object.keys(shape).length) void run(() => deck.style(part, picked, shape));
      return;
    }
    void run(() => deck.style(part, picked, c));
  };
  // Closing a menu puts you back in the words you were typing, not on the menu's button.
  const backToText = (e: Event) => {
    if (!typing) return;
    e.preventDefault();
    box.current?.focus();
  };
  const openText = (id: string) => void queue.current.then(() => deck.rich(part!, id)).then((r) => setTyping({ id, ...r }));
  const type = (o: SlideObject) => {
    if (o.kind === "table") return void deck.tableCells(part!, o.id).then((cells) => setTable({ id: o.id, cells }));
    if (o.kind === "chart")
      return void deck.chart(part!, o.id).then((spec) => (spec ? setChart({ id: o.id, spec }) : toast.show({ message: "This kind of chart can be moved and resized here, but its numbers can only be changed in PowerPoint." })));
    if (o.kind === "picture") return void openCrop(o.id);
    if (o.kind === "group") return void run(() => deck.ungroup(part!, [o.id]), (ids) => (setPicked(ids), toast.show({ message: "Group opened. Each part can now be edited; Undo puts it back." })));
    if (o.text === null) return;
    setPicked([o.id]);
    openText(o.id);
  };
  const openCrop = async (id: string) => {
    const p = await deck.picture(part!, id);
    if (p) setCrop({ id, ...p });
    else toast.show({ message: "This picture can't be cropped here. It isn't stored in the deck." });
  };
  const re = useMemo(() => (finding ? findPattern(query, options) : null), [finding, query, options]);
  useEffect(() => {
    let off = false;
    void (re ? deck.find(re) : Promise.resolve([])).then((f) => !off && setFound(f));
    return () => {
      off = true;
    };
  }, [deck, re, version]);
  const show = (i: number, list = found) => {
    const f = list[i];
    setHit(i);
    if (!f) return;
    commit();
    setCurrent(f.slide);
    setPicked([f.object]);
  };
  const at = Math.min(hit, Math.max(0, found.length - 1));
  const search = (q: string, o: FindOptions) => {
    setQuery(q);
    setOptions(o);
    const p = findPattern(q, o);
    void (p ? deck.find(p) : Promise.resolve([])).then((f) => (setFound(f), show(0, f)));
  };
  const swapWords = (only: number | null) => {
    if (!re) return;
    commit();
    void run(() => deck.replace(re, swap, only), (n) => only === null && toast.show({ message: `Replaced ${n} ${n === 1 ? "match" : "matches"}.` }));
  };
  const added = (id: string) => setPicked([id]);
  const centre = (w: number, h: number) => ({ x: (size!.width - w) / 2, y: (size!.height - h) / 2, w, h });
  const remove = () => {
    if (!part || !picked.length) return;
    void run(() => deck.remove(part, picked));
    setPicked([]);
  };
  const undo = () => {
    setTyping(null);
    setLook(null);
    void run(async () => deck.undo());
  };
  const redo = () => void run(async () => deck.redo());

  // Undoing an added slide can leave the view past the end.
  if (slides.length && current >= slides.length) setCurrent(slides.length - 1);

  const addPicture = async (f: Blob, name = "") => {
    if (!part || !size) return;
    let data = f;
    try {
      const bmp = await createImageBitmap(f);
      const k = Math.min(1, (size.width * 0.6) / bmp.width, (size.height * 0.6) / bmp.height);
      const box = centre(bmp.width * k, bmp.height * k);
      if (!["image/png", "image/jpeg", "image/gif"].includes(f.type)) {
        // PowerPoint can't read WebP or AVIF everywhere, so those go in as PNG.
        const c = document.createElement("canvas");
        c.width = bmp.width;
        c.height = bmp.height;
        c.getContext("2d")!.drawImage(bmp, 0, 0);
        data = await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("It couldn't be converted."))), "image/png"));
      }
      bmp.close();
      const bytes = new Uint8Array(await data.arrayBuffer());
      void run(() => deck.addPicture(part, bytes, data.type, box, name), added);
    } catch {
      toast.show({ message: "That file isn't a picture this browser can read.", tone: "danger" });
    }
  };

  // --- pointer

  const point = (e: { clientX: number; clientY: number }) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale };
  };
  const grab = (e: ReactPointerEvent, o: SlideObject | null, kind: Drag["kind"] = "move", handle?: readonly [number, number]) => {
    if (e.button !== 0 || (typing && o?.id === typing.id)) return;
    e.stopPropagation();
    commit();
    canvas.current?.focus({ preventScroll: true });
    let ids = picked;
    if (kind === "move") {
      if (!o) return setPicked([]);
      ids = e.shiftKey ? (picked.includes(o.id) ? picked.filter((i) => i !== o.id) : [...picked, o.id]) : picked.includes(o.id) ? picked : [o.id];
      setPicked(ids);
    }
    canvas.current?.setPointerCapture(e.pointerId);
    setDrag({ kind, at: point(e), from: Object.fromEntries(objects.filter((x) => ids.includes(x.id)).map((x) => [x.id, { x: x.x, y: x.y, w: x.w, h: x.h, rot: x.rot }])), moved: false, ...(handle ? { handle } : {}) });
  };
  const pull = (e: ReactPointerEvent) => {
    if (!drag || !size) return;
    const p = point(e);
    let dx = p.x - drag.at.x;
    let dy = p.y - drag.at.y;
    if (!drag.moved && Math.hypot(dx, dy) * scale < 3) return;
    if (!drag.moved) setDrag({ ...drag, moved: true });
    const list = Object.entries(drag.from);
    const near = SNAP / scale;
    if (drag.kind === "move") {
      if (e.shiftKey) {
        if (Math.abs(dx) > Math.abs(dy)) dy = 0;
        else dx = 0;
      }
      const x0 = Math.min(...list.map(([, b]) => b.x));
      const y0 = Math.min(...list.map(([, b]) => b.y));
      const x1 = Math.max(...list.map(([, b]) => b.x + b.w));
      const y1 = Math.max(...list.map(([, b]) => b.y + b.h));
      const others = objects.filter((o) => !(o.id in drag.from));
      const snap = (a: number, b: number, d: number, marks: number[]) => {
        let best: { d: number; at: number } | null = null;
        for (const m of marks) for (const v of [a, (a + b) / 2, b]) if (Math.abs(m - v - d) < Math.abs(best ? best.d - d : near)) best = { d: m - v, at: m };
        return best;
      };
      const sx = e.altKey ? null : snap(x0, x1, dx, [0, size.width / 2, size.width, ...others.flatMap((o) => [o.x, o.x + o.w / 2, o.x + o.w])]);
      const sy = e.altKey ? null : snap(y0, y1, dy, [0, size.height / 2, size.height, ...others.flatMap((o) => [o.y, o.y + o.h / 2, o.y + o.h])]);
      setGuides({ x: sx?.at ?? null, y: sy?.at ?? null });
      setLive(Object.fromEntries(list.map(([id, b]) => [id, { ...b, x: b.x + (sx?.d ?? dx), y: b.y + (sy?.d ?? dy) }])));
      return;
    }
    const [id, b] = list[0]!;
    const cx0 = b.x + b.w / 2;
    const cy0 = b.y + b.h / 2;
    if (drag.kind === "turn") {
      let rot = (Math.atan2(p.y - cy0, p.x - cx0) * 180) / Math.PI + 90;
      const step = e.shiftKey ? 15 : 90;
      const round = Math.round(rot / step) * step;
      if (e.shiftKey || Math.abs(rot - round) < 3) rot = round;
      setLive({ [id]: { ...b, rot } });
      return;
    }
    // Resize along the object's own axes, keeping the opposite side where it is.
    const a = (b.rot * Math.PI) / 180;
    const lx = dx * Math.cos(a) + dy * Math.sin(a);
    const ly = -dx * Math.sin(a) + dy * Math.cos(a);
    const [hx, hy] = drag.handle!;
    let w = Math.max(4, b.w + (hx === 1 ? lx : hx === 0 ? -lx : 0));
    let h = Math.max(4, b.h + (hy === 1 ? ly : hy === 0 ? -ly : 0));
    const o = objects.find((x) => x.id === id);
    const corner = hx !== 0.5 && hy !== 0.5;
    if (o?.kind === "line") {
      if (b.h < 1) h = b.h;
      if (b.w < 1) w = b.w;
    } else if (corner && b.w > 0 && b.h > 0 && (o?.kind === "picture" || o?.kind === "group") !== e.shiftKey) {
      const k = Math.max(w / b.w, h / b.h);
      w = b.w * k;
      h = b.h * k;
    }
    const mx = ((hx === 0 ? -1 : hx === 1 ? 1 : 0) * (w - b.w)) / 2;
    const my = ((hy === 0 ? -1 : hy === 1 ? 1 : 0) * (h - b.h)) / 2;
    const nx = cx0 + mx * Math.cos(a) - my * Math.sin(a);
    const ny = cy0 + mx * Math.sin(a) + my * Math.cos(a);
    setLive({ [id]: { x: nx - w / 2, y: ny - h / 2, w, h, rot: b.rot } });
  };
  const drop = () => {
    setGuides({ x: null, y: null });
    if (drag?.moved && part && Object.keys(live).length) {
      const boxes = live;
      void run(() => deck.setBoxes(part, boxes));
    }
    setDrag(null);
  };

  // --- keyboard

  const onKey = (e: KeyboardEvent) => {
    if (!part || typing) return;
    const mod = e.metaKey || e.ctrlKey;
    const k = e.key.toLowerCase();
    const step = e.shiftKey ? 10 : 1;
    const nudge = { arrowleft: [-step, 0], arrowright: [step, 0], arrowup: [0, -step], arrowdown: [0, step] }[k];
    if (mod && k === "z") (e.shiftKey ? redo : undo)();
    else if (mod && k === "y") redo();
    else if (mod && k === "f") setFinding(true);
    else if (mod && k === "a") setPicked(objects.map((o) => o.id));
    else if (mod && k === "d" && picked.length) void run(() => deck.duplicate(part, picked), setPicked);
    else if (mod && (k === "c" || k === "x") && picked.length) {
      const ids = picked;
      void run(() => deck.take(part, ids), (c) => {
        clip.current = c;
        if (k === "x") void run(() => deck.remove(part, ids));
      });
      if (k === "x") setPicked([]);
      // Replaces whatever the system clipboard held, so ⌘V pastes this and not something older.
      void navigator.clipboard?.writeText(chosen.map((o) => o.text ?? o.name).join("\n")).catch(() => undefined);
    } else if (mod && k === "b") style({ bold: !lead?.style?.bold });
    else if (mod && k === "i") style({ italic: !lead?.style?.italic });
    else if (mod && k === "u") style({ underline: !lead?.style?.underline });
    else if (mod) return;
    else if (nudge && picked.length) void run(() => deck.nudge(part, picked, nudge[0]!, nudge[1]!));
    else if (k === "arrowdown" || k === "arrowright" || k === "pagedown") goTo(current + 1);
    else if (k === "arrowup" || k === "arrowleft" || k === "pageup") goTo(current - 1);
    else if ((k === "delete" || k === "backspace") && picked.length) remove();
    else if (k === "escape" && picked.length) setPicked([]);
    else if ((k === "enter" || k === "f2") && chosen.length === 1) type(chosen[0]!);
    else if (k === "tab" && objects.length && picked.length) {
      const i = objects.findIndex((o) => o.id === picked[0]);
      const next = i + (e.shiftKey ? -1 : 1);
      // Past the last object, Tab leaves the slide as it does everywhere else.
      if (next < 0 || next >= objects.length) return setPicked([]);
      setPicked([objects[next]!.id]);
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const onPaste = (e: React.ClipboardEvent) => {
    if (!part || typing) return;
    const img = Array.from(e.clipboardData.files).find((f) => f.type.startsWith("image/"));
    const text = e.clipboardData.getData("text/plain");
    e.preventDefault();
    if (img) return void addPicture(img);
    const c = clip.current;
    if (c) return void run(() => deck.paste(part, c, c.slide === part ? 20 : 0), setPicked);
    if (text.trim() && size) void run(() => deck.addText(part, centre(size.width * 0.6, 40)).then(async (id) => (await deck.setText(part, id, text.trim()), id)), added);
  };

  const s = lead?.style && typing && look ? { ...lead.style, ...look } : lead?.style;
  const many = picked.length > 0;
  const tool = "!h-7 !px-1.5";
  const select = "h-7 rounded-sm border border-line bg-surface px-1 text-xs text-ink outline-none focus-visible:shadow-focus disabled:opacity-50";
  const ungroup = () => void run(() => deck.ungroup(part!, chosen.filter((o) => o.kind === "group").map((o) => o.id)), setPicked);
  const arrange = (
    <>
      {chosen.length === 1 && chosen[0]!.kind === "picture" ? (
        <MenuItem icon={<Crop size={14} aria-hidden />} onSelect={() => void openCrop(chosen[0]!.id)}>
          Crop
        </MenuItem>
      ) : null}
      {chosen.length === 1 && chosen[0]!.kind === "chart" ? (
        <MenuItem icon={<ChartColumn size={14} aria-hidden />} onSelect={() => type(chosen[0]!)}>
          Edit chart
        </MenuItem>
      ) : null}
      {chosen.some((o) => o.kind === "group") ? (
        <MenuItem icon={<Ungroup size={14} aria-hidden />} onSelect={ungroup}>
          Ungroup
        </MenuItem>
      ) : null}
      {(
        [
          ["front", "Bring to front", BringToFront],
          ["forward", "Bring forward", ArrowUp],
          ["backward", "Send backward", ArrowDown],
          ["back", "Send to back", SendToBack],
        ] as const
      ).map(([w, label, Icon]) => (
        <MenuItem key={w} icon={<Icon size={14} aria-hidden />} onSelect={() => void run(() => deck.arrange(part!, picked, w))}>
          {label}
        </MenuItem>
      ))}
      <MenuSeparator />
      <MenuItem icon={<Copy size={14} aria-hidden />} onSelect={() => void run(() => deck.duplicate(part!, picked), setPicked)}>
        Duplicate
      </MenuItem>
      <MenuItem icon={<Trash2 size={14} aria-hidden />} danger onSelect={remove}>
        Delete
      </MenuItem>
    </>
  );

  return (
    <ViewerFrame
      onFind={() => setFinding(true)}
      finder={
        finding ? (
          <FindBar
            label="Find in slides"
            query={query}
            onQuery={(q) => search(q, options)}
            options={options}
            onOptions={(o) => search(query, o)}
            count={found.length}
            index={at}
            onNext={() => found.length && show((at + 1) % found.length)}
            onPrev={() => found.length && show((at - 1 + found.length) % found.length)}
            onClose={() => setFinding(false)}
            replace={{ value: swap, onChange: setSwap, onOne: () => swapWords(at), onAll: () => swapWords(null) }}
          />
        ) : null
      }
      toolbar={
        <>
          <Button size="sm" variant="primary" icon={<Check size={14} aria-hidden />} onClick={() => (commit(), void queue.current.then(() => onDone(current)))}>
            Done
          </Button>
          <Tool label="Undo (⌘Z)" disabled={!deck.canUndo} onClick={undo}>
            <Undo2 size={14} aria-hidden />
          </Tool>
          <Tool label="Redo (⇧⌘Z)" disabled={!deck.canRedo} onClick={redo}>
            <Redo2 size={14} aria-hidden />
          </Tool>
          <Sep />
          <Menu>
            <MenuTrigger asChild>
              <Button size="sm" variant="ghost" icon={<Plus size={14} aria-hidden />}>
                New slide <ChevronDown size={12} aria-hidden />
              </Button>
            </MenuTrigger>
            <MenuContent label="New slide" className="max-h-[60vh] overflow-auto">
              {layouts.map((l) => (
                <MenuItem key={l.part} onSelect={() => (commit(), setPicked([]), void run(() => deck.addSlide(slides.length ? current : -1, l.part), setCurrent))}>
                  {l.name}
                </MenuItem>
              ))}
            </MenuContent>
          </Menu>
          <Button size="sm" variant="ghost" className={tool} icon={<Type size={14} aria-hidden />} disabled={!part} onClick={() => void run(() => deck.addText(part!, centre(size!.width * 0.5, 48)), (id) => (added(id), openText(id)))}>
            Text
          </Button>
          <Menu>
            <MenuTrigger asChild>
              <Button size="sm" variant="ghost" className={tool} icon={<Shapes size={14} aria-hidden />} disabled={!part}>
                Shape <ChevronDown size={12} aria-hidden />
              </Button>
            </MenuTrigger>
            <MenuContent label="Shape" className="max-h-[70vh] overflow-auto">
              {SHAPES.map(([id, label, Icon]) => (
                <MenuItem key={id} icon={<Icon size={14} aria-hidden />} onSelect={() => void run(() => deck.addShape(part!, id, centre(["rect", "roundRect", "rightArrow"].includes(id) ? 240 : 160, 160)), added)}>
                  {label}
                </MenuItem>
              ))}
              <MenuSeparator />
              <MenuItem icon={<Minus size={14} aria-hidden />} onSelect={() => void run(() => deck.addLine(part!, centre(300, 0), false), added)}>
                Line
              </MenuItem>
              <MenuItem icon={<MoveRight size={14} aria-hidden />} onSelect={() => void run(() => deck.addLine(part!, centre(300, 0), true), added)}>
                Arrow
              </MenuItem>
              <MenuSeparator />
              {MORE_SHAPES.map(([id, label]) => (
                <MenuItem key={id} icon={<ShapeIcon id={id} />} onSelect={() => void run(() => deck.addShape(part!, id, centre(/Arrow$|Plate|chevron|Callout|flowChart|gram|zoid|cloud/.test(id) && !/^(up|down)/.test(id) ? 220 : 160, /flowChart|Callout|homePlate|chevron|leftA|leftR/.test(id) ? 120 : 160)), added)}>
                  {label}
                </MenuItem>
              ))}
            </MenuContent>
          </Menu>
          <Button size="sm" variant="ghost" className={tool} icon={<ImageIcon size={14} aria-hidden />} disabled={!part} onClick={() => picture.current?.click()}>
            Picture
          </Button>
          <input
            ref={picture}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void addPicture(f, f.name.replace(/\.[^.]+$/, ""));
            }}
          />
          <Menu>
            <MenuTrigger asChild>
              <Button size="sm" variant="ghost" className={tool} icon={<Table2 size={14} aria-hidden />} disabled={!part}>
                Table <ChevronDown size={12} aria-hidden />
              </Button>
            </MenuTrigger>
            <MenuContent label="Table">
              {([[2, 2], [3, 3], [4, 4], [5, 3], [6, 5]] as const).map(([r, c]) => (
                <MenuItem key={`${r}${c}`} onSelect={() => void run(() => deck.addTable(part!, r, c, centre(size!.width * 0.7, r * 40)), added)}>
                  {r} rows, {c} columns
                </MenuItem>
              ))}
            </MenuContent>
          </Menu>
          <Button size="sm" variant="ghost" className={tool} icon={<ChartColumn size={14} aria-hidden />} disabled={!part} onClick={() => (commit(), setChart({ id: null, spec: NEW_CHART }))}>
            Chart
          </Button>
          <Button size="sm" variant="ghost" className={cx(tool, moving && "bg-accent/15 text-accent")} aria-pressed={moving} icon={<Sparkles size={14} aria-hidden />} disabled={!part} onClick={() => setMoving(!moving)}>
            Motion
          </Button>
          <Menu>
            <MenuTrigger asChild>
              <Button size="sm" variant="ghost" className={tool} icon={<Palette size={14} aria-hidden />}>
                Theme <ChevronDown size={12} aria-hidden />
              </Button>
            </MenuTrigger>
            <MenuContent label="Theme">
              {THEMES.map((t) => (
                <MenuItem key={t.id} onSelect={() => void run(() => deck.setTheme(t))}>
                  <span className="flex items-center gap-2">
                    <span aria-hidden className="flex overflow-hidden rounded-xs border border-line">
                      {[t.colors[1], t.colors[0], t.colors[4], t.colors[5], t.colors[6]].map((c) => (
                        <span key={c} className="size-3.5" style={{ background: `#${c}` }} />
                      ))}
                    </span>
                    {t.name}
                  </span>
                </MenuItem>
              ))}
            </MenuContent>
          </Menu>
          <ColorMenu label="Slide background" icon={<PaintBucket size={14} aria-hidden />} disabled={!part} clear="Theme background" onPick={(c) => void run(() => deck.setBackground([part!], c))} extra={(c) => ({ label: "Use on every slide", run: () => void run(() => deck.setBackground(slides.map((x) => x.part), c)) })} />
          <span className="flex-1" />
          {status}
        </>
      }
    >
      <div className="flex h-full min-h-0 flex-col">
        {notice}
        <div role="toolbar" aria-label="Format" className="flex min-h-10 shrink-0 flex-wrap items-center gap-1 border-b border-line-subtle bg-raised px-2.5 py-1 text-xs max-md:flex-nowrap max-md:overflow-x-auto max-md:[&>*]:shrink-0">
          <select aria-label="Font" className={cx(select, "max-w-[9rem]")} disabled={!s} value={s?.font ?? ""} onChange={(e) => style({ font: e.target.value })}>
            {s?.font && !FONTS.includes(s.font) ? <option>{s.font}</option> : null}
            {!s ? <option value="">Font</option> : null}
            {FONTS.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
          <select aria-label="Font size" className={select} disabled={!s} value={s ? Math.round(s.size * 10) / 10 : ""} onChange={(e) => style({ size: Number(e.target.value) })}>
            {!s ? <option value="">Size</option> : null}
            {s && !SIZES.includes(Math.round(s.size * 10) / 10) ? <option>{Math.round(s.size * 10) / 10}</option> : null}
            {SIZES.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
          <Tool label="Larger text" disabled={!s} onClick={() => style({ sizeBy: 2 })}>
            <span aria-hidden className="text-sm font-semibold">A+</span>
          </Tool>
          <Tool label="Smaller text" disabled={!s} onClick={() => style({ sizeBy: -2 })}>
            <span aria-hidden className="text-2xs font-semibold">A−</span>
          </Tool>
          <Tool label="Bold (⌘B)" on={s?.bold ?? false} disabled={!s} onClick={() => style({ bold: !s?.bold })}>
            <Bold size={14} aria-hidden />
          </Tool>
          <Tool label="Italic (⌘I)" on={s?.italic ?? false} disabled={!s} onClick={() => style({ italic: !s?.italic })}>
            <Italic size={14} aria-hidden />
          </Tool>
          <Tool label="Underline (⌘U)" on={s?.underline ?? false} disabled={!s} onClick={() => style({ underline: !s?.underline })}>
            <Underline size={14} aria-hidden />
          </Tool>
          <ColorMenu label="Text colour" onClosed={backToText} icon={<Baseline size={14} aria-hidden />} disabled={!s} value={s?.color ?? null} onPick={(c) => c && style({ color: c })} />
          <Sep />
          {(
            [
              ["l", "Align left", AlignLeft],
              ["ctr", "Centre", AlignCenter],
              ["r", "Align right", AlignRight],
            ] as const
          ).map(([v, label, Icon]) => (
            <Tool key={v} label={label} on={s?.align === v} disabled={!s} onClick={() => style({ align: v })}>
              <Icon size={14} aria-hidden />
            </Tool>
          ))}
          {(
            [
              ["t", "Text at the top", AlignVerticalJustifyStart],
              ["ctr", "Text in the middle", AlignVerticalJustifyCenter],
              ["b", "Text at the bottom", AlignVerticalJustifyEnd],
            ] as const
          ).map(([v, label, Icon]) => (
            <Tool key={v} label={label} on={s?.anchor === v} disabled={!s} onClick={() => style({ anchor: v })}>
              <Icon size={14} aria-hidden />
            </Tool>
          ))}
          <Tool label="Bullets" on={s?.bullets === "disc"} disabled={!s} onClick={() => style({ bullets: s?.bullets === "disc" ? "none" : "disc" })}>
            <List size={14} aria-hidden />
          </Tool>
          <Tool label="Numbering" on={s?.bullets === "number"} disabled={!s} onClick={() => style({ bullets: s?.bullets === "number" ? "none" : "number" })}>
            <ListOrdered size={14} aria-hidden />
          </Tool>
          <Sep />
          <ColorMenu label="Fill" onClosed={backToText} icon={<PaintBucket size={14} aria-hidden />} disabled={!chosen.some((o) => o.kind === "shape" || o.kind === "text")} value={lead?.fill ?? null} clear="No fill" onPick={(c) => style({ fill: c })} />
          <ColorMenu label="Outline" onClosed={backToText} icon={<PenLine size={14} aria-hidden />} disabled={!chosen.some((o) => ["shape", "text", "line", "picture"].includes(o.kind))} clear="No outline" onPick={(c) => style({ line: c })} />
          <Menu>
            <MenuTrigger asChild>
              <Button size="sm" variant="ghost" icon={<Layers size={14} aria-hidden />} disabled={!many}>
                Arrange <ChevronDown size={12} aria-hidden />
              </Button>
            </MenuTrigger>
            <MenuContent label="Arrange">{arrange}</MenuContent>
          </Menu>
          <Tool label="Delete" disabled={!many} onClick={remove}>
            <Trash2 size={14} aria-hidden />
          </Tool>
        </div>

        <div className="relative flex min-h-0 flex-1">
          <nav ref={setRail} aria-label="Slides" className="hidden w-[184px] shrink-0 overflow-y-auto border-r border-line-subtle bg-app p-2 md:block">
            <ol className="space-y-2">
              {slides.map((r, i) => (
                <Thumb key={r.part} slide={r} index={i} count={slides.length} size={size} root={rail} version={version} draw={draw} current={i === current} onOpen={() => goTo(i)} onOp={(op, then) => (commit(), setPicked([]), void run(() => deck.changeSlides(op), () => setCurrent(then)))} onHide={() => void run(() => deck.setHidden(r.part, !r.hidden))} />
              ))}
            </ol>
          </nav>
          <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-sunken">
            <div ref={stageRef} className="grid min-h-0 flex-1 place-items-center overflow-hidden" onPointerDown={(e) => grab(e, null)}>
              {size && html !== null && width > 0 ? (
                <div
                  ref={canvas}
                  tabIndex={0}
                  role="application"
                  aria-label={`Slide ${current + 1} of ${slides.length}. Tab moves between objects, Enter types, arrow keys move the chosen object, Delete removes it.`}
                  onKeyDown={onKey}
                  onPaste={onPaste}
                  onFocus={(e) => e.target === e.currentTarget && !picked.length && e.currentTarget.matches(":focus-visible") && objects[0] && setPicked([objects[0].id])}
                  // Dragging captures the pointer, so the second click lands here and not on the object.
                  onDoubleClick={() => !typing && chosen.length === 1 && type(chosen[0]!)}
                  onPointerMove={pull}
                  onPointerUp={drop}
                  onPointerCancel={() => (setDrag(null), setLive({}), setGuides({ x: null, y: null }))}
                  onDragOver={(e) => e.dataTransfer.types.includes("Files") && e.preventDefault()}
                  onDrop={(e) => {
                    const f = Array.from(e.dataTransfer.files).find((x) => x.type.startsWith("image/"));
                    if (!f) return;
                    e.preventDefault();
                    e.stopPropagation();
                    void addPicture(f, f.name.replace(/\.[^.]+$/, ""));
                  }}
                  className="relative touch-none select-none shadow-2 outline-none focus-visible:shadow-focus"
                  style={{ width, height: size.height * scale }}
                >
                  <SlideFrame html={html} deck={size} width={width} />
                  {objects.map((o) => {
                    const b = boxFor(o);
                    const on = picked.includes(o.id);
                    // A thin line still needs something to grab.
                    const pad = o.kind === "line" ? 6 : 0;
                    return (
                      <div
                        key={o.id}
                        data-object={o.kind}
                        title={o.name}
                        onPointerDown={(e) => grab(e, o)}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          if (!on) setPicked([o.id]);
                          setMenu({ x: e.clientX, y: e.clientY });
                        }}
                        className={cx("absolute cursor-move", on ? "outline outline-2 outline-[var(--accent)]" : o.hint !== null ? "outline-dashed outline-1 outline-[#8888] hover:outline-[var(--accent)]" : "hover:outline hover:outline-1 hover:outline-[var(--accent)]", typing?.id === o.id && "cursor-text")}
                        style={{ left: b.x * scale - pad, top: b.y * scale - pad, width: b.w * scale + pad * 2, height: b.h * scale + pad * 2, transform: b.rot ? `rotate(${b.rot}deg)` : undefined }}
                      >
                        {typing?.id === o.id ? (
                          <TextBox ref={box} object={o} scale={scale} paras={typing.paras} shrink={typing.shrink} onLook={setLook} onClose={() => (commit(), canvas.current?.focus({ preventScroll: true }))} />
                        ) : o.hint !== null ? (
                          <span className="pointer-events-none grid size-full place-items-center overflow-hidden text-center text-[#777]" style={{ fontSize: Math.max(10, Math.min(20, (o.style?.size ?? 18) * 0.8) * scale) }}>
                            {o.hint}
                          </span>
                        ) : null}
                      </div>
                    );
                  })}
                  {chosen.length === 1 && !typing ? <Handles box={boxFor(chosen[0]!)} scale={scale} line={chosen[0]!.kind === "line"} onGrab={(e, kind, h) => grab(e, chosen[0]!, kind, h)} /> : null}
                  {guides.x !== null ? <span aria-hidden className="pointer-events-none absolute inset-y-0 w-px bg-[#ff3d81]" style={{ left: guides.x * scale }} /> : null}
                  {guides.y !== null ? <span aria-hidden className="pointer-events-none absolute inset-x-0 h-px bg-[#ff3d81]" style={{ top: guides.y * scale }} /> : null}
                </div>
              ) : (
                <p role="status" className="text-sm text-ink-3">
                  Drawing the slide…
                </p>
              )}
            </div>
            <Notes key={part} value={notes.text} canEdit={notes.canEdit} onSave={(t) => part && void run(() => deck.setNotes(part, t))} />
          </div>
          {moving && motion && part ? (
            <MotionPanel
              key={part}
              motion={motion}
              objects={objects}
              picked={picked}
              onPick={(id) => (commit(), setPicked([id]))}
              onTransition={(t, every) => void run(() => deck.setTransition(every ? slides.map((x) => x.part) : [part], t), () => every && toast.show({ message: "Every slide now arrives this way." }))}
              onAnimations={(a) => void run(() => deck.setAnimations(part, a))}
              onClose={() => setMoving(false)}
            />
          ) : null}
        </div>
      </div>
      <Menu open={menu !== null} onOpenChange={(o) => !o && setMenu(null)}>
        <MenuTrigger asChild>
          <span aria-hidden className="pointer-events-none fixed size-0" style={{ left: menu?.x ?? 0, top: menu?.y ?? 0 }} />
        </MenuTrigger>
        <MenuContent label="Object">{arrange}</MenuContent>
      </Menu>
      {chart ? (
        <ChartDialog
          spec={chart.spec}
          fresh={chart.id === null}
          onClose={() => setChart(null)}
          onSave={(spec) => {
            const { id } = chart;
            setChart(null);
            if (id === null) void run(() => deck.addChart(part!, spec, centre(size!.width * 0.6, size!.height * 0.6)), added);
            else void run(() => deck.setChart(part!, id, spec));
          }}
        />
      ) : null}
      {crop ? <CropDialog blob={crop.blob} crop={crop.crop} onClose={() => setCrop(null)} onSave={(c) => (setCrop(null), void run(() => deck.setCrop(part!, crop.id, c)))} /> : null}
      {table ? <TableDialog cells={table.cells} onClose={() => setTable(null)} onSave={(cells) => (setTable(null), void run(() => deck.setTableCells(part!, table.id, cells)))} /> : null}
    </ViewerFrame>
  );
}

function Tool({ label, on = false, onClick, disabled, children }: { label: string; on?: boolean; onClick: () => void; disabled: boolean; children: ReactNode }) {
  return (
    <IconButton label={label} size="sm" aria-pressed={on} disabled={disabled} className={cx(on && "bg-accent/15 text-accent")} onMouseDown={(e) => e.preventDefault()} onClick={onClick}>
      {children}
    </IconButton>
  );
}

function ShapeIcon({ id }: { id: string }) {
  return (
    <svg aria-hidden width={14} height={14} viewBox="-4 -4 108 108" fill="none" stroke="currentColor" strokeWidth={8} strokeLinejoin="round">
      <polygon points={outlineOf(id) ?? "100,25 30,25 30,0 0,50 30,100 30,75 100,75"} />
    </svg>
  );
}

/** Eight sizing handles and one for turning, around the chosen object. */
function Handles({ box, scale, line, onGrab }: { box: Box; scale: number; line: boolean; onGrab: (e: ReactPointerEvent, kind: "size" | "turn", handle?: readonly [number, number]) => void }) {
  const dot = "pointer-events-auto absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--accent)] bg-white before:absolute before:-inset-2";
  return (
    <div aria-hidden className="pointer-events-none absolute" style={{ left: box.x * scale, top: box.y * scale, width: box.w * scale, height: box.h * scale, transform: box.rot ? `rotate(${box.rot}deg)` : undefined }}>
      {HANDLES.map((h, i) =>
        line && (h[0] === 0.5 || h[1] === 0.5) && !(box.h * scale < 2 && h[1] === 0.5) ? null : line && box.h * scale < 2 && h[1] !== 0.5 ? null : (
          <span key={i} data-handle={i} className={dot} style={{ left: `${h[0] * 100}%`, top: `${h[1] * 100}%`, cursor: `${CURSORS[i]}-resize` }} onPointerDown={(e) => onGrab(e, "size", h)} />
        ),
      )}
      <span className="pointer-events-auto absolute left-1/2 grid size-5 -translate-x-1/2 cursor-grab place-items-center rounded-full border border-[var(--accent)] bg-white text-[#222]" style={{ top: -30 }} onPointerDown={(e) => onGrab(e, "turn")}>
        <RotateCw size={11} />
      </span>
    </div>
  );
}

function Thumb({ slide, index, count, size, root, version, draw, current, onOpen, onOp, onHide }: { slide: SlideRef; index: number; count: number; size: SlideSize | null; root: HTMLElement | null; version: number; draw: (p: string) => Promise<string>; current: boolean; onOpen: () => void; onOp: (op: Parameters<DeckStudio["changeSlides"]>[0], then: number) => void; onHide: () => void }) {
  const [ref, near] = useNear<HTMLLIElement>(root);
  const [html, setHtml] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [over, setOver] = useState(false);
  useEffect(() => {
    if (!near) return;
    let off = false;
    draw(slide.part).then(
      (h) => !off && setHtml(h),
      () => undefined,
    );
    return () => {
      off = true;
    };
  }, [near, slide.part, version, draw]);
  const w = 128;
  return (
    <li
      ref={ref}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("application/x-crate-slide")) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        const from = e.dataTransfer.getData("application/x-crate-slide");
        if (from === "" || Number(from) === index) return;
        e.preventDefault();
        onOp({ kind: "move", from: Number(from), to: index }, index);
      }}
    >
      <button
        type="button"
        data-slide={index}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData("application/x-crate-slide", String(index));
          e.dataTransfer.effectAllowed = "move";
        }}
        aria-current={current ? "true" : undefined}
        aria-label={`Slide ${index + 1}${slide.hidden ? " (hidden)" : ""}`}
        onClick={onOpen}
        onContextMenu={(e) => {
          e.preventDefault();
          onOpen();
          setMenu({ x: e.clientX, y: e.clientY });
        }}
        onKeyDown={(e) => {
          if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
            const to = index + (e.key === "ArrowUp" ? -1 : 1);
            e.preventDefault();
            if (to >= 0 && to < count) onOp({ kind: "move", from: index, to }, to);
          } else if ((e.key === "Delete" || e.key === "Backspace") && count > 1) {
            e.preventDefault();
            onOp({ kind: "delete", index }, Math.min(index, count - 2));
          }
        }}
        className={cx("flex w-full gap-2 rounded-sm p-1 text-left outline-none focus-visible:shadow-focus", current ? "bg-selected" : "hover:bg-hover", over && "shadow-[0_0_0_2px_var(--accent)]")}
      >
        <span className="w-5 shrink-0 pt-0.5 text-right font-mono text-2xs text-ink-3">{index + 1}</span>
        <span className={cx("relative overflow-hidden rounded-xs border border-line bg-white", slide.hidden && "opacity-50")} style={{ width: w, height: size ? (size.height / size.width) * w : 72 }}>
          {near && html !== null && size ? <SlideFrame html={html} deck={size} width={w - 2} /> : null}
          {slide.hidden ? <EyeOff size={12} aria-hidden className="absolute right-1 top-1 text-[#555]" /> : null}
        </span>
      </button>
      <Menu open={menu !== null} onOpenChange={(o) => !o && setMenu(null)}>
        <MenuTrigger asChild>
          <span aria-hidden className="pointer-events-none fixed size-0" style={{ left: menu?.x ?? 0, top: menu?.y ?? 0 }} />
        </MenuTrigger>
        <MenuContent label={`Slide ${index + 1}`}>
          <MenuItem icon={<Copy size={14} aria-hidden />} onSelect={() => onOp({ kind: "duplicate", index }, index + 1)}>
            Duplicate slide
          </MenuItem>
          <MenuItem icon={<ArrowUp size={14} aria-hidden />} disabled={index === 0} onSelect={() => onOp({ kind: "move", from: index, to: index - 1 }, index - 1)}>
            Move up
          </MenuItem>
          <MenuItem icon={<ArrowDown size={14} aria-hidden />} disabled={index >= count - 1} onSelect={() => onOp({ kind: "move", from: index, to: index + 1 }, index + 1)}>
            Move down
          </MenuItem>
          <MenuItem icon={slide.hidden ? <Eye size={14} aria-hidden /> : <EyeOff size={14} aria-hidden />} onSelect={onHide}>
            {slide.hidden ? "Show in slideshow" : "Hide in slideshow"}
          </MenuItem>
          <MenuSeparator />
          <MenuItem icon={<Trash2 size={14} aria-hidden />} danger disabled={count < 2} onSelect={() => onOp({ kind: "delete", index }, Math.min(index, count - 2))}>
            Delete slide
          </MenuItem>
        </MenuContent>
      </Menu>
    </li>
  );
}

function ColorMenu({ label, icon, value = null, clear, disabled, onPick, extra, onClosed }: { label: string; icon: ReactNode; value?: string | null; clear?: string; disabled?: boolean; onPick: (c: string | null) => void; extra?: (c: string | null) => { label: string; run: () => void }; onClosed?: (e: Event) => void }) {
  const [open, setOpen] = useState(false);
  const [last, setLast] = useState<string | null>(null);
  const [custom, setCustom] = useState("#2f6fed");
  const pick = (c: string | null) => {
    setLast(c);
    onPick(c);
    if (!extra) setOpen(false);
  };
  const more = extra?.(last);
  return (
    <Menu open={open} onOpenChange={setOpen}>
      <MenuTrigger asChild>
        <Button size="sm" variant="ghost" aria-label={label} title={label} disabled={disabled ?? false} icon={<span className="flex flex-col items-center gap-px">{icon}{value ? <span aria-hidden className="h-[3px] w-3.5 rounded-full border border-line" style={{ background: value }} /> : null}</span>} onMouseDown={(e) => e.preventDefault()}>
          <ChevronDown size={12} aria-hidden />
        </Button>
      </MenuTrigger>
      <MenuContent label={label} {...(onClosed ? { onCloseAutoFocus: onClosed } : {})}>
        <div role="group" aria-label={label} className="crate-swatches grid grid-cols-5 gap-1.5 p-1.5">
          {PALETTE.map((c) => (
            <button key={c} type="button" aria-label={`Colour ${c}`} aria-pressed={value?.toLowerCase() === c.toLowerCase()} onClick={() => pick(c)} className="size-6 rounded-sm border border-line outline-none focus-visible:shadow-focus aria-pressed:shadow-focus" style={{ background: c }} />
          ))}
        </div>
        <div className="flex items-center gap-2 px-1.5 pb-1.5 text-xs">
          <label className="flex items-center gap-1.5">
            <input type="color" value={custom} onChange={(e) => setCustom(e.target.value)} className="h-6 w-8 cursor-pointer rounded-sm border border-line bg-transparent p-0" />
            Any colour
          </label>
          <Button size="xs" className="ml-auto" onClick={() => pick(custom)}>
            Use
          </Button>
        </div>
        {clear ? <MenuItem onSelect={() => pick(null)}>{clear}</MenuItem> : null}
        {more ? <MenuItem onSelect={more.run}>{more.label}</MenuItem> : null}
      </MenuContent>
    </Menu>
  );
}

function Notes({ value, canEdit, onSave }: { value: string; canEdit: boolean; onSave: (t: string) => void }) {
  const [text, setText] = useState<string | null>(null);
  return (
    <label className="flex shrink-0 flex-col gap-1 border-t border-line-subtle bg-surface px-4 py-2 text-xs text-ink-2">
      Speaker notes
      <textarea
        rows={2}
        disabled={!canEdit}
        placeholder={canEdit ? "Notes only you see while presenting" : "This deck has no notes page. Add one note in PowerPoint and they'll work here."}
        value={text ?? value}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          if (text !== null && text !== value) onSave(text);
          setText(null);
        }}
        className="w-full resize-y rounded-sm border border-line bg-surface px-2 py-1 text-sm text-ink outline-none focus:shadow-focus disabled:opacity-60"
      />
    </label>
  );
}

function TableDialog({ cells, onClose, onSave }: { cells: (string | null)[][]; onClose: () => void; onSave: (c: (string | null)[][]) => void }) {
  const [v, setV] = useState(cells);
  const merged = v.some((r) => r.includes(null));
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Edit table"
      description="Change the words, or add and remove rows and columns at the end. Colours and borders stay as they are."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => onSave(v)}>
            Save table
          </Button>
        </>
      }
    >
      <div className="mb-2 flex flex-wrap gap-1">
        <Button size="xs" onClick={() => setV([...v, v.at(-1)!.map(() => "")])}>
          Add row
        </Button>
        <Button size="xs" onClick={() => setV(v.map((r) => [...r, ""]))}>
          Add column
        </Button>
        {/* Taking away part of a merged cell would break the table. */}
        <Button size="xs" variant="ghost" disabled={merged || v.length < 2} onClick={() => setV(v.slice(0, -1))}>
          Remove last row
        </Button>
        <Button size="xs" variant="ghost" disabled={merged || v[0]!.length < 2} onClick={() => setV(v.map((r) => r.slice(0, -1)))}>
          Remove last column
        </Button>
      </div>
      <div className="max-h-[50vh] overflow-auto">
        <table className="w-full border-collapse">
          <tbody>
            {v.map((row, r) => (
              <tr key={r}>
                {row.map((c, i) => (
                  <td key={i} className="border border-line p-0">
                    {c === null ? (
                      <span className="block px-2 text-xs text-ink-3">merged</span>
                    ) : (
                      <textarea aria-label={`Row ${r + 1}, column ${i + 1}`} rows={Math.max(1, c.split("\n").length)} value={c} onChange={(e) => setV(v.map((x, a) => (a === r ? x.map((y, b) => (b === i ? e.target.value : y)) : x)))} className="block w-full min-w-[90px] resize-none bg-surface px-2 py-1 text-sm text-ink outline-none focus:shadow-focus" />
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Dialog>
  );
}
