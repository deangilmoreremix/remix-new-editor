# Telegram provider hardening: security review (patch 0020 on upstream v2.0.0)

Slice T1 of the Telegram native-provider plan. Scope: the original upstream Telegram provider
(`libraries/providers/telegram`, postmill-ai/postmill-app v2.0.0 `28dbf3bc`) hardened by
`services/postmill/patches/0020-smartvideo-telegram-hardening.patch`. Identical file in remix-new-editor and OpenHiggsBolt. Nothing here is deployed.

**Telegram is NOT enabled by this slice.** It stays unregistered and hidden: `SMARTVIDEO_NATIVE_SOCIAL_PROVIDERS` is still `['bluesky']`, the patch touches no registry, no kernel file, no gate and no `agent-tools`. Enabling it, and gating its outbound actions behind the server-verified approval, is slice T2.

How to read the citations. `P:<path>:<line>` is a line in the **patched Postmill tree** (pristine `vendor/postmill` copy + patches 0001..0020 + brand layer, `bash services/postmill/apply-patches.sh <copy>`). `U:<path>:<line>` is a line in pristine upstream v2.0.0 (`vendor/postmill`). Paths under `libraries/providers/telegram/src/v1/` are shortened to `tg/`. Test names are the `describe`/`it` titles in the spec files under `P:tg/`. Everything was run locally in throwaway trees; see section 11 for what was not.

## 1. Result in one paragraph

The upstream Telegram provider could leak the customer's bot token (it travels inside the Bot API URL, and `node-telegram-bot-api` does not use `SocialAbstract.fetch`, so none of the kernel's error scrubbing applies), persisted a token-bearing file URL as the channel picture, uploaded any existing server path that `processMedia` produced from an upload URL, and wrote messages to the customer's channel from a GET poll route during the connect handshake. Patch 0020 wraps the library in a fixed-host, redirect-free, proxy-free, method-allow-listed bot, scrubs the token from every error at every boundary the provider controls, removes the token-bearing picture, validates media (local path containment, https only, kernel SSRF check, Telegram limits), makes the connect handshake read-only and bounded, refuses the platform `TELEGRAM_TOKEN` (customer-managed bots only), and validates message ids. 244 tests in the Telegram package pass (73 upstream tests before; 176 added, 5 replaced with the reason in section 10). The highest remaining item is Medium (section 9). Three more things matter for T2: every outbound method is still ungated (section 6), two orgs can configure the same bot token (section 7), and `DEBUG=node-telegram-bot-api` is refused only when the bot is built (section 9, O3).

## 2. Findings fixed in this slice

| # | Severity | Finding | Fix | Evidence |
|---|---|---|---|---|
| T1-F1 | High | **Token-bearing picture stored.** `authenticate` saved `bot.getFileLink(chat.photo.big_file_id)` as the integration picture (`U:tg/social.adapter.ts:133`). That URL is `https://api.telegram.org/file/bot<TOKEN>/<path>`; it is persisted on the integration and returned by the integrations API. | Picture is `''`; `getFileLink` is not reachable through the bot wrapper (allow-list). | `social.adapter.security.spec.ts` "a Telegram channel never stores a token-bearing picture"; `providers.deep3.spec.ts` (assertion changed to `''`); `fake-server.spec.ts`; `P:tg/social.adapter.ts:140` (`authenticate`) |
| T1-F2 | High | **Token in errors, logs, return values.** Library errors (`ETELEGRAM`, `EFATAL`, `EPARSE`) carry the whole `response`, whose `request.uri.href` is the token URL; `EPARSE` also puts the body (which can echo the URL) in the message; `FatalError` copies the underlying message and stack. Upstream logged `err.message` in `getBotId`/`botIsAdmin` and rethrew the raw error from post/comment/delete. | `scrubTelegramError` (message, stack, own props, cause chain, drops `response/request/options/config/headers/...`, keeps status and `retryAfter`) applied by `withTelegramScrub` to `authenticate`, `getBotMe`, `getBotId`, `post`, `comment`, `deletePost`, `fetchComments`, `fetchCommentUpdates`, `replyToComment`, `botIsAdmin`, and in `comms.adapter.ts` `_api`/`testConnection`; the bot wrapper scrubs sync and async errors itself. | `security.spec.ts` "scrubTelegramText", "scrubTelegramError"; `social.adapter.security.spec.ts` "the bot token never leaves the provider in an error, a log line or a return value" (11 methods x 7 hostile error shapes, console and logger spied); `fake-server.spec.ts` "control: what the raw library does (why the wrapper exists)" shows the raw library leaking against the fake server, then "failure paths through the real library, wrapped" (401, 429, 5xx, reset, malformed JSON, 409); `comms.adapter.security.spec.ts`. `P:tg/security.ts:238` |
| T1-F3 | High | **Arbitrary server file read/upload.** The library default `filepath: true` reads any string that is an existing path and uploads it; `processMedia` rewrote upload URLs to `UPLOAD_DIRECTORY` paths with no normalisation (`U:tg/social.adapter.ts` `processMedia`). | `filepath: false`; local uploads go through `resolveLocalUpload` (strip query/fragment, decode up to 3 times, refuse `%`, control chars, backslash, absolute and drive paths, empty/`.`/`..` segments, realpath containment under the upload dir, regular file only, no host path in errors) and are sent as a `ReadStream` of the realpath. | `security.spec.ts` "resolveLocalUpload" (traversal, `%2e%2e`, double encoding, backslash, NUL, symlink escape, directory, outside root); `social.adapter.security.spec.ts` "media: hostile inputs are refused before any request"; `fake-server.spec.ts` (`filepath:false` means a path string is not read). `P:tg/security.ts:425`, `P:tg/social.adapter.ts:359` |
| T1-F4 | High/Medium | **The connect poll wrote to the customer's channel.** `getBotId` is a GET poll route (`integrations.controller.ts` `GET /integrations/telegram/updates`) and on a match it sent a success message, deleted the `/connect` message, scheduled a `setTimeout` delete 10 s later, and sent a notice to non-admins (`U:tg/social.adapter.ts:269,301,314,316,323`). A write from a GET with no approval, on the customer's public channel. | Read-only handshake: no `sendMessage`, `deleteMessage`, `getMe`, `getChatMember` and no timer. A private-chat misfire is consumed silently. Connect word validated `^[A-Za-z0-9_-]{1,64}$`. | `social.adapter.security.spec.ts` "connect polling handshake"; `social.adapter.spec.ts` "never sends, deletes or looks up the bot in the chat while connecting (admin or not)" and "schedules no delayed work". `P:tg/social.adapter.ts:254` |
| T1-F5 | Medium | **Shared platform bot.** `TELEGRAM_TOKEN` (`channel-env-credentials.ts` token-only env app) lets one deployment-wide bot serve every org; the controller warms the per-org cache with it (`U:apps/backend/src/api/routes/integrations.controller.ts` ~533-630). | The provider ignores `ClientInformation.token`, uses only the org's `client_id`, and refuses a token equal to `process.env.TELEGRAM_TOKEN` (`telegram_platform_bot_refused`). | `security.spec.ts` "assertNotPlatformBotToken"; `social.adapter.security.spec.ts` "customer-managed bots only". `P:tg/security.ts:266`, `P:tg/social.adapter.ts:112` |
| T1-F6 | Medium | **Transport defaults.** The library honours `HTTP(S)_PROXY`, follows redirects, has no timeout, and its host is `baseApiUrl` (configurable). | Fixed `https://api.telegram.org`, `proxy: null`, `followRedirect: false`, `followAllRedirects: false`, 30 s timeout (300 s for uploads), `filepath: false`, polling and webhook off. Only a function-argument test seam may point at `http://127.0.0.1`, never in production, never with credentials (section 3). | `security.bot.spec.ts` "fixed API host and transport options", "the test seam cannot move the token"; `fake-server.spec.ts`. `P:tg/security.ts:337` |
| T1-F7 | Medium | **Unbounded polling and shared queues.** `update-reader` had no wall-clock bound and its reader map was keyed by the raw token and grew without limit (token in a map key, memory growth per org). | 45 s budget (`MAX_POLL_MS`), at most 500 readers with LRU eviction, key is sha256 of the token. | `social.adapter.security.spec.ts` "bounded polling", "cross-org isolation", "reader hashing and LRU". `P:tg/update-reader.ts:26,202,466` |
| T1-F8 | Medium | **DEBUG logs the token.** `node-telegram-bot-api` logs request options (URL with token) through `debug` when `DEBUG` matches its namespace. | `createSecureTelegramBot` refuses to build a bot while such a namespace is on (`telegram_debug_logging`); `-node-telegram-bot-api` exclusion is honoured. | `security.bot.spec.ts` "DEBUG logging of the library" (mutation-checked, section 8). `P:tg/security.ts:337` |
| T1-F9 | Low/Medium | **Album and id edge cases.** 11 media were split 10 + 1 and the one-item group is rejected after the first group is live (partial publication). A falsy `reply_to_message_id` made `comment` a new top-level message; `parseInt('1.5')` and non-integer ids were accepted by `replyToComment`/`deletePost`. A document mixed with photos in an album fails at Telegram. Caption/text limits were only discovered by the API. | Max 10 media in one `sendMediaGroup` (refuse 11 before any request), mixed album refused up front, text <= 4096 and caption <= 1024 visible characters checked before sending, all ids validated as positive integers (`/^\d{1,15}$/` for the reply parent), validation of delete ids before the first delete. | `social.adapter.security.spec.ts` "comment, reply and delete: the target id must be a real message id", "media: hostile inputs..."; `social.adapter.spec.ts` "refuses 11 media before sending anything". `P:tg/social.adapter.ts:457,572,652,874` |

Also done: media `https` only (no credentials, <= 2048 chars, no control characters or backslash) with the **kernel** `isSafePublicHttpsUrl` (`assertRemoteMediaPublic`, `P:tg/social.adapter.ts:437`) so the SSRF rule is the one Bluesky and the kernel use, not a second helper. Photo 10 MiB and other files 50 MiB are enforced for local uploads only (remote URLs are fetched by Telegram, not by us).

## 3. Fixed host and the SSRF dispatcher

`node-telegram-bot-api` builds requests with `@cypress/request`, not `SocialAbstract.fetch`, so it bypasses upstream's SSRF/VPN dispatcher. That is acceptable only because the destination is not influenced by any user or configuration input:

- the host is the constant `TELEGRAM_API_BASE = 'https://api.telegram.org'` (`P:tg/security.ts:28`); `baseApiUrl` is set by us, `TELEGRAM_API_URL` or similar env vars are not read (`security.bot.spec.ts`, mutation M4);
- `proxy: null` stops `HTTP(S)_PROXY` from redirecting the token to another host; `followRedirect` and `followAllRedirects` are off so a 3xx cannot forward the token;
- file download URLs (`.../file/bot<TOKEN>/...`) are secret-bearing; `getFileLink` is not exposed (the wrapper is a Proxy with an allow-list of 13 Bot API methods and no access to the token or the options);
- user-influenced media URLs are never fetched by this process: they are checked with the kernel helper and given to Telegram, which fetches them;
- the test seam is a function argument (`createSecureTelegramBot(token, opts, {baseApiUrl})`), honoured only for `http://127.0.0.1|localhost` without credentials and only when `NODE_ENV !== 'production'`; the production `createBot` never passes it (`security.bot.spec.ts` "the test seam cannot move the token", mutation M4b).

## 4. Connect handshake (item 4)

| Question | Result | Evidence |
|---|---|---|
| Loops that never end | The server call is bounded: 45 s wall-clock budget in the reader, 30 s per request. The dialog loop is client-side (`while(true)`, 2 s, stops on unmount); there is no server-side abort when the dialog closes, but each request is bounded (design concern, O4). | `social.adapter.security.spec.ts` "bounded polling" |
| Sends a message while connecting | No (fixed, T1-F4). | "connect polling handshake" |
| Webhook-conflict self-heal | Unchanged: it deletes a webhook only when `_hasOwnCommsWebhook` shows it belongs to this org's comms config (comms token in the webhook URL). A 409 from `getUpdates` takes that path. | `fake-server.spec.ts` (409 case), existing `social.adapter.spec.ts` |
| Token reuse across orgs | Credentials come per call from the org's own config; readers are keyed by sha256 of the token. Two orgs that enter the **same** token share one update queue (O1). | "cross-org isolation" |
| Chat content in logs | None; only ids. | "no chat content logged" |

## 5. Media (item 3)

Accepted: an https URL that passes the kernel SSRF check, or a local upload under the upload directory (frontend URL prefix or `/uploads/` on local storage), typed photo/video/document by extension as before. Refused before any request: more than 10 items, `http:`, `file:`, `ftp:`, `data:`, credentials in the URL, loopback/private/link-local/metadata hosts (kernel helper), `..`, `%2e%2e`, double-encoded, backslash, NUL, absolute and drive paths, symlink escapes, directories, files over the size caps, text over 4096, caption over 1024, a document mixed into a photo/video album.

Limits: text 4096 and 10 media per group come from upstream code. Caption 1024, photo 10 MB and file 50 MB are the documented Bot API values; **core.telegram.org was not reachable from the sandbox (403 from the proxy), so they were not re-fetched or verified against the live docs** (section 11).

## 6. Outbound-action surface (item 5)

Every method that can change something outside Postmill, who can call it, and its gate **today**. Today none is reachable because the provider is unregistered (the patch 0001/0009 registration gate lets only `bluesky` through and the native gate spec lists only `bluesky`; the provider package is still present in the build, which is why T2 must gate it before registering). This slice adds **no** gate; the last column is what T2 must do.

| Outbound action | Provider method (`P:`) | Callers (`U:` line) | Reachable today | T2 must |
|---|---|---|---|---|
| Publish a post / album | `post` `tg/social.adapter.ts:616` -> `sendMessage` `:457` | publish worker `libraries/nestjs-libraries/src/inngest/activities/post.activity.ts:804` (`getIntegration.post`) | No (unregistered; publish functions gated by patch 0001) | Route only via `SmartVideoNativePublishService` approval (as Bluesky); `post` fails closed outside the approved context |
| Thread / comment on own post | `comment` `:652` | `post.activity.ts:580`, `:643` (`getIntegration.comment`) | No | Same approval context; part of the same approved publish |
| Reply to an inbound comment | `replyToComment` `:874` | `social.comments.service.ts:878` via `replyToCommentGuarded`; `social-comments.controller.ts:175` (`POST /:id/social-comments/:commentId/reply`); agent/MCP tool `chat/tools/comments.reply.tool.ts:134`; auto path `social.comments.service.ts:2461` | No | Server-verified approval for every reply (Bluesky `requireApprovedNativePublish` pattern), also for the agent tool and the auto-reply path (disable the auto path for Telegram) |
| Like a comment | none: Telegram has no `likeComment`, capability `like:false` | `social-comments.controller.ts:196`, `social.comments.service.ts:1001` | Not available | Keep `like:false`; assert in a test |
| Delete a remote message | `deletePost` `:572` | `post-deletion.service.ts:530` (`deleteRemote`, route `DELETE /posts/:group/remote`) | No | Disable remote delete for Telegram exactly like Bluesky (`nativeRemoteDeleteBlocked`), local delete only |
| Webhook registration (comms) | `comms.adapter.ts:135` `registerWebhook`, `:146` `unregisterWebhook` (a separate comms bot, its own token) | `comms-config.service.ts` (register `:405,:543,:754`, unregister `:272`) | Not part of the channel provider; comms is a separate feature | Out of the channel provider; decide in T2 whether comms stays off |
| Direct message (comms) | `comms.adapter.ts:63` `sendDirectMessage` | `comms-inbound.service.ts:486`, `comms-delivery.service.ts:62` | Comms feature, separate bot | Same decision as above |
| Connect poll | `getBotId` `:254` | `integrations.controller.ts` `GET /integrations/telegram/updates` (~533-630) | No | Now read-only (fixed here); no gate needed |
| Reads: comments, analytics | `fetchComments` `:707`, `fetchCommentUpdates` `:794`, `analytics` `:992`, `botIsAdmin` `:1018` | `social.comments.service.ts:1059,1315,1337,1674`; `analytics.activity.ts:237` | No | Read-only; allowed after connect. They spend no money and write nothing |
| Import / autopost / schedule | none for Telegram (import providers are X, Threads, Mastodon, Bluesky) | `post-import-published`, `autopost-process` | No | Keep gated off (patch 0001 allow-list); add a test that no scheduled path can reach a Telegram write |
| Local delete tool | `posts.delete.tool.ts:42` is local-only | agent tool | n/a | none |

## 7. Credential storage (item 6)

| Question | Finding |
|---|---|
| Where is the bot token stored? | In `OrgProviderConfiguration.clientId` for identifier `telegram`, AES-GCM encrypted at rest (`v2:` envelope, `org-provider-config.service.ts`). |
| Who can read it? | The API masks it (`#maskSensitive`) in responses. It is decrypted into the in-process per-org credential cache (`getOrgCredential`) and passed to the provider per call as `ClientInformation.client_id`. It is plaintext in that process memory only. |
| `integration.token`? | Holds the **chat id**, not a secret. |
| Could the token reach `integrations/list`, agent tools, MCP, logs, `fetchComments`? | Not through the provider after this patch: the picture field no longer carries it (T1-F1), errors and logs are scrubbed (T1-F2), `fetchComments` results are built from Bot API updates and the scrubbed wrapper. Not verified end-to-end through the controllers and MCP (section 11). |
| Platform `TELEGRAM_TOKEN` | Would let one shared bot serve every org (the controller warms the org cache with it). The provider now refuses it (T1-F5). The controller still warms the cache with the env token; the provider refuses it downstream, so it is inert. T2 should stop `isTokenOnly` for Telegram at the registry level. |
| Comms | Uses a separate `TELEGRAM_COMMS_TOKEN` and a per-org `botToken` in `CommsProviderConfig.credentials`; `#assertTelegramTokenIsNotCommsBot` stops a channel token from equalling a comms bot. |
| Same token in two orgs | Not prevented (O1): two orgs sharing one bot share one update queue, so one org's comment updates can be consumed by the other. |

## 8. Test evidence

All local, in throwaway trees, no network, no real token (`123456789:AAFAKE...`), no real Telegram. The fake server is an `http` listener on `127.0.0.1` inside `fake-server.spec.ts` driving a **real** `node-telegram-bot-api` instance; those are unit/integration tests, not live verification.

| Run | Result |
|---|---|
| Telegram package (`vitest run telegram`, patched tree incl. brand) | 8 files, 244 passed. Pristine baseline: 3 files, 73 passed. |
| Per test vs pristine (73 baseline) | 68 identical pass, 0 status changes, 5 replaced (section 10), 176 added |
| nestjs-libraries deep3 + validation + analytics + `src/smartvideo` (307 tests) | 307 same, 0 changed |
| Wider nestjs-libraries selection (comms, social-comments, provider-configs, post-deletion, post.activity, integrations) | 56 files passed (2 skipped), 1714 passed, 25 skipped |
| `kernel/src/__tests__/social-delete.adapters.spec.ts` | 47 passed; one fixture changed (Telegram release id `101`, see section 10) |
| apps/backend `smartvideo-native-gate.spec.ts` + `integrations.controller.telegram-updates.spec.ts` | 25 passed; the gate list is still `['bluesky']` |
| Patch set | 0001..0020 + brand applied to two fresh copies: 0 rejects, 0 fuzz, 0 offset, trees identical; telegram directory unchanged by the brand step |

Mutation checks (one change at a time to the patched source, then the Telegram package re-run; each must fail): no-op scrubber (25 failed), `getFileLink` picture (2), no realpath containment (3), no `..` check (2), host from `TELEGRAM_API_URL` (1), seam honoured in production (1), platform token allowed (3), `filepath: true` (2), proxy honoured (3), redirects followed (1), 11 media allowed (2), http allowed (3), no SSRF check (8), connect handshake sends (4), unvalidated reply target (1), raw token as reader key (1, after the test was strengthened to assert the hashed key). Full output: `evidence/v2-telegram-t1/`.

## 9. Open items (T2 or later)

| # | Severity | Item |
|---|---|---|
| O1 | Medium | Two orgs can configure the same bot token and share one update queue (cross-org comment leak). Enforce one bot per org at config time, as `#assertTelegramTokenIsNotCommsBot` does for comms. |
| O2 | Medium | The outbound actions in section 6 are ungated. T2 must put post, comment, reply and delete behind the server-verified approval and disable remote delete. |
| O3 | Low | `DEBUG=node-telegram-bot-api` is refused when a bot is built, but a process that logs the library with `DEBUG` set after start-up is outside the provider. Operator control. |
| O4 | Low | The connect word is chosen client-side (`makeId(4)`); the server validates only its format. Entropy is low, but the poll is read-only now and the word is matched against an update in the customer's own chat. No server-side abort on dialog close; bounded by timeouts. |
| O5 | Low | `getUpdates` is a shared queue per bot: if the customer also runs the bot elsewhere, updates can be consumed by whoever polls first. |
| O6 | Info | The controller still warms the org cache with the env token (inert, refused downstream). |

## 10. Existing tests that changed (allow-listed, with reason)

| Test | Reason |
|---|---|
| `social.adapter.spec.ts` "does not fail the connect when the non-admin notice cannot be sent" | The notice is a write in a GET poll; removed (T1-F4). Replaced by "never sends, deletes or looks up the bot in the chat while connecting (admin or not)". |
| `social.adapter.spec.ts` "catches a rejected delayed delete..." | No delayed delete exists any more. Replaced by "schedules no delayed work". |
| `social.adapter.spec.ts` "maps local frontend-URL uploads to the file on disk" | Now asserts a `ReadStream` of the realpath inside a real temp upload dir (T1-F3). |
| `social.adapter.spec.ts` "records every message id created by one album, including multiple groups" | Albums are capped at 10 in one group (T1-F9); now 10 media in one group. |
| `social.adapter.spec.ts` "does not republish the first media group when the second fails" | There is no second group; replaced by "refuses 11 media before sending anything". |
| `social.adapter.spec.ts` two "releases a connect command..." tests (name kept) | Use a failing `persistReplies` instead of a failing `getMe` (the handshake no longer calls `getMe`). |
| `libraries/nestjs-libraries/src/integrations/social/providers.deep3.spec.ts` | `authenticate` picture is `''` and `getFileLink` is not called (T1-F1). |
| `libraries/providers/kernel/src/__tests__/social-delete.adapters.spec.ts` | The Telegram fixture used release id `'release-1'`; a Telegram message id is an integer, so the fixture is `'101'` (T1-F9). |

## 11. Not verified

- No real Telegram: `api.telegram.org` and the real library behaviour against it were never contacted. The fake server reproduces the failure shapes (401, 429 with `retry_after`, 5xx, reset, malformed JSON, 409) from the library's documented behaviour, not from captured real responses.
- Caption (1024), photo (10 MB) and file (50 MB) limits and the 4096/10 limits were not re-checked against the live Bot API docs (core.telegram.org returned 403 from the sandbox proxy); text 4096 and media group 10 are the upstream code's own numbers.
- No end-to-end run through the controllers, the integrations API, the MCP or the agent tools; the claim that the token cannot reach those is by reading the code paths and the provider-level tests.
- No browser run of the connect dialog; the dialog and frontend were not changed or run.
- No built backend or live boot of the patched tree for this slice (specs only).
- No load or concurrency test of the reader cache beyond the LRU unit test.
- The `request` library's proxy handling was verified by the constructor options and a test with the env set, not on a real proxy.
- Telegram is unregistered; nothing proves it behaves under the approval gate because the gate is not applied (T2).
