# Postmill shared backend: local end-to-end run (2026-12-16)

Scope: run the shared Postmill service (upstream `21505377e1fdb4560b26856d86c9ab19465953c4`, v1.6.0, `vendor/postmill`, never edited) on one machine and verify what can honestly be verified with **no production service**. No real Supabase, Clerk, MuAPI, OpenAI, Beam, Netlify deploy or social network was contacted; no key was used; nothing was published. Everything below is a local rig, not a deployment.

This folder is byte-identical in `remix-new-editor` and `OpenHiggsBolt`.

## Outcome at a glance
| Task | Result |
|---|---|
| 1. Postmill's own production build of the patched copy | **PASS** (`nest build` exit 0, `next build` exit 0; upstream vitest suites pass). One Next.js advisory nudge, see below |
| 2. Frame embedding (new patch 0004) | **PASS** for listed/unlisted/default framing in real Chromium. Cross-site third-party-cookie blocking **NOT RUN** |
| 3. SSO end to end (broker, both host signers, real Postmill UI) | **PASS after one fix** (replay of handoff token and auth code was accepted; fixed in the broker, now refused) |
| 4. Original features in a browser | Designer, native video editor, composer, calendar draft, campaigns, brand, analytics, inbox: **PASS** as stated below. AI Designer: **PASS (gated)**. Creative Suite: **PASS/BLOCKED mix**. Server video render: enqueued only, execution **NOT RUN** (needs Inngest + worker) |
| 5. Evidence | this folder |

## Environment (all throwaway, all local)
| Item | Value |
|---|---|
| Node | 24.22.3 (`/opt/node24`), pnpm 10.34.4 |
| Postmill | v1.6.0 copy of `vendor/postmill` in `/tmp/pm-e2e/postmill` (not in the repo), patches 0001, 0002 (pgvector), 0002 (bulk create), 0003, 0004 applied by `services/postmill/apply-patches.sh` |
| Next.js / NestJS / Prisma | Next 16.4.2 (Turbopack), NestJS backend, Prisma 6.5.0 |
| Postgres | 16.15 with pgvector 0.6.0, port 5650, database `pmdb`, schema `postmill` |
| Redis | 7.0.15, port 5679 |
| Browser | Google Chrome for Testing 158.0.8127.88 driven by Playwright 1.63.0 |
| Ports used | frontend 4600, backend 3600, edge 5601 (social) and 5605 (api), broker 5610, Clerk simulator 5620, host simulators 5602/5603/5604 |

Local topology (none of this exists in production):
- `*.smartvid.test` names are mapped to 127.0.0.1 inside Chromium (`--host-resolver-rules`) and inside the simulator processes. A small TLS edge (self-signed cert) fronts Postmill: `social.smartvid.test:5601` sends `/sso/*` to the broker, `/api` and `/socket.io` to the backend, the rest to Next. A second listener `api.social.smartvid.test:5605` is the backend's own origin.
- Hosts are simulated by loading each repo's **real** `netlify/functions/postmill-session.js` behind the **real** `withClerkAuth` (remix and OpenHiggsBolt versions) with only Clerk's JWKS and user lookup replaced by a local HTTPS simulator. The broker is the **real** `services/postmill/broker` handler.
- Postmill's SSRF guard blocks the hostname `localhost` and non-HTTPS OIDC endpoints, so the OIDC token/userinfo URLs use `https://127.0.0.1:5601/sso/...` with `SSRF_ALLOWED_PRIVATE_CIDRS=127.0.0.0/8` and `NODE_EXTRA_CA_CERTS` for the self-signed cert. **Neither may be set in production.**
- No Inngest server: `USE_INNGEST=false`. No outbound network from Postmill.
- Dev-only fixtures, each stated where used: `Organization.setupCompletedAt` set by SQL for one test org (the setup wizard requires a customer LLM key), one `Integration` row for the calendar test with a locally encrypted placeholder token and dummy `X_API_KEY`/`X_API_SECRET` (never used for a network call).

Database: created with the repo's guarded path only, in `services/postmill/db`: admin file `00_prepare_postmill.sql` (roles `postmill_migrator`, `postmill_runtime`, schema `postmill`), then `apply-baseline.sh` (hash `f22f92f4865b8bde`, 99 tables, 8 enums) and `apply-pgvector.sh` (hash `c6f23455d083ba34`, `AIContentEmbedding`). The backend ran as the non-owner `postmill_runtime` role and issued no DDL. `prisma migrate diff` of the result against upstream `schema.prisma` shows only the `AIContentEmbedding` table, which patch 0002 creates deliberately.

## Task 1: Postmill's own production build  -  PASS
Commands (in the patched copy):
```
services/postmill/apply-patches.sh /tmp/pm-e2e/postmill      # from the repo, onto a copy of vendor/postmill
pnpm install --frozen-lockfile                               # 14 s
pnpm --filter ./apps/backend run build                       # nest build, exit 0, 51 s
pnpm --filter ./apps/frontend run build                      # next build, exit 0
npx vitest run ...                                           # per package
```
Results:
- All five patches apply cleanly to a fresh copy from either repo, and the two patched trees are identical except one vendor file (see decision 7).
- `nest build`: exit 0. `next build` (Next 16.4.2 Turbopack): "Compiled successfully", TypeScript finished, exit 0. This confirms patch 0002's `strictNullChecks=false` fix under the real build. Logs: `logs/be-build.trimmed.log`, `logs/fe-build-*.trimmed.log`.
- Upstream vitest on the patched copy: frontend 451 files / 4012 tests; nestjs-libraries 462 passed + 1 skipped files, 8393 passed + 12 skipped tests; backend 110 files / 1278 tests; helpers 10 files / 81 tests; providers 215 passed + 2 skipped files, 3939 passed + 10 skipped tests. No failures. ESLint on patch-touched files: clean. Summaries: `logs/vt-*.summary.log`.
- Not run: `apps/commands`, `sdk`, `extension` suites. Upstream has no `.github` CI in the snapshot (only a Jenkinsfile: `pnpm install` then `pnpm run build`), so those two commands are the CI equivalent.
- No patch change was needed for 0001, 0002 or 0003. Patch 0004 is new (task 2). The bridge suite `npx vitest run --config services/postmill/bridge/vitest.config.mjs` passes in both repos after the patch set changed: 9 files, 160 tests each. `patchSync.mjs` was not needed (bridge source unchanged).
- **Next.js nudge:** the first `next build` of each configuration (three times) ended after a successful compile with a `SecurityFatalError` message asking to upgrade Next.js and run `next upgrade --agent=security` (the registry advisory check flags 16.4.2). Re-running the identical command succeeded every time. I did not run the upgrade (it would modify the vendored dependency set). It needs a decision (decision 1).

## Task 2: Frame embedding  -  PASS (framing), cookie case partly NOT RUN
Patch: `services/postmill/patches/0004-smartvideo-frame-ancestors.patch` (identical in both repos). Touches `apps/frontend/next.config.ts`, adds `apps/frontend/src/frame-ancestors.ts` and `.spec.ts` (27 tests, pass), and adds the spec to `apps/frontend/vitest.config.ts`. Variable and rules are documented in `docs/postmill/DEPLOYMENT_CONFIGURATION.md`.

Built twice (the header is baked at `next build`):
- unset: `frame-ancestors 'none'`
- `SMARTVIDEO_FRAME_ANCESTORS=https://app.smartvid.test:5602,https://go.smartvid.test:5603`: `frame-ancestors 'self' https://app.smartvid.test:5602 https://go.smartvid.test:5603`, no `X-Frame-Options`.

Chromium (data: `data/t2-frame.json`, `data/t2-default.json`; screenshots `screenshots/t2-*`):
| Embedder | Build | Result |
|---|---|---|
| `https://app.smartvid.test:5602` (listed) | listed | Postmill login renders in the iframe |
| `https://go.smartvid.test:5603` (listed) | listed | renders |
| `https://evil.test:5604` | listed | blocked: "Framing 'https://social.smartvid.test:5601/' violates ... frame-ancestors ..." |
| `https://app.smartvid.test:5604` (listed host, other port) | listed | blocked (origin match is exact) |
| listed host | unset | blocked by `frame-ancestors 'none'` |

Host side (from source, not browser-tested against deployed hosts): remix production CSP sends no `frame-src` restriction (comment in `vite.config`); OpenHiggsBolt `middleware.js` appends the https origin of `POSTMILL_URL` to `frame-src`. Both Social pages iframe `<postmill>/sso/handoff?token=...`. Remix's `netlify.toml` `X-Frame-Options: SAMEORIGIN` and `frame-ancestors` concern remix's own pages and do not restrict what remix embeds.

Cookies in the iframe: after SSO Postmill set `auth`, `refresh_token`, `csrf_token` as `Secure; SameSite=None; Domain=.smartvid.test` (`data/t3-sso.json`). The planned production hosts (`smartvid.app`, `go.smartvid.app`) and `social.smartvid.app` share a registrable domain, so the iframe is same-site and third-party-cookie rules do not apply. **Not run:** an iframe on a different registrable domain with Chromium's third-party-cookie blocking enabled (only the framing of the login page cross-site, `evil.test`, was tested). A `*.netlify.app` deploy preview would be cross-site; expect it to fail. Recommendation: embed only same-site hosts, and for any other origin use the top-level path (new tab or redirect to Postmill), documented in `DEPLOYMENT_CONFIGURATION.md`.

Behaviour found on the way (documented, not changed): Postmill's "Sign in with SmartVideo" opens a **popup**, so the iframe handoff ends on Postmill's sign-in page and needs one click (not silent); email/password sign-up is also visible locally (`/auth/can-register` returned `{"register":true}`).

## Task 3: SSO end to end  -  PASS after fix
Real code paths: remix and OpenHiggsBolt `postmill-session.js` + `withClerkAuth`, the repo broker, Postmill's generic OIDC login in a real browser. Simulated: Clerk (HTTPS JWKS + user lookup).

Host handoff functions (both apps, identical outcomes; `data/t3-neg-after-fix.json`): no auth header 401; garbage bearer 401; expired Clerk token 401; token from another issuer 401; token signed by an unknown key 401; no `smartvideo_full_access` 403 `not_entitled`; unverified e-mail 403 `email_not_verified`; `legacy_access`-only metadata 200; Clerk lookup 404 gives 502 `clerk_unavailable`; entitled user 200 with a handoff URL.

Broker (top-level navigation in Chromium): expired `expired`; wrong audience `bad-audience`; unknown issuer `unknown-app`; `iss=go` signed with the smartvid key `bad-signature`; unregistered key `bad-signature`; `alg: none` `bad-alg`; 600 s lifetime `ttl-too-long`; no entitlement `not-entitled`; tampered payload `bad-signature`; missing token `malformed`; a real function-issued token used after 65 s `expired`. OIDC: `/authorize` without the handoff cookie 401, wrong `redirect_uri` 400, wrong client secret 401, bad userinfo token 401.

**Failure found, fixed:** before the fix (`data/t3-neg-before-fix.json`) a replayed handoff token was accepted (302/200) and the same OIDC authorization code could be exchanged twice (200 twice). The broker had no used-token store (listed earlier as a known gap). Fix in `services/postmill/broker/src/tokens.mjs` (`createReplayGuard`, in memory, fail-closed when full) and `server.mjs` (handoff now requires a `jti` of at least 16 characters and consumes `iss:jti`; auth codes carry a random nonce and are single use). After the fix (`data/t3-neg-after-fix.json`): replayed handoff 401 `replayed`, second code exchange 400 `invalid_grant`. Broker tests 10/10 (3 new), `postmill-session` vitest 6/6, in both repos. **Limit:** per process, lost on restart, not shared between instances (decision 2).

Browser SSO (`data/t3-sso.json`, `screenshots/t3-*`, DB `data/t3-db-identities.txt`): four users went from the host iframe through handoff, popup `/authorize` -> `/token` -> `/userinfo`, and landed in Postmill with no password prompt and no second login. Stored identities: `smartvid:user_pat_remix`, `go:user_pat_go`, and the same Clerk id `user_same_id` in both apps stored as two separate users (`smartvid:user_same_id`, `go:user_same_id`), each with its own organization; two different users sharing one e-mail address (`pat@example.com`) in the two apps are likewise separate (e-mails are derived as `<id>@<app>.sso.smartvid.app`). The dashboard greets the SSO user ("Good morning, Pat", `screenshots/t4-00-dashboard-after-sso.png`).

Caveats: a first-time SSO user is asked for a company name in the popup; Postmill's setup wizard (`/setup`) then requires an AI provider before the dashboard, which an SSO user cannot satisfy without a key. For the feature runs below I set `Organization.setupCompletedAt` by SQL for one test org. This replaces the dev-only session fixture for the identity checks but not the wizard (decision 4).

## Task 4: Original features in a real browser
Session = the SSO-created remix test user, Postmill at `https://social.smartvid.test:5601`, backend on its own origin. No AI or provider key was configured anywhere.

| Feature | Result | What was done / what blocks |
|---|---|---|
| Designer | **PASS** | New Photo, Instagram Post 1080x1080, rectangle and text layer ("SmartVideo e2e headline"), Layers panel, Save, "Design saved", `POST /media/designs` 201 (`t4-d*`) |
| AI Designer UI shell | **PASS (gated)** | Page loads and the socket connects once the backend is on its own origin. "Start designing" shows "AI Designer isn't configured for this workspace. The following model default(s) are missing: vision, high-reasoning, low-reasoning, image generation (text-to-image)". No AI call, 0 provider rows, 0 sessions (`t4-ai*`). The wording is not "needs your OpenAI key" but the gate behaves as intended |
| Creative Suite (`/media` hub) | **PASS / BLOCKED** | Hub shows "No AI studios connected - Add a provider key"; Render queue page renders empty; `/media/openai` shows "Configure OpenAI". Stock Icons search: "Couldn't reach Iconify" (BLOCKED, external host). Stock photos, stickers, audio, video, vectors and every AI studio need external providers or keys: NOT RUN |
| Native video editor | **PASS** (render execution NOT RUN) | New Video, Landscape and Feed Video designs, rectangle and text clips on the timeline, playhead advances on Space, Save, Export menu ("Save to Files / Create Post / Sell Design"), Export dialog (MP4/WebM/GIF/WebP), Render Video dialog, "Start Render": backend logged `Enqueued video render job ...`, the dialog shows "Rendering Video, Processing 0%". The job never progresses: execution needs Inngest, a worker, Chromium and ffmpeg, none present (`USE_INNGEST=false`). `t4-v*` |
| Composer | **PASS** | Opens from a calendar slot with the planning date `12/17/2026 10:00 AM UTC` prefilled, channel selection, editor, preview, "Save as" menu (`t4-c5`, `t4-c6`, `t4-c7`) |
| Calendar draft | **PASS** | "Save as draft" -> "Added successfully"; the draft shows in the week view at Thursday 10:00 (`t4-c8`). DB: one `Post`, `state=DRAFT`, `publishDate=2026-12-17 10:00`. No job: `InngestFunctionRun` 0 rows, no queue keys in Redis (only throttler counters and the render payload), and the backend logged "USE_INNGEST is not enabled - post scheduling events are being skipped (no-op)" (`data/t4-db-state.txt`) |
| Publish gate (patch 0001) | **PASS** (function level) | The compiled `createFunctions` registers 29 functions; the unfiltered list has 74 and the 45 removed are `missing-post-finder`, `autopost-process` and every `post-publish-*` (`data/t4-inngest-filter.txt`). With `SMARTVIDEO_ALLOWED_SOCIAL_PROVIDERS` empty no channel can be added (Add Channel dialog is empty, `t4-c3`). **Limits:** the "Add to Calendar" and "Post now" buttons are still present in the upstream composer UI; I did not click them. Execution is prevented by the missing functions, not by hiding the buttons, and I did not run a live Inngest to show a queued post stays unpublished |
| Campaigns | **PASS** | New Campaign dialog, name "E2E Winter Campaign", Create -> "Campaign created", listed with 0 posts (`t4-o1..o3`) |
| Brand settings | **PASS** | Brand Studio, Create Brand, name "E2E Brand", Save -> "Brand created", listed with DEFAULT, Edit, Delete (`t4-o4..o8`). Voice/knowledge/AI generation steps NOT RUN (need AI) |
| Analytics | **PASS** (renders) | Overview, Channels, Insights (Best time grid shows the planned draft: "Thu 10a ... 1 posts, low confidence"), Links, Watchlist, Usage tabs all render. No data: "No analytics data collected yet. Ensure the collection workflow is enabled." Collection needs a provider and Inngest: NOT RUN (`t4-a-*`) |
| Inbox | **PASS** (renders) | Filters, "Sync now" works against zero channels and shows "No replies found" (`t4-i1`). Real replies need a provider: NOT RUN |

Note on the Add Channel / list behaviour: `integrations:list:<org>` is cached in Redis; an integration inserted after a first empty read stays invisible until the cache key is deleted (I deleted it by hand once).

Other observations: the backend must be on its own origin for the AI Designer (socket.io client builds `io(<backendUrl>/ai-designer)`; with `NEXT_PUBLIC_BACKEND_URL=https://host/api` the namespace becomes `/api/ai-designer` and the server answers `Invalid namespace`). WebSocket upgrade requests to the backend returned 400 in this rig (also with `curl` directly); socket.io worked on long polling. Not investigated. Backend logs warn that `INNGEST_EVENT_KEY`, `INNGEST_SIGNING_KEY` and `ENCRYPTION_KEY` are unset (tokens are then keyed from `JWT_SECRET`); a production deployment should set `ENCRYPTION_KEY`.

## Decisions for the coordinator
1. Next.js 16.4.2 triggers the registry advisory nudge on first build. Upgrading changes the pinned upstream dependency set; not done.
2. In-memory replay guard is shipped in the broker. It is correct for one instance. A multi-instance or serverless broker needs a shared store or sticky routing before it can be called replay-safe.
3. Disable open registration in production (`DISABLE_REGISTRATION=true`), otherwise the SSO landing page also offers e-mail sign-up.
4. Postmill's setup wizard blocks SSO users until a customer AI key is entered; the first-login "Company" prompt and the popup click are also unavoidable today. Decide whether to patch the wizard or pre-provision organizations.
   **Update 2026-12-17:** decided and patched: carried patch `0006-smartvideo-seamless-login` (`SMARTVIDEO_SSO=1`) removes the popup click, the Company prompt and the wizard gate for SSO customers. See `../seamless-login/README.md` (real Chromium on the local rig; live Clerk not verified). The text above is the finding as it stood on 2026-12-16 and is kept as written.
5. `NEXT_PUBLIC_BACKEND_URL` and `SMARTVIDEO_FRAME_ANCESTORS` are build-time; the container image must be built per environment, or the backend/frame origins must be fixed in advance. The backend needs its own origin.
6. `docs/postmill/DATABASE_MIGRATIONS.md` says to mark three upstream migrations as applied (`0_init`, `20260629151301_campaign_metadata`, `20260629183542_org_default_model`), but the snapshot has more than 45 migration directories (through `20261204182512_template_store_submissions`). Not exercised here (I used the reviewed baseline, not `prisma migrate`), but the instruction looks incomplete if Prisma migrate history is ever used. The `psql` runs also print "already a transaction in progress" because the migration SQL has its own BEGIN/COMMIT while the script uses `-1`; harmless here.
7. `remix-new-editor/vendor/postmill/apps/frontend/public/magic.svg` is stored with LF (remix `.gitattributes` has `* text=auto eol=lf`); upstream and `OpenHiggsBolt` keep CRLF (7 bytes). Build is unaffected, but `vendor/postmill` is therefore not byte-verbatim in remix. Consider `vendor/postmill/** -text` in remix `.gitattributes`.
8. Not measured or not run: hosting cost/idle behaviour, live Inngest, any live provider (AI, stock, social, MuAPI), cross-site iframe cookies under third-party-cookie blocking, the approvals migration, apps `commands`/`sdk`/`extension` test suites.

## Files
- `screenshots/`: one PNG per step (names above); duplicates removed.
- `data/`: JSON results of each browser script, `t3-db-identities.txt`, `t4-db-state.txt`, `t4-inngest-filter.txt`.
- `logs/`: trimmed build, test-summary, backend, frontend, broker, edge, Clerk-simulator and host-simulator logs (no secrets; throwaway keys were generated per run and are not stored).
- Repo changes made for this run: `services/postmill/patches/0004-smartvideo-frame-ancestors.patch`; broker replay guard (`services/postmill/broker/src/tokens.mjs`, `server.mjs`, `test/broker.test.mjs`); docs `DEPLOYMENT_CONFIGURATION.md` and `AUTHENTICATION_AND_SSO.md`; this folder. All identical in both repositories.
