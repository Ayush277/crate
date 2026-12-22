import { cx } from "@crate/ui";
import { CrateFill } from "./crate-fill";

/** The crate box as a still picture, for page tops, dialogs and the sign-in screens. */
export function CrateScene({ size = 96, word = false, onBlue = false, className }: { size?: number; word?: boolean; onBlue?: boolean; className?: string }) {
  return (
    <span aria-hidden className={cx("inline-grid place-items-center", className)}>
      <CrateFill size={size} word={word} onBlue={onBlue} />
    </span>
  );
}
