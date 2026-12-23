"use client";

import { useEffect, useState } from "react";
import { AUTH_MESSAGE, finishInSameWindow } from "@/lib/sync/drive";

export function DriveAuthReply() {
  const [text, setText] = useState("Connecting Google Drive…");
  useEffect(() => {
    const p = new URLSearchParams(location.hash.slice(1));
    // The token never stays in the address bar or history.
    history.replaceState(null, "", location.pathname);
    // Without the Drive box ticked, Google still answers, but with access that can't be used.
    const access = (p.get("scope") ?? "drive.file").includes("drive.file") ? p.get("access_token") : null;
    const back = finishInSameWindow(p.get("state") ?? "", access, Number(p.get("expires_in") ?? "3600"));
    if (back) return location.replace(back);
    const reply = {
      type: AUTH_MESSAGE,
      state: p.get("state") ?? "",
      ...(access ? { access, expiresIn: Number(p.get("expires_in") ?? "3600") } : { error: p.get("error") ?? (p.get("access_token") ? "access_denied" : "failed") }),
    };
    const ch = new BroadcastChannel(AUTH_MESSAGE);
    ch.postMessage(reply);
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
      <p className="text-[15px] text-white/85">{text}</p>
    </main>
  );
}
