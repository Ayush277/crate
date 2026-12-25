import type { ReactNode } from "react";

/** Standard content column for an app page: 22px title, optional description and actions. */
export function AppPage({
  title,
  heading,
  description,
  actions,
  children,
}: {
  title: string;
  /** Shown in place of the plain title, when a page greets you with something better. */
  heading?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div data-page="" className="mx-auto w-full max-w-[1080px] px-4 py-6 md:px-10 md:py-10">
      {heading === null ? null : (
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            {heading ?? <h2 data-ui="title" className="text-xl font-semibold tracking-[-0.022em] text-ink">{title}</h2>}
            {description ? <p className="mt-1.5 max-w-[62ch] text-sm text-ink-2">{description}</p> : null}
          </div>
          {actions ? <div className="flex gap-2">{actions}</div> : null}
        </div>
      )}
      {children}
    </div>
  );
}

export function ComingLater() {
  return (
    <span className="inline-flex items-center rounded-xs border border-dashed border-line-strong px-1.5 py-px text-2xs font-medium text-ink-2">
      Coming later
    </span>
  );
}
