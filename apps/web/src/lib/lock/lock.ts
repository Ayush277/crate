/**
 * A locked folder (.cratelock): files packed into one encrypted file that only its password opens.
 *
 * Layout: "CRATELOCK" and a version byte; the length and text of a small readable header (how the
 * password is turned into a key, and the folder's own key wrapped with it); the length and bytes of
 * the encrypted list of files; then each file, encrypted on its own. AES-256-GCM throughout, with a
 * fresh random IV every time something is written, and PBKDF2-SHA256 for the password. Names, sizes
 * and dates are inside the encrypted list, so without the password only the total size shows.
 */
import { z } from "zod";

const MAGIC = "CRATELOCK\x01";
const ROUNDS = 600_000;
/** Each file is decrypted in memory, so there is a limit. */
export const MAX_LOCK_FILE = 200 * 1024 * 1024;
export const LOCK_EXT = "cratelock";
export const LOCK_MIME = "application/vnd.crate.lock";

const headSchema = z.object({ v: z.literal(1), kdf: z.literal("PBKDF2-SHA256"), rounds: z.number().int().min(100_000).max(10_000_000), salt: z.string(), key: z.object({ iv: z.string(), data: z.string() }) });
const entrySchema = z.object({ id: z.string().min(1), name: z.string().min(1), formatId: z.string(), mime: z.string(), size: z.number(), addedAt: z.number(), modifiedAt: z.number(), iv: z.string(), at: z.number().int().nonnegative(), len: z.number().int().nonnegative() });
export type LockEntry = z.infer<typeof entrySchema>;
type Head = z.infer<typeof headSchema>;

type Bytes = Uint8Array<ArrayBuffer>;
const te = new TextEncoder();
const td = new TextDecoder();
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const un64 = (s: string): Bytes => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const random = (n: number): Bytes => crypto.getRandomValues(new Uint8Array(n));
const u32 = (n: number): Bytes => {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, n, true);
  return b;
};
/** What each part is, bound to its contents, so parts can't be swapped around unnoticed. */
const label = (what: string) => ({ additionalData: te.encode(`crate-lock:${what}`) });

const seal = async (key: CryptoKey, iv: Bytes, data: BufferSource, what: string): Promise<Bytes> => new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, ...label(what) }, key, data));
const unseal = async (key: CryptoKey, iv: Bytes, data: BufferSource, what: string): Promise<Bytes> => new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv, ...label(what) }, key, data));

export class WrongPassword extends Error {
  constructor() {
    super("That password doesn't open this folder.");
  }
}

async function fromPassword(password: string, salt: Bytes, rounds: number): Promise<CryptoKey> {
  // The same letters can be typed in more than one way on different keyboards.
  const base = await crypto.subtle.importKey("raw", te.encode(password.normalize("NFKC")), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: rounds }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

async function headFor(password: string, raw: Bytes): Promise<Head> {
  const salt = random(16);
  const iv = random(12);
  const data = await seal(await fromPassword(password, salt, ROUNDS), iv, raw, "key");
  return { v: 1, kdf: "PBKDF2-SHA256", rounds: ROUNDS, salt: b64(salt), key: { iv: b64(iv), data: b64(data) } };
}
const keyOf = (raw: Bytes) => crypto.subtle.importKey("raw", raw, "AES-GCM", true, ["encrypt", "decrypt"]);

export interface NewFile {
  name: string;
  formatId: string;
  mime: string;
  modifiedAt: number;
  data: Blob;
}

export class LockBox {
  private constructor(
    private readonly head: Head,
    private readonly key: CryptoKey,
    readonly entries: readonly LockEntry[],
    /** The encrypted files, one after another. */
    private readonly body: Blob,
  ) {}

  static async create(password: string): Promise<LockBox> {
    const raw = random(32);
    return new LockBox(await headFor(password, raw), await keyOf(raw), [], new Blob([]));
  }

  static async open(file: Blob, password: string): Promise<LockBox> {
    const { head, index, body } = await parts(file);
    let raw: Bytes;
    try {
      raw = await unseal(await fromPassword(password, un64(head.salt), head.rounds), un64(head.key.iv), un64(head.key.data), "key");
    } catch {
      throw new WrongPassword();
    }
    const key = await keyOf(raw);
    let list: LockEntry[];
    try {
      list = z.array(entrySchema).parse(JSON.parse(td.decode(await unseal(key, index.subarray(0, 12), index.subarray(12), "list"))));
    } catch {
      throw new Error("The password is right, but the folder's list of files is damaged.");
    }
    return new LockBox(head, key, list, body);
  }

  async read(id: string): Promise<Blob> {
    const e = this.entries.find((x) => x.id === id);
    if (!e) throw new Error("That file isn't in this folder.");
    const data = await this.body.slice(e.at, e.at + e.len).arrayBuffer();
    try {
      return new Blob([await unseal(this.key, un64(e.iv), data, `file:${e.id}`)], { type: e.mime });
    } catch {
      throw new Error(`“${e.name}” is damaged and couldn't be unlocked.`);
    }
  }

  async add(files: NewFile[]): Promise<LockBox> {
    const entries = [...this.entries];
    const body: Blob[] = [this.body];
    let at = this.body.size;
    for (const f of files) {
      if (f.data.size > MAX_LOCK_FILE) throw new Error(`“${f.name}” is over 200 MB, the most a locked folder takes in one file.`);
      const id = crypto.randomUUID();
      const iv = random(12);
      const sealed = await seal(this.key, iv, await f.data.arrayBuffer(), `file:${id}`);
      entries.push({ id, name: free(f.name, entries), formatId: f.formatId, mime: f.mime, size: f.data.size, addedAt: Date.now(), modifiedAt: f.modifiedAt, iv: b64(iv), at, len: sealed.length });
      body.push(new Blob([sealed]));
      at += sealed.length;
    }
    return new LockBox(this.head, this.key, entries, new Blob(body));
  }

  remove(ids: readonly string[]): LockBox {
    const keep = this.entries.filter((e) => !ids.includes(e.id));
    let at = 0;
    const entries = keep.map((e) => {
      const moved = { ...e, at };
      at += e.len;
      return moved;
    });
    return new LockBox(this.head, this.key, entries, new Blob(keep.map((e) => this.body.slice(e.at, e.at + e.len))));
  }

  rename(id: string, name: string): LockBox {
    const others = this.entries.filter((e) => e.id !== id);
    return new LockBox(this.head, this.key, this.entries.map((e) => (e.id === id ? { ...e, name: free(name, others) } : e)), this.body);
  }

  async withPassword(password: string): Promise<LockBox> {
    return new LockBox(await headFor(password, new Uint8Array(await crypto.subtle.exportKey("raw", this.key))), this.key, this.entries, this.body);
  }

  async save(): Promise<Blob> {
    const head = te.encode(JSON.stringify(this.head));
    const iv = random(12);
    const list = await seal(this.key, iv, te.encode(JSON.stringify(this.entries)), "list");
    return new Blob([Uint8Array.from(MAGIC, (c) => c.charCodeAt(0)), u32(head.length), head, u32(iv.length + list.length), iv, list, this.body], { type: LOCK_MIME });
  }
}

function free(name: string, entries: readonly { name: string }[]): string {
  const taken = new Set(entries.map((e) => e.name.toLowerCase()));
  if (!taken.has(name.toLowerCase())) return name;
  const dot = name.lastIndexOf(".");
  const [a, b] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
  for (let i = 2; ; i++) if (!taken.has(`${a} (${i})${b}`.toLowerCase())) return `${a} (${i})${b}`;
}

async function parts(file: Blob): Promise<{ head: Head; index: Bytes; body: Blob }> {
  const bad = () => new Error("This locked folder is damaged or incomplete.");
  const bytes = async (from: number, to: number): Promise<Bytes> => {
    if (to > file.size) throw bad();
    return new Uint8Array(await file.slice(from, to).arrayBuffer());
  };
  const length = async (at: number) => new DataView((await bytes(at, at + 4)).buffer).getUint32(0, true);
  if (String.fromCharCode(...(await bytes(0, MAGIC.length))) !== MAGIC) throw new Error("This isn't a locked folder made by this version of Crate.");
  let at = MAGIC.length;
  const n = await length(at);
  if (n > 10_000) throw bad();
  const text = td.decode(await bytes(at + 4, at + 4 + n));
  let head: Head;
  try {
    head = headSchema.parse(JSON.parse(text));
  } catch {
    throw bad();
  }
  at += 4 + n;
  const m = await length(at);
  const index = await bytes(at + 4, at + 4 + m);
  return { head, index, body: file.slice(at + 4 + m) };
}
