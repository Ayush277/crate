import type { FileRecord } from "@crate/file-core";
import type { CanvasDoc } from "./model";

/** The board on the screen, so the chat beside it and files dropped on it can reach it. */
export interface OpenBoard {
  doc: () => CanvasDoc;
  /** Moves to these cards and lights them up. */
  show: (ids: string[]) => void;
  /** Puts words on the board as a card, joined to the cards they came from. */
  put: (title: string, words: string, from: string[]) => void;
  /** Files dropped on it. */
  take: (files: FileRecord[]) => void;
}

const open = new Map<string, OpenBoard>();
export const openBoard = (id: string): OpenBoard | undefined => open.get(id);
export function setOpenBoard(id: string, board: OpenBoard): () => void {
  open.set(id, board);
  return () => {
    if (open.get(id) === board) open.delete(id);
  };
}
/** Boards made a moment ago from files, which start reading them as soon as they open. */
const soon = new Set<string>();
export const startSoon = (id: string) => void soon.add(id);
export const takeStart = (id: string): boolean => soon.delete(id);
/** The board under the pointer, or the one on the screen. */
export function boardAt(target: EventTarget | null): OpenBoard | undefined {
  const el = target instanceof Element ? target.closest("[data-board]") : document.querySelector("[data-board]");
  return open.get(el?.getAttribute("data-board") ?? "");
}
