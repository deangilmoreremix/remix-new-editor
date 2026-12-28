# SmartVideo GO AI — Scrapling + Beam Deployment

**Canonical deploy source:** remix-new-editor, branch `product-benefits-1797149457` (its `services/scrapling-worker/` is byte-identical to OpenHiggsBolt's; see "Parity" below)
**Status:** Prepared and validated locally. Not deployed: the live worker is still the old build. Needs the owner's go-ahead and Beam access.

## Deployment Target

**Service name:** `smartvideo-personalization-discovery`

## Exact deploy plan (what the code says today)

| Item | Value | Where it comes from |
|------|-------|---------------------|
| Service name | `smartvideo-personalization-discovery` | `beam_app.py` (`Pod(name=...)`) |
| Pod | 2 shared CPUs, 4 GiB, no GPU, port 8000, **exactly one container**, `keep_warm_seconds=10`, `authorized=False` (the worker checks the `x-internal-service-token` header itself) | `beam_app.py` |
| Entry point | `python -m uvicorn app:app --host 0.0.0.0 --port 8000` | `beam_app.py` |
| Image | `services/scrapling-worker/Dockerfile`, context `services/scrapling-worker` | `beam_app.py` |
| Expected `/health` version | `2026.12.21` (`WORKER_VERSION` in `app.py`); `build_sha` must equal the deployed commit | `app.py`, `stamp_build.sh` |
| Expected features in `/health` | the list `WORKER_FEATURES` in `app.py`; `scripts/verify-beam-worker.mjs` checks them and the response fields by name | `app.py`, `scripts/verify-beam-worker.mjs` |
| Secrets (names only) | `BEAM_DISCOVERY_SECRET` (always); `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (only with `BEAM_WITH_CHECKPOINTS=1`) | `beam_app.py` |
| Database | migrations `20261210000000_scrapling_crawl_checkpoints` and `20261210000300_scrapling_adaptive_elements` are already applied on the project; no further migration is needed for the worker | Supabase migration list |
| Optional worker settings | `SCRAPLING_RENDER_JS=1` (render JavaScript pages, at most 6 pages a crawl), `SCRAPLING_MAX_CONCURRENT_JOBS` (default 3), `SCRAPLING_MAX_JOB_SECONDS` (default 300), `SCRAPLING_BUSY_SECONDS_BUDGET` (unset = no cap), `SCRAPLING_COST_PER_BUSY_SECOND` (unset = no cost figure shown) | `app.py`, `crawler.py` |
| App side (Netlify) | `BEAM_DISCOVERY_URL` = the worker address, `BEAM_DISCOVERY_SECRET` = the same value as the Beam secret | `src/server/discoveryBeamClient.ts` |
| Service list | `docs/BEAM_SERVICE_INVENTORY.md` has a row for this service; after the deploy, replace "No source code in this repo" with this folder and the new version | remix-new-editor |

### Steps (the owner runs them; none has been run)

```bash
git fetch origin product-benefits-1797149457 && git checkout product-benefits-1797149457
git rev-parse HEAD                                   # note this commit: /health must report it afterwards
node scripts/worker-parity.mjs --check               # the worker folder matches the shared manifest
(cd services/scrapling-worker && python3 -m pytest tests -q)   # 279 passed expected
bash services/scrapling-worker/stamp_build.sh        # writes build_info.json with the commit
python3 -m venv .venv && source .venv/bin/activate && python -m pip install --upgrade beam-client
beam login && beam whoami
beam secret list                                     # BEAM_DISCOVERY_SECRET must exist; for checkpoints SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY too
BEAM_WITH_CHECKPOINTS=1 beam deploy services/scrapling-worker/beam_app.py:pod --name smartvideo-personalization-discovery
```

Run it from the repository root. Create a missing secret yourself in the terminal (`beam secret create NAME`), never in a chat. If the checkpoint secrets are not created, deploy without `BEAM_WITH_CHECKPOINTS=1`: progress is then kept on the container's disk and lost if it restarts.

### Right after the deploy

```bash
BEAM_DISCOVERY_SECRET=... node scripts/verify-beam-worker.mjs --url https://<printed address> --expect-sha <the commit above>
BEAM_DISCOVERY_SECRET=... node scripts/verify-beam-worker.mjs --url https://<printed address> --discover https://<a business site> --depth deep --cancel
```

Then, about a minute after the last request, `beam container list` (or the Beam dashboard) must show no running container. That is the only real evidence of scale-to-zero; the setting in `beam_app.py` is not.

### Parity

`node scripts/worker-parity.mjs --compare <the other repository>` on 2026-12-13: 60 files compared, 60 identical, manifests identical. Each repository also fails its own worker tests if a file drifts (`tests/test_worker_parity.py`). To change the worker, change it in one repository, run `node scripts/worker-parity.mjs --write`, copy the files and the manifest to the other, and compare again.

## Environment Variables (Server-Side Only)

| Variable | Purpose | Secret? |
|----------|---------|---------|
| `BEAM_DISCOVERY_URL` | Beam worker URL | No |
| `BEAM_DISCOVERY_SECRET` | Shared secret for server-to-server auth | Yes |
| `INTERNAL_FUNCTION_SECRET` | Internal dispatch secret (fallback) | Yes |

> **Never expose Beam API tokens or worker secrets to the browser.**

## Cost Controls

| Control | Implementation |
|---------|---------------|
| Compute budget | `SCRAPLING_BUSY_SECONDS_BUDGET` caps busy seconds per worker process (resets when it scales to zero); the Beam dashboard stays the source of truth for money |
| Per-user discovery quotas | Rate-limited per IP/Clerk id |
| Max pages per website | Configurable (default 8, deep 24, complete 100) |
| Max job duration | `SCRAPLING_MAX_JOB_SECONDS`, 300 seconds by default; the crawl stops and keeps what it found |
| Max response size | Configurable |
| Max downloaded asset size | 5 MB per image |
| Max concurrent jobs | `SCRAPLING_MAX_CONCURRENT_JOBS`, 3 by default; the worker answers 503 with Retry-After when full |
| Rate limiting | Per-IP, 10 req/min |
| Per-domain concurrency | DomainThrottle |
| Idempotency | Job id dedup by website URL + depth |
| Cache-hit metrics | Tracked in telemetry |
| Worker runtime metrics | Tracked per job |
| Cost estimation | Per-job compute estimate (estimates only) |
| Budget exhaustion rejection | Automatic rejection when budget exhausted |

> Estimated costs are estimates, not actual billing.

## Pilot Budget

**$10** in incremental compute, subject to owner approval and available Beam credits.

## Pre-Deployment Checklist

- [ ] Beam CLI installed and authenticated (`beam login`, `beam whoami`)
- [ ] Beam account has credits available
- [ ] Dockerfile created for scrapling-worker
- [ ] BEAM_DISCOVERY_URL and BEAM_DISCOVERY_SECRET configured
- [ ] `npm run build` exits 0
- [ ] Existing tests pass (no regressions)
- [ ] Owner approval for $10 pilot budget
- [ ] Feature flag configured for restricted rollout

## Post-Deployment Verification

Run the worker check first. It sends read-only requests, changes nothing, and never prints the secret:

```bash
BEAM_DISCOVERY_SECRET=... node scripts/verify-beam-worker.mjs --url https://<worker>.app.beam.cloud --expect-sha $(git rev-parse HEAD)
```

Add `--discover https://<a business site>` to run one small Quick discovery and print what it returned (pages, assets, services, FAQs, events, rating, fonts with weight and style, and whether every asset names its source page). Add `--depth deep --cancel` to start a Deep run and check that cancel stops it. Before the redeploy it fails 12 checks, because the running worker is the older build (no `/usage`, no FAQs, events, ratings, font weight or style). Known gap it reports as a warning: product records carry `features` but no `benefits` (services do).

- [ ] Existing quick discovery still works
- [ ] Deep discovery works through the deployed Beam worker
- [ ] Complete profiles populate the existing modal
- [ ] All studio entry points open the same modal
- [ ] Simple Mode and Advanced Mode share state
- [ ] Switching modes preserves results
- [ ] Existing rendering and generation still work
- [ ] Existing demo access is unchanged
- [ ] Entitlements are unchanged
- [ ] Workers scale down to zero when idle
- [ ] No regressions in existing production functionality

## Rollback

- Revert the feature flag to disable Beam discovery
- Revert `app/api/personalization/discover-assets/route.ts` and Netlify mirror to pre-integration state
- The existing TypeScript discovery engine continues to work unchanged

## What We Do NOT Do

- No always-on or second container (would bill 24/7, and job state is held in memory so a second replica cannot answer another's status polls)
- No customer-facing domain
- No new login or custom domain
- No continuously running Beam workers
- No GitHub Actions for deployment
