/**
 * The example board: a made-up rent agreement, two bills and a short video that explain each other.
 * The website's first screen and the example inside Crate are both made from this, so a card on
 * either opens the same line of the same paper. Every name and number here is invented.
 */
export const EXAMPLE_FOLDER = "Flat 4B example";

export type PaperId = "agreement" | "plumber" | "power" | "video";

export interface Paper {
  id: PaperId;
  /** The file's name in Crate. */
  file: string;
  short: string;
  ext: "pdf" | "mp4";
  pages: { title: string; lines: string[] }[];
}

export const PAPERS: readonly Paper[] = [
  {
    id: "agreement",
    file: "Rent agreement, Flat 4B.pdf",
    short: "Rent agreement",
    ext: "pdf",
    pages: [
      {
        title: "Rent agreement",
        lines: [
          "Flat 4B, Lake View Road",
          "1. This agreement is between Meera Nair (the owner) and Arjun Rao (the tenant).",
          "2. It runs for 11 months from 1 April 2026.",
          "3. The rent is Rs 18,000 a month, due by the 5th.",
          "4. A deposit of Rs 36,000 has been paid. It is returned within 15 days of leaving.",
        ],
      },
      {
        title: "Repairs and leaving",
        lines: [
          "5. The owner pays for any repair over Rs 1,000. The tenant pays for smaller ones.",
          "6. The tenant pays for electricity, from the meter reading.",
          "7. Either side can end this agreement with 60 days' written notice.",
          "8. The flat is handed back clean and with all its keys.",
        ],
      },
    ],
  },
  {
    id: "plumber",
    file: "Plumber bill 118.pdf",
    short: "Plumber bill",
    ext: "pdf",
    pages: [
      {
        title: "Sharma Plumbing",
        lines: ["Bill no. 118, 14 December 2026", "For: Arjun Rao, Flat 4B", "Pipe under the kitchen sink, replaced: Rs 1,900", "Visit: Rs 500", "Total, paid in cash: Rs 2,400"],
      },
    ],
  },
  {
    id: "power",
    file: "Electricity bill, December.pdf",
    short: "Electricity bill",
    ext: "pdf",
    pages: [
      {
        title: "Electricity bill",
        lines: ["Flat 4B, December 2026", "Units used: 205", "Price of a unit: Rs 8", "Amount to pay: Rs 1,640, by 5 January 2027"],
      },
    ],
  },
  { id: "video", file: "Walk round the flat.mp4", short: "Walk round the flat", ext: "mp4", pages: [] },
];

export interface Fact {
  id: string;
  paper: PaperId;
  kind: "amount" | "date" | "risk" | "fact";
  /** The card's words. */
  title: string;
  note: string;
  page?: number;
  /** The words in the paper the card came from. */
  quote?: string;
  /** Seconds into the video. */
  at?: number;
}

export const FACTS: readonly Fact[] = [
  { id: "deposit", paper: "agreement", kind: "amount", title: "Deposit is ₹36,000", note: "Back within 15 days", page: 1, quote: "It is returned within 15 days of leaving." },
  { id: "rent", paper: "agreement", kind: "amount", title: "Rent is ₹18,000", note: "Due by the 5th", page: 1, quote: "The rent is Rs 18,000 a month, due by the 5th." },
  { id: "notice", paper: "agreement", kind: "date", title: "60 days' notice", note: "In writing, either side", page: 2, quote: "Either side can end this agreement with 60 days' written notice." },
  { id: "repairs", paper: "agreement", kind: "fact", title: "Owner pays for repairs", note: "When over ₹1,000", page: 2, quote: "The owner pays for any repair over Rs 1,000." },
  { id: "plumber", paper: "plumber", kind: "amount", title: "Plumber was paid ₹2,400", note: "By you, on 14 December", page: 1, quote: "Total, paid in cash: Rs 2,400" },
  { id: "power", paper: "power", kind: "date", title: "Electricity is ₹1,640", note: "By 5 January", page: 1, quote: "Amount to pay: Rs 1,640, by 5 January 2027" },
  { id: "leak", paper: "video", kind: "risk", title: "Water under the sink", note: "Seen at 0:12", at: 12 },
];

/** Lines between cards on the real board: from, to, and what joins them. */
export const JOINS: readonly [from: string, to: string, label: string][] = [
  ["repairs", "plumber", "so this comes back to you"],
  ["leak", "plumber", "what was fixed"],
  ["notice", "deposit", "then this is returned"],
];

export interface Asked {
  q: string;
  /** What's said, with the number of a source after the words it proves. */
  a: (string | number)[];
  from: string[];
  /** A sum Crate did, not the AI. */
  sum?: string;
}

export const ASKED: readonly Asked[] = [
  { q: "Who pays for the plumber?", a: ["The owner does, for any repair over ₹1,000.", 1, "This one was ₹2,400,", 2, "and your video shows the leak.", 3], from: ["repairs", "plumber", "leak"] },
  { q: "What do I pay this month?", a: ["₹19,640 by the 5th: ₹18,000 of rent", 1, "and ₹1,640 for electricity.", 2], from: ["rent", "power"], sum: "18,000 + 1,640 = 19,640, added by Crate" },
  { q: "How do I leave the flat?", a: ["Give 60 days' notice in writing.", 1, "The ₹36,000 deposit comes back within 15 days of leaving.", 2], from: ["notice", "deposit"] },
];

export const paperOf = (id: PaperId): Paper => PAPERS.find((p) => p.id === id)!;
export const factOf = (id: string): Fact => FACTS.find((f) => f.id === id)!;
