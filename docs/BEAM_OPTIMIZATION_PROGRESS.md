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
