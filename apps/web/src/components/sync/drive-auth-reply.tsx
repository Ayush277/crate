"use client";

import { useEffect, useState } from "react";
import { AUTH_MESSAGE, finishInSameWindow } from "@/lib/sync/drive";
import { driveLinkForMac, isForMac, type DriveAnswer } from "@/lib/sync/handover";

export function DriveAuthReply() {
  const [text, setText] = useState("Connecting Google Drive…");
  const [link, setLink] = useState<string | null>(null);
  useEffect(() => {
    // Access comes after the #, a code for lasting access after the ?.
    const p = new URLSearchParams(location.hash.length > 1 ? location.hash.slice(1) : location.search.slice(1));
    // Neither ever stays in the address bar or history.
    history.replaceState(null, "", location.pathname);
    const state = p.get("state") ?? "";
    // Without the Drive box ticked, Google still answers, but with access that can't be used.
    const access = (p.get("scope") ?? "drive.file").includes("drive.file") ? p.get("access_token") : null;
    const expiresIn = Number(p.get("expires_in") ?? "3600");
    const code = p.get("code");
    const ok = !!(access || code);
    const answer: DriveAnswer = code ? { code } : access ? { access, expiresIn } : { error: p.get("error") ?? (p.get("access_token") ? "access_denied" : "failed") };

    if (isForMac(state)) {
      driveLinkForMac(state, answer).then(
        (to) => {
          setLink(to);
          setText(ok ? "Your browser may ask to open Crate. Allow it, and Google Drive is connected there." : "Google Drive wasn't connected. Go back to Crate to try again.");
          location.assign(to);
        },
        () => setText("This didn't work. Go back to Crate and press Turn on again."),
      );
      return;
    }

    let t = 0;
    void finishInSameWindow(state, answer).then((back) => {
      if (back) return location.replace(back);
      const ch = new BroadcastChannel(AUTH_MESSAGE);
      ch.postMessage({ type: AUTH_MESSAGE, state, ...answer });
      ch.close();
      if (window.parent !== window) return;
      t = window.setTimeout(() => {
        setText(ok ? "Google Drive is connected. You can close this window." : "Google Drive wasn't connected. You can close this window.");
        window.close();
      }, 300);
    });
    return () => clearTimeout(t);
  }, []);
  return (
    <main className="grid min-h-dvh place-items-center p-6 text-center">
      <div className="max-w-[420px]">
        <p role="status" className="text-[15px] text-white/85">
          {text}
        </p>
        {link ? (
          <>
            <a href={link} className="mt-6 inline-flex h-12 w-full items-center justify-center rounded-[12px] bg-white text-[15px] font-medium text-[#0A0A0A] outline-none hover:bg-white/85 focus-visible:shadow-focus">
              Open Crate
            </a>
            <p className="mt-4 text-[13px] text-white/65">Once Crate is open, you can close this tab.</p>
          </>
        ) : null}
      </div>
    </main>
  );
}
