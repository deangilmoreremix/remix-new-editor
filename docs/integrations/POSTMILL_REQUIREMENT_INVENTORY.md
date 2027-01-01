# Postmill integration: requirement inventory and status

Shared by `remix-new-editor` (base branch `develop`) and `OpenHiggsBolt` (base branch `main`). Kept identical in both.
Written 2026-12-16 from the working trees, not from earlier summaries.

## Ground truth at the start of this work
- **No Postmill source existed in either repository** (no `vendor/postmill`, composer, calendar, agents, Openverse function, adapter or migration; no Postmill commits). An earlier summary claiming a finished port did not match the repositories and is not evidence.
- Upstream: https://github.com/postmill-ai/postmill-app, pinned to **`28dbf3bccfe7448d74ab8904d038b664fdd67379`** (v2.0.0; previously `21505377e1fdb4560b26856d86c9ab19465953c4`, v1.6.0). Same pin in both repos.
- Upstream is a pnpm monorepo (`apps/backend` NestJS, `apps/frontend` Next 16, `apps/extension`, `apps/sdk`, `apps/commands`, `libraries/*`), about 4,400 TypeScript files.
- **License: AGPL-3.0** (upstream also asks contributors for a CLA). The owner confirmed on 2026-12-16 that SmartVideo holds a license or accepts the AGPL terms for this use. The written basis (commercial license or AGPL acceptance) must be recorded here before any production deploy: `LICENSE BASIS: Project owner has confirmed authorization to use the upstream Postmill source code for the intended SmartVideo integration.`.
- Stack differences: OpenHiggsBolt is Next 15 + React 19; remix-new-editor is a Vite SPA + Netlify functions + a `_personalization` Next-style route bundle.

## Classification key
E-R existing and reusable · E-I existing but incomplete · E-V existing, awaiting live verification · PM port required (original Postmill source) · NEW new SmartVideo integration · BLOCKED · EXCL explicitly excluded

## Requirements (both repos unless noted)
| # | Requirement | Class | Notes / where |
|---|---|---|---|
| 1 | Pin upstream commit in both | **Done** | Verbatim snapshot in `vendor/postmill` (5,142 files, byte-verified), same SHA in both repos |
| 2 | Browser video rendering (`webExport.ts`) | E-R | Both repos; single-slot renderer returns `busy`; cancel + settle grace exist |
| 2a | Bulk render coordinator (sequential/bounded) | NEW | Not built. Must queue behind `claimRenderSlot`, never concurrent |
| 2b | Text alignment and preview/export parity | E-I | Tracker: PM-15-19 compares code paths only, no pixel diff of live preview vs export |
| 3 | Bulk business discovery (tiers 30/100/250/500) | E-R / E-V | Drainer does not render. Live Scrapling and Beam scale-to-zero (PM-16-33) unverified |
| 3a | Link saved business profiles to Postmill Bulk Create | NEW | Needs the imported Bulk Create first |
| 4 | Original Postmill Bulk Create | PM | Not imported |
| 4a | SmartVideo video output adapter for Bulk Create | NEW | Depends on 2a and 4 |
| 5a | Free Personalization mode (zero paid calls) | E-V | Exists; zero-paid-call proof not yet captured |
| 5b | Hybrid AI mode (generate shared asset once) | E-I | MuAPI exists; no dedupe/request-count proof |
| 5c | Full AI mode (cost estimate, budget cap, authorization) | E-I | Verify against existing entitlement and spend UI |
| 6 | Reuse MuAPI social publishing | E-R | `src/lib/socialPublishing.js`, `SocialPublishModal`; auth fix in #544 |
| 6a | Postmill provider framework adapted to it; no auto-publish | PM + NEW | Adapter not built |
| 7 | Openverse in existing stock providers | **Done, backend only** | `netlify/functions/openverse.js` + `/api/openverse/*` redirect + 5 passing tests in remix-new-editor. Files copied to OpenHiggsBolt, **tests not run there (no node_modules)**. Frontend picker (images and audio, provenance display, import into projects) not built |
| 7a | Pexels and Pixabay stay operational | E-V | Unit tests pass (12/12 with Openverse); no live calls made |
| 8 | Video Outreach, Video Pages, editor, thumbnails, tracking | E-R | Preserve. Re-check latest status of PRs #546/#549/#544 and #390/#397/#400 before touching |
| 9 | Full original Postmill port (frontend, backend, composer, calendar, agents, MCP, Designer, Creative Suite, brand, inbox, analytics, settings) | PM | Not started. Largest item; see Blockers |
| 10 | Fix unresolved integration issues | E-I | Text alignment, fonts, codec limits, bulk concurrency, batch recovery, Scrapling, Beam, account isolation, entitlements: see tracker rows |

## The 26 completion tests
| Test | Status |
|---|---|
| 1 Run original Postmill frontend | Not run (source not imported) |
| 2 Source provenance per subsystem | Not started |
| 3-4 Real CSV/TSV import, static Bulk Create | Not run (needs 4) |
| 5-6 Import saved business profiles, map to layers | Not run |
| 7-8 Ten editable projects, ten playable MP4s | Not run |
| 9 Zero paid generation calls in Free Mode | Not run |
| 10-11 Brand/CTA alignment, audio in exports | Partly: tracker PM-05-15/PM-15-13 export_verified on a fixture business, headless Chromium (Opus audio) |
| 12-14 100-business projects, batch render, MP4 vs project counts | Not run |
| 15-16 Hybrid reuse, cancel and selective retry | Not run |
| 17 Real Openverse image/audio imports | Not run (proxy only; needs network key policy and picker UI) |
| 18 Pexels/Pixabay still work | Unit tests only |
| 19 Postmill drafts from videos | Not run |
| 20 Authorized MuAPI publish | BLOCKED until a test account and explicit approval |
| 21 Calendar dates never trigger publishing | Not run (calendar not imported) |
| 22 Postmill agents use SmartVideo tools | Not run |
| 23-24 editor Video Pages, entitlements | Not run |
| 25 Production builds and regressions | Not run for this change set |
| 26 Cross-repo parity | `netlify/functions` Openverse files identical; rest pending |

## Blockers and external gates (nothing here has been run)
- Live Beam redeploy and scale-to-zero evidence; live Scrapling runs on real websites; two-account approval test; 100-business live campaign inside a compute budget; live dubbing/lip-sync (spends credits); headed-browser walkthrough (from `docs/personalization/FINAL_VERIFICATION_REPORT.md`).
- Live MuAPI/Openverse tokens and QA-account sign-in need explicit owner approval before use. Paid generation and publishing are never run without it.
- Upstream Postmill's own stack (NestJS, Prisma, Redis, Temporal, its own auth and DB) cannot be dropped "verbatim" into either app: it needs to run as its own service, or be ported module by module behind adapters. That architecture decision comes next.

## Update 2026-12-16 (architecture approved: one shared Postmill service)
See `POSTMILL_SHARED_SERVICE_ARCHITECTURE.md`. New and changed status:
- Original Postmill built and run locally (frontend, backend, Postgres+pgvector, Redis): **verified locally**, not deployed.
- SSO broker (`services/postmill/broker`) + real-Postmill login test: **verified with a simulated host app**; host-side Clerk handoff **not built**.
- Publish gate (carried patch): **verified on the running app**; MuAPI provider and approval flow **not built**.
- Bulk render coordinator (`bulkRenderQueue.ts`): built, 7 tests pass in both repos; not yet wired to Bulk Create.
- Still not started: hosting evaluation, database placement, MuAPI provider, agents' SmartVideo tools, Bulk Create adapter, Openverse picker, `social.smartvid.app`.
