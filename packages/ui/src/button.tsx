import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { cx } from "./cx.ts";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "xs" | "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Icon rendered before the label. */
  icon?: ReactNode;
}

const base =
  "inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-sm font-medium select-none " +
  "transition-[background-color,box-shadow,color,scale] duration-[var(--motion-fast)] ease-out " +
  "focus-visible:outline-none focus-visible:shadow-focus disabled:pointer-events-none disabled:opacity-50 " +
  "active:scale-[0.97] motion-reduce:active:scale-100";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-accent text-accent-ink hover:bg-accent-hover",
  secondary: "bg-raised text-ink shadow-1 hover:shadow-2",
  ghost: "text-ink-2 hover:bg-hover hover:text-ink",
  danger: "bg-danger text-white hover:opacity-90",
};

const sizes: Record<ButtonSize, string> = {
  xs: "h-6 px-1.5 text-xs",
  sm: "h-7 px-2 text-sm",
  md: "h-8 px-3 text-sm",
  lg: "h-10 px-4 text-md",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "md", icon, className, children, type = "button", ...rest },
  ref,
) {
  return (
    <button ref={ref} type={type} data-ui="button" data-variant={variant} className={cx(base, variants[variant], sizes[size], className)} {...rest}>
      {icon}
      {children}
    </button>
  );
});

export interface IconButtonProps extends Omit<ButtonProps, "children" | "icon"> {
  /** Accessible name; also used as the tooltip text by callers. */
  label: string;
  children: ReactNode;
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, variant = "ghost", size = "sm", className, children, ...rest },
  ref,
) {
  const square: Record<ButtonSize, string> = { xs: "w-6 px-0", sm: "w-7 px-0", md: "w-8 px-0", lg: "w-10 px-0" };
  return (
    <Button ref={ref} aria-label={label} variant={variant} size={size} className={cx(square[size], className)} {...rest}>
      {children}
    </Button>
  );
});
