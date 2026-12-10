# Phase 7: Optional cloud: cost plan and architecture

Written 11 Dec 2026. **Status: proposal, waiting for approval. No cloud code, accounts or services exist.**
Crate stays fully local until you approve a plan and create the accounts yourself.

The brief says cloud features come "only after the local-first product is useful", must not make local viewing or editing depend on a hosted API, and must not create unavoidable costs without approval. This document is the cost plan the roadmap requires before any Phase 7 work.

## What "cloud" would add

1. **Account and workspace:** sign in to use the cloud features; the app works signed out exactly as today.
2. **Cloud folders:** a folder you choose to sync. Its files upload, and other devices signed in to the same account download them. Every other file stays on the device. Each file shows whether it is local or in the cloud (brief §10).
3. **Sharing:** a read-only link to one file or folder, with expiry and revoke.
4. **Version history:** keep the last N versions of synced files for a set number of days, with clear deletion rules.
5. **Progress:** visible upload and download progress, pause and retry.

Out of scope even then: real-time co-editing, comments, and server-side conversion or previews. Files are still opened and converted on the device, so the server never parses an untrusted file.

## Cost drivers

| Driver | Grows with | Notes |
|---|---|---|
| Object storage (file contents) | GB stored × months, plus versions | The largest cost. Version history multiplies it |
| Egress (downloads) | GB downloaded | Free on Cloudflare R2; charged on AWS S3 after 100 GB a month |
| Requests | uploads, downloads, listings | Small for a file app, but sync can poll; use change feeds, not polling |
| Database (metadata) | files, folders, versions, shares | Small: about 1 KB per file version |
| API compute | requests | Fits free tiers for a small user base |
| Auth | monthly active users | Free up to tens of thousands of users on the options below |

## Options

Prices are list prices checked on 11 Dec 2026, mostly through third-party summaries; Neon's are from its own docs. **Re-check each provider's own pricing page before signing up.** Rupee figures use about ₹85 to the US dollar; check the current rate.

### A. Cloudflare R2 + Neon Postgres + a small API on Cloudflare Workers (recommended)

- **R2:** 10 GB-month, 1 million writes and 10 million reads free every month (not a trial). Then $0.015 per GB-month, $4.50 per million writes, $0.36 per million reads. **Egress is free.**
- **Neon (Postgres):** free plan with 1 GB storage per project, 100 compute-hours a month, and scale-to-zero after 5 minutes idle (the first request after that is slower). Exceeding compute suspends the database until the next month: needs monitoring.
- **Workers (API):** 100,000 requests a day free, 10 ms CPU per request. Over the cap, requests fail until 00:00 UTC; the paid plan is $5 a month.
- **Auth:** an open-source library on the API (for example Better Auth or Lucia-style sessions) with email links or passkeys. Sending email needs a provider: free tiers exist, but each needs an account.
- **Fits the brief?** Postgres yes. "Express API" no: Workers run Hono-style handlers, not Express. Object storage is R2 rather than AWS S3, but it uses the S3 API, so moving to S3 later is a configuration change.

### B. Supabase (auth, Postgres and storage in one)

- **Free plan:** 500 MB database, 1 GB file storage, 5 GB egress, 50,000 monthly active users, 2 projects. **Free projects pause after about a week without activity**, and there are no automatic backups.
- **Pro:** $25 a month (about ₹2,100) for usable storage.
- **Fits the brief?** Postgres yes; storage is S3-compatible. The least code to write, but 1 GB of free storage holds only a handful of real libraries, so it would mean paying almost at once.

### C. The brief's original stack: Express + PostgreSQL + Redis + AWS S3

- **S3:** no standing free allowance for accounts opened since 15 Jul 2025: $200 of credits that expire after 6 months, then about $0.023 per GB-month plus $0.09 per GB downloaded after 100 GB a month.
- **Express and Redis:** need an always-on server. Free server tiers sleep, cap hours or change often, so expect about $5–10 a month for a small VM or container.
- **Fits the brief?** Exactly, but it is the only option with an unavoidable monthly bill from day one.

## Estimated monthly cost

Assumptions: each active user keeps 2 GB in cloud folders, history adds 25%, downloads 1 GB a month, and makes 3,000 API requests a month.

| Users | Stored | A: R2 + Neon + Workers | B: Supabase | C: S3 + server |
|---|---|---|---|---|
| 1 (just you) | 2.5 GB | **$0** | $0 (if it isn't paused) | ~$5–10 (server) |
| 10 | 25 GB | **~$0.25** (₹20) | $25 (Pro) | ~$6–11 |
| 100 | 250 GB | **~$3.60** (₹300) | ~$25–30 | ~$11–16 |
| 1,000 | 2.5 TB | ~$40 + $5 Workers (₹3,800) | ~$100+ (storage and egress beyond Pro's allowance) | ~$145–150 (incl. ~$80 egress) |

At 1,000 users the Workers request cap (100,000 a day) is reached, so the $5 plan is included there. These are estimates, not quotes.

## Guardrails before any spend

- A spending cap or billing alert set on every provider before the first upload (R2 and Workers don't cap spend themselves; alerts are the defence).
- Per-user storage quota enforced by the API (for example 5 GB), so one account can't run up the bill.
- Uploads by presigned URL, short-lived and limited to one key and size.
- Server never opens file contents; viewers and converters stay on the device.
- Deleting a cloud file removes every version after the stated retention period, and account deletion removes everything within 30 days.
- Clear labels: "On this device", "In the cloud", "Syncing…", "Not synced". Never imply a backup that doesn't exist.

## Decisions needed from you

1. **Do you want cloud features at all?** If not, Phase 7 is closed as "not wanted" and nothing changes.
2. **Which option?** A is the recommended ₹0 start; C matches the brief's original stack but always costs money.
3. **Can the API move from Express to Workers (Hono)?** Option A needs this architecture change.
4. **End-to-end encryption?** With it, the server can't read files, but share links must carry the key in the link and server-side search becomes impossible. Without it, files are encrypted at rest by the provider only.
5. **Who creates the accounts?** You do: Cloudflare, Neon or Supabase, and an email sender. Crate never needs your passwords; it needs API tokens stored as deployment secrets, never in the client.

## If approved: build order

1. Account and sign-in on the API; the app shows "Sign in" in Settings only.
2. Metadata API and database schema (folders, files, versions, shares) with a per-user quota.
3. Cloud folders: upload and download with progress, a change feed for sync, conflict copies (the same rule as Phase 4: never overwrite, save a copy).
4. Share links (read-only, expiry, revoke).
5. Version history and deletion rules.
6. Tests against a local stand-in (Postgres and an S3-compatible store in Docker) so CI never touches a paid service.

## Sources (checked 11 Dec 2026)

- Cloudflare R2: <https://developers.cloudflare.com/r2/pricing>, summarised at <https://nubbo.app/articles/cloudflare-r2-free-tier/>
- Cloudflare Workers: <https://developers.cloudflare.com/workers/platform/pricing/>, <https://gregale.dev/articles/cloudflare-workers-free-tier-limits>
- Neon: <https://neon.com/docs/introduction/plans>
- Supabase: <https://makerkit.dev/blog/saas/supabase-pricing>, <https://greenlightmyapp.com/blog/supabase-pricing>
- AWS S3: <https://www.macrostack.net/pricing/aws-s3>, <https://nubbo.app/articles/aws-s3-pricing-2026/>
