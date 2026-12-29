/** How a waiting suggestion is named in "Crate data" (suggestion.ts). */
const NAME = /^Suggestion [0-9a-f]{8}\.json$/;
export const suggestionName = (id: string) => `Suggestion ${id.replace(/-/g, "").slice(0, 8)}.json`;
export const isSuggestion = (f: { name: string; origin?: string | undefined; trashedAt: number | null }) => f.trashedAt === null && f.origin === "crate" && NAME.test(f.name);
