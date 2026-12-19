/**
 * Writes a ZIP whose files are stored as they are, not compressed. Each file's bytes are only read
 * once, for the checksum, and the result points at the originals instead of copying them, so a
 * library of several gigabytes can be backed up without filling memory. Any unzip tool opens it.
 */

let table: Uint32Array | null = null;
function crcTable(): Uint32Array {
  if (table) return table;
  table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
}

const CHUNK = 4 * 1024 * 1024;

export async function crcOf(blob: Blob, signal?: AbortSignal): Promise<number> {
  const t = crcTable();
  let c = 0xffffffff;
  for (let at = 0; at < blob.size; at += CHUNK) {
    signal?.throwIfAborted();
    const b = new Uint8Array(await blob.slice(at, at + CHUNK).arrayBuffer());
    for (let i = 0; i < b.length; i++) c = t[(c ^ b[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

const MAX32 = 0xffffffff;

function dos(ms: number): { time: number; date: number } {
  const d = new Date(ms);
  const year = d.getFullYear();
  if (!Number.isFinite(year) || year < 1980 || year > 2107) return { time: 0, date: 33 };
  return { time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date: ((year - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() };
}

/** Builds the archive one file at a time; call `finish` once at the end. */
export class StoredZip {
  private parts: BlobPart[] = [];
  private central: Uint8Array[] = [];
  private offset = 0;
  private count = 0;

  async add(path: string, data: Blob, modified = Date.now(), signal?: AbortSignal): Promise<void> {
    if (data.size >= MAX32) throw new Error(`“${path}” is too large for a backup.`);
    const name = new TextEncoder().encode(path);
    const crc = await crcOf(data, signal);
    const { time, date } = dos(modified);

    const head = new DataView(new ArrayBuffer(30));
    head.setUint32(0, 0x04034b50, true);
    head.setUint16(4, 20, true);
    head.setUint16(6, 0x0800, true); // names are UTF-8
    head.setUint16(10, time, true);
    head.setUint16(12, date, true);
    head.setUint32(14, crc, true);
    head.setUint32(18, data.size, true);
    head.setUint32(22, data.size, true);
    head.setUint16(26, name.length, true);

    // Past 4 GB an entry's place no longer fits the old field, so it goes in a ZIP64 one.
    const far = this.offset >= MAX32;
    const extra = far ? 12 : 0;
    const c = new Uint8Array(46 + name.length + extra);
    const v = new DataView(c.buffer);
    v.setUint32(0, 0x02014b50, true);
    v.setUint16(4, far ? 45 : 20, true);
    v.setUint16(6, far ? 45 : 20, true);
    v.setUint16(8, 0x0800, true);
    v.setUint16(12, time, true);
    v.setUint16(14, date, true);
    v.setUint32(16, crc, true);
    v.setUint32(20, data.size, true);
    v.setUint32(24, data.size, true);
    v.setUint16(28, name.length, true);
    v.setUint16(30, extra, true);
    v.setUint32(42, far ? MAX32 : this.offset, true);
    c.set(name, 46);
    if (far) {
      v.setUint16(46 + name.length, 1, true);
      v.setUint16(48 + name.length, 8, true);
      v.setBigUint64(50 + name.length, BigInt(this.offset), true);
    }
    this.central.push(c);
    this.parts.push(head.buffer, name, data);
    this.offset += 30 + name.length + data.size;
    this.count++;
  }

  finish(): Blob {
    const size = this.central.reduce((n, c) => n + c.length, 0);
    const tail: BlobPart[] = [];
    const big = this.offset >= MAX32 || this.count >= 0xffff;
    if (big) {
      const z = new DataView(new ArrayBuffer(56 + 20));
      z.setUint32(0, 0x06064b50, true);
      z.setBigUint64(4, 44n, true);
      z.setUint16(12, 45, true);
      z.setUint16(14, 45, true);
      z.setBigUint64(24, BigInt(this.count), true);
      z.setBigUint64(32, BigInt(this.count), true);
      z.setBigUint64(40, BigInt(size), true);
      z.setBigUint64(48, BigInt(this.offset), true);
      z.setUint32(56, 0x07064b50, true);
      z.setBigUint64(64, BigInt(this.offset + size), true);
      z.setUint32(72, 1, true);
      tail.push(z.buffer);
    }
    const e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true);
    e.setUint16(8, big ? 0xffff : this.count, true);
    e.setUint16(10, big ? 0xffff : this.count, true);
    e.setUint32(12, size, true);
    e.setUint32(16, big ? MAX32 : this.offset, true);
    tail.push(e.buffer);
    return new Blob([...this.parts, ...(this.central as BlobPart[]), ...tail], { type: "application/zip" });
  }
}
