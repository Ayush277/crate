"use client";

import { Locked } from "@/components/account/locked";
import { TeamView } from "@/components/live/team-view";

export default function Page() {
  return (
    <Locked feature="team">
      <TeamView />
    </Locked>
  );
}
