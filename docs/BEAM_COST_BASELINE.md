# Beam cost baseline (Package A, read-only)

Taken 2026-12-17 from Beam's workspace REST API (`https://app.beam.cloud/api/v1`, read-only GETs) for workspace `6004c5`
(`c5880882-d0df-4abf-99df-d2febbc5d8a0`). Nothing was started, stopped, scaled, deployed or invoked. No application endpoint was called.

**Rule for this document:** a figure is either *Measured* (read from Beam's control plane), *Estimated* (arithmetic on stated rates) or
*Not available* (Beam's API and CLI do not expose it). No billing figure here is an invoice.

## What could not be read (Not available from this session)

| Item | Why | How to get it |
|---|---|---|
| Credit balance (last seen $22.36), subscription fee, actual charges (24 h / 7 d / 30 d) | Neither the Beam CLI (`beam --help`) nor the REST routes tried expose billing or usage | Beam dashboard, Billing / Usage page, on your Mac. Paste the 24 h, 7 d and 30 d totals and per-app usage into `docs/BEAM_COST_BASELINE.md` |
| Billable runtime per app, request counts, failed requests, cold-start time | Not in the deployment, container or task APIs. The task list is empty (only task-queue style stubs record tasks) | Dashboard usage per deployment; `beam logs` for request counts |
| Secret names (35) | `secret` route returns 404 over REST | `beam secret list` on your Mac. Values are never needed |
| Real per-app CPU / RAM peak use | Needs a load test, not a config read | Package C benchmark |

The Beam CLI cannot run in the cloud session (it uses gRPC, which the session proxy blocks). `beam deployment list --limit 100 --details`,
`beam container list` and `beam secret list` should be run on your Mac; they were not run here.

## Measured: workspace and containers

- Deployment records: **67** (the owner's earlier count was 45, so versions were added since), **15 active**, 52 inactive, 12 distinct names.
- Containers running right now: **1**, `pod-be16ee7f…` (stub `be16ee7f`, the `openchatcut` v5 deployment): 2 vCPU, 8192 MiB, no GPU, started 2026-12-14 19:46 UTC (about 63 h before this reading), so it has run continuously since the deploy.
- Every other active deployment has `min_containers: 0` and no running container.
- GPUs: none allocated anywhere.
- Task records: none returned.

## Measured: active deployments (from each stub's stored config)

| Deployment | Ver | CPU tier | vCPU | RAM GiB | Keep-warm s | Min / max containers | Durable disk | Source file that sets it |
|---|---|---|---|---|---|---|---|---|
| openchatcut | 5 | shared | 2 | 8 | 0 | **1** / 1 | none | none in repo (descriptor only); `apps/video-agent-studio/beam/app.py` replaces it |
| agentsdr | 3 | shared | 2 | 4 | **1800** | 0 / 1 | 20 Gi | `apps/agentsdr/beam/app.py` (this repo's file sets no keep-warm; OpenHiggsBolt's copy says 300 s) |
| smartvideo-personalization-discovery | 11 | shared | 2 | 4 | 10 | 0 / 1 | none | `services/scrapling-worker/beam_app.py` |
| decroche | 8 | shared | 2 | 8 | 300 | 0 / 1 | 10 Gi | OpenHiggsBolt `apps/decroche/beam.yaml` |
| smartvid-downloader | 11 | **performance** | 2 | 4 | 120 | 0 / 1 | 10 Gi | `backend/beam-gate/downloader_app.py` |
| smartvid-vidbee-gate | 5 | **performance** | 1 | 1 | 120 | 0 / 1 | none | `backend/beam-gate/app.py` |
| smartvid-vidbee-gate | 1, 2, 3 | **performance** | 1 | 1 | 600 | 0 / 1 | none | superseded versions, still active |
| smartwarmupai-backend | 6 | **performance** | 2 | 4 | 600 | 0 / 1 | 20 Gi | not in this repo's Beam files |
| smartvideo-smartsales-ai | 8 | **performance** | 2 | 4 | 900 | 0 / 1 | 10 Gi | `deploy-smartsales-beam.sh` |
| director-backend | 3 | **performance** | 1 | 2 | 600 | 0 / 1 | 5 Gi | `apps/director/beam/` |
| opengrab-worker | 4 | **performance** | 1 | 2 | 600 | 0 / 1 | 10 Gi | not located yet |
| videoagent-backend | 1 | **performance** | 1 | 2 | 300 | 0 / 1 | none | not located yet |
| director-db | 1 | **performance** | 1 | 0.5 | 300 | 0 / 1 | 5 Gi | managed separately, no source |

All stubs: `concurrent_requests` 1, `max_containers` 1, task timeout 3600 s, 3 retries.
Across all 67 records: 48 use the performance tier, 19 use shared.

## Findings that matter for cost

1. **One container runs 24/7: `openchatcut` v5** (min containers 1, 2 vCPU, 8 GiB, no disk, no sign-in). It is the only always-on item. Its replacement (`chatcut`, scale to zero, signed in) is committed on `claude/gifted-ride-27leob` but not deployed. Stopping v5 is a production change and needs your approval.
2. **Eight active deployments are on the performance tier**, the gate (four versions), downloader, warmup, smartsales, director-backend, director-db, opengrab and videoagent. The three Beam apps whose source sets `cpu_tier="shared"` already use it. At the rates quoted in your brief the performance tier costs about 3.2x to 4x the shared tier for the same vCPU and RAM (table below).
3. **`agentsdr` keeps containers warm 1800 s after every request** (OpenHiggsBolt's copy of its source says 300 s; this repo's sets none), so each request is billed for 30 idle minutes. **Do not shorten it blindly:** `docs/AGENTSDR_DEPLOYMENT.md` says the app runs its scheduled sends and follow-ups inside the pod, so scaling it to zero can stop them (see Package F).
4. **Gate v1, v2 and v3 are still active.** They have `min_containers: 0`, so they should cost nothing while idle, but they are old, unauthenticated-by-Beam public endpoints and any caller still pointing at them is unmeasured (Package D finds the callers).
5. **Disks:** 7 durable disks, 95 Gi in total (20 + 10 + 10 + 20 + 10 + 5 + 10 + 5; includes `decroche`, which duplicates `smartvideo-smartsales-ai`). Storage price is not published in anything I could read, so storage cost is *Not available*.
6. **Duplicates:** `decroche` (OpenHiggsBolt, port 80) and `smartvideo-smartsales-ai` (remix-new-editor) are two deployments of the same app, each with its own disk.

## Estimated: hourly compute while a container runs

Rates are the ones in your brief (shared $0.011 per vCPU-h + $0.0055 per GiB-h; performance $0.05 per vCPU-h + $0.01 per GiB-h). **I have not verified them against this workspace**, and Beam may bill differently (per second, rounded, with included credits). Use them for ratios, not for invoices.

| Deployment | Now | Estimated $/h running (now) | Same size on shared $/h | Ratio |
|---|---|---|---|---|
| openchatcut (always on) | shared 2 / 8 | 0.066 | 0.066 | 1.0 |
| smartvid-downloader | performance 2 / 4 | 0.140 | 0.044 | 3.2x |
| smartwarmupai-backend | performance 2 / 4 | 0.140 | 0.044 | 3.2x |
| smartvideo-smartsales-ai | performance 2 / 4 | 0.140 | 0.044 | 3.2x |
| director-backend, opengrab, videoagent | performance 1 / 2 | 0.070 each | 0.022 | 3.2x |
| smartvid-vidbee-gate | performance 1 / 1 | 0.060 | 0.017 | 3.6x |
| director-db | performance 1 / 0.5 | 0.055 | 0.014 | 4.0x |

- `openchatcut` has run about 63 h since 2026-12-14. At the estimated 0.066 $/h that is about **$4.2 so far and about $47.5 per 720-hour month**. Estimated.
- For scale-to-zero apps the monthly cost depends on billable hours, which are *Not available*. I am not extrapolating one.

## Existing tooling already in the repo

`scripts/beam-status-all.sh`, `beam-audit-all.sh`, `beam-cost-report.sh`, `beam-verify-idle.sh`, `beam-rollback.sh`, `deploy-beam.sh`, `verify-beam.sh`, `beam-deploy-registered.mjs`, all read-only except the deploy and rollback ones. None is wired to an `npm run beam:*` command yet (Package J). `beam-cost-report.sh` is an estimate by its own header, not an invoice.

## Proposed next step (Package B, no Beam change)

Find what wakes containers without a customer job (polling, health checks, card mounts) in both sites. This is code-only; it changes no Beam deployment.

Items that need your approval before any Beam change, listed for Package C onward:
- stopping `openchatcut` v5 (after `chatcut` is deployed and checked);
- stopping gate v1, v2, v3 (after callers are shown to be gone);
- moving the eight performance-tier deployments to shared (needs a benchmark and a redeploy each);
- cutting `agentsdr` keep-warm from 1800 s.
