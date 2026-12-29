import type { Notice } from "@/lib/notices";
import { makeStore } from "@/lib/store";

/** What the teams want from this person now. Kept apart so the bell doesn't bring the teams' code with it. */
export const teamNews = makeStore<readonly Notice[]>([]);
