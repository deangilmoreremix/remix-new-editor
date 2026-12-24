# Evidence: shared native gate (patches 0022 and 0023)

What this proves, honestly. Nothing here is live. Every enabled provider stays **Implemented but unverified** until the owner runs the steps in
`docs/postmill/PLATFORM_COVERAGE.md` section (g) against a real instance.

Patched tree under test: upstream Postmill v2.0.0 (`28dbf3bccfe7448d74ab8904d038b664fdd67379`) + patches 0001-0023 + brand, applied to fresh copies
with `bash services/postmill/apply-patches.sh` under `patch -F0`: zero rejects, zero fuzz, zero offset, two copies byte-identical. Baseline for the
per-test comparison: the same tree with 0001-0021 only.

## Evidence classes

| Class | What | Where |
| --- | --- | --- |
| Unit / spec | Postmill vitest suites (kernel, nestjs-libraries, backend, frontend, provider packages) and host suites | `results/per-test-comparison.*`, `results/host-node-test.txt` |
| Fake server | Spec-level fake Mastodon instance (`FakeMastodonInstance` fixture), hostile instance-URL matrix, seam-cannot-be-enabled test | in patch 0023 (`mastodon-security.spec.ts`, family specs) |
| Built backend | The built backend (`nest build`) against a local fake instance, throwaway Postgres 16 and Redis, forged JWTs, throwaway Ed25519 host key: 85 live checks | `results/live-drive.txt`, `scripts/drive-mastodon.cjs` |
| Browser | Real headless Chromium against the built frontend and backend; simulated host page (real approval dialog and signer): 22 checks, plus 4 locales | `results/browser.txt`, `results/locales.txt`, `screenshots/` |
| Parity | Route / provider / Inngest / agent-tool introspection of the two built backends | `results/parity-diff.json` |
| Live provider | **None** | - |

## Results

- Classification: 45 upstream social modules, all classified. enabled 6 (bluesky, telegram, mastodon, gotosocial, akkoma, friendica), eligible-pending-tests 10,
  blocked 22, unsupported 7. A spec fails if a registered provider contradicts its row or a new upstream provider is unclassified.
- Backend `nest build` exit 0, frontend `next build` exit 0.
- Built-backend drive: 85/85 checks. Includes connect through the existing flow (app registered on the instance, no developer app), org-scoped encrypted
  credentials (org A and org B get separate rows), approvals (missing, wrong hash, wrong org, wrong user, wrong provider, wrong account, wrong post, forged,
  expired, tampered, replayed: all refused and nothing sent), exactly one status for a valid approval, reply/comment/like/delete refused, schedule / future /
  past / repeat rows send nothing after 6 s, 12 hostile instance URLs refused before any request, other providers of the table not registered, no token in
  any response or log.
- Browser: Add Channel lists exactly Akkoma, Bluesky, Friendica, GoToSocial, Mastodon, Telegram (en, de, ar RTL, ja); hostile address refused in the dialog
  with the server message; guided authorize to the fake instance; connected channel in the composer; Plan creates a planning row and sends nothing;
  declined approval leaves a planning row and sends nothing; approved approval sends exactly one status; planning labels intact.
- Per-test comparison (`results/per-test-comparison.txt`): Telegram 264/264 and Bluesky package 159/159 unchanged; Gotosocial / Akkoma / Friendica packages
  unchanged; Mastodon package 10 -> 20. The first full run found 9 nl, 7 be, 1 fe and 4 kernel tests "passed before, not now"; they fall into three groups:
  (1) test names that embed a timestamp or an absolute tree path (design-share, calendar-share, file.access, auth.service, linkedin-base): artefacts of the name
  matching, the tests pass; (2) assertions that were the intended change and were rewritten in 0022/0023 (`smartvideo-native-gate.spec` registration is now
  table-driven; `integration.manager.spec` expected list; `social.comments.native-reply.spec`, `native-publish-now.spec`, kernel `social-delete.adapters.spec`
  treat `misskey` as the non-native example); (3) two Mastodon package tests that asserted the removed "fall back to mastodon.social" / "ignore undecryptable
  blob" behaviour: the hardened base never falls back to a default host. After the fixes the re-runs were green: nl social-comments 301/301 (includes the new
  like-guard tests), fe 47/47, kernel 47/47. The only failing test in both trees is the pre-existing `template-store.controller.spec` (ENOENT).
- Host suites after the last change: muapi 20 files / 239 tests, host-core 59, bridge 251, `node --test` db/brand/hook/deploy/broker 89 pass 0 fail.
- Parity (`results/parity-diff.json`): the baseline build is older than 0021, so Telegram appears in the diff as well. Provider set = the table's enabled set exactly
  (six social providers); Inngest function ids identical (22 = 22, no trigger changes); agent tool keys identical (37); `integrationSchema` description lists the
  enabled platforms; outward-tool guards and the MCP exposure are unchanged. New routes are only the 0021 Telegram routes.

## Rig-only parts (never shipped, not part of any patch)

- `scripts/preload.cjs`: lets the built backend reach the fake instance on 127.0.0.1:8811 (overrides the protected instance-origin resolver for exactly
  that origin, accepts the rig http origin in the external-URL validator, supplies an https placeholder for the redirect URI) and `SSRF_ALLOWED_PRIVATE_CIDRS`
  for loopback. The production class refuses http, IP literals and ports and has no environment switch; a test in the patch proves it.
- The host page is simulated (real approval dialog, real signer, a fixed person id instead of Clerk). The session is a forged cookie. The frontend was built
  with `NEXT_PUBLIC_SMARTVIDEO_BRIDGE_HOSTS` pointing at the two local host simulators.

## Not verified

- No live Mastodon, GoToSocial, Akkoma, Friendica, Bluesky or Telegram server was contacted. Real instance behaviour (rate limits, media rules, version
  differences, the actual authorize page, instance-specific character limits) is untested.
- DNS rebinding is covered by mocked resolvers only; the redirect-to-private-host cases by the fake server only.
- The hostname flow was driven against a fake over loopback http via the rig preload; the production path (https, port 443, public name) was not exercised end to end.
- Redis-down behaviour of the single-use approval store, and one account / credential being connected in two organizations at once (isolated per row; no global exclusivity), are not proven here.
- Media upload to a Mastodon-family instance is covered by the shared fixture only. Friendica, Akkoma and GoToSocial were exercised through their package specs and the shared
  base, not driven separately in the built backend (the drive uses Mastodon; the table, registration and gate are the same code path for the family).
- Misskey / Sharkey, Pixelfed, WordPress, Matrix, Discourse, Dev.to, Hashnode, Medium, LINE remain `eligible-pending-tests` and are not registered. PeerTube, Lemmy, Listmonk,
  Nostr, Skool, Odysee, Moltbook are unsupported; the eight MuAPI platforms and the other developer-app providers are blocked.
- MuAPI behaviour was not changed or tested live.
