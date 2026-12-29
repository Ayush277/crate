/**
 * The teams this person is in, connected while Crate is open: the team's own shared document, and one
 * for each of its folders they hold a key to. Everything here is sealed before it leaves the device.
 */
import * as Y from "yjs";
import { newRoom, sha256, toB64 } from "@/lib/live/keys";
import type { CreateRoom, LiveProvider } from "@/lib/live/provider";
import { acquire, release } from "@/lib/live/rooms";
import { idOf, lockFor, openFrom, roomSchema, signedBy, verifyKey, type Identity, type Pub, type TeamRoom } from "./keys";
import { answerWords, here, personSchema, readTeam, type Person, type TeamData, type TeamFolder } from "./model";
import { rowSchema, type Row } from "./sync-plan";

export interface TeamRef {
  id: string;
  room: TeamRoom;
  owner: string;
}
export interface OpenFolder {
  id: string;
  name: string;
  room: TeamRoom;
  p: LiveProvider;
  rows: Row[];
}
interface Open {
  ref: TeamRef;
  p: LiveProvider;
  data: TeamData;
  folders: Map<string, OpenFolder>;
  /** People whose keys match their id, and answers whose signature is right. */
  real: Set<string>;
  signed: Set<string>;
  stop: () => void;
}
export interface TeamView {
  id: string;
  room: TeamRoom;
  data: TeamData;
  folders: OpenFolder[];
  signed: ReadonlySet<string>;
  /** connecting, live, offline… and "out" once the owner has taken this person out. */
  state: LiveProvider["status"] | "out";
  /** Has been received at least once, here or on an earlier day. */
  loaded: boolean;
  online: ReadonlySet<string>;
}

const open = new Map<string, Open>();
const listeners = new Set<() => void>();
let views: TeamView[] = [];
let me: Identity | null = null;
let onMoved: (id: string, room: TeamRoom) => void = () => undefined;

export const onTeams = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
export const teamsNow = (): TeamView[] => views;
const NONE: TeamView[] = [];
export const noTeams = (): TeamView[] => NONE;

let due = false;
/** Several changes in one moment are drawn once. */
function changed() {
  if (due) return;
  due = true;
  queueMicrotask(() => {
    due = false;
    views = [...open.values()].map((o) => {
      const mine = me ? o.data.people.find((p) => p.id === me!.id) : undefined;
      return {
        id: o.ref.id,
        room: o.ref.room,
        data: { ...o.data, people: o.data.people.filter((p) => o.real.has(p.id)) },
        folders: [...o.folders.values()].sort((a, b) => a.name.localeCompare(b.name)),
        signed: o.signed,
        state: mine?.left ? "out" : o.p.status,
        loaded: o.p.synced || o.data.people.length > 0,
        online: new Set([...o.p.awareness.getStates().values()].flatMap((s) => (typeof (s as { me?: unknown }).me === "string" ? [(s as { me: string }).me] : []))),
      };
    });
    for (const fn of listeners) fn();
  });
}

/** A room nobody can close: it belongs to everyone who holds its key. */
async function keepOf(room: TeamRoom): Promise<CreateRoom> {
  return { verify: await verifyKey(room), ownerHash: await sha256(toB64(crypto.getRandomValues(new Uint8Array(32)))), meta: { name: "Team", kind: "txt" } };
}
export async function freshRoom(relay: string): Promise<TeamRoom> {
  const { invite } = await newRoom(relay);
  return { relay: invite.relay, room: invite.room, key: invite.key, sign: invite.sign! };
}

const readRows = (doc: Y.Doc): Row[] =>
  [...doc.getMap("files").values()].flatMap((v) => {
    const p = rowSchema.safeParse(v);
    return p.success ? [p.data] : [];
  });

async function openFolder(o: Open, f: TeamFolder, room: TeamRoom) {
  const p = acquire(room, { keep: await keepOf(room) });
  if (open.get(o.ref.id) !== o || o.folders.has(f.id)) return release(room.room);
  const folder: OpenFolder = { id: f.id, name: "", room, p, rows: [] };
  const read = () => {
    folder.name = String(p.doc.getMap("info").get("name") ?? "");
    folder.rows = readRows(p.doc);
    changed();
  };
  o.folders.set(f.id, folder);
  p.doc.on("update", read);
  p.subscribe(changed);
  read();
}
function closeFolder(o: Open, id: string) {
  const f = o.folders.get(id);
  if (!f) return;
  o.folders.delete(id);
  release(f.room.room);
}

/** Opens the folders this person holds a key to, and lets go of the ones they no longer do. */
async function matchFolders(o: Open) {
  if (!me) return;
  const owner = o.data.people.find((p) => p.id === o.ref.owner && o.real.has(p.id));
  const keep = new Set<string>();
  for (const f of o.data.folders) {
    const box = f.locked[me.id];
    // Only the owner decides who sees a closed folder.
    const got = f.open ?? (box && owner ? await openFrom(me, owner.pub, `folder ${f.id}`, box) : null);
    const room = roomSchema.safeParse(got);
    if (!room.success) continue;
    keep.add(f.id);
    const have = o.folders.get(f.id);
    if (have && have.room.room === room.data.room) continue;
    if (have) closeFolder(o, f.id);
    await openFolder(o, f, room.data);
  }
  for (const id of [...o.folders.keys()]) if (!keep.has(id)) closeFolder(o, id);
  changed();
}

async function checkPeople(o: Open) {
  for (const p of o.data.people) if (!o.real.has(p.id) && (await idOf(p.pub)) === p.id) o.real.add(p.id);
  for (const a of o.data.approvals)
    for (const [id, r] of Object.entries(a.answers)) {
      const who = o.data.people.find((p) => p.id === id);
      const k = `${a.id}:${id}`;
      if (who && o.real.has(id) && (await signedBy(who.pub, answerWords(a, r), r.sig))) o.signed.add(k);
      else o.signed.delete(k);
    }
}

async function followMove(o: Open) {
  if (!me) return;
  const box = o.p.doc.getMap("moved").get(me.id);
  const owner = o.data.people.find((p) => p.id === o.ref.owner && o.real.has(p.id));
  if (typeof box !== "string" || !owner) return;
  const room = roomSchema.safeParse(await openFrom(me, owner.pub, "move", box));
  if (room.success && room.data.room !== o.ref.room.room) onMoved(o.ref.id, room.data);
}

async function openTeam(ref: TeamRef) {
  const p = acquire(ref.room, { keep: await keepOf(ref.room) });
  if (open.has(ref.id)) return release(ref.room.room);
  const o: Open = { ref, p, data: readTeam(p.doc, ref.owner), folders: new Map(), real: new Set(), signed: new Set(), stop: () => undefined };
  open.set(ref.id, o);
  let line: Promise<unknown> = Promise.resolve();
  const read = () => {
    o.data = readTeam(p.doc, ref.owner);
    line = line.then(async () => {
      await checkPeople(o);
      await matchFolders(o);
      await followMove(o);
      changed();
    }).catch(() => undefined);
  };
  p.awareness.setLocalStateField("me", me?.id ?? "");
  p.doc.on("update", read);
  const off = p.subscribe(changed);
  o.stop = () => {
    p.doc.off("update", read);
    off();
    for (const id of [...o.folders.keys()]) closeFolder(o, id);
    release(ref.room.room);
  };
  read();
}

/** Brings the open connections in line with the teams this person is in. */
export async function setTeams(identity: Identity | null, refs: readonly TeamRef[], moved: typeof onMoved) {
  onMoved = moved;
  me = identity;
  for (const [id, o] of [...open]) {
    const r = refs.find((x) => x.id === id);
    if (r && r.room.room === o.ref.room.room && identity) continue;
    open.delete(id);
    o.stop();
  }
  if (identity) for (const r of refs) if (!open.has(r.id)) await openTeam(r);
  changed();
}

const docOf = (team: string): Y.Doc => {
  const o = open.get(team);
  if (!o) throw new Error("This team isn't open.");
  return o.p.doc;
};
export const folderNow = (team: string, folder: string): OpenFolder | null => open.get(team)?.folders.get(folder) ?? null;

/** Writes one row, or takes it out. */
export function put(team: string, table: "people" | "tasks" | "approvals" | "folders" | "reports", id: string, row: object | null) {
  const m = docOf(team).getMap(table);
  if (row) m.set(id, JSON.parse(JSON.stringify(row)));
  else m.delete(id);
}
export const setInfo = (team: string, key: string, value: string) => void docOf(team).getMap("info").set(key, value);
export function putFile(team: string, folder: string, row: Row) {
  folderNow(team, folder)?.p.doc.getMap("files").set(row.key, JSON.parse(JSON.stringify(row)));
}

/** Fills a room before anyone else sees it. */
async function fill(room: TeamRoom, seed: (doc: Y.Doc) => void) {
  const p = acquire(room, { keep: await keepOf(room), seed });
  // Held a little so what's in it reaches the relay, and this device keeps its copy.
  void (async () => {
    for (let i = 0; i < 300 && p.status !== "live"; i++) await new Promise((r) => setTimeout(r, 200));
    await new Promise((r) => setTimeout(r, 1500));
    release(room.room);
  })();
}

export async function startTeam(identity: Identity, relay: string, name: string, who: Omit<Person, "id" | "pub" | "joined" | "left">): Promise<TeamRef> {
  const room = await freshRoom(relay);
  const id = crypto.randomUUID();
  await fill(room, (doc) => {
    doc.getMap("info").set("name", name);
    doc.getMap("info").set("id", id);
    doc.getMap("people").set(identity.id, { ...who, id: identity.id, pub: identity.pub, joined: Date.now(), left: false });
  });
  return { id, room, owner: identity.id };
}

/** Opens a link's team for a look before joining. */
export async function lookAt(room: TeamRoom): Promise<{ p: LiveProvider; done: () => void }> {
  return { p: acquire(room), done: () => release(room.room) };
}

export async function addFolder(team: string, identity: Identity, name: string, see: readonly Person[] | "all"): Promise<string> {
  const o = open.get(team);
  if (!o) throw new Error("This team isn't open.");
  const room = await freshRoom(o.ref.room.relay);
  const id = crypto.randomUUID();
  await fill(room, (doc) => doc.getMap("info").set("name", name));
  const f: TeamFolder = { id, at: Date.now(), by: identity.id, open: see === "all" ? room : null, locked: see === "all" ? {} : await lockAll(identity, id, room, see), gone: false };
  put(team, "folders", id, f);
  return id;
}
async function lockAll(identity: Identity, id: string, room: TeamRoom, see: readonly Person[]): Promise<Record<string, string>> {
  return Object.fromEntries(await Promise.all(see.map(async (p) => [p.id, await lockFor(identity, p.pub, `folder ${id}`, room)] as const)));
}
/** Same contents behind a new key, for when someone who had the old one shouldn't see what comes next. */
async function rekey(from: OpenFolder): Promise<TeamRoom> {
  const room = await freshRoom(from.room.relay);
  const state = Y.encodeStateAsUpdate(from.p.doc);
  await fill(room, (doc) => Y.applyUpdate(doc, state));
  return room;
}

/** Who sees a folder. Only the owner can; taking someone out gives the folder a new key. */
export async function setSees(team: string, identity: Identity, f: TeamFolder, see: readonly Person[] | "all") {
  const have = folderNow(team, f.id);
  if (!have) throw new Error("You don't have this folder's key.");
  const loses = see !== "all" && (f.open !== null || Object.keys(f.locked).some((id) => !see.some((p) => p.id === id)));
  const room = loses ? await rekey(have) : have.room;
  put(team, "folders", f.id, { ...f, open: see === "all" ? room : null, locked: see === "all" ? {} : await lockAll(identity, f.id, room, see) });
}

/**
 * Moves the team behind a new key: the old invite link stops working, and `without` can't see anything
 * that happens from now on. Everyone else follows by themselves the next time their Crate is open.
 */
export async function moveTeam(team: string, identity: Identity, without: string | null): Promise<TeamRoom> {
  const o = open.get(team);
  if (!o || o.ref.owner !== identity.id) throw new Error("Only the team's owner can do this.");
  const stay = here({ people: o.data.people.filter((p) => o.real.has(p.id)) }).filter((p) => p.id !== without);
  const folders: TeamFolder[] = [];
  for (const f of o.data.folders) {
    const have = o.folders.get(f.id);
    if (!have || !without || (!f.open && !f.locked[without])) {
      // With a new link only: an open folder's key is inside the team, so it moves with it.
      folders.push(f);
      continue;
    }
    const room = await rekey(have);
    const see = f.open ? null : stay.filter((p) => f.locked[p.id]);
    folders.push({ ...f, open: see ? null : room, locked: see ? await lockAll(identity, f.id, room, see) : {} });
  }
  const room = await freshRoom(o.ref.room.relay);
  const state = Y.encodeStateAsUpdate(o.p.doc);
  await fill(room, (doc) => {
    Y.applyUpdate(doc, state);
    const moved = doc.getMap("moved");
    for (const k of [...moved.keys()]) moved.delete(k);
    for (const f of folders) doc.getMap("folders").set(f.id, JSON.parse(JSON.stringify(f)));
    const gone = o.data.people.find((p) => p.id === without);
    if (gone) doc.getMap("people").set(gone.id, { ...gone, left: true });
  });
  const boxes = await Promise.all(stay.filter((p) => p.id !== identity.id).map(async (p) => [p.id, await lockFor(identity, p.pub, "move", room)] as const));
  o.p.doc.transact(() => {
    for (const [id, box] of boxes) o.p.doc.getMap("moved").set(id, box);
    const gone = personSchema.safeParse(without ? o.p.doc.getMap("people").get(without) : null);
    if (gone.success) o.p.doc.getMap("people").set(gone.data.id, { ...gone.data, left: true });
  });
  return room;
}

export type { Pub };
