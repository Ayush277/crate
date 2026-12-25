"use client";

import { useId, type InputHTMLAttributes, type Ref } from "react";
import { cx } from "./cx.ts";

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "size"> {
  label: string;
  /** Hide the label visually (it stays available to screen readers). */
  hideLabel?: boolean;
  error?: string | null | undefined;
  hint?: string;
  ref?: Ref<HTMLInputElement>;
}

export const inputClass =
  "crate-field h-8 w-full rounded-sm border border-line bg-surface px-2.5 text-sm text-ink outline-none placeholder:text-ink-3 " +
  "transition-colors duration-[var(--motion-fast)] hover:border-line-strong focus-visible:border-accent focus-visible:shadow-focus " +
  "aria-[invalid=true]:border-danger";

/** Labelled text input with an optional hint and an error announced to screen readers. */
export function TextField({ label, hideLabel, error, hint, className, id, ref, ...rest }: TextFieldProps) {
  const auto = useId();
  const inputId = id ?? auto;
  const describedBy = [error ? `${inputId}-error` : null, hint ? `${inputId}-hint` : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className={cx("flex flex-col gap-1.5", className)}>
      <label htmlFor={inputId} className={cx("text-xs font-medium text-ink-2", hideLabel && "sr-only")}>
        {label}
      </label>
      <input ref={ref} id={inputId} aria-invalid={error ? true : undefined} aria-describedby={describedBy} className={inputClass} data-autofocus={rest.autoFocus ? "" : undefined} {...rest} />
      {hint ? (
        <p id={`${inputId}-hint`} className="text-xs text-ink-3">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${inputId}-error`} role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
