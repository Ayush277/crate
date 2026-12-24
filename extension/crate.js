// Runs on Crate's own site only. Passes files waiting in the extension to Crate, inside this tab.
(() => {
  if (globalThis.crateClips) return;
  globalThis.crateClips = true;
  const say = (m, transfer) => window.postMessage({ crate: "clip", from: "extension", ...m }, location.origin, transfer);
  /** Set while Crate itself is open here, not only the website. */
  let ready = false;
  let busy = false;
  const answers = new Map();

  const bytes = async (f) => {
    const out = new Uint8Array(f.size);
    let at = 0;
    for (let n = 0; n < f.pieces; n++) {
      const text = await chrome.runtime.sendMessage({ type: "piece", id: f.id, n });
      if (typeof text !== "string") throw new Error("gone");
      const raw = atob(text);
      for (let i = 0; i < raw.length; i++) out[at++] = raw.charCodeAt(i);
    }
    return out.buffer;
  };
  /** Whether Crate has kept the file. A tab closed on the way leaves it waiting for the next. */
  const give = async (f) => {
    const data = await bytes(f);
    return new Promise((resolve) => {
      const timer = setTimeout(() => (answers.delete(f.id), resolve(false)), 60_000);
      answers.set(f.id, (kept) => (clearTimeout(timer), answers.delete(f.id), resolve(kept)));
      say({ type: "file", id: f.id, name: f.name, mime: f.type, data }, [data]);
    });
  };
  const empty = async () => {
    if (busy || !ready) return;
    busy = true;
    try {
      for (let f = await chrome.runtime.sendMessage({ type: "next" }); f; f = await chrome.runtime.sendMessage({ type: "next" })) {
        if (!(await give(f))) break;
        await chrome.runtime.sendMessage({ type: "kept", id: f.id });
      }
    } catch {
      /* The extension was updated or switched off: a reload picks this up again. */
    }
    busy = false;
  };

  window.addEventListener("message", (e) => {
    const m = e.data;
    if (e.source !== window || e.origin !== location.origin || m?.crate !== "clip" || m.from !== "page") return;
    if (m.type === "ready") {
      ready = true;
      void empty();
    } else if (m.type === "bye") ready = false;
    else if (m.type === "kept" || m.type === "failed") answers.get(m.id)?.(m.type === "kept");
  });
  chrome.runtime.onMessage.addListener((m, _sender, reply) => {
    if (m.type !== "knock") return false;
    if (ready) void empty();
    else say({ type: "hello" });
    // Crate answers straight away when it's open here.
    setTimeout(() => reply(ready), ready ? 0 : 500);
    return true;
  });
  document.documentElement.dataset.crateExtension = chrome.runtime.getManifest().version;
  say({ type: "hello" });
})();
