import type { ReactNode } from "react";

/** Standard content column for an app page: modest 20px title, optional description and actions. */
export function AppPage({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-[1080px] px-4 py-6 md:px-8 md:py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-[-0.02em] text-ink">{title}</h2>
          {description ? <p className="mt-1 max-w-[62ch] text-sm text-ink-2">{description}</p> : null}
        </div>
        {actions ? <div className="flex gap-2">{actions}</div> : null}
      </div>
      {children}
    </div>
  );
}

export function ComingLater({ phase }: { phase: number }) {
  return (
    <span className="inline-flex items-center rounded-xs border border-dashed border-line-strong px-1.5 py-px text-2xs font-medium text-ink-2">
      Coming later · Phase {phase}
    </span>
  );
}
