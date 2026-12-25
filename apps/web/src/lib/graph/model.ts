import { getFormat, type FileRecord, type Folder } from "@crate/file-core";
import { linkKey, type LinkPair } from "./links.ts";
import type { GraphOptions } from "./options.ts";
import { finder } from "./query.ts";
import type { Similar } from "./similar.ts";
import { folderPath } from "../library/ops.ts";
import { colourHex, FOLDER_COLOURS } from "../pins.ts";

export type EdgeKind = "drawn" | "mention" | "canvas" | "pinned" | "similar" | "folder" | "tag" | "missing";
export interface GEdge {
  a: string;
  b: string;
  kind: EdgeKind;
  /** It points from a to b, so it can have an arrow. */
  arrow: boolean;
  /** Why they're joined, when there's more to say. */
  why?: string;
}
export interface GNode {
  id: string;
  type: "file" | "folder" | "tag" | "missing";
  label: string;
  /** The name as it's written under the dot, on one or two lines. */
  lines: string[];
  family: string;
  /** A colour of its own; without one it takes its kind's. */
  hex: string | null;
  links: number;
  /** When it was made, for the time-lapse. */
  at: number;
}

/** What was read inside a file: names it mentions, and files it holds or points to by id. */
export interface Inside {
  names: string[];
  canvas: string[];
  joined: [string, string][];
  pinned: string[];
}

export const folderNode = (id: string) => `folder:${id}`;
export const tagNode = (tag: string) => `tag:${tag.toLowerCase()}`;
export const isFileNode = (id: string) => !/^(folder|tag|missing):/.test(id);

/** A name on one or two lines, broken between words where it can be. */
export function nameLines(name: string, width = 22): string[] {
  if (name.length <= width) return [name];
  const cut = (s: string) => {
    const at = Math.max(s.lastIndexOf(" ", width), s.lastIndexOf("_", width - 1) + 1, s.lastIndexOf("-", width - 1) + 1);
    return at >= width * 0.4 ? at : width;
  };
  const at = cut(name);
  const rest = name.slice(at).trim();
  return [name.slice(0, at).trim(), rest.length <= width ? rest : `${rest.slice(0, width - 1).trimEnd()}…`];
}

/** Everything within `depth` lines of one dot. */
export function around(center: string, edges: readonly GEdge[], depth: number): Set<string> {
  const next = new Map<string, string[]>();
  for (const e of edges) {
    next.set(e.a, [...(next.get(e.a) ?? []), e.b]);
    next.set(e.b, [...(next.get(e.b) ?? []), e.a]);
  }
  const seen = new Set([center]);
  let ring = [center];
  for (let i = 0; i < depth && ring.length; i++) {
    ring = ring.flatMap((id) => next.get(id) ?? []).filter((id) => !seen.has(id) && !!seen.add(id));
  }
  return seen;
}

export interface GraphInput {
  files: readonly FileRecord[];
  folders: Map<string, Folder>;
  folderColours: Readonly<Record<string, string>>;
  drawn: readonly LinkPair[];
  inside: Readonly<Record<string, Inside>>;
  similar: readonly Similar[];
  options: Pick<GraphOptions, "folders" | "tags" | "similar" | "missing" | "alone" | "colour" | "groups">;
  /** Only files this finds. */
  query: string;
  /** Only what's around this one. */
  local: { id: string; depth: number } | null;
}

export function buildGraph({ files: every, folders, folderColours, drawn, inside, similar, options, query, local }: GraphInput): { nodes: GNode[]; edges: GEdge[] } {
  const about = (f: FileRecord) => ({ name: f.name, kind: getFormat(f.formatId).kind, path: folderPath(folders, f.folderId).map((d) => d.name).join(" / "), tags: f.tags ?? [] });
  const wanted = finder(query);
  const files = wanted ? every.filter((f) => wanted(about(f))) : every;
  const shown = new Set(files.map((f) => f.id));

  const byName = new Map<string, string>();
  for (const f of [...every].reverse()) byName.set(f.name.replace(/\.[^.]+$/, "").toLowerCase(), f.id);
  for (const f of [...every].reverse()) byName.set(f.name.toLowerCase(), f.id);

  let edges: GEdge[] = [];
  const seen = new Set<string>();
  const join = (e: GEdge) => {
    const key = linkKey(e.a, e.b);
    if (e.a === e.b || seen.has(key)) return;
    seen.add(key);
    edges.push(e);
  };
  const joinFiles = (a: string, b: string, kind: EdgeKind, arrow: boolean, why?: string) => {
    if (shown.has(a) && shown.has(b)) join({ a, b, kind, arrow, ...(why ? { why } : {}) });
  };

  // The surest reasons come first: two files are joined by one line, with the best of them.
  for (const [a, b] of drawn) joinFiles(a, b, "drawn", false);
  const missing = new Map<string, { label: string; at: number }>();
  for (const f of files) {
    const read = inside[f.id];
    if (!read) continue;
    for (const name of read.names) {
      const to = byName.get(name.toLowerCase());
      if (to) joinFiles(f.id, to, "mention", true);
      else if (options.missing) {
        const id = `missing:${name.toLowerCase()}`;
        if (!missing.has(id)) missing.set(id, { label: name, at: f.createdAt });
        join({ a: f.id, b: id, kind: "missing", arrow: true });
      }
    }
    for (const to of read.pinned) joinFiles(f.id, to, "pinned", true);
    for (const [a, b] of read.joined) joinFiles(a, b, "canvas", true, `Joined on ${f.name}`);
    for (const to of read.canvas) joinFiles(f.id, to, "canvas", true);
  }
  if (options.similar) for (const s of similar) joinFiles(s.a, s.b, "similar", false, s.words.join(", "));

  const tags = new Map<string, { label: string; at: number }>();
  const used = new Map<string, number>();
  for (const f of files) {
    if (options.tags)
      for (const tag of f.tags ?? []) {
        const id = tagNode(tag);
        tags.set(id, { label: tags.get(id)?.label ?? `#${tag}`, at: Math.min(tags.get(id)?.at ?? Infinity, f.createdAt) });
        join({ a: f.id, b: id, kind: "tag", arrow: false });
      }
    if (options.folders) {
      const path = folderPath(folders, f.folderId);
      path.forEach((d, i) => {
        used.set(d.id, Math.min(used.get(d.id) ?? Infinity, f.createdAt));
        if (i) join({ a: folderNode(path[i - 1]!.id), b: folderNode(d.id), kind: "folder", arrow: false });
      });
      if (path.length) join({ a: folderNode(path.at(-1)!.id), b: f.id, kind: "folder", arrow: false });
    }
  }

  let keep: Set<string> | null = null;
  if (local) {
    keep = around(local.id, edges, local.depth);
    edges = edges.filter((e) => keep!.has(e.a) && keep!.has(e.b));
  }
  const links = new Map<string, number>();
  for (const e of edges) for (const id of [e.a, e.b]) links.set(id, (links.get(id) ?? 0) + 1);

  // Top folders each get a colour, theirs if they have one, and what's inside follows.
  const tops = [...new Set([...folders.values()].filter((d) => !d.parentId).map((d) => d.id))];
  const folderHex = (id: string | null): string | null => {
    const path = folderPath(folders, id);
    const own = [...path].reverse().map((d) => colourHex(folderColours[d.id])).find(Boolean);
    const top = path[0] ? tops.indexOf(path[0].id) : -1;
    return own ?? (top < 0 ? null : FOLDER_COLOURS[(top * 4 + 5) % (FOLDER_COLOURS.length - 1)]!.hex);
  };
  const groups = options.groups.map((g) => ({ has: finder(g.find), hex: g.colour })).filter((g) => g.has);

  const nodes: GNode[] = [];
  const add = (n: Omit<GNode, "lines" | "links">) => {
    if (keep && !keep.has(n.id)) return;
    nodes.push({ ...n, lines: nameLines(n.label), links: links.get(n.id) ?? 0 });
  };
  for (const f of files) {
    if (!options.alone && !links.get(f.id) && f.id !== local?.id) continue;
    const facts = groups.length ? about(f) : null;
    const group = facts ? groups.find((g) => g.has!(facts)) : undefined;
    add({ id: f.id, type: "file", label: f.name, family: getFormat(f.formatId).family, hex: group?.hex ?? (options.colour === "folder" ? folderHex(f.folderId) : null), at: f.createdAt });
  }
  for (const [id, at] of used) add({ id: folderNode(id), type: "folder", label: folders.get(id)?.name ?? "Folder", family: "folder", hex: options.colour === "folder" ? folderHex(id) : colourHex(folderColours[id]), at });
  for (const [id, t] of tags) add({ id, type: "tag", label: t.label, family: "tag", hex: null, at: t.at });
  for (const [id, m] of missing) add({ id, type: "missing", label: m.label, family: "missing", hex: null, at: m.at });
  return { nodes, edges };
}
