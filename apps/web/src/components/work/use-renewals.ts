"use client";

import { useDataFile } from "@/components/library/use-data-file";
import { renewalsSchema, type Renewal } from "@/lib/work/renewals";

/** The papers kept on “Dates that cost money”, in a small file in Crate data. */
export function useRenewals() {
  const { value, problem, change } = useDataFile("renewals", "Dates that cost money.json", renewalsSchema);
  return {
    list: value?.list ?? null,
    problem,
    put: (r: Renewal) => change((v) => ({ ...v, list: v.list.some((x) => x.id === r.id) ? v.list.map((x) => (x.id === r.id ? r : x)) : [...v.list, r] })),
    remove: (id: string) => change((v) => ({ ...v, list: v.list.filter((x) => x.id !== id) })),
  };
}
