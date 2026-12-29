import type { Spot } from "@/lib/spot";

/** Something worth a look before a file is sent. */
export interface Finding {
  /** wrong: it can't be right. look: it may be right, but check. tip: good to know before sending. */
  level: "wrong" | "look" | "tip";
  title: string;
  note: string;
  /** Where it is. Nothing for things about the whole file. */
  spot?: Spot;
  by: "crate" | "ai";
}
const ORDER = { wrong: 0, look: 1, tip: 2 } as const;
export const inOrder = (list: readonly Finding[]): Finding[] => [...list].sort((a, b) => ORDER[a.level] - ORDER[b.level]);
