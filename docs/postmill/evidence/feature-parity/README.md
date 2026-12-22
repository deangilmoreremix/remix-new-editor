# Feature, function and agent-logic parity evidence

Report: `docs/postmill/FEATURE_PARITY_REPORT.md`. Identical folder in remix-new-editor and OpenHiggsBolt.

`scripts/`: `introspect.cjs` (boot the built backend, dump routes/providers/Inngest/agents/tools), `diff-introspect.py`, `static-routes.cjs`, `run-live.sh` (+ `probe.cjs`, `mcp-probe.cjs`), `run-tests.sh`, `compare-tests.py`, `rollup.py`, `hook-stub-module.cjs` (MOCK hook module). Scripts default to the scratch rig paths (`PARITY_ROOT`) and need the two prepared trees (`upstream/`, `patched/`) built with Node 24.

`data/`: `introspect-{upstream,patched}-{unset,deploy}.json`, `diff-*.json` (unset, deploy, unset-flat, allsocial, hookstub-vs-unset), `probe-*.json` (live HTTP: status and JSON key shape per route), `mcp-*.json`, `static-routes-*.json`, `openapi-ops.json`, `rowcounts-*.csv`, `tests-comparison.json`, `rollup.json`. Secrets: none (the local throwaway secret is never written; Set-Cookie values were not stored).
