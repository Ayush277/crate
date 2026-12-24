/** What was hidden, and which reminders were already shown, on this device only. */
export const FILE_DATES = "crate.file-dates";
export const DATES_CHANGED = "crate:file-dates";

interface Kept {
  hidden: string[];
  said: string[];
}

export function readKept(): Kept {
  try {
    const raw = JSON.parse(localStorage.getItem(FILE_DATES) ?? "{}") as Partial<Kept>;
    return { hidden: Array.isArray(raw.hidden) ? raw.hidden : [], said: Array.isArray(raw.said) ? raw.said : [] };
  } catch {
    return { hidden: [], said: [] };
  }
}
function keep(k: Kept) {
  try {
    localStorage.setItem(FILE_DATES, JSON.stringify({ hidden: k.hidden.slice(-1000), said: k.said.slice(-500) }));
  } catch {
    /* storage full or blocked: it's hidden or said again next time */
  }
}
export function hideDate(key: string, hidden = true) {
  const k = readKept();
  keep({ ...k, hidden: hidden ? [...new Set([...k.hidden, key])] : k.hidden.filter((x) => x !== key) });
  window.dispatchEvent(new Event(DATES_CHANGED));
}
/** Notes these as said and returns only the ones that hadn't been. */
export function sayOnce(keys: string[]): string[] {
  const k = readKept();
  const fresh = keys.filter((x) => !k.said.includes(x));
  if (fresh.length) keep({ ...k, said: [...k.said, ...fresh] });
  return fresh;
}
