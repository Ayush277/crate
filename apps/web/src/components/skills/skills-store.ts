"use client";

import { useSyncExternalStore } from "react";
import { readSkills, SKILLS_KEY, STARTER_SKILLS, type Skill } from "@/lib/ai/skills";

/** Skills live in this browser's storage. Every view shares one copy and updates when it changes, here or in another tab. */
const listeners = new Set<() => void>();
let cache: { raw: string | null; list: Skill[] } | null = null;

function read(): Skill[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(SKILLS_KEY);
  } catch {
    /* private mode */
  }
  if (!cache || cache.raw !== raw) cache = { raw, list: readSkills(raw) };
  return cache.list;
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  const onStorage = (e: StorageEvent) => e.key === SKILLS_KEY && fn();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", onStorage);
  };
}

export function getSkills(): Skill[] {
  return read();
}

export function saveSkills(list: Skill[]): void {
  try {
    localStorage.setItem(SKILLS_KEY, JSON.stringify(list));
  } catch {
    /* full or private: the change is lost on reload */
  }
  listeners.forEach((l) => l());
}

export function useSkills(): Skill[] {
  return useSyncExternalStore(subscribe, read, () => STARTER_SKILLS);
}
