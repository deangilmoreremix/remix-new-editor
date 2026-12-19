# UI parity evidence (patched SmartSocial Postmill against pristine upstream)

Companion to `docs/postmill/UI_PARITY_REPORT.md` (read that first: method, counts, differences, what was not verified).
Identical in remix-new-editor and OpenHiggsBolt.

- `screenshots/`: WebP pairs `<state>__<viewport>__<mode>__upstream.webp` / `__patched.webp`, plus two `__patched-sso-mode.webp` login captures (patched server started with `SMARTVIDEO_SSO=1`).
- `diff-overlays/`: changed pixels in red for seven intended-difference states.
- `data/ui-parity-results.json`: per-state comparison for all 364 states; `data/vitest-comparison.json` and `data/vitest-per-test.json.gz`: frontend vitest results on both trees; `data/routes-upstream-page-and-route-files.txt`: route file inventory.
- `scripts/`: the Playwright capture, comparison and classification scripts, the local fixture SQL (`seed*.sql`, `unseed.sql`) and the sample CSV. The scripts read the local throwaway JWT secret from the scratch `.env` at run time; no secret is stored here.

Local rig only: scratch copies built with Node 24, Next 16.4.2, a throwaway PostgreSQL 16 and Redis. Nothing deployed, no live provider contacted.
