"use client";

import { Button, Menu, MenuContent, MenuItem, MenuLabel, MenuTrigger } from "@crate/ui";
import { Play } from "lucide-react";
import { useShell } from "@/components/shell/shell-context";
import { clock, momentsFor } from "@/lib/saved/model";
import { useSaved } from "./use-saved";

/** On a file linked to videos: the moments that belong to its pages. Pressing one plays the video from there. */
export function FileMoments({ fileId }: { fileId: string }) {
  const { saved } = useSaved();
  const { navigate } = useShell();
  const all = saved ? momentsFor(saved, fileId) : [];
  if (!all.length) return null;
  return (
    <div className="absolute bottom-3 left-3 z-10">
      <Menu>
        <MenuTrigger asChild>
          <Button size="sm" icon={<Play size={12} aria-hidden />} className="shadow-2">
            {all.length} {all.length === 1 ? "video moment" : "video moments"}
          </Button>
        </MenuTrigger>
        <MenuContent align="start">
          <MenuLabel>Play the video for a page</MenuLabel>
          {all.slice(0, 30).map(({ item, mark }) => (
            <MenuItem key={mark.id} icon={<span className="text-2xs tabular-nums">p{mark.page}</span>} onSelect={() => navigate(`/app/saved/?id=${item.id}&at=${Math.max(0, mark.at - 2)}`)}>
              <span className="block max-w-[260px] truncate">
                {clock(mark.at)} · {mark.text || item.title}
              </span>
            </MenuItem>
          ))}
        </MenuContent>
      </Menu>
    </div>
  );
}
