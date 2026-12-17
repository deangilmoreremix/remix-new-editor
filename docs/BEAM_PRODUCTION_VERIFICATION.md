# Beam production verification

Local tests and dry runs are not production verification. A row is **Verified** only after it was seen working against production Beam.

| Check | State | Evidence |
|---|---|---|
| Beam control plane readable (deployments, containers) | Verified 2026-12-17 | `npm run beam:status` against the live workspace |
| Configured scale-to-zero (min containers 0) | Verified from config for 13 of 14 active deployments; `openchatcut` v5 is min 1 | `npm run beam:audit` |
| Containers actually scale to zero after traffic stops | **Not verified** | Needs `npm run beam:verify:idle` run after each keep-warm window; at the reading, `openchatcut` (always on) and `smartvid-downloader` had running containers |
| Sign-in on each service (Clerk / gate token) | Not verified | Needs a bounded smoke test per service after any deploy |
| ChatCut per-user isolation | Not verified | Not deployed |
| Scheduled warmup jobs run while the app is scaled down | Not verified | Package F |
| Billing figures (credits, charges, billable runtime) | Not available | Beam dashboard only |

Keep one bounded verification run per approved deploy; do not poll production endpoints while checking idleness (`beam:verify:idle` reads the control plane only).
