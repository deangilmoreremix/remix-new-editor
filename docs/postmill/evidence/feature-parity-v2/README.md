# Feature parity v2 (slice 4a) - evidence

Report: [../../FEATURE_PARITY_REPORT_V2.md](../../FEATURE_PARITY_REPORT_V2.md). Old pin (v1.6.0) check: [../feature-parity/README.md](../feature-parity/README.md).

- `scripts/` - extraction, probe, comparison, roll-up and idle scripts (adapted from `../feature-parity`); `run-live.sh` boots one backend and runs the probes, `run-tests.sh` runs vitest per root. Paths point at the scratch trees and are parameters/constants at the top of each script.
- `data/` - results (large JSON gzipped): `introspect-*` (agents, tools, routes, providers, Inngest; upstream deploy and patched full variants omitted, see `diff-deploy.json` and `diff-full.json`), `diff-*`, `policy-*`, `probe-*` and `cmp-probe-*` (live HTTP), `mcp-*`, `media-mcp-*`, `mcp-write-*`, `mcp-hook-live.json`, `static-routes-*`, `openapi-compare.json`, `inv-vs-patched.json`, `source-delta.json`, `idle-*.json|.summary|.window`, `tests-comparison.json`, `rerun-conductor-*.json`, `vitest-summary.json`, `vitest-status.txt`, `rollup.json`, `rig-results-*.json`.
- `rig/` - the B3a SSO rig as used for the combined-service smoke (`env.sh.redacted` has the throwaway secrets removed); `screenshots/` - the 12 SSO flow screenshots.
- Fixture: throwaway local Postgres 16 and Redis only; seeded by `scripts/seed.cjs`. The raw MONITOR/strace dumps (about 11 MB each) are not kept; their summaries are inside `idle-*.json`.
