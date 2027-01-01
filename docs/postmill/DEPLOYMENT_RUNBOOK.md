# Deployment runbook: one shared Postmill service for both SmartVideo apps

> Written 2026-12-16. Identical in `remix-new-editor` and `OpenHiggsBolt`. Pinned upstream `postmill-ai/postmill-app` `21505377e1fdb4560b26856d86c9ab19465953c4` (v1.6.0).
> **Nothing in this runbook has been run against a real host.** The bundle (`services/postmill/deploy/`) was tested in a sandbox with no container daemon, so **the image has never been built**. What was tested is listed under "What the bundle proves" so nobody mistakes it for a deployment.

## Where things stand
| Piece | State |
|---|---|
| Postmill schema in the existing Supabase project | **Applied** (100 tables, grants fixed). Roles have **no passwords** yet. `evidence/production-apply.txt` |
| Shared service (frontend + backend + broker) | **Not running anywhere.** Image defined, never built |
| Redis, Inngest, hosting, DNS for `social.smartvid.app` / `api.social.smartvid.app` | **Nothing exists.** Each needs a decision (below) |
| Host side (both apps): `postmill-session`, `postmill-bridge-token`, `/social` page | Code merged on the working branch; **not deployed**; env keys not set |

## What the bundle proves (and what it does not)
Files: `services/postmill/deploy/{Dockerfile, host/docker-compose.yml, host/Caddyfile, entrypoint.sh, render-nginx.mjs, gen-keys.mjs, preflight.mjs, make-templates.mjs, env.example, env.hosts.example, test/deploy.test.mjs}`.

| Claim | Evidence | Limit |
|---|---|---|
| All ten carried patch files (0001 to 0009; there are two `0002`) apply to a fresh copy of the snapshot, then the SmartSocial brand layer runs | ran `apply-patches.sh` on a copy, exit 0 | the `Dockerfile` stage that does this was not run |
| nginx config derived from upstream's is valid and routes correctly | `nginx -t` ok; real nginx in front of stub servers: `/sso/*` -> broker, `/api/*` -> backend (prefix stripped), everything else -> frontend, API host `/*` -> backend with the WebSocket `Upgrade` header forwarded, unknown host -> frontend | stub backends, not Postmill |
| Entrypoint refuses unsafe config and stops cleanly | stub run: missing secret exits 64; `SSO_INSECURE_COOKIE` / `SSRF_ALLOWED_PRIVATE_CIDRS` / `INNGEST_DEV` exit 65; SIGTERM stops both children; one child dying exits non-zero and stops the other | stub processes |
| Generated keys work with the real broker | `test/deploy.test.mjs`: each host's generated key signs a handoff the broker accepts; one app's key cannot sign as the other | not a Clerk session |
| The always-on compose file and Caddyfile are well-formed | `docker compose config` with generated keys (no daemon needed), `caddy validate`, tests on ports, replicas and Redis password | not started: no `compose up`, no certificate |
| Preflight catches the mistakes that break sign-in | 12 tests; key mismatch, wrong DB role/schema/project, registration open, local-testing flags set | checks configuration, not services |
| Preflight checks the native Bluesky approval keys (PUB-02) | `SMARTVIDEO_APPROVAL_PUBLIC_KEYS` unset = WARN (publishing stays off, 503 `not_configured`); malformed JSON, a non-Ed25519 key or an unknown host id = FAIL; `deploy.test.mjs` covers it | before first use, set it from each host app's `POSTMILL_APPROVAL_PUBLIC_KEY` and make sure `REDIS_URL` is set. Nothing was run against a live Bluesky account |
| Upstream's entrypoint never migrates | read `vendor/postmill/docker/entrypoint.sh` | the schema is applied once, separately (done) |
| **Not tested:** `docker build`, the image's size/boot time, memory, the Next.js build inside the image, Inngest callbacks, the Redis container, the Supabase pooler connection, DNS/TLS, any host app deploy | | |

## Decisions only the owner can make
1. **Hosting runtime. Latest instruction (2026-12-16): Beam Cloud.** An earlier answer picked a plain always-on host; the owner then said "we are using beam cloud", so Beam is the target and the always-on files (`services/postmill/deploy/host/`, section "Always-on host") stay as the fallback if Beam cannot meet the needs listed in section "Beam". Postmill needs a Node 24 container with chromium and ffmpeg, WebSockets, one long-lived instance (the broker's replay guard is in memory) and a persistent `/uploads` volume (or S3). **Whether Beam can scale this to zero is unmeasured**; do not assume it. Upstream also ships a `railway.toml`, and any container host that supports WebSockets and a volume qualifies. Prices were not looked up; get quotes and measure (section "Measure").
2. **Redis.** None was found. Needs a TCP `redis://`/`rediss://` URL (upstream uses it for cache, pub/sub and one-time OAuth state). **Default in the compose file: a Redis container on the same VPS** (no extra cost, password-protected, not published). A managed free tier is the alternative, but the free allowances found (about 30 MB / 100 ops per second at Redis Cloud, about 500K commands a month at Upstash) look too small for an always-on Postmill; that is unmeasured.
3. **Inngest.** Hosted Inngest needs an account with an event key and signing key. Upstream's three every-minute jobs (`comments-collection`, `comms-matrix-sync`, `media-jobs-poll`) would be about 130,000 runs a month against a reported free limit of 50,000 (sources disagree on the limit), and they would keep a sleeping host awake. **Patch 0005 removes them** (see "Beam"), so the remaining volume is a handful of daily runs plus a run per minute while a media job is pending; that should fit a free allowance, but it is not measured. Self-hosting Inngest is no longer needed to save money.
4. **Setup wizard, first-login prompt, popup: decided (owner, 2026-12-17: "there should not be a different login").** Carried patch `0006-smartvideo-seamless-login` (flag `SMARTVIDEO_SSO=1`): no login page, no popup, no "Company" prompt, and the organization is created with the wizard already completed. The customer's own AI key stays required for AI features (they show their "not configured" gates). Browser-verified on the local rig only (`evidence/seamless-login/`); not verified with live Clerk.
5. **Batch store default** for remix, and OpenHiggsBolt reload-resume (see the tracker).
6. **Hostnames.** Default plan: `social.smartvid.app` (frontend, `/sso/*`, `/api/*`) and `api.social.smartvid.app` (backend on its own origin, required for the AI Designer socket). Both point to the **same container, port 5000**; nginx separates them by `Host`.

## Steps
All commands run from the repository root. Nothing here is automatic; do each step and check its result.

### 1. Give the two database roles passwords (you, in the Supabase SQL editor)
```sql
ALTER ROLE postmill_runtime  PASSWORD '<long random, letters and digits only>';
ALTER ROLE postmill_migrator PASSWORD '<another one>';   -- only needed if a migration is ever run again
```
Use passwords without `@ : / ? #` so they need no URL encoding. Never paste them into chat or commit them.

### 2. Connection string
Open the project's **Connect** panel in the Supabase dashboard. Two forms exist:
- **Session pooler** (port 5432, host `aws-0-<region>.pooler.supabase.com`): user must be `postmill_runtime.bzxohkrxcwodllketcpz`. Works from IPv4-only hosts. The guard accepts it (added in this bundle, tested).
- **Direct** (`db.bzxohkrxcwodllketcpz.supabase.co:5432`): user `postmill_runtime`. Per Supabase's documentation it may be IPv6-only unless an add-on is bought; check the panel and do **not** buy an add-on without deciding.
- Do **not** use the transaction pooler (port 6543): Prisma needs extra flags there and it was never tried.
Append `?schema=postmill`. Neither form was connected to from this environment.

### 3. Generate keys and fill in the rest
```bash
node services/postmill/deploy/gen-keys.mjs            # writes .postmill-secrets/ (git-ignored, mode 0600); prints only fingerprints
```
For the always-on host add `--redis-local` (`node services/postmill/deploy/gen-keys.mjs --redis-local`): it also sets `REDIS_URL` for the Redis container and writes `compose.env` with the matching password. Edit `.postmill-secrets/service.env`: replace `DATABASE_URL`, `INNGEST_EVENT_KEY`, `INNGEST_SIGNING_KEY` (and `REDIS_URL` if you did not use `--redis-local`); add `ACME_EMAIL=<your address>` to `compose.env`. `VIDEO_RENDER_CONCURRENCY=1` is set for you. Then:
```bash
node services/postmill/deploy/preflight.mjs all \
  --service .postmill-secrets/service.env --remix .postmill-secrets/host-remix.env --ohb .postmill-secrets/host-ohb.env
```
It must end with "no FAIL". The cross-checks confirm each host's signing key matches the public key registered with the broker (a mismatch would show up in production as `bad-signature`). Run `gen-keys.mjs` once: running it again replaces every key and invalidates what you already set (`--force` is required).

### 4. Build the image (on a machine with a container daemon)
```bash
set -a; . <(grep -v '^#' .postmill-secrets/build-args.txt); set +a
docker build -f services/postmill/deploy/Dockerfile -t smartvideo-postmill \
  --build-arg SMARTVIDEO_API_HOST="$SMARTVIDEO_API_HOST" \
  --build-arg SMARTVIDEO_FRAME_ANCESTORS="$SMARTVIDEO_FRAME_ANCESTORS" \
  --build-arg NEXT_PUBLIC_SMARTVIDEO_BRIDGE_HOSTS="$NEXT_PUBLIC_SMARTVIDEO_BRIDGE_HOSTS" .
```
Build with at least 4 GB of free memory (the Next.js build uses a 4 GB heap; add swap on a small VPS) or build on your own machine and copy it over: `docker save smartvideo-postmill | ssh <host> docker load`, which needs no registry. One image per environment: the frame-ancestor list and bridge hosts are baked in. The Next.js build may stop once with a security-advisory message after compiling; the Dockerfile retries once. Expect a long build and a large image (not measured).

### 5. Run it
On the always-on host (see "Always-on host" below for what to provision first) the whole step is:
```bash
cd services/postmill/deploy/host
docker compose --env-file ../../../../.postmill-secrets/compose.env up -d
docker compose --env-file ../../../../.postmill-secrets/compose.env ps   # postmill must reach "healthy"
```
The generic requirements, for any other host:
- One instance only. Port 5000 (HTTP), health check `GET /api/health/live`.
- Environment: everything in `service.env`. Mount a volume at `/uploads` (or set the `S3_*` variables).
- Route **both** hostnames to port 5000, forward WebSockets, and keep the original `Host` header (nginx routes by it). Terminate TLS at the platform.
- Do not set `SSRF_ALLOWED_PRIVATE_CIDRS`, `SSO_INSECURE_COOKIE`, `INNGEST_DEV` or `NODE_EXTRA_CA_CERTS`; the entrypoint refuses the first three.

## Beam (the target runtime; nothing deployed)
**What exists:** `services/postmill/deploy/beam/beam_app.py`, a Pod definition. The real Beam SDK (beam-client 0.2.245) accepts it and builds the Pod object (checked with a dummy token; no deploy, no network call that changes anything). It sets the entrypoint and ports explicitly because Beam's docs say a Dockerfile-built image has its entrypoint overridden and ports unexposed, originally ran Redis inside the container; that was removed (an in-container Redis is erased at every sleep), so Redis must be an external durable `rediss://` endpoint (see DEPLOYMENT_CONFIGURATION.md), mounts a Volume at `/uploads`, and keeps one container on the shared CPU tier (2 vCPU, 4 GiB, the same tier the discovery worker uses).

**A finding that blocks a raw Beam URL.** Upstream sets the login cookie with `Domain=.<registrable domain of FRONTEND_URL>` (`libraries/helpers/src/subdomain/subdomain.management.ts`). For `https://<app>-<id>-latest-5000.app.beam.cloud` that function returns `.beam.cloud` (checked with `tldts`; upstream pins `^6.1.47`, I ran 7), so the browser would send Postmill's login cookie to every other `*.beam.cloud` site. Postmill therefore must run on an origin we control. `beam_app.py` refuses to build if `FRONTEND_URL` or `NEXT_PUBLIC_BACKEND_URL` is a `*.beam.cloud` address. (Same upstream behaviour on `social.smartvid.app` means the cookie is also sent to `smartvid.app` and `go.smartvid.app`; the earlier design already had that property.)

**Beam's docs do not say (read 2026-12-16, [Pod web service](https://docs.beam.cloud/v2/pod/web-service), [networking](https://docs.beam.cloud/v2/pod/networking), [Python SDK](https://docs.beam.cloud/v2/reference/py-sdk), [volumes](https://docs.beam.cloud/v2/data/volume)); each is a go/no-go for the trial:**
1. **Custom domains for Pods.** Not stated. Each port only gets `<app>-<id>-latest-<port>.app.beam.cloud`. Without our own hostname in front, the cookie problem above stops the plan. Ask Beam, or put a proxy we control in front (which defeats part of the point).
2. **WebSockets on Pod URLs** (Postmill uses socket.io for the AI Designer and collaboration). Not stated for Pods; Beam's realtime endpoints are WebSockets, a different feature.
3. **Whether an open socket or an Inngest call counts as an "active connection"** that resets `keep_warm_seconds`. Not stated.
4. **Volume persistence across scale-to-zero and write access for a non-root user.** Not stated (durable disks are described as persisting across restarts). `/tmp` is deleted when the container spins down.
5. **Request timeout, `/dev/shm` size, memory and disk limits.** Not stated. Chromium renders want shared memory.
6. **Build:** `Image.from_dockerfile` uploads a build context; ours is the whole repository. Prefer building elsewhere and pointing `SMARTVIDEO_POSTMILL_IMAGE` at a registry image (needs a registry, which does not exist yet).

**The requirement: it sleeps unless someone is using it.** Owner, 2026-12-17: no Pod that never sleeps, lowest cost, usage times unknown, start only when users use it. Left alone, upstream would defeat that: hosted Inngest calls the service for every scheduled tick and three jobs tick every minute, so the Pod would never idle and would bill like an always-on host. Self-hosting Inngest does not help (the engine still calls the service). Carried patch **`0005-smartvideo-scale-to-zero-schedules`**, switched on by `SMARTVIDEO_SCALE_TO_ZERO=1` (set in `beam_app.py`, `gen-keys.mjs` and the templates; preflight warns when it is off), changes the schedule like this:

| Upstream job | Schedule | With the patch |
|---|---|---|
| `comments-collection` | every minute | **event-driven (patch 0025):** opening the comments inbox (first page) sends `comments/sweep` for that organization, at most once per ten minutes per organization and process; one run syncs that organization only |
| `comms-matrix-sync` | every minute | **event-driven (patch 0025):** the Sync now button in Settings, Chat sends `comms/matrix.sweep` (30 second cooldown, permission `settings:update`); one run polls that organization's enabled Matrix config only |
| `analytics-collection` | daily 02:00 UTC | upstream's own cron, restored (patch 0025); fans out per organization, reads connected channels only (none without a provider) |
| `digest-email-daily`, `digest-email-weekly` | daily 09:00 / Monday 09:00 New York | upstream's own cron, restored; only organizations whose members turned a digest on, through the configured mail provider (none without one) |
| `agent-digest` | Monday 07:00 New York | upstream's own cron, restored; still returns `skipped` unless `AGENT_DIGEST_ENABLED=true`, and then runs only for organizations that opted in with their own key |
| `payments-expire-canceled`, `payments-renewal-reminders` | daily 03:15 / 03:45 UTC | upstream's own cron, restored; no-ops without Postmill subscriptions (counted 0 rows, no Stripe call, no mail) |
| `media-jobs-poll` | every minute | **event-driven:** creating a media job sends `media/sweep`; one run (singleton, bounded to 240 sweeps) sweeps once a minute while any job is pending and ends when none is |
| `org-portability-expiry` | hourly | daily 03:45 UTC |
| `campaign-tag-purge`, `retention-purge` | daily 03:00, 03:30 UTC | unchanged |

Everything that is left is either daily (one clustered wake-up window of roughly an hour at the default ten-minute idle timeout) or caused by a user's own action. The publish gate (patch 0001) is unchanged. Twelve new specs cover this (registration with the variable on and off, no cron more frequent than daily, the sweep stopping when nothing is pending, the 240-sweep bound, and job creation requesting one sweep per minute and never failing because the request failed). They pass together with the existing specs around them (`src/inngest` and `ai-settings` in `libraries/nestjs-libraries`: 367 tests; `src/inngest` in `apps/backend`: 81), and `tsc --noEmit` on the patched backend shows the same 71 errors as the unpatched one (none in the touched files). `nest build` and a real Inngest connection were not run.

**What the patch costs you:** the two every-minute polls (social comments, Matrix) run when a member asks (open the inbox, press Sync now) instead of every minute, so a new comment or Matrix message appears after the next open or sync, not within a minute. Everything else upstream schedules runs on upstream's own daily or weekly cron. Unset the variable to get upstream's every-minute polls back (and a host that never sleeps). A media job created in the last instant before a sweep run ends can be skipped by the singleton (its event is dropped while the run is still active); the next job creation starts a new sweep, and a render or poll that was already queued is not affected.

**Cost model (arithmetic on reported rates; not measured).** With 2 vCPU and 4 GiB on the shared tier at $0.044 an hour, a month costs about: fixed wake-ups (about one hour a day, roughly 30 hours) $1.3, plus $0.044 for every hour someone has Postmill open or a job is running, plus the ten-minute idle timeout after each visit. Ten hours of use a month is about $1.8 in total; a hundred hours about $5.7; a Pod that never slept is about $32. **This assumes Beam really stops the Pod after the idle timeout, that an open Postmill tab keeps it alive (WebSocket behaviour is not documented), and that Beam bills only running time. The trial below is what measures that.**

**Cost arithmetic (Beam's [pricing page](https://www.beam.cloud/pricing) rates as reported by search on 2026-12-16; not checked against an invoice):** shared tier $0.011 per vCPU-hour and $0.0055 per GiB-hour, so 2 vCPU + 4 GiB is $0.044 an hour, about $32 for a 730-hour month if it never sleeps. The performance tier ($0.05 and $0.01) would be $0.14 an hour, about $102. Storage is listed as not yet billed. A $5 trial buys about 113 hours of always-on shared-tier time, nearly five days. Anything shorter than a month of idle is cheaper only if the Pod really sleeps.

**Proposed trial (needs your explicit approval; nothing has started):**
1. Budget cap $5, shared tier, one Pod, `keep_warm_seconds` 300 (default; bounds 60 to 900, see DEPLOYMENT_CONFIGURATION.md), `SMARTVIDEO_SCALE_TO_ZERO=1`, on a hostname we control (so go/no-go 1 is answered first).
2. Build the image and push it to a registry you choose, or let Beam build from the Dockerfile.
3. Create Beam secrets for the names in `SECRET_NAMES`, deploy with `beam deploy services/postmill/deploy/beam/beam_app.py:pod --name smartvideo-postmill`.
4. Run the smoke tests (section 8), then leave it idle and check three things, in this order: (a) `beam container list` shows no running container about ten minutes after the last request; (b) it is still absent an hour later, with Inngest connected (this is what proves the patch works against the real Inngest; the specs only prove the code); (c) the first request afterwards wakes it, and the time to a healthy response is the cold start. Also open Postmill, wait longer than the idle timeout with the tab open and see whether the Pod stays up and the socket survives. Record Beam's billed usage at the start and end. Stop the deployment when the cap is near or the answer is clear.
5. Report the measured idle behaviour, cold start, memory, and cost, then decide Beam versus the always-on fallback.

## Always-on host (fallback; files exist)
What `services/postmill/deploy/host/` gives you: Caddy (automatic HTTPS for both host names, forwards to the container, keeps the `Host` header, passes WebSockets), the Postmill image, and a password-protected Redis. Only Caddy publishes ports (80, 443). One Postmill replica. Uploads live in the `uploads` volume.

Checked here: `docker compose config` resolves with generated keys (the SSO JSON and PEMs survive, the Redis password matches `REDIS_URL`, only Caddy publishes ports), and `caddy validate` accepts the Caddyfile. **Not run:** `docker compose up`, a real TLS certificate, or anything with a container daemon.

What to set up, in order (all yours: nothing here was provisioned or bought):
1. A Linux VPS with Docker and Compose. Sizing from upstream's operations guide: **2 vCPU, 4 GB RAM, 20 GB disk for 1 to 5 users; 4 vCPU, 8 GB, 50 GB for 5 to 50.** Our Bulk Video Factory renders in the customer's browser, so the server mostly idles; the heavy server job is a Designer video export (headless Chromium plus ffmpeg), capped here at one at a time. Put the host near the Supabase project (us-east-1) because every request hits that database.
2. DNS: `A` (and `AAAA`) records for `social.smartvid.app` and `api.social.smartvid.app` to the VPS. Caddy cannot get certificates until both resolve and ports 80 and 443 are open.
3. A firewall that allows only 22 (restricted to your address if you can), 80 and 443. Redis and Postmill are not published, but do not rely on that alone.
4. Back up the `uploads` volume (local storage is the default; the alternative is the `S3_*` variables). Redis data is a cache and queue state; losing it is recoverable, losing uploads is not.
5. Updating: build or load the new image, then `docker compose up -d postmill` (about a minute of downtime; one replica by design).

Indicative prices, **not verified** (found 2026-12-16 in secondary search results that disagreed with each other; read the provider pages before deciding):

| Option | Size | Reported price | Check at |
|---|---|---|---|
| Hetzner Cloud CX23 | 2 vCPU / 4 GB / 40 GB | about EUR 5.5 to 6 a month after a 2026 increase; confirm the plan exists in a US East location | hetzner.com/cloud |
| DigitalOcean Droplet, Basic | 2 vCPU / 4 GB | about USD 24 a month | digitalocean.com/pricing/droplets |
| Fly.io Machine | shared 2 vCPU / 4 GB, always on | about USD 25 a month plus a volume | fly.io/docs/about/pricing |
| Railway | usage-billed | roughly USD 20 per vCPU and USD 10 per GB a month, plus a plan fee | railway.com/pricing |

On top of the host: hosted Inngest (see decision 3), the domain's DNS, and MuAPI / OpenAI usage, which are pay-per-use and unchanged by this choice. Supabase is the existing project. A realistic fixed cost is the VPS plus possibly Inngest; the Inngest line is the largest unknown.

### 6. Inngest
In the Inngest dashboard register the app URL (the backend's public origin; `INNGEST_SERVE_ORIGIN` is set to it, default path `/api/inngest`). **Verify the callback is reachable: this is the first smoke test.** With the backend on its own origin the exact path was never tested end to end.

### 7. Host apps (each repo), then deploy
Set the variables in `.postmill-secrets/host-remix.env` on smartvid.app and `host-ohb.env` on go.smartvid.app (names in `env.hosts.example`). The `VITE_*` / `NEXT_PUBLIC_*` values are build-time, so trigger a new build after setting them. Deploying to production needs your explicit authorization: remix builds production from `develop` (a PR against `develop`, with lint, build and `npm run check:docs` passing); OpenHiggsBolt deploys from `main`.

### 8. Smoke tests, in this order, stop at the first failure
1. `GET https://api.social.smartvid.app/health/live` and `https://social.smartvid.app/api/health/live` both 200.
2. `GET .../auth/can-register` returns `{"register":false}` (registration closed).
3. Inngest dashboard shows the app and its functions as reachable; 29 of upstream's 74 are registered (patch 0001 removes the 45 publishing jobs: `post-publish-*`, `autopost-process`, `missing-post-finder`; `evidence/backend-e2e/README.md`).
4a. **Cold start (sleeping service).** With the Pod stopped, open `/social` as the entitled QA account. `postmill-session` checks `GET <POSTMILL_URL>/api/health/live` (6 s timeout) only after the entitlement and verified-email checks pass, so only a paying customer can wake the service. While it is down the function answers `202 {"status":"starting","retry_after":3}` and the page shows "Starting Social…", asking again every 3 s and giving up after 120 s ("Social is not responding"). Record the time from first open to the dashboard: that is the cold start, and it has never been measured. `POSTMILL_WAKE_PROBE=off` turns the check off (the page then opens the iframe straight away and the browser shows whatever the host returns).
4. Open `/social` in smartvid.app signed in as an entitled QA account: the iframe renders (not blocked) and the Postmill dashboard shows with **no clicks**: no sign-in page, no popup, no "Company" prompt, no setup wizard (patch 0006, `SMARTVIDEO_SSO=1` must be set on the container). Then open `https://social.smartvid.app/` directly in a fresh browser: the page "Open Social from SmartVideo" (HTTP 401, no form) appears. The AI Designer must still say it is not configured until the customer adds their own key.
5. Same from go.smartvid.app. The two users must be separate Postmill users (identity `smartvid:<id>` vs `go:<id>`).
6. A non-entitled account gets `403 not_entitled` (unchanged: no view-only mode exists); replaying a handoff URL is refused (`replayed`).
7. Bulk Create: import a 3-row CSV, start, three playable MP4s appear (Free mode: the usage report must show 0 paid generation requests).
8. Calendar: planning a post with a date publishes nothing (no scheduled publish; the publishing jobs are not registered).

### 9. Measure (the cost report needs numbers, not guesses)
While the stack is idle for an hour and during one 10-row batch record: `docker stats --no-stream` (CPU, memory), the platform's billed compute for the period, cold start time (stop then request: seconds until `/api/health/live` is 200), and Redis, Inngest and Supabase usage. Put the numbers in `COST_AND_INFRASTRUCTURE_REPORT.md`.

### 10. Roll back
Stop the container and remove the two DNS records: the host apps' `/social` pages then show their not-configured state (the bridge only starts when its env keys are set; unset them to hide it). The schema can stay (it is isolated; nothing else reads it). Data removal is a separate, deliberate step (`DATABASE_MIGRATIONS.md`, rollback section).

## Known limits carried into the deployment
- The broker's replay guard is per process: run **one** instance, or add a shared store first.
- Postmill's own session cookie lives about a year and is not re-checked against Clerk; removing a customer's entitlement does not end an existing Postmill session.
- With `SMARTVIDEO_SSO=1`, a customer who is signed out of Postmill (logout, expired cookie) and opens Postmill directly sees the "Open Social from SmartVideo" page once the broker's 10-minute cookie has gone; there is no Postmill login to fall back on.
- `NEXT_PUBLIC_BACKEND_URL` is rewritten at boot by upstream's entrypoint, but the frame-ancestor list and bridge hosts are not: changing them needs a rebuild.
- An iframe on a different registrable domain (for example a `*.netlify.app` preview) is cross-site and its cookies will be third-party cookies; use same-site hosts or open Postmill in a new tab.
- AGPL-3.0: the running service must offer its corresponding source (including patches 0001 to 0009 and the brand layer in `services/postmill/brand`) to its users.
