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
