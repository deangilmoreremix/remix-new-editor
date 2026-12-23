# Evidence: patches 0016 to 0019 (parity findings F1 to F8)

Slice 4d of the Postmill v2.0.0 move. Patched tree = pristine `vendor/postmill` v2.0.0 + `services/postmill/patches/0001..0019` + brand script, built (backend `nest build`, frontend `next build`) and run locally (Postgres 16 scratch DB, Redis :6390, Node 24, Chromium 158 via Playwright, DSF 1, outbound blocked, forged fixture session cookie). Nothing deployed.

| Finding | Patch | Result |
|---|---|---|
| F1 `SMARTVIDEO_NATIVE_SOCIAL_PROVIDERS` | docs only | documented as a frozen code constant, not an env var |
| F2 openapi.yml | 0017 | 3 `/smartvideo/*` operations added; `openapi:generate -- --check` no drift; runtime 681 = file 681 |
| F3 public integrations list | 0017 | API-key list filtered like `/integrations/list` (`runtime/runtime16-*.json`) |
| F4 MCP name | 0017 | `/mcp` serverInfo.name `SmartSocial MCP` (was `Postmill MCP`); `/media-mcp` reports the pinned third-party package name `media-pipeline-mcp`, same as upstream, unchanged |
| F5 agent instruction text | 0016 | block appended to supervisor/flat/4 specialist instructions; unconditional (the gate has no env marker) |
| F6 SSO locale strings | 0018 | 5 keys translated in 15 locales; `browser/login-panel/` 192 captures + `panel16.json`; `ar-rtl16.json` |
| F7 SSO title and copy | 0018 | `Sign in \| SmartSocial` in SSO mode; neutral copy in SSO mode only; `browser/f7-*` |
| F8 / U5 calendar share first link | 0019 | frontend reads an empty 200 as "no link yet"; `browser/f8-*` |

## What was run

- `tests/per-test-comparison-vs-pristine.json`: vitest per test, pristine vs patched, same selections: 4,132 tests in both, all pass in both, 0 pass-upstream/fail-patched, 5 upstream-only (renamed by earlier patches), 205 patched-only.
- `tests/new-specs-*.txt`: the new specs (libraries 78 incl. existing in the 4 files, backend 6, frontend 10). `tests/mutation-checks.txt`: with the pre-patch controller / `start.mcp.ts` restored the new F3/F4 specs fail.
- Also run: `node --test services/postmill/{db,brand,hook,deploy,broker}/test` 88 pass; `services/postmill/muapi` vitest 218; `services/postmill/bridge` vitest 251; i18n-guard + languages.sync 15 pass; frontend launches/composer/app/auth 1,730 pass; backend `src/public-api` + `src/api/routes` 1,861 pass.
- `runtime/`: booted-app introspection (agents, tools, routes, providers, Inngest ids) before vs after: only instruction text differs. `check-instructions-*.txt`: patched text = pristine upstream text + the block (`scripts/publishing-rules.txt`) for every agent and context (36/36 byte-exact). `runtime16-*.json`: MCP names, public vs internal lists, `/docs-json` operation count. For "before" the openapi.yml operation list was computed from the saved file as of patch 0015 (678, runtime 681).
- Chromium: `scripts/panel16.cjs` 16 locales x 3 viewports (1440, 390, 320) x 4 states = 192 captures: 0 errors, 0 raw keys, 0 clipped/off-screen elements, 0 non-English captures identical to English, tallest panel 227 px at 320 px (`pt`); the 7 px horizontal scroll at 390/320 is the inherited upstream one. `scripts/ar-rtl16.cjs`: `ar` is `dir=rtl`, the full stop is at the left end of the line in 6/6 Arabic sentences, right end in 6/6 English. `scripts/f7-titles.cjs`: titles and copy on `/` and `/auth`, SSO and plain. `scripts/f8-first-link.cjs`: switch on with no row: form shows, Enable sends PUT 200, link `/share/calendar/<64 hex>` (token redacted in the JSON), reopen reads it; before 0019 "unavailable"; switch off: no button, no request.
- Screenshots are WebP in `browser/`.

## Not verified

- Real Clerk or broker SSO sign-in (panel driven with a mocked `/auth/oauth/GENERIC` returning 500 and a forged session cookie); no real Bluesky, MuAPI or LLM. The model's behaviour with the new instruction text was not tested, only the text itself.
- The translations are by the agent and have not been reviewed by native speakers.
- The server-rendered auth shell uses a single English i18next instance, so the two new shell keys (`smartvideo_sso_tagline`, `smartvideo_sso_feature_channels`) show English in every locale (upstream's own shell lines behave the same). Translated in the catalogs, not visible until that upstream limitation is fixed.
- Chromium only; no Firefox/WebKit; no screen reader.
- 0016 is unconditional in the patched tree. Operation counts differ from the earlier report (680/683) because of how they were counted; the delta of 3 is the same.
- No production build or deploy; the production `develop` pipeline was not run.
