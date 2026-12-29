/**
 * The admin's wall: one crate for each person who joined, in the shape of Crate's logo. The crates sit
 * like a honeycomb, so they cover the wall without a gap. The first person has the middle one and
 * everyone after sits around them.
 */
export interface Spot {
  x: number;
  y: number;
}
export interface Wall {
  /** How wide one crate is. */
  size: number;
  /** Where people sit, the middle first. Only whole crates. */
  seats: Spot[];
  /** Every crate, the cut ones at the edges too, from the back row to the front: the order to draw them in. */
  all: Spot[];
}

const SIZES = [52, 44, 36, 28, 22, 18] as const;

function lay(width: number, height: number, size: number): Wall {
  const row = size * 0.75; // The logo's box is 14 by 14, with its rows 10.5 apart.
  const [cx, cy] = [width / 2, height / 2];
  const down = Math.ceil(cy / row) + 1;
  const across = Math.ceil(cx / size) + 1;
  const all: Spot[] = [];
  for (let r = -down; r <= down; r++) for (let c = -across; c <= across; c++) all.push({ x: cx + (c + (r % 2 ? 0.5 : 0)) * size, y: cy + r * row });
  const h = size / 2;
  // Wide before tall, as the wall is.
  const far = (s: Spot) => Math.hypot((s.x - cx) * 0.55, s.y - cy);
  const seats = all.filter((s) => s.x - h >= 0 && s.x + h <= width && s.y - h >= 0 && s.y + h <= height).sort((a, b) => far(a) - far(b) || a.x - b.x);
  return { size, seats, all };
}

/** The biggest crates that leave room for everyone and some more. */
export function wallFor(width: number, height: number, people: number): Wall {
  let w = lay(width, height, SIZES[0]);
  for (const s of SIZES.slice(1)) {
    if (w.seats.length >= people * 1.5) break;
    w = lay(width, height, s);
  }
  return w;
}

/** How many joined in the last `days` days. */
export const joinedSince = (dates: readonly string[], days: number, now = Date.now()) => dates.filter((d) => now - Date.parse(d) < days * 86_400_000).length;
