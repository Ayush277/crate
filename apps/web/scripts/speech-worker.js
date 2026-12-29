/* global self */
// Turns speech into words on this device, with OpenAI's Whisper (base), so voice typing works in
// browsers with no speech service of their own. Runs in a worker of Crate's own, away from the page
// (src/lib/voice-own.ts). The model comes from Hugging Face once and then stays in this browser; the
// sound never leaves.
import { env, pipeline } from "./transformers.js";

env.allowLocalModels = false;
env.useWasmCache = false;
env.backends.onnx.wasm.wasmPaths = { mjs: new URL("ort-wasm-simd-threaded.mjs", import.meta.url).href, wasm: new URL("ort-wasm-simd-threaded.wasm", import.meta.url).href };

let model = null;
const load = () =>
  (model ??= pipeline("automatic-speech-recognition", "onnx-community/whisper-base", {
    revision: "27a07b4b52b3a4c5886134bb4320e93e1a4bbc7c",
    dtype: "q8",
    device: "wasm",
    progress_callback: (p) => p.status === "progress" && self.postMessage({ file: p.file, got: p.loaded, total: p.total }),
  }).catch((e) => {
    model = null;
    throw e;
  }));

// One at a time, in the order they came.
let turn = Promise.resolve();
self.onmessage = ({ data: { id, sound, language } }) => {
  turn = turn.then(async () => {
    try {
      const listen = await load();
      if (!sound) return self.postMessage({ id, text: "" });
      const { text } = await listen(sound, { language, task: "transcribe" });
      self.postMessage({ id, text });
    } catch (e) {
      self.postMessage({ id, error: e instanceof Error ? e.message : String(e) });
    }
  });
};
