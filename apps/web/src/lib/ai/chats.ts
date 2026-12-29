"use client";

import { useSyncExternalStore } from "react";
import type { Bit, Offer, OfferRow } from "./assistant";
import type { Checked } from "@/components/ai/check-list";
import type { Reading } from "./reading";
import type { Used } from "./tokens";

/**
 * Conversations beside files. They live here rather than in the page, so an answer keeps arriving when
 * the person looks at another file, and they are kept on this device only.
 */
export interface Turn {
  id: string;
  question: string;
  /** What the person sees they asked, for ready buttons with long instructions. */
  label?: string;
  files: { id: string; name: string }[];
  state: "reading" | "writing" | "done" | "stopped" | "error";
  /** The words of the answer, as the AI wrote them. */
  answer: string;
  /** The same words with places and sums filled in by Crate. */
  bits: Bit[];
  /** Numbers in the answer that none of the files have. */
  odd: string[];
  /** Long files that weren't sent whole. */
  cut: string[];
  error?: string;
  errorKind?: "setup" | "limit" | "stopped" | "other";
  changes?: Changes;
  /** What the question was made of, and the tokens it took. */
  used?: Used;
  /** The list from Check before you send. */
  check?: Checked;
  at: number;
}
export interface Changes {
  state: "writing" | "open" | "saving" | "done" | "undone" | "no" | "gone" | "problem";
  file: { id: string; name: string } | null;
  rows: OfferRow[];
  problem?: string;
  /** The new Excel file, when the changes went into a copy. */
  made?: { id: string; name: string };
}
export interface Chat {
  id: string;
  /** The file it was started beside. */
  fileId: string;
  title: string;
  /** Other files attached with +. */
  extra: string[];
  turns: Turn[];
  at: number;
}

const KEY = "crate.chats.v1";
const KEEP = 40;
let chats: readonly Chat[] | null = null;
const NONE: readonly Chat[] = [];
const hearing = new Set<() => void>();

/** Things that can't be written down: what an offer was made from, and how to take it back. */
export const working = new Map<string, { offer: Offer; reading: Reading; undo?: () => Promise<void> }>();
export const stoppers = new Map<string, AbortController>();

function load(): readonly Chat[] {
  if (chats) return chats;
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) ?? "[]") as Chat[];
    chats = raw
      .filter((c) => c && typeof c.id === "string" && Array.isArray(c.turns))
      .map((c) => ({
        ...c,
        // Whatever was going on when the page closed is over.
        turns: c.turns.map((t) => ({ ...t, state: t.state === "reading" || t.state === "writing" ? ("stopped" as const) : t.state, ...(t.check?.state === "looking" ? { check: { ...t.check, state: "alone" as const } } : {}), ...(t.changes && ["writing", "open", "saving"].includes(t.changes.state) ? { changes: { ...t.changes, state: "gone" as const } } : {}) })),
      }));
  } catch {
    chats = [];
  }
  return chats;
}

let writing = 0;
function save() {
  window.clearTimeout(writing);
  writing = window.setTimeout(() => {
    for (let n = KEEP; n >= 1; n = Math.floor(n / 2)) {
      try {
        window.localStorage.setItem(KEY, JSON.stringify((chats ?? []).slice(0, n)));
        return;
      } catch {
        /* full: keep fewer */
      }
    }
  }, 400);
}
export function setChats(change: (all: readonly Chat[]) => readonly Chat[]): void {
  chats = change(load());
  save();
  hearing.forEach((f) => f());
}
export const useChats = (): readonly Chat[] =>
  useSyncExternalStore(
    (f) => {
      hearing.add(f);
      return () => hearing.delete(f);
    },
    load,
    () => NONE,
  );
export const chatNow = (id: string): Chat | undefined => load().find((c) => c.id === id);
/** Changes one conversation and puts it first. */
export const putChat = (id: string, change: (c: Chat) => Chat): void => setChats((all) => all.map((c) => (c.id === id ? change(c) : c)));
export const putTurn = (chat: string, turn: string, patch: Partial<Turn> | ((t: Turn) => Partial<Turn>)): void =>
  putChat(chat, (c) => ({ ...c, turns: c.turns.map((t) => (t.id === turn ? { ...t, ...(typeof patch === "function" ? patch(t) : patch) } : t)) }));

export function newChat(fileId: string): Chat {
  const c: Chat = { id: crypto.randomUUID(), fileId, title: "New chat", extra: [], turns: [], at: Date.now() };
  // An empty one left behind isn't worth keeping.
  setChats((all) => [c, ...all.filter((x) => x.turns.length || x.extra.length)].slice(0, KEEP));
  return c;
}
export const dropChat = (id: string): void => {
  stoppers.get(id)?.abort();
  setChats((all) => all.filter((c) => c.id !== id));
};
