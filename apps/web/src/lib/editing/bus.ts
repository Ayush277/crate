"use client";

import { useEffect, useRef } from "react";

/** Lets something outside an open editor (the AI chat) save what's typed, change the file, and show it again. */
const flushers = new Map<string, Set<() => Promise<unknown>>>();
const reloaders = new Map<string, Set<() => void>>();

function join<T>(map: Map<string, Set<T>>, id: string, f: T): () => void {
  const set = map.get(id) ?? new Set<T>();
  map.set(id, set.add(f));
  return () => void set.delete(f);
}
/** An editor offers to save what hasn't been saved yet. */
export const onFlush = (fileId: string, f: () => Promise<unknown>): (() => void) => join(flushers, fileId, f);
/** Whether an editor has this file open in this window, and so saves it itself. */
export const isOpen = (fileId: string): boolean => Boolean(flushers.get(fileId)?.size);
/** Saves whatever is still being typed in this file, wherever it's open in this window. */
export async function flushFile(fileId: string): Promise<void> {
  await Promise.all([...(flushers.get(fileId) ?? [])].map((f) => f()));
}
/** Opens the file again where it's showing, after its contents were changed from outside. */
export const reloadFile = (fileId: string): void => reloaders.get(fileId)?.forEach((f) => f());
export function useReload(fileId: string, f: () => void): void {
  const latest = useRef(f);
  useEffect(() => {
    latest.current = f;
  });
  useEffect(() => join(reloaders, fileId, () => latest.current()), [fileId]);
}
