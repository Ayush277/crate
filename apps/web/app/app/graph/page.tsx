"use client";

import { Locked } from "@/components/account/locked";
import { GraphView } from "@/components/graph/graph-view";

export default function Page() {
  return (
    <Locked feature="graph">
      <GraphView />
    </Locked>
  );
}
