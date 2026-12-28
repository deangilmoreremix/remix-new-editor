# Blockers and gates

> Written 2026-12-16 from the working trees. `remix-new-editor` HEAD `2fa5d8d8513e942d1ce16b63e30b8a0d06e1c0ab` (base `develop`), `OpenHiggsBolt` HEAD `b73133338bcc996636db47b12de9f19f0b207fae` (base `main`); later commits supersede these SHAs, use `git log`. Pinned upstream: `postmill-ai/postmill-app` `21505377e1fdb4560b26856d86c9ab19465953c4` (v1.6.0). This file is identical in both repositories; host-specific facts are in clearly labelled rows or sections. Statuses follow the ladder in `scripts/postmill-tracker-verify.mjs`; where nothing was run, the document says so.

| # | Blocker | Blocks | Needed to clear |
|---|---|---|---|
| 1 | Nothing is deployed; hosting runtime undecided and unmeasured | PM-02, 04-12, 33, 34; every live test | Owner decision on host; budget; evaluation of WebSocket, cold start, shutdown |
| 2 | Database baseline not applied to Supabase | any real Postmill run on shared data | Owner approval of `00_prepare_postmill.sql` and the baseline (`POSTMILL_APPROVED_MIGRATION` hash), recorded in `DATABASE_MIGRATIONS.md` |
| 3 | No QA accounts or approval to use live Clerk, MuAPI, Openverse token, Supabase | PM-04, 05, 10, 19-22, Openverse real imports | Explicit owner approval and test accounts |
| 4 | Paid generation and publishing never run without approval | Hybrid/Full AI proofs (PM-19, 20), PM-10 | Approval, a spend ceiling, a test social account |
| 5 | MuAPI exposes no scheduling parameter in the wrappers read | Calendar semantics (PM-08, 09) | Confirm MuAPI capability or build a SmartVideo-owned scheduler behind approval |
| 6 | Upstream Bulk Create rejects video designs | Original Bulk Create producing MP4s | Adapter wiring (not built) |
| 7 | MuAPI provider adapter for Postmill's ProviderKernel not built | PM-10, 11, 12, 20 | Engineering work |
| 8 | Handoff replay protection and session re-validation missing | production SSO | Engineering work (`AUTHENTICATION_AND_SSO.md`) |
| 9 | Live Scrapling runs, Beam scale-to-zero, two-account approval test, 100-business campaign, live dubbing/lip-sync, headed-browser walkthrough | PM-18, 28 and earlier SmartVideo checks | From `docs/integrations/POSTMILL_REQUIREMENT_INVENTORY.md`: none run |
| 10 | Pinned Next.js 16.4.2 has a reported vulnerability | production hardening | Owner decision on diverging from the verbatim snapshot |
| 11 | AGPL compliance plan for the patched running service | any public deployment | Owner/legal decision; licence basis statement exists, source-offer plan does not |
| 12 | No `env.example`, no container build recipe for the patched service | deployment | Engineering work |
| 13 | ~~OHB has no real-renderer evidence~~ resolved on a local rig | PM-17 for OHB | Done locally: `evidence/pm17-ohb/` (original dialog, real renderer, 10 MP4s). Still fake: upload sink, signing key, Postmill login. Production wiring and live providers remain unverified |

Blockers are about gates and missing work; none was bypassed or simulated to look complete.
