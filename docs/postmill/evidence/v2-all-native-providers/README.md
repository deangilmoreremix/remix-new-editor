# Evidence: all eligible direct-auth providers (patch 0024)

What this proves, honestly. Nothing here is live. Every enabled provider stays **Implemented but unverified** until the owner runs the steps in
`docs/postmill/PLATFORM_COVERAGE.md` section (g) against a real service.

Patched tree under test: upstream Postmill v2.0.0 (`28dbf3bccfe7448d74ab8904d038b664fdd67379`) + patches 0001-0024 + brand, applied to fresh copies with
`bash services/postmill/apply-patches.sh` under `patch -F0`: zero rejects, zero fuzz, zero offset, copies byte-identical. Baseline for the per-test
comparison: the same tree with 0001-0023 only.

## Evidence classes

| Class | What | Where |
| --- | --- | --- |
| Unit / spec | Postmill vitest suites (kernel, nestjs-libraries, backend, frontend, every provider package) and the host suites | `results/per-test-comparison.txt`, `results/host-vitest.txt`, `results/host-node-test.txt` |
| Fake server (spec level) | Per-provider `hardening.spec.ts` built on the shared conformance kit (`describeNativeConformance`), `misskey-fake-server.spec.ts`, hostile instance-address matrices | inside patch 0024 |
| Built backend | The built backend (`nest build`) driven over HTTP against ONE local fake server for ten providers, throwaway Postgres 16 and Redis, forged JWTs, throwaway Ed25519 host key: 428 checks | `results/live-drive.txt`, `scripts/drive-all.cjs`, `scripts/fake-all.cjs` |
| Browser | Real headless Chromium against the built frontend and backend, SIMULATED host page (real approval dialog and signer): 30 connect checks, 48 composer/approval checks, 44 locale checks | `results/browser-connect.txt`, `results/browser-publish.txt`, `results/locales.txt`, `screenshots/` |
| Parity | Route / provider / Inngest / agent-tool introspection of the two built backends | `results/parity-diff.json` |
| Live provider | **None** | - |

## Results

- Classification: 45 upstream social modules, all classified. enabled 16 (bluesky, telegram, mastodon, gotosocial, akkoma, friendica, misskey, sharkey,
  pixelfed, wordpress, matrix, discourse, devto, hashnode, medium, line), eligible-pending-tests 0, blocked 22, unsupported 7. A spec fails if a registered
  provider contradicts its row, if an enabled provider's operations are not behind the gate, or if a new upstream provider is unclassified.
- Builds: backend `nest build` exit 0, frontend `next build` exit 0 (branded tree).
- Per-test comparison (0001..0023 baseline vs 0001..0024): 32,197 common tests, 32,115 passed in both, 49 skipped in both, 33 failing in both, **0 passed before
  and not now**, 0 failed before and passed now; 944 tests only in the patched tree (all passing), 13 only in the baseline (name embeds a timestamp or tree
  path: 8; intended rewrites: 5, listed with the reason in `results/per-test-comparison.txt`). The 33 failing in both: backend `template-store.controller.spec`
  (ENOENT, fails on pristine v2.0.0 too) and 32 frontend tests that assert the brand name and fail only in the unbranded comparison tree; in the branded tree the
  frontend suite is 9105 passed, 0 failed. Telegram 264/264, Bluesky 159/159, Mastodon 20/20, Akkoma, Friendica and GoToSocial unchanged.
- Totals (patched): nestjs-libraries 14,301 passed + 39 skipped (14,340); kernel 2,938 passed; backend 2,955 passed + 1 pre-existing failure (2,956); frontend 9,105
  passed in the branded tree. New provider packages: misskey 43, sharkey 7, pixelfed 78, wordpress 117, matrix 95 passed + 3 skipped, discourse 93, devto 50,
  medium 48, hashnode 84, line 61.
- Host suites (run in remix-new-editor; the files are shared): muapi 20 files / 242 tests, host-core 4 / 59, bridge 12 / 251, `node --test` db/brand/hook/deploy/broker 89
  pass 0 fail (the brand test applies the whole 0001..0024 set). Tracker verifier exits 0 in both repositories.
- Built-backend drive: 428/428. Registry equals the table's enabled set; hostile Misskey, Pixelfed, WordPress, Matrix and Discourse addresses refused with zero
  requests reaching the fake; connect per auth family (MiAuth for misskey and sharkey; credentials for pixelfed, wordpress, matrix, discourse, devto, medium,
  hashnode; own channel token through Settings for line) for org A and org B with separate rows; credentials not stored in plaintext and absent from every
  response, list, sync and log; per provider: no approval is 403, wrong hash / org / person / expired / provider / channel / post / forged approvals refused, changed
  text refused, exactly one write with the channel's own credential and the approved text, replay refused, org B publishes through its own row, org A cannot use
  org B's channel, reply / comment / like refused, remote delete 409, schedule / future / past rows send nothing; peertube, lemmy, nostr, skool, listmonk,
  odysee, moltbook, x, youtube and discord have no connect route.
- Browser (Chromium): Add Channel lists exactly the 15 tile providers plus the LINE "Settings > Channels" panel (en, ar RTL, de, ja); the connect form renders for every new
  family (1 to 4 fields); MiAuth: Connect sends the browser to the instance permission page asking only write notes/drive and read account, and the callback
  completes the existing flow; the six field/token forms submit and connect one channel each; LINE is connected through Settings > Channels with the explicit broadcast
  warning; no credential on any page or URL. Composer, Plan (adds a planning row, sends nothing), decline (Not published, nothing sent) and approve (success toast,
  exactly one request with the approved text, row PUBLISHED) were driven for **misskey, matrix, discourse and line**.
- Parity (`results/parity-diff.json`, 0001..0023 build vs 0001..0024 build, same environment): routes identical (760 = 760 with scale-to-zero off; no route added or removed);
  providers: only the ten new ones added; Inngest function ids and triggers identical (22 = 22 in the like-for-like scale-to-zero run; the full build lists 29 ids; patch 0024 touches no Inngest file);
  agent tool keys identical (37); the only tool difference is the `integrationSchema` platform description, and the publishing instructions list the enabled set; outward-tool
  guards and MCP exposure unchanged.

## Defects found and fixed during this slice

- Spec seams: per-provider fixed-host adapters needed a protected `apiOrigin()` seam that is production-impossible (arguments refused when `NODE_ENV=production`); a spec pins that exactly one definition exists.
- Deploy test lists contradicted the newly enabled ids and were updated; the native-gate backend spec counted other providers wrongly (fixed).
- Rig-only: shared fake user id collided between Misskey and Sharkey; host contract rejects http media (rig uses an https name rewritten by the preload); the simulated host bundle had to be rebuilt from the current host files (it embedded the old six-provider table); the backend must be started with the browser rig's approval public keys.

## Rig-only parts (never shipped, not part of any patch)

- `scripts/fake-all.cjs` is one local fake server standing in for all ten providers; `scripts/preload.cjs` lets the built backend reach it (overrides the protected
  origin resolvers for `*.rig.test` names and the fake origin only, rewrites the media host `cdn.rig.test`). The production classes refuse http, IP literals, ports,
  userinfo and private names and have no environment switch; specs prove it.
- The host page is simulated (real approval dialog, real signer, a fixed person id instead of Clerk). The session is a forged cookie. The frontend was built with
  `NEXT_PUBLIC_SMARTVIDEO_BRIDGE_HOSTS` pointing at the two local host simulators. `scripts/host-entry.tsx` and `scripts/hostsim.mjs` build the simulated host.
- Script paths point into the sandbox scratch directory; the rig environment file and the throwaway keys are not committed.
- The "outbound blocked" line in `results/browser-publish.txt` only records which non-local hosts the pages tried to reach (a payment script and an example CDN); the requests were aborted by the browser context route.

## Not verified

- **Everything live.** No real Misskey, Sharkey, Pixelfed, WordPress, Matrix, Discourse, Dev.to, Hashnode, Medium or LINE service was contacted, nor any of the six
  providers enabled earlier. Real behaviour (the real MiAuth page, application-password and API-key issuance, rate limits, media rules, server-side character limits,
  LINE broadcast billing, Medium token availability) is untested.
- Composer, Plan, decline and approve were driven in Chromium for misskey, matrix, discourse and line only. Pixelfed, WordPress, Dev.to, Hashnode, Medium and Sharkey
  were driven through the Add Channel form and connect flow in Chromium and through the whole approval gate over HTTP, not through the composer dialog.
- Sharkey: the MiAuth connect was driven in Chromium; its approve path was driven over HTTP only (it shares the Misskey base).
- Media upload was driven end to end for Pixelfed only; the other providers' media paths are covered by specs.
- Per-instance credential binding mismatch (a row bound to one instance used against another) is covered by specs only; the HTTP rig maps every `*.rig.test` name to one fake.
- The Mastodon-family connect flow was not re-driven in this slice (it was driven in `v2-shared-native-gate`).
- DNS rebinding is covered by mocked resolvers only. The production path (https, port 443, public name) was not exercised end to end.
- The Pixelfed tile icon is the vendored upstream placeholder image (a 123-byte file); it was not changed.
- The 32 unbranded-tree frontend failures were not individually triaged beyond the fact that the whole frontend suite passes in the branded tree.
- Browsers other than Chromium; screen readers; the translations of the new setup text were not reviewed by native speakers.
