/** Crate wordmark: an open box drawn from two strokes, plus the name. */
export function Wordmark({ compact, className, nameClassName, size = 20 }: { compact?: boolean | undefined; className?: string; nameClassName?: string; size?: number }) {
  return (
    <span className={`inline-flex items-center gap-2 text-ink ${className ?? ""}`}>
      <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden fill="none">
        <path d="M3 6.5 10 3l7 3.5v7L10 17l-7-3.5v-7Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M3 6.5 10 10l7-3.5M10 10v7" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M6.5 4.75 13.5 8.25" stroke="var(--logo, var(--accent))" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
      {compact ? null : <span className={`whitespace-nowrap text-md font-semibold tracking-[-0.01em] ${nameClassName ?? ""}`}>Crate</span>}
    </span>
  );
}
