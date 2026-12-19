import { EmptyState } from "@crate/ui";
import { SearchX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Page not found", robots: { index: false } };

const button = "inline-flex h-9 items-center rounded-md px-4 text-sm font-medium outline-none focus-visible:shadow-focus";

/** Any address that isn't a page, on the website or in the app. */
export default function NotFound() {
  return (
    <main id="main" className="grid min-h-dvh place-items-center bg-app text-ink">
      <div className="pb-16">
        <EmptyState
          icon={<SearchX size={18} aria-hidden />}
          title="This page isn't here"
          actions={
            <div className="flex flex-wrap justify-center gap-2">
              <Link href="/app/" className={`${button} bg-accent text-accent-ink hover:bg-accent-hover`}>
                Open Crate
              </Link>
              <Link href="/?site" className={`${button} border border-line bg-raised text-ink hover:bg-hover`}>
                Go to the website
              </Link>
            </div>
          }
        >
          The address may be mistyped, or the page has moved. Your files are safe: nothing in your library has changed.
        </EmptyState>
        <p className="text-center text-sm text-ink-3">
          Looking for help? <Link href="/guide/" className="text-accent hover:underline">How to use Crate</Link>
        </p>
      </div>
    </main>
  );
}
