/** A file that should be checked as soon as its chat is open. */
let waiting: string | null = null;
export const checkSoon = (id: string): void => void (waiting = id);
export function takeCheck(id: string): boolean {
  if (waiting !== id) return false;
  waiting = null;
  return true;
}
