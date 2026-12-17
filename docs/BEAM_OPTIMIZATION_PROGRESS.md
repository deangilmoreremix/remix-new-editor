# Beam optimization progress

States: **Not started**, **In progress**, **Implemented** (code or config change committed, not yet seen in production), **Verified** (seen working in production), **Blocked**.
A local test is never "Verified".

| Package | State | Notes |
|---|---|---|
| A. Read-only baseline | **Implemented** | `docs/BEAM_COST_BASELINE.md`. Control-plane facts measured. Billing, credits, billable runtime and request counts are Blocked: Beam's CLI and REST routes do not expose them; read them from the dashboard on your Mac. |
| B. Remove unnecessary polling and startups | Not started | Code-only. |
| C. CPU tier, memory, keep-warm | Not started | Needs benchmarks and a redeploy per app; approval per app. |
| D. Downloader and VidBee gateway | Not started | |
| E. Scrapling personalization | Not started | |
| F. SmartWarmupAI and SmartAgentSDR scheduling | Not started | |
| G. Director, OpenGrab, VideoAgent | Not started | Sources for OpenGrab and VideoAgent not located yet. |
| H. Database and storage review | Not started | `director-db` is never touched without a separate plan. |
| I. Cost monitoring and spending controls | Not started | |
| J. Automatic deployments and `npm run beam:*` | Not started | Shell scripts exist; no npm wiring. Netlify-only rule in `CLAUDE.md` conflicts with the brief's GitHub Actions request; needs your decision. |
| K. Final production verification | Not started | |

Related, outside this plan: ChatCut (`chatcut`, scale to zero, per-person) is committed but not deployed; it replaces the always-on `openchatcut` v5.

## Update 2026-12-17 (second pass)

| Item | State | Notes |
|---|---|---|
| Package B: unnecessary startups | **Implemented** (small), audit done | The sites already wake Beam only on demand: the tokenless health probes are answered by Netlify edge functions without waking Beam, retries are bounded, polls stop when a job ends. One change made: the SmartWarmupAI health loop now checks 5x less often in a hidden tab. Remaining items in the brief (lazy loading of every card, request deduplication, adaptive polling elsewhere) were not found to be wake-ups and were not changed. |
| `npm run beam:*` commands | **Implemented** | `scripts/beam-manifest.mjs`, `deploy/beam-manifest.json`, 8 unit tests. `status`, `audit`, `cost`, `optimize`, `verify:idle`, `rollback` (plan) were run against the live workspace and are read-only. `deploy:*` were run as dry runs only. |
| Package C-G benchmarks and redeploys | **Blocked** | Need the Beam CLI (not usable from the cloud sandbox), real traffic, and your approval per service. |
| Package H: database and storage | Not started | `director-db` is excluded from every command. |
| Package I: cost dashboard, spending alerts | Not started | Beam exposes no billing data to read, so a dashboard could only show estimates and container counts. |
| Package J: GitHub Actions auto-deploy | **Blocked** | Conflicts with `CLAUDE.md` ("Netlify only"). |
| Package K: final production verification | Not started | See `docs/BEAM_PRODUCTION_VERIFICATION.md`. |

## Owner approvals

- 2026-12-17: **Stop `openchatcut` v5** is approved, on one condition: only after `chatcut` is deployed and checked (signed in, two accounts see separate projects, scales to zero). Until then v5 stays running. Command to use then: `npm run beam:audit` prints the exact `beam deployment stop <id>` line. Not yet done.

## Old-deployment review (2026-12-17)

Evidence: live Beam records, `public/_redirects`, the `public.service_endpoints` table, and every `process.env.*URL` the Netlify code reads. Netlify's own environment variables could not be read from the sandbox.

| Deployment | Verdict | Evidence / what blocks removal |
|---|---|---|
| `smartvid-vidbee-gate` v1, v2, v3 | **Likely removable, not yet proven** | No reference in the repo, `_redirects` (points at v5, stub 84aaab03) or the registry. Not proven: `VIDBEE_WEB_URL` and other Netlify env values must not contain stubs 6c4ff70a, de53479a or d7bedcad. Owner approval needed. |
| `openchatcut` v5 | Remove after SmartCut works | Approved on that condition. SmartCut (was ChatCut) is still being fixed. |
| `smartvid-vidbee-gate` v5, `smartvid-downloader` v11, `smartwarmupai-backend` v6, scrapling v11, `agentsdr` v3 | Keep | In use (`_redirects` or env vars named in the code). The downloader scaled back to zero by itself after a use. |
| `opengrab-worker` v4, `videoagent-backend` v1 | Keep | Registered in `service_endpoints` and the addresses match the live deployments. |
| `director-backend` v3 | Keep. **Registry row fixed 2026-12-17** (owner-approved; was wrong) | The row points at stub ec843dc2 (v2, inactive), not v3 (c45ce665, port 8000). If Netlify resolves Director through the registry, Director calls go to a stopped deployment. Fix is a one-row update of a production table: needs approval. |
| `director-db` v1 | Keep | Production database. Never removed here. |
| `decroche` v8 and `smartvideo-smartsales-ai` v8 | Owner decision | Same app twice, two disks. Neither stub is referenced in code (the URL comes from Netlify env `SMARTSALES_URL`). Check which address that holds, then retire the other. |
| 52 inactive older versions | Leave | They cost nothing while stopped; they are the rollback history. |

- 2026-12-17: `public.service_endpoints` row `director-backend` updated from the stopped v2 address (ec843dc2…-10000) to the live v3 address (c45ce665…-8000). One row, nothing else touched. Old value kept here for rollback: `https://ec843dc2-801d-4064-957b-9732144b8fb5-10000.app.beam.cloud`. A `DIRECTOR_API_URL` set in Netlify still overrides the table. Not yet verified with a live Director request.

## Correction (2026-12-17)

Earlier text said `agentsdr`'s source sets a 300 s keep-warm and that redeploying would cut the live 1800 s. That came from OpenHiggsBolt's copy; this repo's `apps/agentsdr/beam/app.py` sets none, and `docs/AGENTSDR_DEPLOYMENT.md` says its scheduled sends, follow-ups and Gmail watch renewals run inside the pod. Cutting keep-warm could stop them. `agentsdr` is therefore **not** a redeploy candidate until Package F finds what wakes its scheduler. Manifest, baseline and cost docs were corrected.
