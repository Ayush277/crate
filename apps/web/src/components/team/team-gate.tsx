"use client";

import dynamic from "next/dynamic";
import { useLibrary } from "@/components/library/library-context";

const TeamHost = dynamic(() => import("./team-host"), { ssr: false });

/** Teams bring their own code, so it only loads for someone who is in one. */
export function TeamGate() {
  const { snapshot } = useLibrary();
  return snapshot.files.some((f) => f.name === "Teams.json" && f.origin === "crate" && f.trashedAt === null) ? <TeamHost /> : null;
}
