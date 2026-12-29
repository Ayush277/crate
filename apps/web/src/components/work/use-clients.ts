"use client";

import { useDataFile } from "@/components/library/use-data-file";
import { clientsSchema, type Client, type PaperList } from "@/lib/work/papers";

/** Client papers, in a small file in Crate data. */
export function useClients() {
  const { value, problem, change } = useDataFile("clients", "Client papers.json", clientsSchema);
  return {
    clients: value?.clients ?? null,
    lists: value?.lists ?? null,
    problem,
    put: (c: Client) => change((v) => ({ ...v, clients: v.clients.some((x) => x.id === c.id) ? v.clients.map((x) => (x.id === c.id ? c : x)) : [...v.clients, c] })),
    /** Changes one as it is right now, also when papers are coming in meanwhile. */
    edit: (id: string, fn: (c: Client) => Client) => change((v) => ({ ...v, clients: v.clients.map((x) => (x.id === id ? fn(x) : x)) })),
    remove: (id: string) => change((v) => ({ ...v, clients: v.clients.filter((x) => x.id !== id) })),
    putList: (l: PaperList) => change((v) => ({ ...v, lists: v.lists.some((x) => x.id === l.id) ? v.lists.map((x) => (x.id === l.id ? l : x)) : [...v.lists, l] })),
    removeList: (id: string) => change((v) => ({ ...v, lists: v.lists.filter((x) => x.id !== id) })),
  };
}
