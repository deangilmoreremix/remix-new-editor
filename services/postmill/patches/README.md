# SmartVideo patches on Postmill (carried outside `vendor/postmill`)

> **PARTIAL SET. Do not mistake this for the finished v2.0.0 patch set.** The move from upstream v1.6.0 (`21505377`) to v2.0.0 (`28dbf3bc`) is in progress (see `docs/postmill/V2_MOVE_STATUS.md`). Slice B1 rebased the eight patches below onto pristine v2.0.0; slice B2a re-ported 0003 and slice B2b re-ported 0009 (below). The two that still carry v1.6.0 line numbers and semantics are parked, verbatim and **never applied**, in `pending-v2/`:
>
> | Parked in `pending-v2/` | Slice | Why it is not applied yet |
> |---|---|---|
> | (nothing: 0006 was returned in slice B3a, see the apply order below and `docs/postmill/SSO_SECURITY_REVIEW.md`) | B3a | done |
> | `0007-smartvideo-smartsocial-brand.patch` | B3 | 3 hunks reject; the brand layer (`../brand/apply-brand.mjs`) fails on the removed `setup_intro_2` key and v2.0.0 has 58 more "Postmill" strings |
>
> Consequences while the set is partial: `apply-patches.sh` applies only the top-level `*.patch` files and prints a "PARTIAL patch set" note; the brand layer needs 0007, so it runs only when you do **not** set `SMARTVIDEO_SKIP_BRAND=1` and it will fail until 0007 is back. Use `SMARTVIDEO_SKIP_BRAND=1` only while 0007 is pending. A container built from this tree (`deploy/Dockerfile`) therefore fails at the brand step on purpose. Nothing from this branch is deployed.

## Apply order and numbering

`apply-patches.sh` applies `patches/*.patch` in byte (glob) order, with `patch -p1 -F0` (no fuzz; a patch that needs fuzz fails). Each patch is generated against the tree produced by the patches before it, so every one applies with zero offset.

| Order | File | What it does |
|---|---|---|
| 1 | `0001-smartvideo-publish-gate.patch` | Closed allow-list of Inngest function ids (`apps/backend/src/inngest/functions/smartvideo-function-gate.ts`): only reviewed ids register; `post-publish-*`, `autopost-process`, `missing-post-finder`, `post-import-published` and `payments-renewal-reminders` never do; an unreviewed id is not registered and `smartvideo-function-gate.spec.ts` fails. Social provider registry empty unless `SMARTVIDEO_ALLOWED_SOCIAL_PROVIDERS` names a provider. |
| 2 | `0002-postmill-pgvector-qualified.patch` | pgvector references qualified with `extensions.`; no runtime DDL (the table comes from the reviewed migration). |
| 3 | `0002-smartvideo-bulk-create-video-i18n.patch` | The 40 `designer_bulk_*` keys the dialog's `t('key','fallback')` calls use, added to the `en` catalog and (as the English text, for key parity) to the 15 other catalogs. v2.0.0's `i18n-guard.spec.ts` now fails on any used key missing from `en`; kept separate so `0002-...-output` stays limited to the dialog and the three `bulk-video/` files (bridge `patch.test.ts` asserts that). Sorts before `-output`; independent of it. |
| 3b | `0002-smartvideo-bulk-create-video-output.patch` | Bulk Create dialog video output over the rendering bridge (`bulk-video/`); the Static PNG path stays the default and unchanged. Shared files are kept identical to `services/postmill/bridge/src` by `bridge/scripts/patchSync.mjs`. |
| 3c | `0003-smartvideo-agent-tools-hook.patch` | Optional agent-tools hook, OFF unless `SMARTVIDEO_AGENT_TOOLS_MODULE` is set. Re-ported in B2a for v2.0.0's fail-closed tool permissions: each hook tool must declare a policy (`read`/`write`/`paid` class plus the permission it needs, registered through `registerExternalToolPolicy` in `tool-permissions.ts`), is guarded by `checkAuth` + `requireToolPermission`, wrapped by the firewall and the comms gate (write tools parked for approval), and a publishing class, a missing policy or a name collision is a load error. Contract: `docs/postmill/AGENT_TOOLS_HOOK.md`. |
| 4 | `0004-smartvideo-frame-ancestors.patch` | `frame-ancestors` from `SMARTVIDEO_FRAME_ANCESTORS` (build time), `'none'` otherwise. |
| 5 | `0005-smartvideo-scale-to-zero-schedules.patch` | With `SMARTVIDEO_SCALE_TO_ZERO=1`: no minutely/hourly Inngest jobs, event-driven media sweep from all three media-job creation paths. Depends on the gate module from 0001. |
| 5b | `0006-smartvideo-seamless-login.patch` | `SMARTVIDEO_SSO=1`: no Postmill login/register/forgot page. A host-signed handoff (verified by the broker, single use, Redis) becomes a Postmill user/org keyed by (host app, Clerk user id) inside `AuthService.checkExists` through v2.0.0's single-use provider login ticket; `emailVerified` comes from the broker (the host only signs for a Clerk-verified email); the org is created with `setupCompletedAt` (no setup wizard); absolute session cap `SMARTVIDEO_SSO_SESSION_SECONDS` (default 8 h, never extended by refresh or the middleware); the native auth routes (register, login, forgot, forgot-return, activate, verify-email, resend-activation, native oauth exists, oauth-mobile-callback, email-verification, change-password) and every non-GENERIC oauth provider answer 404; frontend `/auth/*` pages bounce to the SSO start; logout goes to the broker `/sso/logout` and back to the host. Specs inside the patch. Sorts after 0005 and before 0007/0008. Review: `docs/postmill/SSO_SECURITY_REVIEW.md`. |
| 6 | `0008-smartvideo-channel-sync.patch` | MuAPI channel sync into `integrationList` (`/smartvideo/channels/sync`). |
| 6b | `0009-smartvideo-bluesky-native.patch` | Bluesky (`libraries/providers/bluesky`) is the only native social provider, and it can only publish through `POST /smartvideo/publish/now` with a host-signed, single-use Ed25519 approval (Redis `SET NX`, fail closed). Re-ported in B2b onto v2.0.0: agent traffic keeps v2's channel transport but only to approved Bluesky hosts with redirects refused; every provider write (`post`, `comment`, `replyToComment`, `likeComment`, `deletePost`, plugs) calls `requireApprovedNativePublish`; remote delete of a published Bluesky post is reported unavailable (local delete only); the connect form has handle + app password only (v2's credentials route replaces the old connect handoff). Review: `docs/postmill/BLUESKY_SECURITY_REVIEW.md`. |
| 7 | `0010-smartvideo-calendar-share-switch.patch` | `SMARTVIDEO_CALENDAR_SHARE=1` switch; calendar sharing routes answer 404 unless set. |

Numbering: existing numbers are kept so history and the muapi/bridge tests that name them stay valid (0002 has two files that sort `postmill` before `smartvideo`). The new switch is `0010`, not a reused or inserted number: it sorts after `0009`, so adding 0006/0007 back later cannot change the order of what already applies. It touches only the two calendar-share controllers and a new file, so it is independent of 0009.

Patches 0008 and 0002-bulk are kept in the `diff -ruN` / `diff --git` layouts that `muapi/test/channelsPatch.test.ts`, `bridge/test/channelSyncPatch.test.ts` and `bridge/scripts/patchSync.mjs` parse; do not regenerate them with another diff format.

## Rebasing a patch (how B1 did it)

1. Fresh `git archive` of the target upstream tag into a scratch dir under git (`* -text` attributes), commit as `base`.
2. Apply patches in order; for each, fix rejects by hand against the new upstream text, commit, and export `git diff HEAD~1 HEAD` as the new patch (strip `index` lines for 0002-bulk; use `diff -ruN a b` for 0008).
3. `SMARTVIDEO_SKIP_BRAND=1 bash services/postmill/apply-patches.sh <fresh copy of vendor/postmill>` must print no `offset`, `fuzz` or `FAILED`; the test `services/postmill/brand/test/brand.test.mjs` ("PARTIAL SET") asserts it.
4. Build and run the specs of everything touched; list the registry (`docs/postmill/evidence/v2-b1/`).
