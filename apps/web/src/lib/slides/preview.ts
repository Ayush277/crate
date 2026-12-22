/**
 * Approximate visual preview of .pptx slides, drawn by @jvmr/pptx-to-html.
 * Each slide's HTML is only ever shown inside a sandboxed iframe whose CSP blocks scripts and every network request.
 */
import type { Deck } from "./outline";

/** Decks above this size open in the outline; the preview holds every image in memory several times over. */
export const PREVIEW_LIMIT_BYTES = 80 * 1024 * 1024;

export async function renderSlides(bytes: ArrayBuffer, deck: Pick<Deck, "width" | "height">): Promise<string[]> {
  try {
    // Draws with the sizes, fonts and bullets each box takes from its layout and master.
    const { DeckStudio } = await import("./studio");
    const studio = await DeckStudio.open(bytes);
    const html = await studio.preview((await studio.slides()).map((s) => s.part));
    if (html.length) return html;
  } catch {
    /* An unusual deck: let the library read the file as it is. */
  }
  const { pptxToHtml } = await import("@jvmr/pptx-to-html");
  return pptxToHtml(bytes, { width: deck.width, height: deck.height });
}

const CSP = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:";

/**
 * A complete document for an iframe's srcdoc. `isolation` gives each slide a stacking context so the
 * library's background layer (z-index: -1) draws above the page instead of behind it.
 */
export function slideDocument(html: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${CSP}"><style>html,body{margin:0;overflow:hidden;background:#fff}.slide{isolation:isolate}</style></head><body>${html}</body></html>`;
}
