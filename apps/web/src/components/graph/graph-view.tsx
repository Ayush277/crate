"use client";

import { getFormat, type FileRecord } from "@crate/file-core";
import { Button, cx, EmptyState, FileTypeIcon, IconButton, Menu, MenuContent, MenuItem, MenuTrigger, Segmented, Tooltip, useToast } from "@crate/ui";
import { Cable, CircleDot, ExternalLink, Folder, Hand, Hash, Link2Off, Maximize, Plus, Search, SlidersHorizontal, Waypoints, X, ZoomIn, ZoomOut } from "lucide-react";
import { useCallback, useDeferredValue, useMemo, useState } from "react";
import { useLibrary } from "@/components/library/library-context";
import { useLibraryUI } from "@/components/library/library-ui";
import { useShell } from "@/components/shell/shell-context";
import { addLink, linkKey, removeLink } from "@/lib/graph/links";
import { buildGraph, isFileNode, type EdgeKind, type GEdge, type GNode } from "@/lib/graph/model";
import type { GraphOptions } from "@/lib/graph/options";
import { glyphExt } from "@/lib/library/glyph";
import { fileActive, folderMap, folderPath } from "@/lib/library/ops";
import { fileHref, folderHref, hrefParam } from "@/lib/places";
import { GraphCanvas, type Asked } from "./graph-canvas";
import { GraphPanel } from "./graph-panel";
import { useInside, useSimilar } from "./use-inside";

/* ---------------------------------------------------------------------------------------------
 * Graph: the library as a map, in the manner of Obsidian's. Every file is a dot with its name; folders
 * and tags are dots too. Lines join files to their folders and tags, files that mention, pin or hold
 * each other, files on the same canvas, files about the same thing, and files joined by hand.
 * Everything is worked out on this device.
 */

const field = "h-8 w-full rounded-sm border border-line bg-surface pl-8 pr-2 text-sm text-ink outline-none placeholder:text-ink-3 hover:border-line-strong focus-visible:border-accent focus-visible:shadow-focus";

export function GraphView() {
  const { snapshot, getBytes } = useLibrary();
  const { prefs, setPrefs, navigate, href } = useShell();
  const ui = useLibraryUI();
  const toast = useToast();
  const folders = useMemo(() => folderMap(snapshot.folders), [snapshot.folders]);
  const files = useMemo(() => snapshot.files.filter((f) => fileActive(folders, f)), [snapshot.files, folders]);
  const byId = useMemo(() => new Map(files.map((f) => [f.id, f])), [files]);
  const options = prefs.graph;
  const inside = useInside(files, getBytes);
  const similar = useSimilar(files, options.similar);

  const [connecting, setConnecting] = useState(false);
  const [panel, setPanel] = useState(false);
  const [find, setFind] = useState("");
  const [query, setQuery] = useState("");
  const filter = useDeferredValue(query);
  const cameFor = hrefParam(href, "file");
  const [selected, setSelected] = useState<string | null>(cameFor);
  const [center, setCenter] = useState(cameFor);
  const [local, setLocal] = useState<{ id: string; depth: number } | null>(null);
  const [asked, setAsked] = useState<Asked>({ fit: 0, zoomIn: 0, zoomOut: 0, play: 0 });
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const ask = (what: keyof Asked) => setAsked((a) => ({ ...a, [what]: a[what] + 1 }));
  // "Show in graph" from a file: select that file and bring it to the middle.
  const [lastCame, setLastCame] = useState(cameFor);
  if (cameFor !== lastCame) {
    setLastCame(cameFor);
    if (cameFor) {
      setSelected(cameFor);
      setCenter(cameFor);
    }
  }

  const { folders: withFolders, tags, similar: withSimilar, missing, alone, colour, groups } = options;
  const { nodes, edges } = useMemo(
    () => buildGraph({ files, folders, folderColours: prefs.folderColours, drawn: prefs.fileLinks, inside, similar, options: { folders: withFolders, tags, similar: withSimilar, missing, alone, colour, groups }, query: filter, local }),
    [files, folders, prefs.folderColours, prefs.fileLinks, inside, similar, withFolders, tags, withSimilar, missing, alone, colour, groups, filter, local],
  );
  const nodeById = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  const set = useCallback((patch: Partial<GraphOptions>) => setPrefs({ graph: { ...options, ...patch } }), [options, setPrefs]);
  const connect = useCallback(
    (a: string, b: string) => {
      if (!isFileNode(a) || !isFileNode(b) || a === b) return;
      setPrefs({ fileLinks: addLink(prefs.fileLinks, a, b) });
      toast.show({ message: `Connected ${byId.get(a)?.name ?? "file"} and ${byId.get(b)?.name ?? "file"}.` });
    },
    [prefs.fileLinks, setPrefs, toast, byId],
  );
  const disconnect = (a: string, b: string) => setPrefs({ fileLinks: removeLink(prefs.fileLinks, a, b) });
  const open = useCallback(
    (id: string) => {
      if (isFileNode(id)) navigate(fileHref(id));
      else if (id.startsWith("folder:")) navigate(folderHref(id.slice(7)));
      else setSelected(id);
    },
    [navigate],
  );
  const around = (id: string) => {
    setLocal({ id, depth: local?.depth ?? 1 });
    setSelected(id);
    ask("fit");
  };

  const matches = useMemo(() => {
    const q = find.trim().toLowerCase();
    return q ? new Set(nodes.filter((n) => n.label.toLowerCase().includes(q)).map((n) => n.id)) : null;
  }, [find, nodes]);

  if (snapshot.files.length === 0 && !snapshot.folders.length) {
    return (
      <EmptyState
        icon={<Waypoints size={18} />}
        title="Your graph starts with a file"
        actions={
          <Button variant="primary" icon={<Plus size={14} aria-hidden />} onClick={() => ui.openAdd()}>
            Add files
          </Button>
        }
      >
        Add a few files and they appear here by name, joined to their folders, their tags and each other.
      </EmptyState>
    );
  }

  const chosen = selected ? (nodeById.get(selected) ?? null) : null;
  const shownFiles = nodes.reduce((n, x) => n + (x.type === "file" ? 1 : 0), 0);
  const centre = local ? nodeById.get(local.id) : null;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-line-subtle bg-raised px-4 py-2.5">
        <div className="mr-2 flex items-center gap-2">
          <Waypoints size={17} aria-hidden className="text-accent" />
          <h2 className="text-md font-semibold tracking-[-0.01em]">Graph</h2>
          <span className="text-xs text-ink-3">
            {shownFiles} {shownFiles === 1 ? "file" : "files"} · {edges.length} {edges.length === 1 ? "connection" : "connections"}
          </span>
        </div>
        <label className="relative flex h-8 min-w-[160px] flex-1 items-center sm:max-w-[280px]">
          <Search size={14} aria-hidden className="pointer-events-none absolute left-2.5 text-ink-3" />
          <input
            value={find}
            onChange={(e) => setFind(e.target.value)}
            onKeyDown={(e) => {
              const first = matches?.values().next().value;
              if (e.key !== "Enter" || !first) return;
              setSelected(first);
              setCenter(first);
            }}
            placeholder="Find a file in the graph"
            aria-label="Find a file in the graph"
            className={field}
          />
        </label>
        {local ? (
          <span className="inline-flex h-8 min-w-0 max-w-[260px] items-center gap-1.5 rounded-full bg-accent/10 pl-3 pr-1 text-xs font-medium text-accent">
            <span className="truncate">Around {centre?.label ?? "this file"}</span>
            <IconButton
              label="Show the whole graph"
              size="sm"
              onClick={() => {
                setLocal(null);
                ask("fit");
              }}
            >
              <X size={13} aria-hidden />
            </IconButton>
          </span>
        ) : null}
        <div className="ml-auto flex items-center gap-1.5">
          <Segmented
            label="Tool"
            value={connecting ? "connect" : "move"}
            onValueChange={(v) => setConnecting(v === "connect")}
            options={[
              { value: "move", label: "Move", icon: <Hand size={14} aria-hidden /> },
              { value: "connect", label: "Connect", icon: <Cable size={14} aria-hidden /> },
            ]}
          />
          <Tooltip content="Filters, groups, display and forces">
            <IconButton label="Graph settings" size="sm" aria-pressed={panel} onClick={() => setPanel(!panel)}>
              <SlidersHorizontal size={15} aria-hidden />
            </IconButton>
          </Tooltip>
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        <div className="relative min-w-0 flex-1">
          <GraphCanvas nodes={nodes} edges={edges} options={options} selected={chosen?.id ?? null} center={center} matches={matches} connecting={connecting} asked={asked} onSelect={setSelected} onOpen={open} onConnect={connect} onMenu={(id, x, y) => setMenu({ id, x, y })} />
          <Legend nodes={nodes} options={options} />
          <div className="crate-float absolute bottom-3 right-3 flex flex-col rounded-md p-0.5 shadow-1 max-lg:bottom-auto max-lg:top-3 max-lg:left-3 max-lg:right-auto">
            <IconButton label="Zoom in" size="sm" onClick={() => ask("zoomIn")}>
              <ZoomIn size={15} aria-hidden />
            </IconButton>
            <IconButton label="Zoom out" size="sm" onClick={() => ask("zoomOut")}>
              <ZoomOut size={15} aria-hidden />
            </IconButton>
            <IconButton label="Fit everything in view" size="sm" onClick={() => ask("fit")}>
              <Maximize size={15} aria-hidden />
            </IconButton>
          </div>
          {panel ? <GraphPanel options={options} set={set} query={query} onQuery={setQuery} local={local?.depth ?? null} onDepth={(depth) => local && setLocal({ ...local, depth })} onPlay={() => ask("play")} onClose={() => setPanel(false)} /> : null}
          {connecting ? <p className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded-full bg-ink px-3 py-1.5 text-xs font-medium text-paper shadow-2">Drag from one file to another to connect them</p> : null}
          {nodes.length === 0 ? <p className="pointer-events-none absolute inset-0 grid place-items-center p-6 text-center text-sm text-ink-3">No file matches these filters.</p> : null}
          {chosen ? (
            <div className="crate-float absolute inset-x-3 bottom-3 max-h-[45%] overflow-auto rounded-lg shadow-2 lg:hidden">
              <Detail key={chosen.id} node={chosen} file={byId.get(chosen.id)} files={files} edges={edges} nodes={nodeById} onSelect={setSelected} onOpen={open} onAround={around} onConnect={connect} onDisconnect={disconnect} onClose={() => setSelected(null)} />
            </div>
          ) : null}
          <NodeList nodes={nodes} edges={edges} names={nodeById} />
        </div>
        <aside className="w-[300px] shrink-0 overflow-auto border-l border-line-subtle bg-raised max-lg:hidden">
          {chosen ? (
            <Detail key={chosen.id} node={chosen} file={byId.get(chosen.id)} files={files} edges={edges} nodes={nodeById} onSelect={setSelected} onOpen={open} onAround={around} onConnect={connect} onDisconnect={disconnect} onClose={() => setSelected(null)} />
          ) : (
            <Intro nodes={nodes} edges={edges} />
          )}
        </aside>
      </div>

      <Menu open={menu !== null} onOpenChange={(o) => !o && setMenu(null)}>
        <MenuTrigger asChild>
          <span aria-hidden className="pointer-events-none fixed size-0" style={{ left: menu?.x ?? 0, top: menu?.y ?? 0 }} />
        </MenuTrigger>
        <MenuContent label="Graph">
          {menu && !menu.id.startsWith("tag:") ? (
            <MenuItem icon={<ExternalLink size={14} aria-hidden />} onSelect={() => open(menu.id)}>
              Open
            </MenuItem>
          ) : null}
          <MenuItem icon={<CircleDot size={14} aria-hidden />} onSelect={() => menu && around(menu.id)}>
            Show only what&apos;s around it
          </MenuItem>
          {menu && isFileNode(menu.id) ? (
            <MenuItem icon={<Cable size={14} aria-hidden />} onSelect={() => setConnecting(true)}>
              Connect to another file
            </MenuItem>
          ) : null}
        </MenuContent>
      </Menu>
    </div>
  );
}

/** The same graph as a list, for screen readers. */
function NodeList({ nodes, edges, names }: { nodes: readonly GNode[]; edges: readonly GEdge[]; names: ReadonlyMap<string, GNode> }) {
  const joined = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const e of edges)
      for (const [a, b] of [
        [e.a, e.b],
        [e.b, e.a],
      ] as const) {
        const label = names.get(b)?.label;
        if (label) m.set(a, [...(m.get(a) ?? []), label]);
      }
    return m;
  }, [edges, names]);
  return (
    <ul className="sr-only" aria-label="Files and their connections">
      {nodes.map((n) => (
        <li key={n.id}>
          {n.label}: {joined.get(n.id)?.join(", ") ?? "no connections"}
        </li>
      ))}
    </ul>
  );
}

const FAMILIES: [string, string][] = [
  ["doc", "Documents"],
  ["sheet", "Sheets"],
  ["slide", "Slides"],
  ["pdf", "PDFs"],
  ["code", "Code and data"],
  ["media", "Media"],
  ["archive", "Archives"],
  ["other", "Other"],
];

/** Only the colours that are on screen. */
function Legend({ nodes, options }: { nodes: readonly GNode[]; options: GraphOptions }) {
  const kinds = new Set(nodes.filter((n) => n.type === "file" && !n.hex).map((n) => n.family));
  const groups = options.groups.filter((g) => g.find.trim());
  const has = (type: GNode["type"]) => nodes.some((n) => n.type === type);
  return (
    <ul aria-label="Colours" className="crate-float pointer-events-none absolute bottom-3 left-3 flex max-w-[calc(100%-80px)] flex-wrap gap-x-3 gap-y-1 rounded-md px-3 py-2 text-2xs text-ink-2 shadow-1 max-lg:hidden">
      {groups.map((g, i) => (
        <li key={i} className="flex items-center gap-1.5">
          <i className="size-2 rounded-full" style={{ background: g.colour }} />
          {g.find}
        </li>
      ))}
      {FAMILIES.filter(([f]) => kinds.has(f)).map(([f, label]) => (
        <li key={f} className="flex items-center gap-1.5">
          <i className="size-2 rounded-full" style={{ background: `var(--ff-${f})` }} />
          {label}
        </li>
      ))}
      {has("folder") ? (
        <li className="flex items-center gap-1.5">
          <i className="size-2 rounded-full border-2 border-ink-3" />
          Folders
        </li>
      ) : null}
      {has("tag") ? (
        <li className="flex items-center gap-1.5">
          <i className="size-2 rounded-full bg-ok" />
          Tags
        </li>
      ) : null}
    </ul>
  );
}

function Intro({ nodes, edges }: { nodes: readonly GNode[]; edges: readonly GEdge[] }) {
  const most = [...nodes].filter((n) => n.type === "file" && n.links).sort((a, b) => b.links - a.links).slice(0, 5);
  const count = (...kinds: EdgeKind[]) => edges.filter((e) => kinds.includes(e.kind)).length;
  return (
    <div className="p-5">
      <h3 className="text-sm font-semibold text-ink">Your files, mapped</h3>
      <p className="mt-1.5 text-sm text-ink-2">Every dot is a file, folder or tag, with its name. Point at one to see what it&apos;s joined to, click it for details, double-click to open it.</p>
      <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
        {(
          [
            [count("mention", "pinned", "canvas"), "links inside"],
            [count("similar"), "similar"],
            [count("drawn"), "drawn"],
          ] as const
        ).map(([n, l]) => (
          <div key={l} className="rounded-md border border-line-subtle bg-surface px-2 py-2.5">
            <dt className="sr-only">{l}</dt>
            <dd className="text-lg font-semibold tabular-nums text-ink">{n}</dd>
            <dd className="text-2xs text-ink-3">{l}</dd>
          </div>
        ))}
      </dl>
      {most.length ? (
        <>
          <h4 className="mt-5 text-xs font-semibold text-ink-3">Most connected</h4>
          <ul className="mt-1.5 grid gap-1 text-sm text-ink">
            {most.map((n) => (
              <li key={n.id} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate">{n.label}</span>
                <span className="tabular-nums text-ink-3">{n.links}</span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <h4 className="mt-5 text-xs font-semibold text-ink-3">Add your own connections</h4>
      <ul className="mt-1.5 grid gap-2 text-sm text-ink-2">
        <li>
          Choose <b className="font-medium text-ink">Connect</b> above, then drag from one file to another.
        </li>
        <li>
          In a note or document, write <code className="rounded-xs bg-sunken px-1 font-mono text-xs text-ink">[[File name]]</code>.
        </li>
        <li>Give files the same tag, or put them on one canvas.</li>
      </ul>
    </div>
  );
}

/** What a line means, from one end of it. */
function reason(e: GEdge, mine: boolean): string {
  switch (e.kind) {
    case "drawn":
      return "Connected by you";
    case "mention":
      return mine ? "Mentioned here" : "Mentions this";
    case "canvas":
      return e.why ?? (mine ? "On this canvas" : "Canvas it's on");
    case "pinned":
      return mine ? "Pinned here" : "Pins this";
    case "similar":
      return `Shares: ${e.why ?? "similar words"}`;
    case "folder":
      return mine ? "Inside" : "Its folder";
    case "tag":
      return mine ? "Tag" : "Has this tag";
    case "missing":
      return mine ? "No file with this name yet" : "Mentions this";
  }
}

function NodeIcon({ node, file, size }: { node: GNode; file: FileRecord | undefined; size: number }) {
  if (file) return <FileTypeIcon ext={glyphExt(file.name, file.formatId)} family={getFormat(file.formatId).family} size={size} />;
  if (node.type === "folder") return <Folder size={size} aria-hidden className="text-ink-2" />;
  if (node.type === "tag") return <Hash size={size} aria-hidden className="text-ok" />;
  return <CircleDot size={size} aria-hidden className="text-ink-3" />;
}

function Detail({
  node,
  file,
  files,
  edges,
  nodes,
  onSelect,
  onOpen,
  onAround,
  onConnect,
  onDisconnect,
  onClose,
}: {
  node: GNode;
  /** Missing for folders and tags. */
  file: FileRecord | undefined;
  files: readonly FileRecord[];
  edges: readonly GEdge[];
  nodes: ReadonlyMap<string, GNode>;
  onSelect: (id: string) => void;
  onOpen: (id: string) => void;
  onAround: (id: string) => void;
  onConnect: (a: string, b: string) => void;
  onDisconnect: (a: string, b: string) => void;
  onClose: () => void;
}) {
  const { snapshot } = useLibrary();
  const [find, setFind] = useState("");
  const byId = useMemo(() => new Map(files.map((f) => [f.id, f])), [files]);
  const links = edges.filter((e) => e.a === node.id || e.b === node.id);
  const joined = new Set(links.map((e) => (e.a === node.id ? e.b : e.a)));
  const q = find.trim().toLowerCase();
  const choices = q ? files.filter((f) => f.id !== node.id && !joined.has(f.id) && f.name.toLowerCase().includes(q)).slice(0, 6) : [];
  const where = file ? folderPath(folderMap(snapshot.folders), file.folderId).map((d) => d.name).join(" / ") : "";
  return (
    <div className="p-4">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-md bg-surface shadow-1">
          <NodeIcon node={node} file={file} size={file ? 22 : 18} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="break-words text-sm font-semibold text-ink">{node.label}</h3>
          <p className="mt-0.5 break-words text-xs text-ink-3">
            {where ? `${where} · ` : ""}
            {links.length} {links.length === 1 ? "connection" : "connections"}
          </p>
        </div>
        <IconButton label="Close" size="sm" onClick={onClose}>
          <X size={14} aria-hidden />
        </IconButton>
      </div>
      <div className="mt-3 flex gap-2">
        {node.type === "file" || node.type === "folder" ? (
          <Button variant="primary" size="sm" className="flex-1 justify-center" onClick={() => onOpen(node.id)}>
            {node.type === "file" ? "Open file" : "Open folder"}
          </Button>
        ) : null}
        <Button size="sm" className="flex-1 justify-center" onClick={() => onAround(node.id)}>
          Only around it
        </Button>
      </div>

      <h4 className="mt-5 text-xs font-semibold text-ink-3">Connected to</h4>
      {links.length ? (
        <ul className="mt-1.5 grid gap-0.5">
          {links.map((e) => {
            const other = nodes.get(e.a === node.id ? e.b : e.a);
            if (!other) return null;
            return (
              <li key={linkKey(e.a, e.b)} className="group flex items-center gap-2 rounded-sm px-1.5 py-1 hover:bg-hover">
                <NodeIcon node={other} file={byId.get(other.id)} size={15} />
                <button type="button" onClick={() => onSelect(other.id)} className="min-w-0 flex-1 text-left outline-none focus-visible:underline">
                  <span className="block truncate text-sm text-ink">{other.label}</span>
                  <span className="block truncate text-2xs text-ink-3">{reason(e, e.a === node.id)}</span>
                </button>
                {e.kind === "drawn" ? (
                  <Tooltip content="Remove this connection">
                    <IconButton label={`Disconnect ${other.label}`} size="sm" className={cx("opacity-0 focus-visible:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100")} onClick={() => onDisconnect(e.a, e.b)}>
                      <Link2Off size={13} aria-hidden />
                    </IconButton>
                  </Tooltip>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-1.5 text-sm text-ink-3">Nothing yet.{file ? " Connect it to another file below." : ""}</p>
      )}

      {file ? (
        <>
          <h4 className="mt-5 text-xs font-semibold text-ink-3">Connect to a file</h4>
          <label className="relative mt-1.5 flex items-center">
            <Search size={13} aria-hidden className="pointer-events-none absolute left-2.5 text-ink-3" />
            <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Type a file name" aria-label="Find a file to connect" className={field} />
          </label>
          {choices.length ? (
            <ul className="mt-1.5 grid gap-0.5">
              {choices.map((o) => (
                <li key={o.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onConnect(file.id, o.id);
                      setFind("");
                    }}
                    className="flex w-full items-center gap-2 rounded-sm px-1.5 py-1.5 text-left text-sm text-ink outline-none hover:bg-hover focus-visible:bg-hover"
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
        </>
      ) : null}
    </div>
  );
}
