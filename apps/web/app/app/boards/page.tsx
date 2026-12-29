"use client";

import { Locked } from "@/components/account/locked";
import { BoardsPage } from "@/components/boards/boards-page";

export default function Page() {
  return (
    <Locked feature="boards">
      <BoardsPage />
    </Locked>
  );
}
