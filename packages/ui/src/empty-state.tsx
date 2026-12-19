import type { ReactNode } from "react";

export interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
}

/** One sentence of guidance and, where possible, one useful action. The icon rises out of a crate. */
export function EmptyState({ icon, title, children, actions }: EmptyStateProps) {
  return (
    <div className="mx-auto flex max-w-[420px] flex-col items-center px-6 py-16 text-center">
      {icon ? (
        <div aria-hidden className="crate-empty mb-4">
          <svg viewBox="2 2 16 16" className="crate-empty-box">
            <path d="M3 6.5 10 3l7 3.5L10 10Z" className="crate-empty-inside" />
          </svg>
          <span className="crate-empty-icon">{icon}</span>
          <svg viewBox="2 2 16 16" className="crate-empty-box">
            <path d="M3 6.5 10 10v7l-7-3.5Z" className="crate-empty-left" />
            <path d="M17 6.5 10 10v7l7-3.5Z" className="crate-empty-right" />
          </svg>
        </div>
      ) : null}
      <h2 className="text-md font-semibold text-ink">{title}</h2>
      {children ? <div className="mt-1.5 text-sm text-ink-2">{children}</div> : null}
      {actions ? <div className="mt-4 flex flex-wrap justify-center gap-2">{actions}</div> : null}
    </div>
  );
}
