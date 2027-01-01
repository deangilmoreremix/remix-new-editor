# Security test report

> Written 2026-12-16 from the working trees. `remix-new-editor` HEAD `2fa5d8d8513e942d1ce16b63e30b8a0d06e1c0ab` (base `develop`), `OpenHiggsBolt` HEAD `b73133338bcc996636db47b12de9f19f0b207fae` (base `main`); later commits supersede these SHAs, use `git log`. Pinned upstream: `postmill-ai/postmill-app` `21505377e1fdb4560b26856d86c9ab19465953c4` (v1.6.0). This file is identical in both repositories; host-specific facts are in clearly labelled rows or sections. Statuses follow the ladder in `scripts/postmill-tracker-verify.mjs`; where nothing was run, the document says so.

**There has been no security audit, penetration test or dependency scan of the Postmill integration.** This file lists the controls that exist and what was actually exercised, so absence of evidence is visible. Test PM-35 (tenant, permissions, approvals, spend) is `not-started`.

## Controls built and unit-tested (2026-12-16, both repos)
| Control | Test | Result |
|---|---|---|
| Migration guard refuses dangerous Prisma commands and SQL touching other schemas (`checkCommand`, `checkMigrationSql`) | `services/postmill/db/test/guard.test.mjs` | 7 tests pass in each repo |
| Runtime DB role cannot read `public` or other app schemas, cannot create or drop tables | `docs/postmill/evidence/runtime-targeting.txt` (local throwaway Postgres, real Prisma client 6.5.0) | all listed checks recorded as passing; **not run against Supabase** |
| Handoff: signature, audience, expiry, TTL cap, entitlement, verified email | `postmill-session.test.js`, `broker.test.mjs` | pass (43 tests in the combined run of 5 files, each repo) |
| Customers not merged across apps; one app cannot mint another's identities | broker tests | pass |
| Openverse proxy: id validation, token never echoed, commercial-only default | `openverse-proxy.test.js` | pass (fake upstream) |
| Bulk row input: formula neutralization, safe media URLs, hex colour | `bulkVideoFactory.test.ts` | pass |
| NC media refused, ND flagged | `openverseMedia.test.ts` | pass |

## Observed on a locally patched backend (not repeated for this report)
0 social providers registered with the default empty allow-list; 29 Inngest functions, none of `post-publish-*`, `autopost-process`, `missing-post-finder`.

## PUB-02: native Bluesky publishing (patch 0009, 2026-12-17, both repos; STUB Bluesky service, nothing live)
Everything below ran against a local STUB of the Bluesky service (a TLS double on 127.0.0.1 with DNS mapped for the Bluesky host names), never the real Bluesky. Source of the Bluesky limits: the pinned `@atproto/api` 0.19.19 lexicons; Bluesky's own web documentation could not be reached from the sandbox.

| Item | Result | Evidence |
|---|---|---|
| **3a Service URL fixed to `https://bsky.social` at every use** (login, stored `service` read by post/comment/analytics/repost paths, connect form) | The connect form has no service field; the server accepts only exactly `https://bsky.social`. Refused (400, or 409 `CHANNEL_AUTHORIZATION_REJECTED` for a well-formed foreign host) and **never sent to any host**: `https://evil.example`, `http://bsky.social`, `https://bsky.social.evil.example`, `https://169.254.169.254`, `https://localhost`, `https://bsky.social:8443`. Unit specs also cover userinfo, IPs, fd00::, private ranges, paths/queries and a tampered stored `service`. | `provider security.spec.ts` (57) and `social.adapter.security.spec.ts` (42) inside patch 0009; `evidence/pub-02/http-run.txt` section 1 |
| **3b Outbound call audit** | see the table below | same specs; `evidence/pub-02/README.md` |
| **3c Credentials** | The app password is read only from the existing encrypted token path (`customInstanceDetails`), logged nowhere (the adapter's log calls carry fixed text), redacted from thrown errors (`redactBlueskyError`, JWT shapes, the stored password and tokens), and absent from `/integrations/list`, `integrationList` output, the publish route's answers, the audit rows and the backend log. The browser connect URL carries only an opaque `svss.` reference (one-time `sessionStorage` hand-off); the typed password is never in any URL the browser requested. | specs above plus `smartvideo-native-publish.service.spec.ts`; `http-run.txt` section 7; `browser-connect.txt` |
| **3d Isolation** | Organisation B cannot list, preview, publish with, or disconnect organisation A's Bluesky account (404), the same Clerk id under the other host prefix (`go:` vs `smartvid:`) sees nothing, and the approval is bound to the tenant (a different person's host cannot sign for it, hash mismatch). Real Postgres + Prisma. | `smartvideo-native-publish.realdb.spec.ts` (8), `http-run.txt` section 2 |
| **Approval gate** (acceptance 8) | Refused with a clear status and an `AuditLog` row each time: no approval (403 `approval_missing`), malformed, wrong content hash (403 `approval_content_mismatch`, also after the post is edited), expired, wrong organisation (404), another person's approval, replayed (second use: 403 `approval_replayed` / 409 `already_published`), wrong provider (403 `approval_wrong_provider`, e.g. a `muapi-youtube` row), unconfigured keys (503 `not_configured`), no Redis (503 `redis_required`). The approved path publishes once through the real `BlueskyProvider.post`; a result that is not recorded is held `uncertain` and never re-posted. | `service.spec.ts` (33), `bluesky.spec.ts` (7), `http-run.txt` section 4-5 |
| **Automatic publishing disabled** (acceptance 9) | No `post-publish-*`, `autopost-process` or `missing-post-finder` function is registered; every provider id in `providers.generated.ts` except `bluesky` is unregistered; `BlueskyProvider.post/comment/reply/like/repost/plug` throw `NativePublishNotApprovedError` outside the approved context, which only `SmartVideoNativePublishService` opens; a "now" or "schedule" post stays `QUEUE` with nothing sent. | `apps/backend/src/smartvideo-native-gate.spec.ts` (13), `http-run.txt` section 3, `browser-publish.txt` |

### 3b. Every outbound call of the Bluesky provider
| Call | Can a customer or a remote document steer it to a private/metadata address? | Fix / constraint |
|---|---|---|
| `AtpAgent` / `BskyAgent` login, session, profile, `createRecord`, `uploadBlob`, analytics reads | Upstream: yes in principle. The service URL came from the customer-typed `service` field and `@atproto/api` used its own `fetch`, bypassing the SSRF dispatcher (the upstream README's "Known proxy gap"). | Service fixed; **every agent is built with `fetch: blueskyFetch`**: exact host allow-list (`bsky.social`, `video.bsky.app`, `public.api.bsky.app`, `plc.directory`, `*.bsky.network`), https only, no userinfo/port, then the kernel `safeFetch` (public-address check and DNS pinning on every redirect hop, each hop re-checked against the allow-list), timeout, size caps. |
| DID lookup on `plc.directory` | Only `did:plc:` DIDs (24-char base32) are looked up, on the fixed host. | 64 KB cap; failure falls back to the `bsky.social` audience. |
| PDS endpoint from the DID document (video service-auth audience) | Yes: the document is remote content. | Must be https, no port/userinfo/path, host `bsky.social` or `*.bsky.network`; anything else is ignored. |
| `video.bsky.app` upload and job polling | Fixed first-party host. | through `blueskyFetch`; 100,000,000 byte cap (lexicon). |
| Image download (media URL in the post) | Yes: the URL is customer content. | The upstream README says `axios.get`; the pinned code actually uses the kernel `safeFetch` (that README text is stale and was rewritten). Public-https and redirect-hop validation, 20 MiB download cap (our own safety cap), timeout; Bluesky's 2,000,000 byte blob limit is enforced after resizing. |
| Video download | Yes: customer content. | `safeFetch`, 100,000,000 byte cap, 120 s timeout. |
| Profile avatar download when the account is connected (`createOrUpdateIntegration`, original Postmill code) | The URL comes from Bluesky's answer. | Goes through the original `LocalStorage.uploadSimple` -> `safeFetch` (SSRF-gated). Observed in the rig: an avatar host that does not resolve makes the connect fail with a 500 (upstream behaviour, not changed). |

**Residual gaps (stated, not hidden):** (1) the `@atproto/api` traffic is not routed through the per-channel VPN egress (SSRF is closed, the egress choice is not applied); (2) where `sessionStorage` is unavailable the connect form falls back to upstream's `code=<base64>` URL; (3) the browser content guard of the bridge may refuse post text that contains a non-https URL scheme or a secret-like string; (4) background comment/analytics reads use the stored credentials read-only; (5) `postSocial` may send the Inngest `streak/start` event when Inngest is enabled (no publishing); (6) nothing was run against the real Bluesky: login, posting, rate limits and the real error shapes are unverified; (7) the "app passwords work with two-factor on" statement was not verified, so the setup text no longer says to turn two-factor off and does not claim the opposite.

## Not tested / known weaknesses
- No handoff replay protection (no used-`jti` store); 60 s TTL only.
- No re-validation of Postmill's long-lived session against Clerk/entitlement; no revocation path.
- SDK, MCP server and agent tools were not audited for publishing or cross-tenant access.
- Next.js 16.4.2 pinned by upstream printed a build-time notice that it is affected by a known vulnerability; upgrading would diverge from the verbatim snapshot and is an owner decision.
- AGPL source-offer obligation for the patched service is unaddressed in any deployment (nothing is deployed).
- No rate limiting, tenancy tests, XSS/SSRF tests of Postmill itself. Upstream's SSRF guard was observed to refuse non-HTTPS/loopback OIDC endpoints during local testing only.
- Secrets handling for `POSTMILL_SSO_PRIVATE_KEY`, `SSO_SIGNING_SECRET`, client secret: no generation or rotation procedure; no secrets were created.
