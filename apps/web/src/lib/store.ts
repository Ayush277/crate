"use client";

import { useSyncExternalStore } from "react";

/** A small shared value that outlives the page showing it, so work goes on while you look at something else. */
export interface Store<T> {
  get: () => T;
  set: (change: T | ((now: T) => T)) => void;
  use: () => T;
}
export function makeStore<T>(first: T): Store<T> {
  let now = first;
  const hearing = new Set<() => void>();
  const get = () => now;
  return {
    get,
    set: (change) => {
      now = typeof change === "function" ? (change as (x: T) => T)(now) : change;
      hearing.forEach((f) => f());
    },
    use: () =>
      useSyncExternalStore(
        (f) => {
          hearing.add(f);
          return () => hearing.delete(f);
        },
        get,
        () => first,
      ),
  };
}
