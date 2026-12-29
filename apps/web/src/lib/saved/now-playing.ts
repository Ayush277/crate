import { makeStore } from "@/lib/store";

/** What's playing, wherever it plays, so notes can be taken at the right second. */
export interface Playing {
  /** The saved item. Empty when nothing is. */
  id: string;
  title: string;
  at: number;
  length: number;
  on: boolean;
  /** Set when it won't play. */
  problem: string;
}
const NOTHING: Playing = { id: "", title: "", at: 0, length: 0, on: false, problem: "" };
export const playing = makeStore<Playing>(NOTHING);

/** Sound goes on while the person looks at other pages, so its element lives here and not on a page. */
let sound: HTMLAudioElement | null = null;
let ended: (() => void) | null = null;
export const onSoundEnd = (f: (() => void) | null) => void (ended = f);

export function playSound(it: { id: string; title: string; audio: string; length: number }, from: number, start = true): void {
  if (!sound) {
    sound = new Audio();
    sound.preload = "metadata";
    const el = sound;
    const say = () => playing.set((p) => ({ ...p, at: el.currentTime, length: Number.isFinite(el.duration) && el.duration ? el.duration : p.length, on: !el.paused && !el.ended }));
    for (const e of ["timeupdate", "play", "pause", "loadedmetadata", "seeked"]) el.addEventListener(e, say);
    el.addEventListener("ended", () => (say(), ended?.()));
    el.addEventListener("error", () => el.getAttribute("src") && playing.set((p) => ({ ...p, on: false, problem: "This episode wouldn't play here. Open it on its own site." })));
  }
  const now = playing.get();
  if (now.id !== it.id || sound.getAttribute("src") !== it.audio) {
    sound.src = it.audio;
    playing.set({ id: it.id, title: it.title, at: from, length: it.length, on: false, problem: "" });
  }
  if (Math.abs(sound.currentTime - from) > 0.5) sound.currentTime = from;
  if (start) void sound.play().catch(() => undefined);
  if ("mediaSession" in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: it.title, artist: "Crate" });
}
export const soundIs = (id: string) => !!sound && playing.get().id === id;
export const toggleSound = () => void (sound && (sound.paused ? sound.play().catch(() => undefined) : sound.pause()));
export const seekSound = (at: number) => void (sound && (sound.currentTime = Math.max(0, at)));
export const soundSpeed = (r: number) => void (sound && (sound.playbackRate = r));
export function stopSound(): void {
  if (sound) {
    sound.pause();
    sound.removeAttribute("src");
    sound.load();
  }
  playing.set(NOTHING);
}
