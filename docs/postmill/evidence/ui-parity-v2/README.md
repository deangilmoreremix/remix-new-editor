# UI parity v2 evidence (SmartSocial patched vs pristine Postmill v2.0.0)

Report: [../../UI_PARITY_REPORT_V2.md](../../UI_PARITY_REPORT_V2.md). History: [../../UI_PARITY_REPORT.md](../../UI_PARITY_REPORT.md) and `../ui-parity/`.

- `scripts/`: the harness (Node 24, Playwright 1.63 Chromium). `lib.cjs` (context, external-request blocking, error capture), `states.cjs` (routes), `interactions.cjs` (63 scripted states), `capture.cjs` (env `TREE`, `OUTDIR`, `WORKERS`), `compare.py`, `classify2.py`, `final-classify.py`, `errs.py`, `postmill-sweep.py`, `wrap.cjs`/`wrap3.cjs` (composer Repeat measurement), `axe.cjs`, `login-locales.cjs`, `sso-sweep.cjs`, `tri.py`, `pack.py`, `seed-v2.sql`/`seed-sess.sql` (fixtures, run on both scratch DBs), `bulk-sample.csv`. Paths to the scratch trees (`v2parity/`) are local; the JWT secret is read at run time from the scratch `.env` and is not stored here.
- `data/`: `final-classified.json` (455 states, class, causes), `compare.json.gz`, `capture-*.json.gz` (texts, controls, errors per state), `console-network-*`, `postmill-sweep.json`, `axe-*.json`, `login-locales.json` (192 sign-in captures), `sso-sweep.json`, `wrap*.json`, `catalog-diff.json`, noise-floor comparisons.
- `diff-overlays/`: upstream | patched | changed pixels (red), 19 states.
- `screenshots/`: curated upstream and patched pairs (WebP, 1440 desktop capped at 1400 px high, mobile 1800).
- `login-panel/`, `composer-wrap/`: sign-in panel captures (SSO build, backend call mocked) and the Repeat label measurements.
No database dumps, no secrets. Full PNG sets (about 1 GB) were deleted.
