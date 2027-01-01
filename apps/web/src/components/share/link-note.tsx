import { cx } from "@crate/ui";
import { TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";

const day = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const plain = (ms: number) => day.format(ms);

/** The red line wherever something is shared: when it stops, and what nobody can do after that. */
export function LinkNote({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p className={cx("flex items-start gap-1.5 text-xs font-medium text-danger", className)}>
      <TriangleAlert size={13} aria-hidden className="mt-px shrink-0" />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

/** What it says for a View link. One without an end that Crate doesn't store can't be taken back either. */
export const viewNote = (ends: number | null, stored: boolean): string =>
  ends
    ? `After ${plain(ends)}, nobody can view the file with this link. Anyone who saved a copy keeps it.`
    : stored
      ? "This link never ends. Anyone who has it can view the file until you delete the link."
      : "This link never ends and can't be deleted. Anyone who has it can always view the file.";

export const viewGuestNote = (ends: number): string => `You can view this until ${plain(ends)}. After that the link stops. Save a copy to keep it.`;

export const editNote = (ends: number): string => `After ${plain(ends)}, nobody can open or edit the file with this link. Edit links last 7 days at most. Your file stays.`;
/** The same, for someone the link was sent to. */
export const editGuestNote = (ends: number): string => `You can edit this together until ${plain(ends)}. After that your changes no longer reach the others. Your copy stays.`;

export const LIVE_NOTE = "Live editing works only while you keep this file open in Crate. After you stop sharing, nobody can view or edit it with these links.";
export const LIVE_GUEST_NOTE = "This works only while the owner has the file open and keeps sharing it. After that you can't view or edit it together. Your copy stays.";
