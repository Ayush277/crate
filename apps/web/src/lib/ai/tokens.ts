/**
 * What a question costs in tokens. Before sending, Crate can only estimate; after an answer, the AI
 * service itself says how many it counted, and that number is the one shown.
 */

/** As counted by the service that answered. */
export interface Counted {
  /** Everything it was sent: the rules, the files, the chat so far and the question. */
  read: number;
  wrote: number;
  /** The part of `read` it still had from the question before, which costs it less. */
  remembered?: number;
  model?: string;
}

/** What one question is made of, largest first when drawn. */
export type LayerId = "files" | "chat" | "question" | "rules";
export interface Layer {
  id: LayerId;
  tokens: number;
  /** For files: each one, and whether all of it fits. */
  parts?: { name: string; tokens: number; cut: boolean }[];
}

/** Kept with each answer. */
export interface Used {
  layers: Layer[];
  /** Missing when the service didn't say; then `wrote` is Crate's estimate. */
  counted?: Counted;
  wrote: number;
  /** From pressing Send to the last word, in milliseconds. */
  took: number;
}

/**
 * About how many tokens some text is. Plain English runs close to four letters a token; scripts such as
 * Devanagari are cut much finer, and a Chinese or Japanese character is about one each.
 */
export function tokensIn(text: string): number {
  let wide = 0;
  let other = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c >= 0x2e80) wide++;
    else if (c >= 0x370) other++;
  }
  return Math.ceil(wide + other / 1.8 + (text.length - wide - other) / 4);
}

export const totalOf = (layers: readonly Layer[]): number => layers.reduce((n, l) => n + l.tokens, 0);

/** 940, 3.2k, 64k, 1.2M: short enough to sit on one line. */
export function short(n: number): string {
  if (n < 1000) return String(n);
  if (n < 9950) return `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  if (n < 999_500) return `${Math.round(n / 1000)}k`;
  return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
}

export const seconds = (ms: number): string => (ms < 9950 ? `${(ms / 1000).toFixed(1)} s` : ms < 59_500 ? `${Math.round(ms / 1000)} s` : `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`);
/** "google/gemini-3-flash:free" as a person would say it. */
export const modelName = (id: string): string => id.replace(/^.*\//, "").replace(/:free$/, "").replace(/-\d{8}$/, "");
