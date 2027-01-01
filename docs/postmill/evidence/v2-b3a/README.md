# B3a evidence: patch 0006 (seamless SSO login) on Postmill v2.0.0

Everything here ran locally on a copy of vendor v2.0.0 plus patches 0001-0006, 0008-0010 (`SMARTVIDEO_SKIP_BRAND=1`, so the Postmill brand is
still upstream's) against a throwaway Postgres 16 (migrations 0001-0003) and Redis. The built backend and the built Next frontend were booted.
Host side: a fake host that runs the REAL `netlify/functions/postmill-session.js` `createHandler` with a stubbed Clerk lookup (no Clerk, no
production site, throwaway Ed25519 keys, throwaway TLS cert for `*.smartvid.test`). Chromium 158 (Playwright), deviceScaleFactor 1.

- `data/results-*.json`: structured output of `rig/drive.cjs <flow>` (arrive, native, assertions, logout, api); `data/redis-down.txt`.
- `screenshots/`: a* arrival, b1 unpaid, c* logout, d* expiry.
- `rig/`: the scripts (no secrets; `env.sh.redacted` shows the variable names). Ports: edge 6601, hosts 6602/6603, broker 6610, backend 6600, Next 6690.
- Not covered: real Clerk, the OpenHiggsBolt `postmill-session` implementation (the fake host runs remix's handler for both app ids), production TLS/domain behaviour.
