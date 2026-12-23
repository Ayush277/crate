import { useSyncExternalStore } from "react";

/** A phone, held either way up. Tablets and computers don't count. */
const PHONE = "(max-width: 767px), (pointer: coarse) and (max-height: 500px)";

function watch(changed: () => void) {
  const mq = window.matchMedia(PHONE);
  mq.addEventListener("change", changed);
  return () => mq.removeEventListener("change", changed);
}

/** True on a phone, where an opened file fills the screen by itself. */
export function useHandheld(): boolean {
  return useSyncExternalStore(watch, () => window.matchMedia(PHONE).matches, () => false);
}
