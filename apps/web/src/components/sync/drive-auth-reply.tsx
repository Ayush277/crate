"use client";

import { useEffect, useState } from "react";
import { AUTH_MESSAGE, finishInSameWindow } from "@/lib/sync/drive";
import { driveLinkForMac, isForMac } from "@/lib/sync/handover";

export function DriveAuthReply() {
  const [text, setText] = useState("Connecting Google Drive…");
  const [link, setLink] = useState<string | null>(null);
  useEffect(() => {
    const p = new URLSearchParams(location.hash.slice(1));
    // The token never stays in the address bar or history.
    history.replaceState(null, "", location.pathname);
    const state = p.get("state") ?? "";
    // Without the Drive box ticked, Google still answers, but with access that can't be used.
    const access = (p.get("scope") ?? "drive.file").includes("drive.file") ? p.get("access_token") : null;
    const expiresIn = Number(p.get("expires_in") ?? "3600");
    const answer = access ? { access, expiresIn } : { error: p.get("error") ?? (p.get("access_token") ? "access_denied" : "failed") };

    if (isForMac(state)) {
      driveLinkForMac(state, answer).then(
        (to) => {
          setLink(to);
          setText(access ? "Your browser may ask to open Crate. Allow it, and Google Drive is connected there." : "Google Drive wasn't connected. Go back to Crate to try again.");
          location.assign(to);
        },
        () => setText("This didn't work. Go back to Crate and press Turn on again."),
      );
      return;
    }

    const back = finishInSameWindow(state, access, expiresIn);
    if (back) return location.replace(back);
    const ch = new BroadcastChannel(AUTH_MESSAGE);
    ch.postMessage({ type: AUTH_MESSAGE, state, ...answer });
    ch.close();
    if (window.parent !== window) return;
    const t = setTimeout(() => {
      setText(access ? "Google Drive is connected. You can close this window." : "Google Drive wasn't connected. You can close this window.");
      window.close();
    }, 300);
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
