"use client";

import { Locked } from "@/components/account/locked";
import { TeamPage } from "@/components/team/team-page";

export default function Page() {
  return (
    <Locked feature="team">
      <TeamPage />
    </Locked>
  );
}
