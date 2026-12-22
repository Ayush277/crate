import type { LockBox } from "./lock";

/** A locked folder just made opens without asking for the password typed a second ago. Held once, in memory only. */
let made: { id: string; box: LockBox } | null = null;
export const handOver = (id: string, box: LockBox) => {
  made = { id, box };
};
export function takeOver(id: string): LockBox | null {
  const box = made?.id === id ? made.box : null;
  made = null;
  return box;
}
