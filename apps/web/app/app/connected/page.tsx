"use client";

import { Locked } from "@/components/account/locked";
import { ConnectedView } from "@/components/connections/connected-view";

export default function Page() {
  return (
    <Locked feature="connected">
      <ConnectedView />
    </Locked>
  );
}
