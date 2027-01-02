/** Sent by a "Watch the video" button; the player on the same page scrolls into view and starts the tour, with sound. */
export const WATCH = "crate:watch-video";

/**
 * Crate's films: played on the home page, and described there to search engines. Each has five files in
 * `public/video`: the film, the same at 720p for phones (it starts by itself there too, on the person's own
 * data), a cover, a small cover for the row under the player, and what the voice says for anyone who can't hear it.
 */
function film(file: string, about: { label: string; name: string; description: string; seconds: number; shown: number; added: string }) {
  const at = `/video/${file}`;
  const m = Math.floor(about.seconds / 60);
  const s = about.seconds % 60;
  return {
    ...about,
    src: `${at}.mp4`,
    small: `${at}-small.mp4`,
    cover: `${at}.webp`,
    thumb: `${at}-thumb.webp`,
    captions: `${at}.vtt`,
    /** The length, the way search engines write it, and for people. */
    length: `PT${m ? `${m}M` : ""}${s}S`,
    clock: `${m}:${String(s).padStart(2, "0")}`,
  };
}

/** The one on the first screen, which starts by itself. */
export const HERO_FILM = film("drop-open-done", {
  label: "In 19 seconds",
  name: "Drop. Open. Done.",
  description: "Got files? Drop them in, open all of them in tabs, find a word in every one, change a number and watch the total follow, sign it and present it. Nineteen seconds of Crate.",
  seconds: 19,
  shown: 6,
  added: "2027-01-02T18:00:00+05:30",
});

/** `label` is who it's for; `shown` is how many of Crate's counted features it really goes through. */
export const FILMS = [
  film("crate-in-a-minute", {
    label: "The tour",
    name: "Crate in a minute: a hundred files, one app",
    description:
      "Drop in a hundred files, open each in its own tab, search inside all of them and land on the exact line. Then change a sheet, fix a letter, sign a PDF, ask a question, make a board and plan the week. A spoken tour of Crate.",
    seconds: 64,
    shown: 21,
    added: "2026-12-29T18:00:00+05:30",
  }),
  film("stop-studying", {
    label: "For students",
    name: "Stop studying. Do this instead.",
    description:
      "Your exam is in nine days and you have forty PDFs. Crate turns the syllabus into a plan for every day, finds the line you lost, makes cards and a quiz from your notes, reads them aloud and keeps one file on screen with a timer.",
    seconds: 36,
    shown: 6,
    added: "2027-01-02T13:00:00+05:30",
  }),
  film("nobody-got-promoted", {
    label: "For work",
    name: "Nobody ever got promoted for finding a file",
    description:
      "Type two words and land on the exact row. Change a number and the total follows, see every line that changed in a contract, then sign it, bill it and present it, all in the same window.",
    seconds: 32,
    shown: 7,
    added: "2027-01-02T13:00:00+05:30",
  }),
  film("one-app", {
    label: "Why Crate?",
    name: "You don't need another app. You need eight fewer.",
    description:
      "One app for sheets, one for documents, one for PDFs, one to scan, one to sign. Or Crate. Where your files go, what happens without internet, whether you have to use AI, and what the catch is.",
    seconds: 39,
    shown: 4,
    added: "2027-01-02T13:00:00+05:30",
  }),
];

export type Film = (typeof FILMS)[number];
