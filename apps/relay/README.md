# Crate relay

Passes live-editing changes between people working on the same file (decision 0069).

- Everything it receives is encrypted in the browser with a key that never leaves the invite link's `#fragment`, so the relay can't read files, names or cursors.
- It accepts a change only if it is signed with the room's edit key, so view-only links can't change anything.
- Only the person who started sharing can end a room; the relay then deletes its copy.

## Run it

```bash
npm run relay
```

It listens on port 8787. In Crate, use `ws://localhost:8787` (Team → Relay) to try it on one computer.

For a team, run it on any host that supports Node 22.18+ and WebSockets, behind HTTPS, and use its `wss://` address.

| Variable | Meaning |
|---|---|
| `PORT` | Port to listen on (default 8787) |
| `RELAY_DATA` | Folder to keep rooms in across restarts (default: memory only) |
| `RELAY_ORIGINS` | Comma-separated web origins allowed to connect, for example `https://crate-eight-phi.vercel.app` (default: any) |

Rooms nobody opens for 30 days are removed. Limits: 32 MB per message (live PDFs up to 20 MB fit), 256 MB per room, about 50 messages a second per connection.
