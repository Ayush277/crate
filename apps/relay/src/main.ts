/**
 * Runs the relay: `npm start -w @crate/relay`.
 *   PORT          port to listen on (default 8787)
 *   RELAY_DATA    folder to keep rooms in across restarts (default: memory only)
 *   RELAY_ORIGINS comma-separated web origins allowed to connect (default: any)
 */
import { startRelay } from "./server.ts";

const { port } = await startRelay({
  port: Number(process.env.PORT ?? 8787),
  ...(process.env.RELAY_DATA ? { dataDir: process.env.RELAY_DATA } : {}),
  origins: (process.env.RELAY_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean),
});
process.stdout.write(`Crate relay listening on port ${port}. In Crate, use ws://localhost:${port} on this computer, or wss://<your address> once it's online.\n`);
