/** "Eighteen thousand five hundred" as 18500, with lakhs and crores as well as millions. */
const SMALL: Record<string, number> = Object.fromEntries("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ").map((w, i) => [w, i]));
Object.assign(SMALL, Object.fromEntries("twenty thirty forty fifty sixty seventy eighty ninety".split(" ").map((w, i) => [w, (i + 2) * 10])), { fourty: 40, ninty: 90 });
const BIG: Record<string, number> = { thousand: 1e3, thousands: 1e3, lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5, million: 1e6, crore: 1e7, crores: 1e7, billion: 1e9 };

export const NUMBER_WORD = `(?:${[...Object.keys(SMALL), "hundred", ...Object.keys(BIG)].join("|")})`;

export function wordsToNumber(text: string): number | null {
  const words = text.toLowerCase().replace(/[-,]/g, " ").split(/\s+/).filter((w) => w && w !== "and" && w !== "only" && !/^(?:rupees?|rs\.?|inr)$/.test(w));
  if (!words.length) return null;
  let total = 0;
  let part = 0;
  for (const w of words) {
    if (w in SMALL) part += SMALL[w]!;
    else if (w === "hundred") part = (part || 1) * 100;
    else if (w in BIG) {
      const by = BIG[w]!;
      // "one crore twenty lakh": each bigger word closes what came before it.
      if (by > 1e5 && total && total < by) total = (total + part) * by;
      else total += (part || 1) * by;
      part = 0;
    } else return null;
  }
  return total + part;
}
