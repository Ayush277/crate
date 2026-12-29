"use client";

import { useToast } from "@crate/ui";
import { useCallback } from "react";
import { onDesktop } from "@/lib/desktop/native";
import { ERRORS } from "@/lib/voice";
import { getOwnVoice, OWN_VOICE_MB, ownVoice } from "@/lib/voice-own";

/** Says why the microphone stopped and, where the browser can't do it, offers voice typing on this device. */
export function useVoiceError(): (code: string) => void {
  const toast = useToast();
  return useCallback(
    (code: string) => {
      if (onDesktop() && code !== "no-speech" && code !== "own-failed")
        return toast.show({ message: "This version of the Mac app can't use the microphone. Voice typing works in Crate in your browser.", tone: "danger", duration: 8000 });
      if (code !== "get-own") return toast.show({ message: ERRORS[code] ?? `Voice typing stopped (${code}).`, tone: code === "no-speech" ? undefined : "danger" });
      if (ownVoice().at === "loading") return toast.show({ message: "The voice is still downloading. The ring around the microphone shows how far it is." });
      toast.show({
        message: `This browser has no speech service. Crate can listen on this device instead: one free download, ${OWN_VOICE_MB} MB.`,
        duration: 20_000,
        action: {
          label: "Download",
          onClick: () =>
            void getOwnVoice().then(
              () => toast.show({ message: "Ready. Press the microphone and speak. Your voice stays on this device." }),
              () => toast.show({ message: "The voice couldn't be downloaded. Check the internet and try again.", tone: "danger" }),
            ),
        },
      });
    },
    [toast],
  );
}
