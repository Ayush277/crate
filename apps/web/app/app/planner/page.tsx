"use client";

import { Locked } from "@/components/account/locked";
import { PlannerView } from "@/components/planner/planner-view";

export default function Page() {
  return (
    <Locked feature="planner">
      <PlannerView />
    </Locked>
  );
}
