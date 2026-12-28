# Final frontend browser verification (PORT-FIX-11)

Scope: the **patched Postmill frontend** (`vendor/postmill` + `services/postmill/patches/0001..0131` + brand) was built with `next build`, started with `next start` next to the rebuilt patched backend, and driven in a real Chromium with Playwright. Earlier runs only had jsdom unit tests and a backend end to end (`FINAL_SERVICE_VERIFICATION.md`); this is the first run of the whole patched frontend in a browser. Everything is local: nothing was committed, pushed, deployed or applied to a real database, no network, no real key, no live provider, no real Clerk. `vendor/postmill` was not edited. This file is identical in `remix-new-editor` and `OpenHiggsBolt`; the run files are in `evidence/final-frontend-browser/` (also identical).

## 1. What ran, exact commands

Node 24.22.3 (`/opt/node24/bin`). Work directory was a scratch directory (deleted afterwards).

1. Patched copy: `cp -a vendor/postmill <dir>/patched && bash services/postmill/apply-patches.sh <dir>/patched` (131 patches plus brand, 0 reject, 0 fuzz, 0 offset; the same again on a second fresh copy after the two patch edits in section 3).
2. `node_modules`: taken from an earlier **clean** `pnpm install --frozen-lockfile --offline` of the same v2.0.0 tree (one React, 19.2.7) and hard-linked into the copy (`cp -al`, every `node_modules` directory). No alias or dedupe was needed: the old problem (two copies of React in a hoisted tree, about 2500 failing frontend specs) does not occur with a proper install. Caveat: that install predates patch 0130 (pnpm overrides for five advisories), so the dependency set is the v2.0.0 lock, not the 0130 lock.
3. `prisma generate`, then `nest build` in `apps/backend` (exit 0) and `next build` in `apps/frontend` (`evidence/final-frontend-browser/build.sh`, `build2.sh`). It is a production `next build` (Next.js 16.5.1, Turbopack), not `next dev`. Build-time env: `NEXT_PUBLIC_BACKEND_URL=https://social.smartvid.test:8601/api`, `SMARTVIDEO_FRAME_ANCESTORS=https://app.smartvid.test:8602,https://go.smartvid.test:8603`. The first `next build` **failed its type check** (two defects in our patches, section 3); after the fix `next build` exits 0 (`build-evidence.txt`).
4. Throwaway Postgres 16 cluster (port 5744, database `fe`, schema `postmill`, pgvector in `extensions`, roles `postmill_migrator` and `postmill_runtime`, random passwords): the real `00_prepare_postmill.sql`, then migrations `0001` to `0006` in order as the migrator (157 tables). Local `redis-server` on port 7391. Backend started as the non-owner runtime role.
5. `rig/start.sh` (copies in `evidence/final-frontend-browser/rig/`): the shipped broker (`services/postmill/broker/src/server.mjs`), the patched backend (`main.js`), `next start -p 8690`, a Node TLS edge on `https://social.smartvid.test:8601` that mimics the all-in-one image's nginx (`/sso/*` to the broker, `/api/*` to the backend, the rest to Next), and two fake host pages (`app.smartvid.test:8602`, `go.smartvid.test:8603`) that run the repo's **real** `netlify/functions/postmill-session` handler with only the Clerk REST lookup faked. Backend env: `SMARTVIDEO_SSO=1`, `SMARTVIDEO_SCALE_TO_ZERO=1`, `SMARTVIDEO_MASTRA_SCHEMA=postmill`, `SMARTVIDEO_CALENDAR_SHARE=1`, `SMARTVIDEO_AI_PROVIDERS=openai`, `DISABLE_REGISTRATION=true`, `USE_INNGEST=false`, no AI key, throwaway Ed25519 host keys. Dev-only flags as in the earlier rigs (`SSRF_ALLOWED_PRIVATE_CIDRS`, self-signed certificate); none belongs in production.
6. Seed: after the first SSO login created the workspace, 9 `Integration` rows were inserted with SQL (8 `muapi-<platform>` planning channels and one `bluesky` channel with a placeholder encrypted token), then the integration list cache was cleared (`redis-cli flushall`).
7. Driving: `node drive.cjs` (S01 to S13), `node frame.cjs` (S14), `node mu.cjs` (S15). Playwright from `/opt/node22/lib/node_modules/playwright`, Chromium through `/usr/bin/google-chrome` (wrapper over the preinstalled Chromium), `--host-resolver-rules="MAP *.test 127.0.0.1"`, viewport 1280x860, `deviceScaleFactor` 1. Screenshots went to a scratch folder (section 7), none were copied into a repository.
8. After the run: every process the run started was stopped by pid, the Postgres cluster was stopped and deleted, and the scratch directory was deleted.

## 2. Per-screen results

All 15 checks passed. Details are in `evidence/final-frontend-browser/results.json`, `frame-results.json`, `mu-results.json` and the console output `drive-run.txt`.

| # | Screen / requirement | Result | What was observed |
|---|---|---|---|
| S01 | SSO handoff from the host page lands signed in, no login page | **PASS** | Host page asks `postmill-session` (200), iframe goes `/auth` then `/auth?code=...` then `/dashboard` in 0.8 s; 0 clicks; the frame never showed a "Sign in with" text, a password or e-mail input or `/setup` |
| S02 | Dashboard and SmartSocial branding | **PASS** | "SmartSocial" wordmark in the header, "WELCOME TO SMARTSOCIAL", 0 occurrences of "Postmill" in the visible text. Tab titles: "SmartSocial", "SmartSocial Posts", "SmartSocial - Agent"; the Dashboard route's tab title is just "Dashboard" (cosmetic, see 5) |
| S03 | Composer lists the 8 MuAPI channels and native channels | **PASS** | Channel picker shows YouTube, Instagram, TikTok, Facebook, LinkedIn, Pinterest, Threads and X as "<name> (MuAPI)" next to the native Bluesky channel, grouped under 9 headers |
| S04 | Calendar renders with a draft; composer saves a draft | **PASS** | "Save draft" sent `type: draft`; DB state `DRAFT`; the calendar shows it in the "Drafts without a date" tray (upstream behaviour). Dragging it onto a date was not driven: the date was set by SQL to tomorrow 10:00 UTC (week, month and list views then show it) |
| S05 | Calendar planning-only wording | **PASS** | Share dialog: "Planning only. The link shows drafts, planned dates and what was already published. Nothing on it publishes automatically ..."; empty state: "Dates are for planning; publishing is a separate step." Draft visible in month and list views |
| S06 | Share link page is read-only | **PASS** | Link created in the dialog, opened in a logged-out context: header "View-only calendar", `data-testid=calendar-planning-only` "Planning only. Nothing on this page publishes automatically.", 0 inputs or editable fields, no publish or edit buttons, no auth cookies, shows the draft |
| S07 | No publish path that bypasses approval | **PASS** | "Plan for now" (second click) sent `POST /api/posts type: now`; the UI answered "Not published. The post stays in your calendar. Open this editor from SmartVideo to publish: SmartVideo asks you to approve every post before it goes out."; row `QUEUE`, no release URL, nothing published (publish workflows are closed, patch 0001). This is INFO E04b of `FINAL_SERVICE_VERIFICATION.md` seen in the UI. The approval dialog itself belongs to the host apps and is NOT RUN here |
| S08 | No "Publish now" wording | **PASS** | Scanned the calendar, an open draft, "More save options" and the "More" menu for publish now, post now and publish immediately: no hits. Composer actions are "Plan for now", "Plan", "Save draft" |
| S09 | Settings > AI | **PASS** | "Add your own OpenAI API key. Your key is stored encrypted, never shown again and never shared, and SmartSocial has no AI key of its own ..."; no other provider names on the page |
| S10 | Settings > SmartVideo account (org page) | **PASS** | "Workspace: SmartVideo AI workspace", "Your role: owner", plan, billing, password, sign-in e-mail and account deletion are "managed in your SmartVideo account", "Open your SmartVideo account" link, 0 password inputs. (The page is `/settings/account`; `/settings/organization` is a 404) |
| S11 | Settings > Team invite | **PASS** | "Create a link and send it yourself ... no e-mail is needed"; with a role and a note, "Create invite link" shows "Your invitation link is ready ... works once and expires in 72 hours" and a "Copy invite link" button; the link was not stored |
| S12 | Agent page, key missing | **PASS** | `/agents/new`: "AI is not configured", "Add your OpenAI key in Settings > AI.", "Configure AI provider" |
| S13 | Direct visit without a handoff cookie | **PASS** | "Open Social from SmartVideo", 0 forms or inputs, links to the two host apps; the 401 on `/sso/authorize` is the expected page |
| S15 | MuAPI channel, "Plan for now" | **PASS** (INFO) | With only "X (MuAPI)" selected: `type: now`, UI "Not published. The post stays in your calendar. X: a media file is required.", row `QUEUE`, nothing published |

### Frame embedding (S14)

Header on `/auth`, `/dashboard`, `/posts`, `/agents` and `/share/calendar/<token>`: `frame-ancestors 'self' https://app.smartvid.test:8602 https://go.smartvid.test:8603` (the API route answers `X-Frame-Options: DENY`). In Chromium, the `/auth` page was embedded from each parent origin (the page was served for that origin through request interception, Chromium started with the local-network-access checks off so a loopback frame could load):

| Parent origin | Expected | Result |
|---|---|---|
| `https://app.smartvid.test:8602` | framed | PASS (page rendered) |
| `https://go.smartvid.test:8603` | framed | PASS |
| `https://evil.smartvid.test:8602` | blocked | PASS (CSP violation logged, no frame) |
| `https://app.smartvid.test:9999` (other port) | blocked | PASS |
| `http://app.smartvid.test:8602` (other scheme) | blocked | PASS |
| `https://smartvid.test:8602` (parent domain) | blocked | PASS |
| `https://app.smartvid.app` (production-like origin not in the list) | blocked | PASS |

The allowed list comes from the build-time `SMARTVIDEO_FRAME_ANCESTORS`, so it is exactly the origins given at build.

## 3. Defects found by this run and fixed

Both were in our patches, both made `next build` fail at its type check (so the patched frontend could not have been built for production), and neither is caught by vitest. Fixed in the patch files (`services/postmill/patches`, byte-identical in both repos); `apply-patches.sh` applies 0001..0131 with 0 reject, 0 fuzz and 0 offset on a fresh copy, the resulting source equals the hand-fixed scratch tree, `hook/test/hook-patch.test.mjs` is 7/7 (test 7 green) and the muapi suite is 35 files / 470 tests green.

| Patch | Defect | Fix |
|---|---|---|
| 0131 (`composer.tsx`) | `existingData.posts?.[0]?.integration?.id`: `TS2551`, the post type has no `integration` property | read it through a narrow cast `(existingData.posts?.[0] as { integration?: { id?: string } } | undefined)?.integration?.id`; behaviour unchanged (the relation is present at runtime) |
| 0121 (`webhooks.tsx`) | `deliveryLabel(t, ...)`: `TS2345`, the i18n `t` function is not assignable to the helper's `(key, fallback, opts?) => string` | call site casts `t as unknown as Parameters<typeof deliveryLabel>[0]`; the helper and its spec are unchanged |

## 4. Frontend unit suite, rerun with one React

The old signal (`FINAL_SERVICE_VERIFICATION.md` 1.3: 960 files, 9328 tests, 2551 failing, 55 patched-only) came from two React copies. With the clean `node_modules` the whole `apps/frontend` vitest suite on the patched tree (after the two fixes) is **960 files, 2705 suites, 9328 tests, 9328 passed, 0 failed** (`vitest run --maxWorkers=2 --testTimeout=60000`, `frontend-unit-run.txt`). So the 55 patched-only failures were environment, and they are now proven green.

## 5. Console errors and observations

Console errors and failed requests recorded on every page (`results.json`, `consoleErrors`): only the two sandbox-network failures `https://js.stripe.com/clover/stripe.js` and `https://www.gravatar.com/avatar/<hash>` (`net::ERR_NAME_NOT_RESOLVED`, plus the generic "Failed to load resource" line for each), on every page load, and the expected `401` of `/sso/authorize` on the direct visit (S13). No page error (uncaught exception), no 5xx response, no React error. Backend log: the known `RAG is not enabled for this organization` ERROR on every post save, nothing else.

Observed, not changed:

- The dashboard checklist (`dashboard.setup.tsx`, upstream text no patch touches) still says "Connect an AI (LLM) Provider: OpenAI, Anthropic, DeepSeek", "Connect an AI Media Provider: OpenAI, Replicate, Luma" and "Connect a Storage Provider: AWS S3, Cloudflare R2, Backblaze B2", which contradicts the OpenAI-only settings page. The fix is two string constants but needs a new patch number (0132), so it is left for the owner.
- Every page load contacts `js.stripe.com` (billing is host-managed under SSO) and `gravatar.com` (hash of the workspace member's synthetic SSO address, never a real e-mail). Both are allowed by the CSP; the owner may want to drop them.
- "Plan for now" stores a `QUEUE` row dated now for the signed-in person (also for MuAPI channels). Nothing publishes because the publish workflows are closed and `USE_INNGEST` is off; if workflows were ever reopened those rows would be due. The message for a MuAPI channel ("X: a media file is required") is a validation message, not an approval message.
- A draft saved from the composer has no date (upstream "Drafts without a date" tray); a share link shows only dated posts, so an undated draft does not appear on it.
- The Dashboard tab title is "Dashboard" without the brand.

## 6. NOT RUN (honest list)

- **The approval dialog and any real publish**: it lives in the host apps (`remix-new-editor`, `OpenHiggsBolt`); here the iframe only shows the "Open this editor from SmartVideo" message. No provider call of any kind.
- **Real Clerk, the real `/social` host pages, real certificates, the real all-in-one nginx image, Beam, Netlify**: the host pages are fake stand-ins around the real `postmill-session` handler; the edge is a Node stand-in. Third-party-cookie blocking was not enabled (host and Postmill share the `smartvid.test` site).
- **A real OpenAI key**: only the key-missing states (Settings > AI, Agent) were viewed; adding a key, the assistant, autopost generate and the composer AI were not driven.
- **Screens not opened**: Analytics, Inbox, Media, Brand Studio, Campaigns, Files, Autopost, Webhooks, Comms, Developers, the public share pages for analytics, campaign and design, invite acceptance in a browser (the backend end to end covers it), calendar drag and drop, post import, the Add Channel flows.
- **Browsers and devices**: Chromium only, one viewport, no mobile, Firefox or WebKit; no accessibility audit; `next dev` was not used.
- **Dependencies from the patched lockfile**: `node_modules` came from the v2.0.0 lock (before the 0130 overrides); `pnpm install` from the patched lockfile was not run.
- **Frontend lint** (`next lint` / eslint) was not run; only `next build` (with its type check) and vitest.
- **Real database**: migrations 0001 to 0006 were applied only to the throwaway cluster, which was deleted. Nothing was applied to Supabase; 0005 and 0006 remain unapproved for production.
- **Load, cold start and cost**: not measured.

## 7. Files and screenshots

Evidence (committed, identical in both repos): `evidence/final-frontend-browser/` with `drive.cjs`, `frame.cjs`, `mu.cjs`, `lib.cjs`, `login.cjs`, `build.sh`, `build2.sh`, `rig/` (`env.sh` holds no secret values, `start.sh`, `edge.mjs`, `host.mjs`, `broker.mjs`, `dnsmap.mjs`), `results.json`, `frame-results.json`, `mu-results.json`, `drive-run.txt`, `build-evidence.txt`, `frontend-unit-run.txt`. The scripts reference scratch paths of this session; they document what ran and are not a supported tool.

Screenshots (not in the repositories), `/tmp/claude-0/s/590833020237/scratchpad/fe-shots/`: `S01-sso-landing-in-host-iframe.png`, `S02-dashboard-brand.png`, `S03-composer-channel-picker.png`, `S04b-calendar-with-draft.png`, `S05c-share-dialog-planning-only.png`, `S06b-public-share-page.png`, `S07-plan-for-now-not-published.png`, `S09-settings-ai.png`, `S10-settings-smartvideo-account.png`, `S11b-invite-link.png`, `S12-agent-key-missing.png`, `S13-direct-visit-no-cookie.png`, `S14-frame-allowed.png`, `S14-frame-blocked.png`, `S15b-muapi-plan-for-now.png` (and the other S* files).
