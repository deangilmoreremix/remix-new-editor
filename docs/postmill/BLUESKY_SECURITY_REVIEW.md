# Bluesky native publishing: security review (patch 0009 on upstream v2.0.0)

Slice B2b of the Postmill v2.0.0 move. Scope: the approval path of `patches/0009-smartvideo-bluesky-native.patch` re-ported onto
postmill-ai/postmill-app v2.0.0 (`28dbf3bc`). Identical file in remix-new-editor and OpenHiggsBolt. Nothing here is deployed.

How to read the citations. `P:<path>:<line>` is a line in the **patched Postmill tree** (vendor copy + `SMARTVIDEO_SKIP_BRAND=1 bash services/postmill/apply-patches.sh`,
which includes this patch). `R:<path>` is a path in this repository. Test names are the `it(...)` titles. Everything below was run in the
slice; "not run" is said where it was not. No live Bluesky account, host or network publication was used anywhere.

## 1. Result in one paragraph

Bluesky is the only native social provider registered at the time of this review (live boot: `social/bluesky@v1`, nothing else; patch 0021 later added Telegram behind the same gate, see `TELEGRAM_SECURITY_REVIEW.md`). It can publish only through
`POST /smartvideo/publish/now` with a host-signed, single-use Ed25519 approval for exactly the post the server stores. Every write method of
the provider (`post`, `comment`, `replyToComment`, `likeComment`, `deletePost`, `autoRepostPost`, `autoPlugPost`) fails closed outside that
route's approved context, so no other workflow, tool, API route or v2 path can reach `provider.post()` or any other write. Remote delete of a
published Bluesky post is **disabled** (decision in section 9). The review found and fixed six defects in the old design or in v2.0.0 code
(section 2). Seven items are open (section 12), none of them a way to publish without an approval; the highest is Medium (media bytes are not
bound by the approval, only the media URLs).

## 2. Findings that were fixed in this slice

| # | Severity | Finding | Fix | Evidence |
|---|---|---|---|---|
| F1 | High | **Replay by re-encoding the signature.** The single-use id was derived from the signature *string*. base64url has spare bits, so 15 other strings decode to the same 64 bytes, verify under Node's lenient decoder and would each have been a "new" approval id. | `nativeApprovalId` hashes the signed message bytes (not the signature text), and `isCanonicalEd25519Signature` refuses any signature that does not re-encode to itself (86 chars, unpadded, url alphabet). | `P:libraries/nestjs-libraries/src/smartvideo/publish/nativeApproval.ts:34`, `:90`, `:96`. Tests: host-core `REPLAY by re-encoding the signature...`, service spec `the single-use id is derived from the signed bytes...` |
| F2 | High | **The app password could leave the provider inside thrown errors.** v2.0.0 `SocialAbstract.fetch` throws `BadBodyError`/`RefreshTokenError` that keep the *request body* (`.body`) and the answer text (`.json`). For `createSession` the request body is `{identifier, password}`. These errors reach Inngest, the audit trail, the UI and Sentry. | `scrubTransportError` blanks `body/json/rawBody/requestBody` on the error and on its whole `cause` chain; `createBlueskyFetch` applies it to every transport error; the login error path applies it again. | `P:libraries/providers/bluesky/src/v1/security.ts:121`, `:144`. Tests: `social.adapter.security.spec.ts` `a failing login carries neither the request body ... nor the answer text`, `login failure: fixed text, never the upstream error` |
| F3 | Medium | v2.0.0 `customFields()` added a free-text `service` field (any https host) to the Bluesky connect form, stored with the credentials and used for login. That sends the app password to an attacker host. | No `service` field. The service is the constant `https://bsky.social`; the stored value is re-validated on every use and a stored foreign service is refused (`getAgent`). | `P:libraries/providers/bluesky/src/v1/security.ts:74`, `P:libraries/providers/bluesky/src/v1/social.adapter.ts:364`, `:452`. Tests: `has only handle + app password fields`, `a stored service https://evil.example is never contacted` (4 variants) |
| F4 | Medium | **Redis outage hangs the request.** The shared `ioRedis` client uses an offline queue with unlimited retries: with Redis down, `SET NX` neither fails nor answers, so a naive store would hang or (worse, if mis-handled) skip the single-use check. | Every store call is bounded to 3 s and any failure maps to `503 redis_unavailable` before the approval is consumed and before the provider is touched. No `REDIS_URL` (in-memory mock) gives `503 redis_required`. | `P:libraries/nestjs-libraries/src/smartvideo/publish/smartvideo-native-publish.service.ts:33`, `:239`, `:272`. Tests: `Redis down (connection refused)`, `Redis hanging ...`, `refuses without durable Redis`; live: section 7 |
| F5 | Medium | **v2.0.0 remote delete.** `DELETE /posts/:group/remote` -> `PostDeletionService.deleteRemote` -> `provider.deletePost` would delete a published Bluesky record using the stored credentials with no approval. | Disabled for native providers (capability reports unsupported, route answers 409) *and* the provider's own `deletePost` fails closed. See section 9. | `P:libraries/nestjs-libraries/src/database/prisma/posts/post-deletion.service.ts:326`, `P:libraries/providers/bluesky/src/v1/social.adapter.ts:599`. Tests: `post-deletion.native.spec.ts` (4), live: section 7 |
| F6 | Medium | **Other v2 write paths reached the provider without the route.** `social-comments.controller` and the `comments.reply` tool call `replyToComment` / `likeComment`; the plug methods write likes/reposts. Upstream has no notion of "needs approval". | Each of `comment`, `replyToComment`, `likeComment`, `autoRepostPost`, `autoPlugPost` calls `requireApprovedNativePublish('bluesky', <op>)` first (before login); only `post` has an approved context that anything opens. So reply, like, comment and plug are refused for Bluesky. | `P:libraries/providers/bluesky/src/v1/social.adapter.ts:657`, `:943`, `:1026`, `:1094`, `:1147`. Tests: `social.adapter.security.spec.ts` `publishing needs the approved context`, static `smartvideo-native-gate.spec.ts` (every `agent.post/like/repost/deleteLike/deletePost` is preceded by the guard in the same method) |

Also hardened, not individually listed as findings: Ed25519 key-type pinning when keys are loaded (RSA, EC and X25519 PEMs are refused), a
bounded key list for rotation (4 per host app), refusal of any approval field the host does not sign, and the PDS audience check (a DID document
endpoint must be https on an approved Bluesky host, otherwise the video upload audience falls back to `did:web:bsky.social`).

## 3. Signature verification

| Property | How it holds | Evidence |
|---|---|---|
| Algorithm pinning | Only Ed25519. `verify(null, message, key, bytes)` is called only when `key.asymmetricKeyType === 'ed25519'`; the loader refuses other key types. There is no algorithm field in the approval to negotiate. | `nativeApproval.ts:96-103`; tests `the key list is bounded, typed, and Ed25519 only` |
| Key rotation | `SMARTVIDEO_APPROVAL_PUBLIC_KEYS` is `{ "<host app>": PEM | [PEM, ...up to 4] }`. Rotation: add the new public key, switch the host's signing key, remove the old one. `deploy/preflight.mjs` accepts and validates the list form. | `nativeApproval.ts:43-65`; tests `KEY ROTATION: ...`, service spec `key rotation: both ...`, deploy test (list cases) |
| Which key set | The host app is derived from the signed-in user's broker namespace (`smartvid:` or `go:`), so a `go` signature never verifies for a `smartvid` user. | service spec `signed by a key that is not the host key / by the other host app key` |
| Malleability | A valid signature `(R, S)` also exists as `(R, S+L)` for verifiers without the `S < L` check. Node/OpenSSL enforces it; the test builds `S+L` explicitly and shows it is refused. The canonical-encoding check (F1) removes the base64 variants. | host-core test `MALLEABILITY: S + L ...` |
| Signed bytes | `postmill-approval/v1\npublish\n<canonical JSON of every field but the signature>`: domain-separated and bound to the kind `publish`. A MuAPI approval (`action: publish_now`) never verifies as native and the reverse. | `nativeApproval.ts` signing message; host-core `a native approval is not a MuAPI approval and the reverse` |
| Extra fields | Any field the host does not sign is refused (`approval_malformed`): it would be ignored by every other check. | host-core `any extra field is refused ...` |
| Expiry and skew | Window `expiresAt - approvedAt` at most 15 min (`NATIVE_APPROVAL_MAX_TTL_MS`, `nativeContent.ts:23`); `approvedAt` may be at most 60 s ahead of the server clock (`CLOCK_SKEW_MS`, `nativeApproval.ts:19`); `expiresAt` has **no** tolerance (`expiresAt <= now` is expired). | host-core `expiry and clock skew: ...`, `over-long window even when signed correctly is refused` |

A separate `nonce` field was designed, implemented and then **dropped**: uniqueness comes from the signed `approvedAt` (milliseconds), from the
host refusing to issue the same document twice (`approval_already_issued`, host-core test `an approval is unique per issuance ...`), and from the
single-use id derived from the signed bytes. A nonce would add nothing against replay and would have changed the bridge protocol validator.

## 4. Approval binding and substitution

The server never trusts the browser's content. `load()` reads the post from **its own database** by `(orgId from the session, postId)`, builds the
canonical content and recomputes the hash; the approval must match that, not what the client sent
(`P:...smartvideo-native-publish.service.ts:154-184`, `nativeContent.ts`). Bound and checked in this order (first failure wins, each with a stable code):

| Binding | Check | Test |
|---|---|---|
| Action and kind | `publish_now_native`, signed as kind `publish` | `automated approver / wrong action` |
| Human approver, same person | `approvedBy` is a person id (not `cron:`, `agent:` ...) and equals the signed-in host user | `approval granted to another person`, live `approval granted to another person: 403` |
| Organization | `organizationId` equals the session organization | `wrong organization (approval for org B used in org A)...`, live `another organization in the approval: 403` |
| Provider | exactly one platform, equal to the integration's provider, and a native provider | `wrong provider: ...` |
| Post and integration | `postId`, `integrationId` equal the stored row | `wrong post and wrong account in the approval` |
| Content | `contentHash` = SHA-256 over canonical `{tenant, organization, provider, integration, post, text, media[path, alt], settings}` | `wrong content hash: the post was edited after approval`, `every stored part is in the hash: media, settings, account`, live `wrong content hash: 403` |
| Tenant (host user) | the hash includes the signed-in tenant id, so another person gets a different hash for the same text | `muapi/test/nativeContent.test.ts` `the tenant is always the authenticated user, never a field of the request`; service spec `approval granted to another person` |
| Window | see section 3 | |
| Signature | last, after every binding | |

Cross-tenant and cross-integration substitution: the post lookup is `getPostById(id, orgId)`, so a post of another organization is `404 post_not_found`
before any approval is read (service spec `...and a post of another organization`; live `another organization cannot see/publish the post`);
an approval for integration A used on a post of integration B is `approval_wrong_account`.

**Not bound: the media bytes.** The hash covers each media `path` (https URL) and `alt`, not the bytes served at that URL at publish time.
See open item O1.

## 5. Single use and Redis

| Property | How | Evidence |
|---|---|---|
| Atomic consume | `SET <approval key> <t> EX <ttl> NX` through `ioRedis.set(k, v, 'EX', ttl, 'NX')`; a second attempt gets `null`. The key id is the hash of the signed bytes (F1). | `service.ts:55`, `:296`; test `single use: replaying the same approval is refused, even concurrently, and posts once` (two parallel calls, one publish) |
| Per-post lock | after the approval is consumed, `claimForPublish` moves the post `QUEUE -> PUBLISHING` atomically in the database, and a per-post Redis record (`submitting`/`uncertain`/`published`) blocks a second publish even with a *new* approval | `service.ts:302-306`; tests `a second approval for an already published post is refused`, `TOCTOU: ... atomic claim (one publish)` |
| Redis down | **Fail closed.** The store calls are bounded (3 s), any error or silence is `503 redis_unavailable` *before* the approval is consumed and before the provider is called; the post stays `QUEUE` and plannable | unit: `Redis down (connection refused)`, `Redis hanging`; live: section 7 |
| No durable Redis | no `REDIS_URL` means the in-memory mock, which would lose single-use state on restart: `503 redis_required` | `refuses without durable Redis` |
| Uncertain outcome | if the write call was started and the result is unknown the post goes to `ERROR` with a Redis `uncertain` record; it is **never retried automatically** and a new approval is refused (`publish_outcome_uncertain`) so a post cannot be sent twice | `a failure AFTER the write call started is uncertain: never retried, never posted twice`, `an answer without a post id is uncertain` |
| Published but not recorded | if Bluesky accepted the post and the database update fails, the retry only records the release; it never posts again | `published but not recorded: the retry only records, it never posts again` |

## 6. Preview versus publish (TOCTOU)

The preview (`GET /smartvideo/publish/preview`) returns the server-built content and hash, the host shows exactly that and signs it. Publish recomputes
the hash from the database again. An edit between the two changes the hash and the approval is refused (`TOCTOU: a post edited between preview and
publish no longer matches the approval; nothing is published`). A state change between the check and the claim is stopped by the atomic claim
(`TOCTOU: the post changing state ...`). The window that remains is the media bytes (O1).

## 7. Live boot (real built AppModule, throwaway Postgres + Redis)

`nest build` (8 GB heap, exit 0) of the fully patched tree (vendor + 0001..0010, brand skipped). Local Postgres 16 with
`services/postmill/db/migrations/0001*, 0002*, 0003*` applied to a scratch database; Redis on 127.0.0.1:6390; the real `main.js` listening on
127.0.0.1 only. Authentication is a JWT forged with a throwaway secret (instead of the broker SSO); the approval signer is a throwaway Ed25519 key.
No Bluesky host was contacted (no request reached the provider in any check). Files: `R:docs/postmill/evidence/v2-b2b/` (`live-run.txt`, `registry.json`, `scripts/`).

Result `ALL LIVE CHECKS PASSED (28/28)`:

- Registry: social providers = `["social/bluesky@v1"]` (149 providers in total); `IntegrationManager.getAllowedSocialsIntegrations()` = `["bluesky"]`;
  the `integrationSchema` tool's platform list reads `platform identifier (bluesky)`; the Inngest registry has 22 functions and none of
  `post-publish-*`, `autopost-process`, `missing-post-finder`, `post-import-published`.
- Route: no session -> 401 (preview and publish); owner without approval -> 403 `approval_missing`; malformed approval -> 403; unknown body fields
  -> 400; another organization -> 404; wrong hash / other organization / other person / expired / forged signature -> 403 each; the post stays `QUEUE`
  with no release. Preview returns the server hash and no token or credential text.
- Member role (`posts:update`): can preview, but publish without approval is 403.
- Remote delete: `GET /posts/group/:group/deletion-capabilities` says `canDelete: false`, Bluesky `supported: false`; `DELETE /posts/:group/remote`
  answers 409 `REMOTE_DELETE_UNSUPPORTED`; the published row is untouched.
- Planning: `POST /posts` with `type: 'now'` stores a `QUEUE` row and it is still `QUEUE` after 4 s (nothing publishes).
- Redis killed: a valid-looking approval did **not** publish. The request did not come back with our 503 within 20 s in this run: an earlier
  Redis-backed layer (the throttler storage) holds the request while Redis is down. The 503 itself is demonstrated by the unit tests, not live
  (open item O5). Nothing was published and no row changed.
- The server log contains no stored tokens, no stored credential and no session token.

Not done live: a **successful** publish. It needs a Bluesky service; that path is covered against a fake `@atproto/api` and a stubbed transport (section 11).

## 8. SSRF and outbound traffic

| Surface | Control | Evidence |
|---|---|---|
| Agent traffic (login, post, thread reads, uploads) | Every `@atproto/api` request goes through `createBlueskyFetch` -> the v2 channel transport (`SocialAbstract.fetch`: connect-time SSRF dispatcher that pins the DNS answer and refuses private ranges, timeouts, per-channel VPN dispatcher when configured). On top: exact host allow-list (https only, no port, no userinfo, no IP literal; `bsky.social`, `video.bsky.app`, `public.api.bsky.app`, `plc.directory`, `*.bsky.network`), **`redirect: 'error'`** (no redirect can move the request), and a re-check of the answering URL | `security.ts:46`, `:55`, `:144`, `:176`; tests `the agent fetch cannot reach a private or metadata address, or any host that is not Bluesky` (169.254.169.254, 127.0.0.1, `[fd00::1]`, `[::ffff:7f00:1]`, `0x7f.1`, `http://`, lookalike hosts), `security.spec.ts` |
| DNS rebinding | handled by the channel transport's connect-time pinned dispatcher (upstream kernel). The unit test asserts the dispatcher is passed on every call; the rebinding behaviour itself is upstream's and was **not** re-tested here | `social.adapter.security.spec.ts` (`opts.dispatcher`) |
| PDS audience / PLC lookup | only `did:plc:` with 24 base32 chars is looked up, only at `plc.directory`; the endpoint from the DID document must be https on an approved host (no `http`, no IP, no port, no lookalike) or the audience is `did:web:bsky.social` | tests `a DID document PDS ... cannot become the audience` (7 variants), `the PLC directory is asked once ...` |
| Remote media (user-influenced URLs) | public https at **every hop** (`validateRedirects`, manual redirects, private/metadata/IPv6 ranges refused by the kernel check), 120 s timeout, `Content-Length` pre-check, streamed byte cap (images 20 MB, video 100 MB), declared content type must be an image / `video/mp4` (missing or octet-stream passes and is left to `sharp`/Bluesky), image resize bounded to 40 passes. The media request never carries the Bluesky token | tests `media downloads validate every hop as public https ...`, `an oversize video or image is refused before upload`, `an oversize body without a Content-Length is cut off at the cap`, `a response that is not an image / not an MP4 is refused`, `a blocked media URL ... stops the post before any request` (metadata, `[fd00::1]`, `10.0.0.5`, plain http) |
| Approval-time URL shape | `nativeContent.ts` accepts media only as https URLs (at most 4 items), so a non-https media URL cannot be approved | `muapi/test/nativeContent.test.ts` |

## 9. Remote delete: decision

**Decision: remote delete of a published Bluesky post is disabled; only the local delete is offered.** Reason: a new approval type for deletion
would need a second host-signed action, a second dialog, a second binding (the release id) and its own replay and tenancy tests, i.e. a second
write path to defend, while the owner's decision only requires external *publication* to be approved. Disabling is the smaller attack surface and
is reversible. Two layers, so a future change to one cannot reopen it:

1. `PostDeletionService._buildPreview` reports a channel with releases on a native provider as `supported: false` (`unsupported_provider`,
   "Deleting from Bluesky is not available in SmartVideo. Delete the post on Bluesky, then remove it here."), so `canDelete` is false and
   `deleteRemote` throws 409 `REMOTE_DELETE_UNSUPPORTED` before any provider lookup, token refresh or network call
   (`post-deletion.service.ts:326-358`; `post-deletion.native.spec.ts`: no provider call, no egress resolve, no refresh, no local delete).
2. `BlueskyProvider.deletePost` calls `requireApprovedNativePublish('bluesky', 'delete')` and nothing opens a context for `delete`
   (`social.adapter.ts:599`; `social.adapter.security.spec.ts`, static gate spec).

Consequence: a post group that mixes a published Bluesky post with another channel cannot be remotely deleted on *either* channel (tested); the
user deletes locally. This is a usability cost, not a safety issue. A planning item that was never published (no release) is still deletable locally.

## 10. Credentials, tenants, authorization, other v2 paths

| Topic | Result | Evidence |
|---|---|---|
| Encryption at rest | unchanged from upstream: handle + app password are encrypted into `Integration.customInstanceDetails` (`v2:` AES-GCM keyed from `ENCRYPTION_KEY`/`JWT_SECRET`), tokens likewise. Decrypted only inside the provider call and by `secretsOf` for redaction | live: seeded rows are `v2:` ciphertext; the server refuses non-`v2:` values |
| Upstream credentials route | `POST /integrations/social/:integration/credentials` (`channels:create`, integration must be in the allowed list, so Bluesky only) stores the connect fields encrypted in Redis keyed by the OAuth state; the fields come from `customFields()` (handle, password; no service) | `integrations.controller.ts:225`; `parseBlueskyCredentials` accepts only `service`, `identifier`, `password` |
| No logging | provider errors and logs go through `redactBlueskyError`; the service redacts known secrets from provider errors (`redactSecrets`) and audits outcome and code only (never content or credentials) | tests `errors and audits never contain the integration token, refresh token or stored credentials`, `a login failure is a safe failure ... carries no credential`, live log scan |
| Agent tools and API | `integrationList` returns `id, name, picture, platform, disabled, display, type` only (output schema strips anything else). `integrationSchema` returns validation rules and settings schema, no account data. The preview and publish responses carry post text, hash and display name only | live `preview does not return tokens or credentials`; `integration.list.tool.ts` output schema; static gate spec |
| Tenant isolation | org id comes from the session (`@GetOrgFromRequest`), every lookup is `(id, orgId)`; the hash includes the host tenant; the approval verifies against the signed-in host user and namespace | live (org B: 404), real-DB spec `smartvideo-native-publish.realdb.spec.ts` (**not run in this slice**: skipped without a test database) |
| Route authorization | `@RequirePermission('posts', 'update')` on both routes (the owner and member roles were exercised live and hold it; the other role matrix is upstream's and was not enumerated here) AND a valid approval. An authenticated member without an approval gets 403. The controller is in `authenticatedController` (cookie/header session, CSRF enforced for cookie sessions), is not in `public-api`, and is not reachable with an API key | `rbac-coverage.spec.ts` (controller registered in the org-resource list); gate spec `the publish route is not under the public API prefix ...`; live |
| Rate limiting | route throttles 30/min (preview) and 10/min (publish) per client, on top of the global limit; the single-use approval is the real bound on publishes | `smartvideo-publish.controller.ts:28`, `:40`. Not load-tested |
| Public API / API keys | `POST /public/v1/posts` needs `posts:create` and only creates rows; a `now` row has no consumer (the `post-publish-*` functions are not registered) and it stays `QUEUE`. No public route imports the publish service or opens an approved context. The credentials route is not exposed publicly | gate spec `the public API and the agent / MCP tools never import the native publish service or open an approved context`, live `creating a "now" post only stores a planning row` |
| MCP and agent tools | `integrationSchedulePost` (`draft`/`schedule`/`now`) calls the same `createPost`; no tool imports the service. The media MCP has no social write. Reply/like tools reach the provider but are refused by F6 | gate spec (same test), `social.adapter.security.spec.ts` |
| Imports | `post-import-published` is not registered (patch 0001 allow-list) and asserted again: no function id matching `^post-import` is registered; the only callers of `importPublishedPosts` are the blocked function and its activity/repository | gate spec `the published-post import is only called by the blocked post-import-published function ...`, live registry |
| Other workflows and `post()` | `postSocial` has exactly two callers: the blocked `post-publish.ts` and the native service. `postComment` is called only by the same blocked function through the activity. Provider `post()` itself needs the approved context, so even a new caller fails closed | gate spec `thread comments (postComment) ...`, `provider post/comment calls exist only inside PostActivity` |
| Scheduled / autopost / recurring / calendar | `autopost-process`, `missing-post-finder`, `post-publish-*` are not registered; creating a scheduled or "now" post stores a `QUEUE` row only; calendar dates are planning only (the date is not part of the hash) | live registry and planning check; service spec `a calendar date is planning only` |

## 11. Tests (all run in this slice)

| Suite | Result |
|---|---|
| `libraries/providers/bluesky` (all spec files: `social.adapter.spec.ts`, `social.adapter.security.spec.ts`, `security.spec.ts`, `social.adapter.comments.spec.ts`, `bluesky.post.int-spec.ts`) | 5 files, 159 tests pass |
| `libraries/nestjs-libraries`: `src/smartvideo/**`, `integration.manager.spec.ts`, `post-deletion*`, `posts.service*` | 7 files pass, 468 tests pass, 25 skipped (the real-database specs; no test database was configured) |
| `libraries/nestjs-libraries`: `i18n-guard.spec.ts`, `bluesky.provider.spec.ts`, `providers.deep3.spec.ts` | 3 files, 189 tests pass |
| `apps/backend`: `smartvideo-native-gate.spec.ts`, `rbac-coverage.spec.ts`, `src/inngest/**` | 27 files, 228 tests pass |
| `apps/frontend`: `smartvideo/native-publish`, `launches`, `composer` | 65 files, 617 tests pass |
| Repo `services/postmill`: host-core (vitest) | 4 files, 52 tests |
| Repo `services/postmill`: muapi (vitest, includes `nativePublishPatch.test.ts`: carried copies byte-identical, patch scope, no timer/cron/queue added) | 19 files, 218 tests |
| Repo `services/postmill`: bridge (vitest) | 12 files, 251 tests |
| Repo `node --test`: deploy, brand (applies the whole set with zero offset/fuzz/rejects), hook, broker | all pass (deploy 19, deploy+brand+hook 36 + 1 skipped, broker 14) |

The Bluesky network is never touched: provider specs replace `@atproto/api` and the kernel transport port (`undiciFetch`) with in-memory fakes;
the service specs use in-memory posts/Redis. "Valid approval publishes" is `smartvideo-native-publish.bluesky.spec.ts` (real `BlueskyProvider`,
fake agent, fake transport) and `smartvideo-native-publish.service.spec.ts`.

## 12. Open items

| ID | Severity | Item | Why not fixed here | Suggested next step |
|---|---|---|---|---|
| O1 | Medium | The approval binds media URLs and alt text but **not the bytes** served at those URLs when the post is sent. Someone who controls a media host can change the file between approval and publish (within the 15 min window) or serve different content to the server fetch. The caps and type checks limit size and format, not content. | Binding bytes needs the host to hash the media at approval time (or copy-on-approve into SmartVideo storage) and a new field in the signed document, i.e. a change to the host-signed contract in host-core, bridge, muapi and the dialog. | Hash media server-side at preview time, include `mediaHashes` in the signed document, verify at publish (or publish only from storage the server controls). |
| O2 | Low | The per-channel VPN path with `redirect: 'error'` was not exercised (the transport turns on manual redirect handling when a VPN dispatcher is active; the result URL is re-checked, but the combination was only reasoned about). | No VPN in the rig | Add a test with a stub VPN dispatcher |
| O3 | Low | DNS-rebinding protection relies on the upstream kernel dispatcher; not re-tested here. | Upstream code | Kernel test already exists upstream; add a Bluesky-level rebinding stub if the kernel changes |
| O4 | Low | No per-organization or per-integration publish quota; only per-client route throttles (30 and 10 per minute) and the single-use approval. | Needs a product decision | Add a per-org daily cap in the service |
| O5 | Low | With Redis down the throttler storage holds the request before our code runs: the outcome is a hang or an error from that layer, not our crisp `503 redis_unavailable` (seen live: no answer within 20 s). Nothing was published. The 503 is proven by unit tests only. | The throttler is upstream and global | Give the throttler store a command timeout, or fail the request fast when Redis is down |
| O6 | Low | The member role holds `posts:update`, so a member can request previews and submit approvals. This is acceptable because the host signs only for the signed-in person's own post, but a stricter role model (owner/admin only for native publish) is possible. | Product decision | Use a dedicated permission |
| O7 | Info | A published-post Redis record and the `uncertain` marker expire after 30 days; an `uncertain` post then loses its block. The database state `ERROR`/`PUBLISHED` still blocks an approved retry for `PUBLISHED`. | Chosen TTL | Keep the marker in the database |

Live Bluesky test: **not run; needs an owner-approved test account and content.** Exact steps for the owner to run, never before the owner
supplies a throwaway account: (1) create a throwaway Bluesky account and an app password named for the test; (2) in a scratch deployment of this
patched tree (never production) set `SMARTVIDEO_APPROVAL_PUBLIC_KEYS` to a throwaway host key; (3) connect the account from Add Channel; (4) create
one text-only post saying "SmartVideo publish test, delete me"; (5) run Publish Now and confirm the approval dialog names the account and the text;
(6) confirm exactly one record on Bluesky, a release URL on the post, `403 approval_missing` when the same call is repeated without approval and
`409 already_published` with a fresh approval; (7) delete the Bluesky post by hand (Postmill will not do it), revoke the app password and delete the
throwaway key. Do not test with media until O1 is decided.
