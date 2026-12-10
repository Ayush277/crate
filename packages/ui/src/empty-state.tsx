import type { ReactNode } from "react";

export interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
}

/** One sentence of guidance and, where possible, one useful action. */
export function EmptyState({ icon, title, children, actions }: EmptyStateProps) {
  return (
    <div className="mx-auto flex max-w-[420px] flex-col items-center px-6 py-16 text-center">
      {icon ? <div className="mb-3 grid size-10 place-items-center rounded-lg bg-sunken text-ink-2">{icon}</div> : null}
      <h2 className="text-md font-semibold text-ink">{title}</h2>
      {children ? <div className="mt-1.5 text-sm text-ink-2">{children}</div> : null}
      {actions ? <div className="mt-4 flex flex-wrap justify-center gap-2">{actions}</div> : null}
    </div>
  );
}
