# Evidence: non-social parity v3 (task PM-03)

Narrative and results: [../../FEATURE_PARITY_REPORT_V2.md](../../FEATURE_PARITY_REPORT_V2.md) section "v3 (PM-03)". Per-requirement table: [../../PARITY_REQUIREMENTS_V3.md](../../PARITY_REQUIREMENTS_V3.md), regenerated with `python3 scripts/requirements-v3.py data` from this folder's `data/` (reads `../../feature-inventory.json`).

Trees compared: pristine `vendor/postmill` v2.0.0 (28dbf3bc) against the same tree with patches 0001 to 0026 and the brand script, built with Node 24 on local PostgreSQL 16 and Redis, with the deployment env unset and with `SMARTVIDEO_SSO=1 SMARTVIDEO_SCALE_TO_ZERO=1`.

## Contents

- `data/`: introspection dumps (gz), live probe comparisons (`cmp-probe-*`, `diff-*`), MCP and media-MCP tool lists and the write probe, test comparisons (`tests-vs-upstream.json`, `tests-vs-prev.json`, `tests-frontend.json`), Chromium comparison data (`ui-compare-*.json.gz`, `ui-ab*.json`, `subsystems-*.json`, `drive-new-patched.json`), runtime runs of the restored workflows (`restored-workflows-*.json`), the fresh-copy patch apply log, and the generated `requirements-v3.json`.
- `screenshots/`: before and after the Matrix "Sync now" click (the only screenshots kept; the 386-state Chromium capture set is not committed because of size, its comparison data is).
- `scripts/`: the generator, the Chromium A/B classifier (`ui-ab.py`), the live-probe and test drivers, the Chromium drivers under `scripts/ui/`. They expect the scratch layout of the run (`p3/` rig) and are kept for reproduction, not as part of the product.

## Not verified

- Nothing was run against a live service: no Clerk, MuAPI, Inngest cloud, Supabase, Stripe, mail provider, OpenAI or any social network. Everything stays Implemented but unverified; nothing is live-provider-verified.
- The event delivery of `comments/sweep` and `comms/matrix.sweep` (Inngest is off in the rig). The routes, throttles and the "Sync now" request and toast were driven; the sweeps are covered by unit specs and by running the handlers with a recording step.
- The restored cron functions ran their handlers locally against an empty scratch database (no subscription, no organization opted in). Their behaviour with real data is the unmodified upstream code path, not re-proven here.
- Chromium: the interaction flows and creative-suite flows were driven with the deployment env unset only; the deployment-env pass covers route states. jsdom and static analysis are not counted as browser verification. No AI generation, render, upload, or Bulk Create video output was run.
- Frontend tests were compared patched against upstream, not against the previous patched tree (only the comms specs were rerun there).
- Database migrations were not applied anywhere but scratch databases; Terms, Privacy and support links are still upstream's (O4).
- Host-owned and out of scope: host composition root for SmartVideo agent tools, paid agent tools needing SpendAuthorization, Lead Finder, Scrapling, Video Pages, Outreach, live providers, deployment, Beam measurements.
