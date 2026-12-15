"use client";

import { getFormat, type FileRecord } from "@crate/file-core";
import { Button, cx, EmptyState, FileTypeIcon, IconButton, Segmented, Tooltip, useToast } from "@crate/ui";
import { Cable, FolderTree, Hand, Link2Off, Maximize, Plus, Search, Waypoints, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLibrary } from "@/components/library/library-context";
import { useLibraryUI } from "@/components/library/library-ui";
import { glyphExt } from "@/components/library/file-list";
import { useShell } from "@/components/shell/shell-context";
import { fileActive, folderMap } from "@/lib/library/ops";
import { fileHref, hrefParam } from "@/lib/places";
import { addLink, linkKey, matchName, removeLink, wikiNames } from "@/lib/graph/links";
import { docText, parseDoc } from "@/lib/docs/schema";

/* ---------------------------------------------------------------------------------------------
 * Graph: every file is a dot, coloured by its kind. Lines join files you've connected (drag one
 * dot onto another with the Connect tool) and files that mention each other as [[File name]].
 * Folders can join in as hollow dots. Everything is worked out on this device.
 */

type EdgeKind = "drawn" | "mention" | "folder";
interface GEdge {
  a: string;
  b: string;
  kind: EdgeKind;
}
interface GNode {
  id: string;
  label: string;
  family: string;
  folder: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  fx: number | null;
  fy: number | null;
  r: number;
}

const MENTION_FORMATS = new Set(["md", "txt", "log", "cratedoc"]);
const MENTION_MAX_BYTES = 512 * 1024;
const mentionCache = new Map<string, string[]>();

/** Reads notes and documents for [[File name]] mentions. Cached per file version. */
function useMentions(files: readonly FileRecord[], getBytes: (f: FileRecord) => Promise<Blob | null>) {
  const [found, setFound] = useState<Record<string, string[]>>({});
  useEffect(() => {
    let cancelled = false;
    const readable = files.filter((f) => MENTION_FORMATS.has(f.formatId) && f.size <= MENTION_MAX_BYTES).slice(0, 400);
    void (async () => {
      const out: Record<string, string[]> = {};
      for (const f of readable) {
        const key = `${f.id}:${f.modifiedAt}`;
        let names = mentionCache.get(key);
        if (!names) {
          try {
            const blob = await getBytes(f);
            let text = blob ? await blob.text() : "";
            if (f.formatId === "cratedoc") {
              const r = parseDoc(text);
              text = r.ok ? docText(r.doc.content) : "";
            }
            names = wikiNames(text);
          } catch {
            names = [];
          }
          mentionCache.set(key, names);
        }
        if (names.length) out[f.id] = names;
        if (cancelled) return;
      }
      if (!cancelled) setFound(out);
    })();
    return () => {
      cancelled = true;
    };
  }, [files, getBytes]);
  return found;
}

export function GraphView() {
  const { snapshot, getBytes } = useLibrary();
  const { prefs, setPrefs, navigate, href } = useShell();
  const ui = useLibraryUI();
  const toast = useToast();
  const folders = useMemo(() => folderMap(snapshot.folders), [snapshot.folders]);
  const files = useMemo(() => snapshot.files.filter((f) => fileActive(folders, f)), [snapshot.files, folders]);
  const byId = useMemo(() => new Map(files.map((f) => [f.id, f])), [files]);
  const mentions = useMentions(files, getBytes);

  const [tool, setTool] = useState<"move" | "connect">("move");
  const [showFolders, setShowFolders] = useState(false);
  const [query, setQuery] = useState("");
  const asked = hrefParam(href, "file");
  const [selected, setSelected] = useState<string | null>(asked);
  const [fitTick, setFitTick] = useState(0);
  // "Show in graph" from a file: select that file and bring it to the middle.
  const [lastAsked, setLastAsked] = useState(asked);
  if (asked !== lastAsked) {
    setLastAsked(asked);
    if (asked) setSelected(asked);
  }

  const edges = useMemo(() => {
    const out: GEdge[] = [];
    const seen = new Set<string>();
    const push = (a: string, b: string, kind: EdgeKind) => {
      const k = linkKey(a, b);
      if (a === b || seen.has(k)) return;
      seen.add(k);
      out.push({ a, b, kind });
    };
    for (const [a, b] of prefs.fileLinks) if (byId.has(a) && byId.has(b)) push(a, b, "drawn");
    for (const [from, names] of Object.entries(mentions)) {
      for (const n of names) {
        const to = matchName(n, files);
        if (to) push(from, to, "mention");
      }
    }
    if (showFolders) {
      for (const f of files) if (f.folderId && folders.has(f.folderId)) push(`folder:${f.folderId}`, f.id, "folder");
      for (const d of folders.values()) if (d.parentId && folders.has(d.parentId)) push(`folder:${d.parentId}`, `folder:${d.id}`, "folder");
    }
    return out;
  }, [prefs.fileLinks, mentions, files, byId, showFolders, folders]);

  const nodes = useMemo(() => {
    const degree = new Map<string, number>();
    for (const e of edges) {
      degree.set(e.a, (degree.get(e.a) ?? 0) + 1);
      degree.set(e.b, (degree.get(e.b) ?? 0) + 1);
    }
    const list: Omit<GNode, "x" | "y" | "vx" | "vy" | "fx" | "fy">[] = files.map((f) => ({
      id: f.id,
      label: f.name,
      family: getFormat(f.formatId).family,
      folder: false,
      r: 4.5 + Math.min(9, Math.sqrt(degree.get(f.id) ?? 0) * 2.4),
    }));
    if (showFolders) {
      for (const d of folders.values()) {
        if (d.trashedAt) continue;
        list.push({ id: `folder:${d.id}`, label: d.name, family: "folder", folder: true, r: 6 + Math.min(8, Math.sqrt(degree.get(`folder:${d.id}`) ?? 0) * 1.8) });
      }
    }
    return list;
  }, [files, edges, showFolders, folders]);

  const connect = useCallback(
    (a: string, b: string) => {
      if (a.startsWith("folder:") || b.startsWith("folder:") || a === b) return;
      setPrefs({ fileLinks: addLink(prefs.fileLinks, a, b) });
      toast.show({ message: `Connected ${byId.get(a)?.name ?? "file"} and ${byId.get(b)?.name ?? "file"}.` });
    },
    [prefs.fileLinks, setPrefs, toast, byId],
  );
  const disconnect = (a: string, b: string) => setPrefs({ fileLinks: removeLink(prefs.fileLinks, a, b) });
  const open = useCallback((id: string) => !id.startsWith("folder:") && navigate(fileHref(id)), [navigate]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? new Set(nodes.filter((n) => n.label.toLowerCase().includes(q)).map((n) => n.id)) : null;
  }, [query, nodes]);

  if (snapshot.files.length === 0 && !snapshot.folders.length) {
    return (
      <EmptyState
        icon={<Waypoints size={18} />}
        title="Your graph starts with a file"
        actions={
          <Button variant="primary" icon={<Plus size={14} aria-hidden />} onClick={() => ui.pickFiles()}>
            Add files
          </Button>
        }
      >
        Add a few files, then connect them here: each file becomes a dot, and the lines show how your work fits together.
      </EmptyState>
    );
  }

  const sel = selected && byId.has(selected) ? byId.get(selected)! : null;
  const drawnCount = edges.filter((e) => e.kind === "drawn").length;
  const mentionCount = edges.filter((e) => e.kind === "mention").length;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-line-subtle bg-raised px-4 py-2.5">
        <div className="mr-2 flex items-center gap-2">
          <Waypoints size={17} aria-hidden className="text-accent" />
          <h2 className="text-md font-semibold tracking-[-0.01em]">Graph</h2>
          <span className="text-xs text-ink-3">
            {files.length} files · {drawnCount + mentionCount} connections
          </span>
        </div>
        <label className="relative flex h-8 min-w-[180px] flex-1 items-center sm:max-w-[280px]">
          <Search size={14} aria-hidden className="pointer-events-none absolute left-2.5 text-ink-3" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find a file in the graph"
            aria-label="Find a file in the graph"
            className="h-8 w-full rounded-[8px] border border-line bg-surface pl-8 pr-2 text-sm text-ink outline-none placeholder:text-ink-3 hover:border-line-strong focus-visible:border-accent focus-visible:shadow-focus"
          />
        </label>
        <div className="ml-auto flex items-center gap-1.5">
          <Segmented
            label="Tool"
            value={tool}
            onValueChange={(v) => setTool(v === "connect" ? "connect" : "move")}
            options={[
              { value: "move", label: "Move", icon: <Hand size={14} aria-hidden /> },
              { value: "connect", label: "Connect", icon: <Cable size={14} aria-hidden /> },
            ]}
          />
          <Tooltip content={showFolders ? "Hide folders" : "Show folders as hollow dots"}>
            <IconButton label="Folders" size="sm" aria-pressed={showFolders} onClick={() => setShowFolders(!showFolders)}>
              <FolderTree size={15} aria-hidden />
            </IconButton>
          </Tooltip>
          <Tooltip content="Fit everything in view">
            <IconButton label="Fit to view" size="sm" onClick={() => setFitTick((t) => t + 1)}>
              <Maximize size={15} aria-hidden />
            </IconButton>
          </Tooltip>
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        <div className="relative min-w-0 flex-1">
          <GraphCanvas nodes={nodes} edges={edges} selected={selected} center={asked} matches={matches} tool={tool} fitTick={fitTick} onSelect={setSelected} onOpen={open} onConnect={connect} />
          <Legend />
          {tool === "connect" ? (
            <p className="crate-enter pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded-full bg-ink px-3 py-1.5 text-xs font-medium text-surface shadow-2">Drag from one dot to another to connect them</p>
          ) : null}
          <ul className="sr-only" aria-label="Files and their connections">
            {nodes.map((n) => (
              <li key={n.id}>
                {n.label}:{" "}
                {edges
                  .filter((e) => e.a === n.id || e.b === n.id)
                  .map((e) => nodes.find((m) => m.id === (e.a === n.id ? e.b : e.a))?.label)
                  .filter(Boolean)
                  .join(", ") || "no connections"}
              </li>
            ))}
          </ul>
        </div>
        <aside className="w-[300px] shrink-0 overflow-auto border-l border-line-subtle bg-raised max-lg:hidden">
          {sel ? (
            <Detail file={sel} files={files} edges={edges} byId={byId} onSelect={setSelected} onOpen={open} onConnect={connect} onDisconnect={disconnect} onClose={() => setSelected(null)} />
          ) : (
            <Intro files={files.length} drawn={drawnCount} mentions={mentionCount} />
          )}
        </aside>
      </div>
    </div>
  );
}

const FAMILIES: [string, string][] = [
  ["doc", "Documents"],
  ["sheet", "Sheets"],
  ["slide", "Slides"],
  ["pdf", "PDFs"],
  ["code", "Code and data"],
  ["media", "Media"],
  ["other", "Other"],
];

function Legend() {
  return (
    <ul aria-label="Colours" className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap gap-x-3 gap-y-1 rounded-[10px] border border-line-subtle bg-raised/90 px-3 py-2 text-2xs text-ink-2 shadow-1 backdrop-blur">
      {FAMILIES.map(([f, label]) => (
        <li key={f} className="flex items-center gap-1.5">
          <i className="size-2 rounded-full" style={{ background: `var(--ff-${f})` }} />
          {label}
        </li>
      ))}
    </ul>
  );
}

function Intro({ files, drawn, mentions }: { files: number; drawn: number; mentions: number }) {
  return (
    <div className="p-5">
      <h3 className="text-sm font-semibold text-ink">Your files, connected</h3>
      <p className="mt-1.5 text-sm text-ink-2">Each dot is a file. Lines show how your work fits together. Click a dot to see its connections; double-click to open it.</p>
      <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
        {[
          [files, "files"],
          [drawn, "drawn links"],
          [mentions, "mentions"],
        ].map(([n, l]) => (
          <div key={String(l)} className="rounded-[10px] border border-line-subtle bg-surface px-2 py-2.5">
            <dt className="sr-only">{l}</dt>
            <dd className="text-lg font-semibold tabular-nums text-ink">{n}</dd>
            <dd className="text-2xs text-ink-3">{l}</dd>
          </div>
        ))}
      </dl>
      <h4 className="mt-5 text-xs font-semibold uppercase tracking-wider text-ink-3">Two ways to connect</h4>
      <ol className="mt-2 grid gap-3 text-sm text-ink-2">
        <li className="flex gap-2.5">
          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent/10 text-xs font-semibold text-accent">1</span>
          <span>
            Choose <b className="font-medium text-ink">Connect</b> above, then drag from one dot onto another.
          </span>
        </li>
        <li className="flex gap-2.5">
          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent/10 text-xs font-semibold text-accent">2</span>
          <span>
            In a note or document, write <code className="rounded-xs bg-sunken px-1 font-mono text-xs text-ink">[[File name]]</code>. Crate draws the line by itself.
          </span>
        </li>
      </ol>
      <p className="mt-5 text-xs text-ink-3">Connections are kept on this device, like the rest of your library.</p>
    </div>
  );
}

function Detail({
  file,
  files,
  edges,
  byId,
  onSelect,
  onOpen,
  onConnect,
  onDisconnect,
  onClose,
}: {
  file: FileRecord;
  files: readonly FileRecord[];
  edges: readonly GEdge[];
  byId: Map<string, FileRecord>;
  onSelect: (id: string) => void;
  onOpen: (id: string) => void;
  onConnect: (a: string, b: string) => void;
  onDisconnect: (a: string, b: string) => void;
  onClose: () => void;
}) {
  const [find, setFind] = useState("");
  const links = edges.filter((e) => e.kind !== "folder" && (e.a === file.id || e.b === file.id));
  const linked = new Set(links.map((e) => (e.a === file.id ? e.b : e.a)));
  const q = find.trim().toLowerCase();
  const options = q ? files.filter((f) => f.id !== file.id && !linked.has(f.id) && f.name.toLowerCase().includes(q)).slice(0, 6) : [];
  const fam = getFormat(file.formatId).family;
  return (
    <div className="crate-enter p-4">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-[11px] border border-line-subtle bg-surface shadow-1">
          <FileTypeIcon ext={glyphExt(file.name, file.formatId)} family={fam} size={22} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="break-words text-sm font-semibold text-ink">{file.name}</h3>
          <p className="mt-0.5 text-xs text-ink-3">
            {links.length} {links.length === 1 ? "connection" : "connections"}
          </p>
        </div>
        <IconButton label="Close" size="sm" onClick={onClose}>
          <X size={14} aria-hidden />
        </IconButton>
      </div>
      <Button variant="primary" size="sm" className="mt-3 w-full justify-center" onClick={() => onOpen(file.id)}>
        Open file
      </Button>

      <h4 className="mt-5 text-xs font-semibold uppercase tracking-wider text-ink-3">Connected to</h4>
      {links.length ? (
        <ul className="mt-2 grid gap-1">
          {links.map((e) => {
            const other = byId.get(e.a === file.id ? e.b : e.a);
            if (!other) return null;
            return (
              <li key={linkKey(e.a, e.b)} className="group flex items-center gap-2 rounded-[8px] px-1.5 py-1 hover:bg-hover">
                <FileTypeIcon ext={glyphExt(other.name, other.formatId)} family={getFormat(other.formatId).family} size={15} />
                <button type="button" onClick={() => onSelect(other.id)} className="min-w-0 flex-1 truncate text-left text-sm text-ink outline-none focus-visible:underline">
                  {other.name}
                </button>
                <span className={cx("shrink-0 rounded-full px-1.5 py-px text-2xs", e.kind === "drawn" ? "bg-accent/10 font-medium text-accent" : "bg-sunken text-ink-3")}>{e.kind === "drawn" ? "linked" : "mention"}</span>
                {e.kind === "drawn" ? (
                  <Tooltip content="Remove this link">
                    <IconButton label={`Disconnect ${other.name}`} size="sm" className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100" onClick={() => onDisconnect(e.a, e.b)}>
                      <Link2Off size={13} aria-hidden />
                    </IconButton>
                  </Tooltip>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-ink-3">Nothing yet. Connect it to another file below, or drag its dot onto another with the Connect tool.</p>
      )}

      <h4 className="mt-5 text-xs font-semibold uppercase tracking-wider text-ink-3">Connect to a file</h4>
      <label className="relative mt-2 flex items-center">
        <Search size={13} aria-hidden className="pointer-events-none absolute left-2.5 text-ink-3" />
        <input
          value={find}
          onChange={(e) => setFind(e.target.value)}
          placeholder="Type a file name"
          aria-label="Find a file to connect"
          className="h-8 w-full rounded-[8px] border border-line bg-surface pl-8 pr-2 text-sm text-ink outline-none placeholder:text-ink-3 hover:border-line-strong focus-visible:border-accent focus-visible:shadow-focus"
        />
      </label>
      {options.length ? (
        <ul className="mt-1.5 grid gap-0.5">
          {options.map((o) => (
            <li key={o.id}>
              <button
                type="button"
                onClick={() => {
                  onConnect(file.id, o.id);
                  setFind("");
                }}
                className="flex w-full items-center gap-2 rounded-[8px] px-1.5 py-1.5 text-left text-sm text-ink outline-none hover:bg-hover focus-visible:bg-hover"
              >
                <FileTypeIcon ext={glyphExt(o.name, o.formatId)} family={getFormat(o.formatId).family} size={15} />
                <span className="min-w-0 flex-1 truncate">{o.name}</span>
                <Plus size={13} aria-hidden className="text-ink-3" />
              </button>
            </li>
          ))}
        </ul>
      ) : q ? (
        <p className="mt-1.5 text-xs text-ink-3">No other file matches.</p>
      ) : null}
    </div>
  );
}

/* ------------------------------------ the canvas ------------------------------------------- */

interface Colors {
  accent: string;
  text: string;
  text2: string;
  text3: string;
  line: string;
  surface: string;
  warn: string;
  family: Record<string, string>;
  font: string;
}

function readColors(el: Element): Colors {
  const cs = getComputedStyle(el);
  const v = (n: string, fb: string) => cs.getPropertyValue(n).trim() || fb;
  const family: Record<string, string> = {};
  for (const f of ["doc", "sheet", "slide", "pdf", "code", "media", "archive", "other"]) family[f] = v(`--ff-${f}`, "#8b8d98");
  return {
    accent: v("--accent", "#2747D9"),
    text: v("--text", "#111"),
    text2: v("--text-2", "#555"),
    text3: v("--text-3", "#888"),
    line: v("--border", "#ddd"),
    surface: v("--bg-surface", "#fff"),
    warn: v("--warn", "#e2a336"),
    family,
    font: cs.fontFamily || "system-ui, sans-serif",
  };
}

function GraphCanvas({
  nodes,
  edges,
  selected,
  center,
  matches,
  tool,
  fitTick,
  onSelect,
  onOpen,
  onConnect,
}: {
  nodes: Omit<GNode, "x" | "y" | "vx" | "vy" | "fx" | "fy">[];
  edges: GEdge[];
  selected: string | null;
  center: string | null;
  matches: Set<string> | null;
  tool: "move" | "connect";
  fitTick: number;
  onSelect: (id: string | null) => void;
  onOpen: (id: string) => void;
  onConnect: (a: string, b: string) => void;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const sim = useRef<{ nodes: GNode[]; index: Map<string, GNode>; alpha: number }>({ nodes: [], index: new Map(), alpha: 1 });
  const cam = useRef({ x: 0, y: 0, k: 1 });
  const size = useRef({ w: 0, h: 0, dpr: 1 });
  const colors = useRef<Colors | null>(null);
  const hover = useRef<string | null>(null);
  const drag = useRef<{ mode: "pan" | "node" | "connect"; id?: string; sx: number; sy: number; moved: boolean; cx: number; cy: number; ox: number; oy: number } | null>(null);
  const frame = useRef(0);
  const view = useRef({ edges, selected, matches, tool });
  const fitted = useRef(false);
  const reduced = useRef(false);
  // Until the person pans or zooms, the camera keeps the whole graph in view (or follows the file
  // they came to see) while the dots settle.
  const touched = useRef(false);
  const follow = useRef<string | null>(null);

  useEffect(() => {
    view.current = { edges, selected, matches, tool };
    kick(0);
  });

  const toWorld = (sx: number, sy: number) => {
    const { w, h } = size.current;
    const c = cam.current;
    return { x: (sx - w / 2 - c.x) / c.k, y: (sy - h / 2 - c.y) / c.k };
  };
  const hit = (sx: number, sy: number): GNode | null => {
    const p = toWorld(sx, sy);
    let best: GNode | null = null;
    let bd = Infinity;
    for (const n of sim.current.nodes) {
      const d = Math.hypot(n.x - p.x, n.y - p.y);
      const reach = n.r + 6 / cam.current.k;
      if (d < reach && d < bd) {
        best = n;
        bd = d;
      }
    }
    return best;
  };

  const fit = useCallback(() => {
    const ns = sim.current.nodes;
    const { w, h } = size.current;
    if (!ns.length || !w) return;
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const n of ns) {
      x0 = Math.min(x0, n.x);
      y0 = Math.min(y0, n.y);
      x1 = Math.max(x1, n.x);
      y1 = Math.max(y1, n.y);
    }
    const k = Math.min(2, Math.max(0.2, Math.min((w - 120) / Math.max(1, x1 - x0), (h - 120) / Math.max(1, y1 - y0))));
    cam.current = { k, x: -((x0 + x1) / 2) * k, y: -((y0 + y1) / 2) * k };
  }, []);

  // Keep positions for dots that stay; new dots start near the middle in a spiral.
  useEffect(() => {
    const old = sim.current.index;
    const next: GNode[] = nodes.map((n, i) => {
      const prev = old.get(n.id);
      if (prev) return { ...prev, ...n };
      const a = i * 2.39996;
      const rad = 12 * Math.sqrt(i + 1);
      return { ...n, x: Math.cos(a) * rad, y: Math.sin(a) * rad, vx: 0, vy: 0, fx: null, fy: null };
    });
    sim.current = { nodes: next, index: new Map(next.map((n) => [n.id, n])), alpha: Math.max(sim.current.alpha, old.size ? 0.5 : 1) };
    if (!fitted.current || reduced.current) {
      for (let i = 0; i < (reduced.current ? 400 : 180); i++) tick();
      if (!fitted.current) {
        fit();
        fitted.current = true;
        const focus = view.current.selected && sim.current.index.get(view.current.selected);
        if (focus) cam.current = { k: 1.4, x: -focus.x * 1.4, y: -focus.y * 1.4 };
      }
    }
    kick(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodes, edges]);

  useEffect(() => {
    follow.current = center;
    touched.current = false;
    kick(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [center]);

  useEffect(() => {
    if (fitTick) {
      follow.current = null;
      touched.current = false;
      fit();
      kick(0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitTick]);

  function tick() {
    const s = sim.current;
    const ns = s.nodes;
    const alpha = s.alpha;
    const n = ns.length;
    // Every dot pushes the others away.
    for (let i = 0; i < n; i++) {
      const a = ns[i]!;
      for (let j = i + 1; j < n; j++) {
        const b = ns[j]!;
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let d2 = dx * dx + dy * dy;
        if (d2 < 1) {
          dx = Math.random() - 0.5;
          dy = Math.random() - 0.5;
          d2 = 1;
        }
        // Dots never sit on top of each other: keep room for their names.
        const room = a.r + b.r + 34;
        if (d2 < room * room) {
          const d = Math.sqrt(d2);
          const push = ((room - d) / d) * 0.25;
          a.vx -= dx * push;
          a.vy -= dy * push;
          b.vx += dx * push;
          b.vy += dy * push;
        }
        if (d2 > 250000) continue;
        const f = (-240 * alpha) / d2;
        a.vx += dx * f;
        a.vy += dy * f;
        b.vx -= dx * f;
        b.vy -= dy * f;
      }
    }
    // Lines pull their two dots together.
    for (const e of view.current.edges) {
      const a = s.index.get(e.a);
      const b = s.index.get(e.b);
      if (!a || !b) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.max(1, Math.hypot(dx, dy));
      const want = e.kind === "folder" ? 60 : 96;
      const k = ((d - want) / d) * alpha * (e.kind === "folder" ? 0.12 : 0.1);
      a.vx += dx * k;
      a.vy += dy * k;
      b.vx -= dx * k;
      b.vy -= dy * k;
    }
    for (const p of ns) {
      // A gentle pull to the middle keeps lone files from drifting away.
      p.vx -= p.x * 0.008 * alpha;
      p.vy -= p.y * 0.008 * alpha;
      p.vx *= 0.6;
      p.vy *= 0.6;
      if (p.fx !== null && p.fy !== null) {
        p.x = p.fx;
        p.y = p.fy;
        p.vx = p.vy = 0;
      } else {
        p.x += p.vx;
        p.y += p.vy;
      }
    }
    s.alpha = Math.max(0, alpha * 0.985);
  }

  function draw() {
    const c = canvas.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    if (!colors.current) colors.current = readColors(c);
    const col = colors.current;
    const { w, h, dpr } = size.current;
    const { k, x: cx, y: cy } = cam.current;
    const { edges: es, selected: sel, matches: m } = view.current;
    const s = sim.current;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.translate(w / 2 + cx, h / 2 + cy);
    ctx.scale(k, k);

    const focusId = hover.current ?? sel;
    const near = new Set<string>();
    if (focusId) {
      near.add(focusId);
      for (const e of es) {
        if (e.a === focusId) near.add(e.b);
        if (e.b === focusId) near.add(e.a);
      }
    }
    const dimmed = (id: string) => (focusId ? !near.has(id) : m ? !m.has(id) : false);

    for (const e of es) {
      const a = s.index.get(e.a);
      const b = s.index.get(e.b);
      if (!a || !b) continue;
      const lit = focusId !== null && (e.a === focusId || e.b === focusId);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.setLineDash(e.kind === "mention" ? [4 / k, 3 / k] : e.kind === "folder" ? [1.5 / k, 3 / k] : []);
      ctx.strokeStyle = lit ? col.accent : col.text3;
      ctx.globalAlpha = lit ? 0.9 : focusId || m ? 0.07 : e.kind === "folder" ? 0.25 : 0.5;
      ctx.lineWidth = (lit ? 1.8 : 1.1) / k;
      ctx.stroke();
    }
    ctx.setLineDash([]);

    const d = drag.current;
    if (d?.mode === "connect" && d.id) {
      const a = s.index.get(d.id);
      if (a) {
        const p = toWorld(d.cx, d.cy);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(p.x, p.y);
        ctx.setLineDash([6 / k, 4 / k]);
        ctx.strokeStyle = col.accent;
        ctx.globalAlpha = 0.9;
        ctx.lineWidth = 2 / k;
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    for (const n of s.nodes) {
      ctx.globalAlpha = dimmed(n.id) ? 0.18 : 1;
      ctx.beginPath();
      ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
      const fill = n.folder ? col.text3 : (col.family[n.family] ?? col.family.other!);
      if (n.folder) {
        ctx.fillStyle = col.surface;
        ctx.fill();
        ctx.lineWidth = 2 / k;
        ctx.strokeStyle = fill;
        ctx.stroke();
      } else {
        ctx.fillStyle = fill;
        ctx.fill();
      }
      if (n.id === sel || n.id === hover.current || (m && m.has(n.id))) {
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r + 3.5 / k, 0, Math.PI * 2);
        ctx.lineWidth = 2 / k;
        ctx.strokeStyle = m && m.has(n.id) && n.id !== sel ? col.warn : col.accent;
        ctx.stroke();
      }
    }

    // Names: always when zoomed in, otherwise for the dots in focus and search results.
    const fs = 12 / k;
    ctx.font = `500 ${fs}px ${col.font}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.lineJoin = "round";
    for (const n of s.nodes) {
      const show = k > 1.15 || near.has(n.id) || (m && m.has(n.id)) || n.id === sel || s.nodes.length <= 14;
      if (!show) continue;
      const label = n.label.length > 32 ? `${n.label.slice(0, 30)}…` : n.label;
      ctx.globalAlpha = dimmed(n.id) ? 0.3 : 1;
      ctx.lineWidth = 3.5 / k;
      ctx.strokeStyle = col.surface;
      ctx.strokeText(label, n.x, n.y + n.r + 4 / k);
      ctx.fillStyle = n.id === sel || n.id === hover.current ? col.text : col.text2;
      ctx.fillText(label, n.x, n.y + n.r + 4 / k);
    }
    ctx.globalAlpha = 1;
  }

  function kick(alpha: number) {
    sim.current.alpha = Math.max(sim.current.alpha, alpha);
    if (frame.current) return;
    frame.current = requestAnimationFrame(loop);
  }
  function frameCamera() {
    if (touched.current) return;
    const n = follow.current ? sim.current.index.get(follow.current) : null;
    if (n) {
      const k = Math.max(1.3, Math.min(cam.current.k, 2));
      cam.current = { k, x: -n.x * k, y: -n.y * k };
    } else if (!follow.current) fit();
  }
  function loop() {
    frame.current = 0;
    const s = sim.current;
    frameCamera();
    if (!reduced.current && (s.alpha > 0.004 || drag.current?.mode === "node")) {
      if (drag.current?.mode === "node") s.alpha = Math.max(s.alpha, 0.25);
      tick();
      draw();
      frame.current = requestAnimationFrame(loop);
    } else draw();
  }

  useEffect(() => {
    reduced.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const el = wrap.current;
    const c = canvas.current;
    if (!el || !c) return;
    const resize = () => {
      const r = el.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      size.current = { w: r.width, h: r.height, dpr };
      c.width = Math.round(r.width * dpr);
      c.height = Math.round(r.height * dpr);
      c.style.width = `${r.width}px`;
      c.style.height = `${r.height}px`;
      if (!fitted.current && sim.current.nodes.length) fit();
      kick(0);
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();
    // Theme or accent changes: read the colours again.
    const mo = new MutationObserver(() => {
      colors.current = null;
      kick(0);
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style", "data-theme"] });
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      touched.current = true;
      const r = c.getBoundingClientRect();
      const sx = e.clientX - r.left;
      const sy = e.clientY - r.top;
      const before = toWorld(sx, sy);
      const k = Math.min(4, Math.max(0.15, cam.current.k * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0025))));
      cam.current.k = k;
      const { w, h } = size.current;
      cam.current.x = sx - w / 2 - before.x * k;
      cam.current.y = sy - h / 2 - before.y * k;
      kick(0);
    };
    c.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      ro.disconnect();
      mo.disconnect();
      c.removeEventListener("wheel", onWheel);
      cancelAnimationFrame(frame.current);
      frame.current = 0;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const local = (e: { clientX: number; clientY: number }) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  return (
    <div ref={wrap} className="crate-graph absolute inset-0 overflow-hidden">
      <canvas
        ref={canvas}
        role="img"
        aria-label={`Graph of ${nodes.length} files and ${edges.length} connections. The list of files and connections follows.`}
        className={cx("block touch-none", tool === "connect" ? "cursor-crosshair" : "cursor-grab active:cursor-grabbing")}
        onPointerDown={(e) => {
          const p = local(e);
          const n = hit(p.x, p.y);
          (e.target as Element).setPointerCapture(e.pointerId);
          const c = cam.current;
          touched.current = true;
          if (n && view.current.tool === "connect" && !n.folder) drag.current = { mode: "connect", id: n.id, sx: p.x, sy: p.y, cx: p.x, cy: p.y, moved: false, ox: 0, oy: 0 };
          else if (n) {
            n.fx = n.x;
            n.fy = n.y;
            drag.current = { mode: "node", id: n.id, sx: p.x, sy: p.y, cx: p.x, cy: p.y, moved: false, ox: 0, oy: 0 };
            kick(0.25);
          } else {
            touched.current = true;
            drag.current = { mode: "pan", sx: p.x, sy: p.y, cx: p.x, cy: p.y, moved: false, ox: c.x, oy: c.y };
          }
        }}
        onPointerMove={(e) => {
          const p = local(e);
          const d = drag.current;
          if (!d) {
            const n = hit(p.x, p.y);
            if ((n?.id ?? null) !== hover.current) {
              hover.current = n?.id ?? null;
              canvas.current!.style.cursor = n ? (view.current.tool === "connect" ? "crosshair" : "pointer") : "";
              kick(0);
            }
            return;
          }
          if (Math.hypot(p.x - d.sx, p.y - d.sy) > 3) d.moved = true;
          d.cx = p.x;
          d.cy = p.y;
          if (d.mode === "pan") {
            cam.current.x = d.ox + (p.x - d.sx);
            cam.current.y = d.oy + (p.y - d.sy);
          } else if (d.mode === "node" && d.id) {
            const n = sim.current.index.get(d.id);
            const w = toWorld(p.x, p.y);
            if (n) {
              n.fx = w.x;
              n.fy = w.y;
            }
          } else if (d.mode === "connect") {
            const n = hit(p.x, p.y);
            hover.current = n && n.id !== d.id && !n.folder ? n.id : null;
          }
          kick(d.mode === "node" ? 0.25 : 0);
        }}
        onPointerUp={(e) => {
          const p = local(e);
          const d = drag.current;
          drag.current = null;
          if (!d) return;
          if (d.mode === "node" && d.id) {
            const n = sim.current.index.get(d.id);
            if (n) {
              n.fx = null;
              n.fy = null;
            }
          }
          if (d.mode === "connect" && d.id) {
            const n = hit(p.x, p.y);
            if (n && n.id !== d.id && !n.folder) onConnect(d.id, n.id);
            else if (!d.moved) onSelect(d.id);
          } else if (!d.moved) onSelect(d.id && !d.id.startsWith("folder:") ? d.id : null);
          hover.current = null;
          kick(0.1);
        }}
        onDoubleClick={(e) => {
          const p = local(e);
          const n = hit(p.x, p.y);
          if (n && !n.folder) onOpen(n.id);
        }}
      />
    </div>
  );
}
