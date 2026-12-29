/**
 * Runs the relay: `npm start -w @crate/relay`.
 *   PORT          port to listen on (default 8787)
 *   RELAY_DATA    folder to keep rooms in across restarts (default: memory only)
 *   RELAY_ORIGINS comma-separated web origins allowed to connect (default: any)
 *   RELAY_ADDRESS_HEADER the header a proxy in front puts the visitor's address in, so the limits for
 *                 one person work (default on Render: cf-connecting-ip, set by the Cloudflare in front of it)
 */
import { startRelay } from "./server.ts";

const addressHeader = process.env.RELAY_ADDRESS_HEADER?.toLowerCase() || (process.env.RENDER ? "cf-connecting-ip" : "");

const { port } = await startRelay({
  port: Number(process.env.PORT ?? 8787),
  ...(process.env.RELAY_DATA ? { dataDir: process.env.RELAY_DATA } : {}),
  ...(addressHeader ? { addressHeader } : {}),
  origins: (process.env.RELAY_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean),
});
process.stdout.write(`Crate relay listening on port ${port}. In Crate, use ws://localhost:${port} on this computer, or wss://<your address> once it's online.\n`);
