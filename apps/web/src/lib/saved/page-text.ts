/** The words of a saved page. A web app can't read other sites itself, so a reader service fetches it, only when asked. */
export const READER = "Jina Reader (r.jina.ai)";

export function tidyPage(raw: string): { title: string; text: string } {
  const title = /^Title: (.+)$/m.exec(raw.slice(0, 800))?.[1]?.trim() ?? "";
  const body = raw.includes("Markdown Content:") ? raw.slice(raw.indexOf("Markdown Content:") + 17) : raw;
  const text = body
    // Pictures stay on their own site.
    .replace(/\[!\[[^\]]*\]\([^)]*\)\]\([^)]*\)/g, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/^\s*[*-]\s*\[?\s*\]?\s*$/gm, "")
    .replace(/^(.+)\n={3,}$/gm, "# $1")
    .replace(/^(.+)\n-{3,}$/gm, "## $1")
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { title: title.slice(0, 300), text };
}

export async function pageText(url: string, signal?: AbortSignal): Promise<{ title: string; text: string }> {
  let r: Response;
  try {
    r = await fetch(`https://r.jina.ai/${url}`, { signal: signal ?? AbortSignal.timeout(40_000), referrerPolicy: "no-referrer" });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new Error("The page couldn't be fetched. Check your internet, or save it with the Crate browser extension.", { cause: e });
  }
  if (!r.ok) throw new Error(r.status === 429 ? "The reader is busy. Wait a minute and try again." : "That site didn't let the reader in. Open the page and save it with the Crate browser extension, or paste its words.");
  const got = tidyPage(await r.text());
  if (got.text.length < 80) throw new Error("There were hardly any words on that page. Open it and paste them instead.");
  return got;
}
