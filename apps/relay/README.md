# Crate relay

Passes live-editing changes between people working on the same file. **Phone to computer** and **Collect files** use it too: to introduce the two devices, and to pass files on (up to 50 MB each) when they can't reach each other directly. A **team** in Crate is a few such rooms: its lists, one for each folder, and one that lasts only while a file is passed from one person to another. If the relay forgets a room, the next person to connect puts it back.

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
| `RELAY_ORIGINS` | Comma-separated web origins allowed to connect, for example `https://cratefiles.vercel.app` (default: any) |
| `RELAY_ADDRESS_HEADER` | Behind a proxy: the header it puts the visitor's address in, so the limits for one person work. Name only one visitors can't set themselves (on Render: `cf-connecting-ip`, already the default there) |

## Host it on Render (free)

The repository has a `render.yaml` blueprint: in Render choose **New → Blueprint**, pick this repository, and it creates `crate-relay` on the free plan, allowing only the Crate website (`https://cratefiles.vercel.app`) and the Mac app to connect. Then set `NEXT_PUBLIC_RELAY_URL` to its `wss://….onrender.com` address in the website's Vercel settings and redeploy, so Live uses it by default.

The free plan sleeps after about 15 minutes without visitors. Crate wakes it with a request to `/health` before connecting, which can take up to a minute. Its disk isn't kept across restarts, so rooms live in memory: everyone keeps their own copy of the file, and a room that is gone comes back, with the same links, when its owner has the file open in Crate.

Rooms nobody opens for 30 days are removed. Limits, so that one person can't use it all up:

- 32 MB per message (live PDFs up to 20 MB fit), 96 MB per room, about 50 messages a second per connection.
- For one address: 112 MB in the rooms it started, 1,000 rooms and 500 connections. Addresses are only counted while in use, in memory, and never written down.
- For everyone together: 160 MB. When that's reached, rooms nobody is in go first, the oldest before the others.

`/health` answers with `x-crate-limits: each` when the relay can tell people apart, and `all` when only the limit for everyone together applies.
