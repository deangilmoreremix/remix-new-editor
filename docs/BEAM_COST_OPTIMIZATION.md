# Beam cost optimization: what is done, what needs you

Companion files: `BEAM_COST_BASELINE.md` (measured facts), `BEAM_OPTIMIZATION_PROGRESS.md` (state of each package), `BEAM_DEPLOYMENT_GUIDE.md`, `BEAM_ROLLBACK_GUIDE.md`, `BEAM_PRODUCTION_VERIFICATION.md`. The older `BEAM_ACCOUNT_COST_OPTIMIZATION.md` is kept for its history.

No savings are claimed here: nothing has been redeployed or measured in production, and Beam's billing data is not readable by the tools used.

## Ranked opportunities (from `npm run beam:audit`, 2026-12-17)

| # | Opportunity | Saves | Needs before it is changed |
|---|---|---|---|
| 1 | Stop the always-on `openchatcut` v5 (min containers 1, 2 vCPU, 8 GiB) | The only service billed every hour (estimate about $0.066/h, about $47.5 per 720 h at the owner-quoted rates) | Deploy `chatcut` (scale to zero, per-person, signed in), check it, then your approval |
| 2 | Move performance-tier services to shared CPU (gate, downloader, warmup, smartsales, director-backend, opengrab, videoagent) | Estimated 3.2x to 3.6x lower price per running hour for the same size | A benchmark per service (job time, memory, errors, cost per completed job), then a redeploy and your approval. Not safe to do blind: a slower job can cost more than it saves |
| 3 | Cut long keep-warm: `agentsdr` 1800 s live, smartsales 900 s | Each request currently bills the idle time | `agentsdr`: only after Package F shows what keeps its scheduled sends running (its docs say the scheduler runs inside the pod). Others: measure cold-start cost vs idle time first |
| 4 | Stop old gate versions v1, v2, v3 (still active, min containers 0) | Little compute while idle, but removes public endpoints and confusion | Prove no caller uses them (the live gate is v5; `public/_redirects` points at one address) and your approval |
| 5 | Duplicate app: `decroche` and `smartvideo-smartsales-ai` | A second disk and deployment | Decide which one stays |

## What cannot be improved from the code side

The sites already avoid waking Beam without a customer action (Netlify edge functions answer tokenless health checks and unauthenticated calls themselves; client retries are bounded; polls stop when a job ends). The one gap found, a hidden-tab health loop in SmartWarmupAI, is fixed.

## Decisions needed from you

1. Approve stopping `openchatcut` v5 once `chatcut` works.
2. Which services to benchmark on shared CPU first (suggested order: downloader, warmup, director-backend).
3. Whether GitHub Actions may be added, given `CLAUDE.md` says Netlify only.
4. Read the credit balance and the 7- and 30-day charges from the Beam dashboard and put them in `BEAM_COST_BASELINE.md`.
