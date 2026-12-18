# Cost and infrastructure report

> Written 2026-12-16 from the working trees. `remix-new-editor` HEAD `2fa5d8d8513e942d1ce16b63e30b8a0d06e1c0ab` (base `develop`), `OpenHiggsBolt` HEAD `b73133338bcc996636db47b12de9f19f0b207fae` (base `main`); later commits supersede these SHAs, use `git log`. Pinned upstream: `postmill-ai/postmill-app` `21505377e1fdb4560b26856d86c9ab19465953c4` (v1.6.0). This file is identical in both repositories; host-specific facts are in clearly labelled rows or sections. Statuses follow the ladder in `scripts/postmill-tracker-verify.mjs`; where nothing was run, the document says so.

## Status: costs are unmeasured
No infrastructure was created or bought, no usage was metered, and no price list was consulted for this report. **No dollar figure appears here because none was measured or verified.** Do not read any component below as "free"; it is "not costed".

## Components a deployment would involve
| Component | Why | What is known | What is unknown |
|---|---|---|---|
| Compute for Postmill (NestJS + Next + nginx in one image) | runs the app | Node 24 image; three processes; native `canvas` libraries | CPU/RAM needed, idle behaviour, cold start, whether scale-to-zero (e.g. Beam) tolerates WebSockets (`socket.io`) and background jobs |
| Render worker (Chromium + ffmpeg) for Postmill server renders | Designer video/PNG export | recipe exists upstream (`docker/Containerfile.render`) | whether it is needed at all, since bulk video uses SmartVideo's browser renderer |
| PostgreSQL + pgvector | all Postmill data | planned: existing Supabase project, `postmill` schema (no new database); pgvector 0.8.0 is installed in schema `extensions` there | storage growth, connection load on the shared database, plan limits; runtime role cannot reach pgvector from the `postmill` schema in the rehearsal (upstream falls back to text search) |
| Redis (external `REDIS_URL`) | throttling, caching, queues | required by upstream | provider, size, price |
| Inngest (hosted or self-hosted) | all Postmill background jobs | 29 functions register after the publish gate | volume of runs, hosted pricing vs self-hosting effort; undecided |
| Object storage / uploads volume | media library | upstream default is a local `/uploads` volume | where to put it, size, egress |
| Identity broker | SSO | tiny Node process, no dependencies | where it runs (must be public HTTPS) |
| Netlify functions (handoff, Openverse proxy) | host apps | exist | invocation volume |
| Openverse | stock media | anonymous limits observed in response headers: 100 requests/minute burst, 1000/day sustained (2026-12-16) | token approval and quotas for production |
| MuAPI generation | Hybrid / Full AI modes | credits are spent per call | per-model price: not read; `planGeneration` leaves cost `null` when unknown |
| Per-organization AI keys inside Postmill | agents, AI Designer | configured in the app | who pays, how usage is capped |

## Beam (latest instruction, 2026-12-16; nothing deployed)
The owner said "we are using beam cloud". `services/postmill/deploy/beam/beam_app.py` defines the Pod (SDK-accepted, not deployed). On Beam's reported shared-tier rates 2 vCPU + 4 GiB is about $0.044 an hour, roughly $32 a month if it never sleeps (performance tier about $102). A $5 trial is about 113 hours always-on. **Requirement (2026-12-17): it must sleep and start only when users use it.** Upstream's minutely Inngest jobs would keep it awake, so carried patch 0005 (`SMARTVIDEO_SCALE_TO_ZERO=1`) removes the jobs that serve unused features and makes media polling event-driven; what remains is a daily wake-up window plus user-caused work. On that model a month costs about $1.3 fixed plus $0.044 per hour of use, versus about $32 never sleeping (arithmetic, not measured). **Whether Beam actually stops the Pod, and whether an open tab keeps it alive, is unmeasured.** Beam's docs do not state custom-domain, WebSocket, volume-persistence or request-timeout behaviour for Pods, and a raw `*.beam.cloud` origin would scope Postmill's login cookie to `.beam.cloud`, so a hostname we control is required. See the runbook section "Beam" for the trial plan. No Beam usage or invoice has been seen.

## Always-on host (fallback; nothing provisioned)
An earlier answer chose a plain always-on host; it stays as the fallback. Beam's scale-to-zero was never tested, so it stays an open question rather than a finding. The deploy bundle now includes `services/postmill/deploy/host/` (Caddy, Postmill, co-located Redis) and a runbook section with sizing and provider prices.

**Known (from upstream docs and this repo):** minimum 2 vCPU / 4 GB RAM / 20 GB disk for 1 to 5 users, 4 vCPU / 8 GB / 50 GB for 5 to 50; Redis under 100 MB; server video render is capped at one at a time here (`VIDEO_RENDER_CONCURRENCY=1`).

**Reported, unverified (secondary sources, 2026-12-16, they conflict; see the runbook table):** a 2 vCPU / 4 GB VPS runs from about EUR 5.5 a month (Hetzner) to about USD 25 a month (DigitalOcean, Fly.io). Redis co-located on the VPS adds no line item. Hosted Inngest's free tier is reported at 50,000 executions a month against roughly 130,000 a month from three every-minute cron jobs, so a paid plan or self-hosting is likely.

**Not measured:** actual CPU and memory at idle and during a render, image size, boot time, Inngest run counts, Redis memory, Supabase connection load from the runtime role, and any invoice. **No total monthly cost is claimed.**

## Measurements that would be needed (none exist)
Idle and peak memory/CPU of the three processes; cold-start time; graceful shutdown with open sockets; Inngest run counts for a typical customer per day; database size after the baseline; render time and memory per video (the only data point: ten 5-second 1080p MP4s took 76 s wall on a development machine in headless Chromium, which is **not** a cost figure); egress.

## Cost controls that exist in code
- Free mode makes zero paid calls (ledger throws); paid modes need explicit approval with a job and spend ceiling and refuse to start when the price is unknown.
- Postmill's own publish workflows are disabled.
