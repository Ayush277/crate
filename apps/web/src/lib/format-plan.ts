import { formatGroups, type Capability, type SupportStatus } from "@crate/file-core";
import type { FileFamily } from "@crate/design-system";

/** Public format plan, derived from the live registry in @crate/file-core. */
export { capabilityLabels, CURRENT_PHASE, statusLabel, type Capability, type SupportStatus } from "@crate/file-core";

export interface FormatPlan {
  name: string;
  extensions: readonly string[];
  family: FileFamily;
  capabilities: Readonly<Record<Capability, SupportStatus>>;
  note: string;
}

export const formatPlan: readonly FormatPlan[] = formatGroups().map((g) => ({
  name: g.name,
  extensions: g.extensions,
  family: g.family,
  capabilities: g.support,
  note: g.note,
}));
