# SmartSocial publishing architecture (shared native gate, patches 0022, 0023 and 0024)

> Status of 2026-12-24 (UTC). Everything below is **Implemented but unverified**: it was proven with unit tests, a local fake server per provider family, a locally built backend and a browser run against fakes. **Nothing was run against a live social network, a live MuAPI or any live service**, and no provider here is described as "working". The same file is in `OpenHiggsBolt` and `remix-new-editor`.

## 1. Why this exists

Until patch 0021 every native provider was added by its own patch (0009 Bluesky, 0020/0021 Telegram): a hand-written list of ids in three places, a name check in the approval code, and per-provider labels in the service and the UI. That does not scale to the providers upstream already ships, and it is how a provider gets registered in one place and forgotten in another.

The owner's direction was: **stop recreating individual providers that already exist upstream; reuse them; fix the shared registration and publishing gate once.** This design does that. A provider is switched on by one line of **data** in one reviewed table; the registration, the connect dialog, the approval, the publish service, the delete refusal, the schedule refusal, the composer, the agent text and the host all read that table. No upstream provider was re-implemented: the adapters under `libraries/providers/*/src/v1/social.adapter.ts` are the upstream ones, plus (patch 0023) a hardening of the shared Mastodon-API base that four of them extend.

## 2. Two routes, one gate

| | MuAPI route | Native route |
|---|---|---|
| Who publishes | the SmartVideo host, through MuAPI (`services/postmill/muapi`) | Postmill's own upstream provider, from the Postmill backend |
| Platforms | the eight in `services/postmill/muapi/src/publish/capabilities.ts` (YouTube, Instagram, TikTok, Facebook, LinkedIn, Pinterest, Threads, X); that registry is unchanged; the Postmill side registers planning-only `muapi-<platform>` channels (PORT-FIX-01, below) | every provider the table marks `enabled` (today 16: Bluesky, Telegram, Mastodon, GoToSocial, Akkoma, Friendica, Misskey, Sharkey, Pixelfed, WordPress, Matrix, Discourse, DEV, Hashnode, Medium, LINE; the table is the source of truth) |
| Developer app | MuAPI's, never ours | none: bot token, app password, instance credentials or automatic app registration |
| Approval | the host's Publish Now approval (`publishApproval`) | the host-signed single-use Ed25519 approval (`nativeApproval.ts`, contract unchanged since patch 0009) |
| Upstream native provider of the same network | **never registered** (verdict `blocked`, rule a) | registered only when `enabled` |

The two routes never overlap: a MuAPI platform is `route: 'muapi'` in the table, is `blocked`, and so `isSmartVideoNativeProvider('youtube')` is false and the upstream YouTube provider is not registered.

### PORT-FIX-01: the eight MuAPI platforms in the SmartSocial interface (patch 0060)

The synced `muapi-<platform>` rows used to be dropped from `/integrations/list` because no provider was registered for them. Patch 0060 registers eight PLANNING-ONLY providers (`smartvideo/muapi/muapi-planning.provider.ts`; they cannot post, connect, read, comment, delete or import), so the rows reach the composer (with the original upstream fields of each platform), the calendar (planning dates only, nothing publishes), the agents (`integrationList`, `integrationSchema`, schedule and draft tools) and the dashboard (name, platform icon, connected / needs reconnect). They are excluded from Add Channel and the configuration catalog. Publish Now uses the existing flow: preview (per-platform media and length rules from the host capability table), the SmartVideo approval dialog, and the host's MuAPI adapter; Postmill only records the result. Analytics, comments, the inbox and platform previews state that MuAPI does not provide them. Avatars are not carried by the bridge (`channels.snapshot` is closed); the platform icon is shown. Shared rules: `smartvideo/publish/muapiPublish.ts`, mirrored byte for byte in `services/postmill/muapi/src/publish/muapiPublish.ts` (drift test `muapi/test/nativePublishPatch.test.ts`).

## 3. The classification table (the single source of truth)

`libraries/nestjs-libraries/src/smartvideo/providerClassification.ts` (created by patch 0022, mirrored to `services/postmill/muapi/src/providerClassification.ts`; a drift test keeps the two byte-identical, see section 7). It is pure data and pure functions: **no imports, no environment access, frozen at module load**. An environment variable cannot add to it; changing it is a reviewed code change.

One entry per upstream social module (45): `id`, `label`, `route` (`muapi` | `native`), `auth` (upstream `authType`), `credential` (what the customer types), `devApp`, `instanceUrl` (SSRF surface), `image`/`video`/`maxMedia`/`maxLength` (from the provider itself), `comments`, `replyApproval`, `approvalTarget` (`telegram-chat` binds the approved chat), `verdict`, `rule`, `reason`.

Verdicts:

| Verdict | Meaning | Registered | Offered in Add Channel | Can publish |
|---|---|---|---|---|
| `enabled` | passes all five rules and has tests | yes | yes | only through the approved gate |
| `eligible-pending-tests` | passes rules a and b on paper; hardening or tests missing (`rule` names which of c, d, e) | no | no | no |
| `blocked` | rule a: needs a developer application, or MuAPI is the exclusive publisher | no | no | no (MuAPI platforms: through MuAPI) |
| `unsupported` | fails rule b, c or e in a way code here cannot fix | no | no | no |

### Eligibility rules (all must hold to be `enabled`)

- **(a)** the customer connects with a token, app password, bot token, instance credentials or automatic app registration, with **no developer application registered by SmartVideo**;
- **(b)** the credential is not an account password stored for reuse, not a session cookie, and the flow never needs 2FA disabled;
- **(c)** the network surface is a fixed host, or an instance/site URL that goes through the kernel SSRF-hardened path (`safeFetch` / `isSafePublicHttpsUrl` / the DNS-pinned dispatcher), **proven by tests with hostile inputs**;
- **(d)** every outward action (post, reply, comment, like, delete) is behind the server-verified approval or disabled;
- **(e)** tests run locally against a fake server.

### Protection against upgrades

`providerClassification.spec.ts` fails when: a social module exists upstream that the table does not classify (or the table names one that does not exist); an entry's `auth` differs from the adapter's `setupDescriptor.authType`; `maxMedia`, `comments` or a literal `maxLength()` differ from the provider's own; an `enabled` entry lacks the rule-a/b/c invariants; or an `enabled` adapter (or its shared base) lacks `requireApprovedNativePublish(<id>, <op>)` for post, comment, reply, like and delete. A new upstream provider therefore cannot appear unclassified after a vendor upgrade, and cannot be switched on without its writes being gated.

## 4. The one gate

Everything below keys off the table, not provider names.

1. **Registration** (`apps/backend/src/providers.bootstrap.ts`, patch 0001 as amended by 0009): `isSocialProviderRegisterable(id, env)` = the id is a native `enabled` entry **and** the deployment allow-list does not remove it (section 6).
2. **`SMARTVIDEO_NATIVE_SOCIAL_PROVIDERS`** (`smartvideo/native-providers.ts`) keeps its name and shape (a frozen array) but is now `Object.freeze([...enabledNativeProviderIds()])`. It is still **not** an environment variable.
3. **Publish service** (`SmartVideoNativePublishService`): provider, labels, media limits (`maxMedia`) and the reply path (`replyApproval`) come from the table. `POST /smartvideo/publish/now` and `/reply/*` are unchanged; for an id the table does not enable they answer "wrong provider".
4. **Approval** (`nativeApproval.ts`): cryptographic contract and the approval document are **unchanged** (Ed25519, single use via Redis `SET NX`, expiry, user, organization, integration, post, content hash). `isNativePublishProvider` is derived from the table. The Telegram-only chat binding is `approvalTarget: 'telegram-chat'`.
5. **Kernel approved-publish domain** (`smartvideo-approved-publish.ts`): unchanged. Each write of an `enabled` provider calls `requireApprovedNativePublish(<provider>, <operation>)` and fails closed outside the service's context.
6. **Remote delete**: `post-deletion.service.ts` refuses the group remote delete for every native provider (409 `REMOTE_DELETE_UNSUPPORTED`), with the provider's label taken from the table. Patch 0073 adds a separate approved single-post delete for the providers whose delete flag is true (section 11.6).
7. **Schedule, autopost, repeat, import, RSS**: unchanged and provider-agnostic. The three publish workflows stay removed (patch 0001), the Inngest allow-list is the same 29 functions, and the service refuses any post that carries a schedule/repeat/autopost marker.
8. **Credentials**: stored encrypted per integration row, which belongs to one organization; the unique key stays `(organizationId, internalId)`. Tokens are scrubbed from errors, logs, `integrations/list`, `channels/sync` and agent tool output by the provider (Mastodon family: `scrubMastodonError` / `scrubMastodonText`).

What this design does **not** add: any agent tool that publishes, any new Inngest function, any timer, cron or queue, any database object, any developer application, any paid service.

## 5. One capability description

`describeProviderCapability(id, state?)` (table) returns for each provider: route, `publishRoute` (`muapi` | `native-approved` | `none`), authentication, whether it can be connected from inside the app (`enabled` only), media (image, video, `maxMedia`, `maxLength`), comments and replies, verdict and reason, and the connection status derived from the channel row (`connected`, `needs_reconnect`, `disabled`, `not_connected`).

- Postmill: `IntegrationManager.getAllIntegrations()` adds it as `smartvideo` to every catalog item and `getIntegrationListResponse()` adds it to every channel row, so the same description reaches the Add Channel dialog, the composer and the agent tools `integrationSchema` / `integrationList` (the agent tool files are untouched).
- Host: `services/postmill/muapi/src/publish/channelCapabilities.ts` (`describeChannelCapability`, `listChannelCapabilities`, `publishableChannels`) merges the **existing** MuAPI registry (read-only, unchanged) with the table.
- Add Channel: `filterOfferedChannels` shows only `route: native` and `verdict: enabled`. The composer's "Publish now" button, its labels and toasts, and the comment composer's reply path read `classificationOf(...)`.

## 6. Deployment environment can only narrow

`SMARTVIDEO_ALLOWED_SOCIAL_PROVIDERS` (patch 0001 introduced it):

| Value | Registered providers |
|---|---|
| empty, blank or only separators (the default) | exactly the table's `enabled` native set |
| a comma list | the **intersection** of the list and the enabled set, in table order |

Before patch 0022 a non-empty value could also register any upstream provider by name; that way in is closed (the upstream providers registered that way had no approval check on their writes). An id that is not enabled in the table (`x`, `youtube`, `peertube`, `misskey`, `__proto__`, `*`) is ignored. The variable can never widen the set. `services/postmill/deploy/preflight.mjs` now FAILs ("social provider allow-list") when a listed id is not an enabled one; `deploy/native-social-providers.json` (generated from the table by `deploy/gen-native-providers.mjs`, checked by the deploy test) gives it the set. `env.example`, `gen-keys.mjs` and `beam/beam_app.py` keep the value empty.

## 7. Host mirror and drift tests

The host signs approvals, so it must hash exactly what Postmill hashes. `nativeContent.ts` and `providerClassification.ts` are carried verbatim by the patches and live in `services/postmill/muapi/src/`. `muapi/test/nativePublishPatch.test.ts` replays 0009, 0021, 0022 and 0023 on the carried copies with `patch -F0` and requires byte equality. `muapi/test/channelCapabilities.test.ts` requires the table's `muapi` rows to equal `PLATFORM_CAPABILITIES` and the host's native provider list to equal the table's enabled native rows.

## 8. Mastodon family (patch 0023)

Mastodon, GoToSocial, Akkoma and Friendica share `libraries/providers/kernel/src/domains/social-families/mastodon-base.ts`. The upstream base accepted IP-literal and port instance addresses, kept request bodies in errors and had no approval check on its writes. Patch 0023 fixes this **once, in the shared base** (small hunks plus `mastodon-security.ts`), so the four adapters need no code of their own:

- **Instance address shape** (`assertMastodonInstanceOrigin`): one public DNS name on the default https port. Refused: other schemes, userinfo, ports, paths/queries/fragments, IP literals (dotted, octal, hex, decimal, IPv6, IPv4-mapped), `localhost` and single-label names, internal suffixes. Whether a name *resolves* to a private address, DNS rebinding and every redirect hop are decided by the kernel `safeFetch` / DNS-pinned dispatcher (not re-implemented).
- **Credentials**: the client secret and the access token are scrubbed from errors, logs and responses; a token is only sent to the instance it was registered on (binding checked); `resolveInstanceOrigin` is the only place the instance address is read.
- **Bounds**: JSON, image, video and total media sizes, timeouts, comment and page counts, alt text length, message length, id and URL shapes of everything read back from an instance.
- **Approval gate**: `post`/`dynamicPost` need an approved `post` context for this provider **and this integration**; `comment`, `replyToComment`, `likeComment`, `deletePost` need their own operation, which the service never opens for them, so they are refused in production. `uploadFile` needs an approved post/comment/reply context. `progress.stage` moves prepare to write immediately before the status POST, so a failure after that point is reported as "uncertain", never retried.
- **Test seam**: the protected `resolveInstanceOrigin` is overridden only in spec subclasses to reach a local fake instance (loopback `http`). The production class has no such switch and reads no environment; `mastodon-fake-server.spec.ts` ("production semantics") proves the production class refuses `http`, IP literals and ports.

Honest limits: one account cannot be forbidden from being connected to two organizations (the upstream unique key is per organization, and a Mastodon account is not a secret); each connection has its own org-scoped encrypted token. The 500-character default for Mastodon comes from the instance, so `maxLength` is `null` in the table.

## 8b. The other ten providers (patch 0024)

Misskey, Sharkey, Pixelfed, WordPress, Matrix, Discourse, Dev.to, Hashnode, Medium and LINE keep their upstream adapters (auth, connect forms, posting, media, settings, results). Patch 0024 adds only what rules a to e force:

- **One kernel helper, `social-families/native-http.ts`** (`NativeHttp`): every call goes to one bound origin with `redirect: manual` (a redirect is an error, so a credential can never follow it), a bound-origin check, bounded JSON and media reads, scrubbed errors, and `downloadMedia` for outbound media. The kernel `safeFetch` / DNS-pinned dispatcher is unchanged and still decides whether a name resolves to a private address.
- **Shared Misskey base hardened once** (`misskey-base.ts`): the instance address goes through `assertMastodonInstanceOrigin`, the MiAuth session id shape is checked, notes are created only inside an approved context and confirmed by id, comments, replies and deletes are closed. Misskey and Sharkey need no code of their own beyond setup text.
- **Instance providers** (Pixelfed, WordPress, Matrix, Discourse): the address is validated before any credential is read (Pixelfed: https only, bare public name; WordPress: https, public name, optional plain sub-directory of up to three segments; Matrix homeserver and Discourse forum: bare public name, no port or path). The credential is bound to the instance it was created for; a missing or different binding is an explicit error (`*_not_bound`), never a fallback.
- **Fixed-host providers** (Dev.to `https://dev.to`, Medium `https://api.medium.com`, Hashnode `https://gql.hashnode.com`, LINE `https://api.line.me`): the host is a constant in the adapter; the protected `apiOrigin()` seam is overridden only by spec subclasses and no production source reads an environment value for it. Text-only providers validate that no media arrives (Dev.to, Hashnode, Medium declare `maxMedia 0`, so the composer offers none).
- **LINE specifics**: only the customer's own channel token is used (`client_id || accessToken`); the platform's `LINE_CHANNEL_ACCESS_TOKEN` is ignored and a token equal to it is refused (`line_platform_channel_refused`). The comms adapter's direct push is disabled (`line_comms_disabled`) because it would bypass the gate. A post is a broadcast: at most 20 messages, chunked in fives, the first chunk moves `progress.stage` to write.
- **Closed operations**: where upstream defines a comment, reply, like or delete (Discourse, Hashnode, Pixelfed, WordPress, Matrix), it begins with `requireApprovedNativePublish(<op>)`, which the service never opens, so it fails closed; remote delete answers 409 `REMOTE_DELETE_UNSUPPORTED`.
- **Test seams** are production impossible (arguments refused when `NODE_ENV=production`), as in 0020, 0021 and 0023. The spec-only kit (`approved-native.testkit.ts`, `native-fake.testkit.ts`, `native-conformance.testkit.ts`, the fake instance fixtures) is imported by spec files only (checked by `smartvideo-native-gate.spec.ts`). One generic suite, `describeNativeConformance`, runs per provider: missing, forged, replayed, wrong-channel and changed-text approvals send nothing; hostile responses (huge, endless, stalled, HTML, redirects, injected secrets) never leak a credential; production semantics refuse `http`, IP literals, ports and private DNS answers.

The seven `unsupported` rows were re-read against the vendored adapters; none has a safe upstream method (evidence in `PLATFORM_COVERAGE.md` section (g) and in each table reason).

## 9. Adding or enabling a provider by data

1. Upstream provider appears (vendor upgrade): `providerClassification.spec.ts` fails until the table has an entry for it (default: `blocked` or `eligible-pending-tests` with the rule that fails).
2. To enable: make it pass the rules in code (shared base first; never per provider), add generic tests (the table-driven suites pick it up automatically) and a fake-server family spec, then change its `verdict` to `enabled` in the table, copy the file to the host mirror, run `node services/postmill/deploy/gen-native-providers.mjs`, and add the id nowhere else. Update `PLATFORM_COVERAGE.md`.
3. Nothing is enabled by editing an environment variable, an Inngest allow-list or a UI list.

## 10. Where each claim is tested

| Claim | Evidence (all local) |
|---|---|
| 45 modules classified; metadata matches upstream | `smartvideo/providerClassification.spec.ts` |
| registered providers equal the enabled set; env only narrows | `providerClassification.spec.ts`, `apps/backend/src/smartvideo-native-gate.spec.ts` |
| approved publish reaches the provider exactly once; forged, replayed, expired, wrong org/user/post/account, tampered and wrong-action approvals refused; schedule/repeat/autopost markers refused | `smartvideo/publish/smartvideo-native-publish.shared.spec.ts` (parametrized over the enabled set) |
| real adapters refuse writes outside an approved context, send nothing | `apps/backend/src/smartvideo-shared-gate.spec.ts` |
| remote delete refused per enabled provider | `posts/post-deletion.shared.spec.ts` |
| hostile instance URLs, redirects, DNS, scrubbing, bounds, production semantics | kernel `social-families/mastodon-*.spec.ts`, `misskey-fake-server.spec.ts`; each provider's `src/v1/hardening.spec.ts` (generic `describeNativeConformance`) |
| Add Channel offers only enabled providers | `launches/helpers/add-channel-visibility.spec.ts` |
| host mirror and capability merge | `muapi/test/nativePublishPatch.test.ts`, `channelCapabilities.test.ts`, deploy test |
| built backend and browser | `docs/postmill/evidence/v2-shared-native-gate/README.md`, `docs/postmill/evidence/v2-all-native-providers/README.md` |

## 11. Native action foundation (PORT-FIX-02 phase 1, patch 0070)

> Foundation only. **No reply, like, delete or thread call is wired to a provider by this patch, and no new action is open to a customer.** Later slices restore (a) approved reply and like on comments, (b) threads and first comment under one approval, (c) approved remote delete, each by calling the interfaces below. Scheduled, automatic, repeat, autopost, plug and RSS publishing stay closed; MuAPI is unchanged; no developer application is added. Implemented but unverified: proven with unit tests only, nothing live.

### 11.1 Action capability table (`providerActions.ts`)

One row per enabled native provider (a test requires the key set to equal the table's `enabled` set). A flag is true only where the upstream adapter, or the family base it extends, **defines** the method (`replyToComment`, `likeComment`, `deletePost`, `comment`); `muapi/test/providerActions.test.ts` reads the vendored sources and fails on any difference, and checks `firstComment` and `deletePost` against the kernel `PROVIDER_CAPABILITIES`. `thread` and `firstComment` are the same upstream method (`comment`: Postmill publishes item 1 with `post` and the rest with `comment`).

| Provider | reply | like | delete | thread | firstComment |
|---|---|---|---|---|---|
| bluesky, mastodon, gotosocial, akkoma, friendica | yes | yes | yes | yes | yes |
| telegram, misskey, sharkey | yes | no | yes | yes | yes |
| pixelfed | no | no | yes | yes | yes |
| wordpress | yes | no | yes | no | no |
| discourse | no | no | no | yes | yes |
| hashnode | yes | no | no | no | no |
| matrix, devto, medium, line | no | no | no | no | no |

Surfaced as `smartvideo.actions` on the Add Channel catalog item and on every channel row (`integration.manager.ts`), and as `actions` in the host's `describeChannelCapability`. The frontend helper `nativeActionAvailable(providerId, action)` reads the same table so a like button on Telegram or a thread on WordPress can be hidden.

### 11.2 Remote target id validators

`isValidTargetId(provider, 'comment' | 'post', id)`: fully anchored, length capped, no `/ ? # % ..` or whitespace. Bluesky: `at://did:plc:<24>|did:web:<host>/app.bsky.feed.post/<rkey>`; Telegram: positive message id (a media group is a comma list, delete only); Mastodon and Friendica: positive numeric, GoToSocial: 26 character ULID, Akkoma: alphanumeric FlakeId, Misskey and Sharkey: 8 to 32 alphanumerics, Pixelfed: numeric (post only), WordPress: positive integer up to 12 digits, Hashnode: 24 hex ObjectId (comment only). A provider without a row for the kind (Matrix, Discourse, DEV, Medium, LINE, every blocked id) accepts nothing. `ACTION_TARGET_KIND` maps reply and like to `comment`, delete to `post`.

### 11.3 Action approvals (`nativeActionContent.ts`, `nativeActionApproval.ts`)

| | publish (unchanged) | reply | like | delete | thread |
|---|---|---|---|---|---|
| document `action` | `publish_now_native` | `reply_native` | `like_native` | `delete_native` | `thread_native` |
| signing domain | `postmill-approval/v1\npublish\n...` | `...\nnative-action:reply\n...` | `native-action:like` | `native-action:delete` | `native-action:thread` |
| `targetId` | none | comment id | comment id | remote post id | head post id |
| hashed content | post | text | like or unlike | (settings) | every item, in order |

Every action document: `action, provider, integrationId, organizationId, postId, targetId, contentHash, approvedBy, approvedAt, expiresAt, signature` (a thread adds `itemCount`; no other field is accepted). Bound to the signed-in person, organization, provider, account, local post, remote target and the content hash the SERVER recomputes. Same Ed25519 keys (`SMARTVIDEO_APPROVAL_PUBLIC_KEYS`, rotation lists), same window (at most 15 minutes, 1 minute clock skew), same single use (Redis `SET NX`, key `smartvideo:native-action-approval:<id>` where `id` is the SHA-256 of the signed bytes). The signing domain differs per action, so a signature made for one action never verifies for another and the single-use ids never collide; the existing publish and Telegram reply approvals are untouched. An action the provider does not have is never signed (`action_unsupported`) and never verifies (`approval_action_unsupported`). A schedule, calendar or automation field refuses (`scheduled_publish_refused`).

A thread covers 2 to 25 items, head first (`items[0].id` is the head post), unique ids, per item text and https media (media count limited by the provider's table row); `itemCount` is signed and the server's own count must equal it (`approval_wrong_items`), and the hash covers each item's id, text, media and settings in order, so a partial, extra, reordered or edited child is refused.

### 11.4 Host endpoints and what later slices call

Host (`services/postmill/host-core`, identical in both apps; each app's route or function forwards the JSON body, so no per-app change was needed beyond specs): `POST /api/postmill/approvals` (OpenHiggsBolt) and `/.netlify/functions/postmill-approvals` (remix-new-editor) now accept `approve_native_reply`, `approve_native_like`, `approve_native_delete`, `approve_native_thread` with `{ content, contentHash?, display?, ttlMinutes? }`, answering `{ ok, approval, summary }`; client `createApprovalClient(...).approveNativeReply / approveNativeLike / approveNativeDelete / approveNativeThread`. Rows are recorded with kind `publish` (the database check allows only `publish` and `spend`; no migration), and `redeem` refuses them (wrong signing domain).

Postmill server (a later slice): build the expectation from its own data, then `verifyAndConsumeNativeActionApproval(kind, approval, expectation, store)` (store: the existing `NativePublishStore`, which has `setIfAbsent`), then perform the one provider call inside the existing approved context. Content for the preview: `buildNativeActionContent(kind, raw, tenantId)` (same function on the host and the server).

### 11.4a Approved reply and like on one comment (PORT-FIX-02 phase 2a, patch 0071)

Flow, one action per click: the comments UI calls `POST /smartvideo/action/<reply|like>/preview` (the server loads the comment, its post and the customer's own account from its database, validates the remote id with `isValidTargetId`, refuses own comments and unsupported provider or action, and builds the content with `buildNativeActionContent`); the page asks the SmartVideo host over the bridge; the host rebuilds the content itself, shows the dialog and signs `approve_native_reply` or `approve_native_like`; the page then calls `.../now` with the approval. The service verifies and consumes it once (`verifyAndConsumeNativeActionApproval`, Redis `SET NX`), opens `runWithApprovedNativePublish` with `operation: 'reply' | 'like'`, `targetId` and (reply) `textHash`, and makes ONE call (`replyToCommentGuarded` or `likeComment`). The provider adapters call `requireApprovedNativeAction`, which fails unless the context is the same operation, provider, comment and text. A sent reply leaves a per-text lock so the same reply cannot be sent twice (`already_published`; an unconfirmed result is `publish_outcome_uncertain` and is never retried).

Bridge: the bridge protocol (patches 0002 and 0009) is carried verbatim and not changed by this slice. The action rides the existing `publish.request` / `publish.approval` shapes through `nativeActionWire.ts` (shared, byte-identical host copy and Postmill copy): the request is post-shaped with the action in `settings`, the approval keeps its text fields and carries `targetId` in `platforms[0]`. The wire adds no trust: the host recomputes the content hash from the unpacked fields, and the server verifies the signature over the unpacked document. A later slice may give reply and like their own message type; `action.request` (patch 0073) currently accepts only `delete`.

Refusals are explicit and each has a customer message (`NATIVE_ACTION_MESSAGES`, 48 i18n keys in 16 catalogs): `approval_missing`, `approval_expired`, `approval_replayed`, `approval_wrong_user|organization|account|post|target|provider`, `approval_content_mismatch`, `action_unsupported`, `comment_invalid`, `account_unavailable`, `native_reply_changed`, `publish_outcome_uncertain` and the rest.

### 11.5 Threads and first comment (PORT-FIX-02 phase 2b, patch 0072)

No new route. `GET /smartvideo/publish/preview` returns `content.kind === 'thread'` (every part: id, text, media, settings; first comment as a last part with id `<root>:firstComment`) when the post has children or a first comment on a provider that supports both; `POST /smartvideo/publish/now` takes the `thread_native` approval the host signed after the person saw every part (`approve_native_thread`, section 11.3). Server side (`smartvideo/publish/nativeThread.ts`): chain validation from the database (same organization and integration, linked by `parentPostId`, not deleted, no delay, no thread finisher, at most 25 parts), per-part settings DTO and character limit, media limits; the approval is verified without consuming it, then consumed once with `verifyAndConsumeNativeActionApproval`; the root is posted with the `post` approval context and each child and the first comment with the `comment` context. A failed part stops the thread: a Redis record (`smartvideo:native-thread:<root>`) and the row states show which parts are live, a second attempt is refused with `thread_partial`, and nothing is retried or reposted automatically. Bridge: `publish.request` accepts thread content (2 to 25 parts) and `publish.approval` a `thread_native` document with `itemCount`; hosts show the parts through `nativeThreadFacts` (host-core `dialogModel.ts`).

### 11.6 Approved remote delete of one post (PORT-FIX-02 phase 2c, patch 0073)

Routes (`apps/backend/src/api/routes/smartvideo-delete.controller.ts`, permission `posts:delete`, throttled): `POST /smartvideo/publish/delete/preview` `{ postId }` and `POST /smartvideo/publish/delete/now` `{ postId, approval }`. The body carries the SmartSocial post id and the approval only; the remote post id is read from the server's own record (`posts.releaseId`, the id the adapter returned at publish) and any other field is ignored. `SmartVideoNativeDeleteService` (`smartvideo/publish/smartvideo-native-delete.service.ts`):

1. `nativeDeleteTargetOf` (`nativeDeleteTarget.ts`, pure) decides whether the post can be offered: provider's delete flag true, state published, the integration is the post's own, not a comment, no children, not recurring, not imported, no extra releases, a stored remote id of the provider's shape (`isValidTargetId`), and for a Telegram album a complete comma list. The same function drives the group capability preview (`nativeDelete` on the channel, reason code `native_delete_requires_approval`, only when the channel has exactly one live post), so the modal shows the button only where the endpoint would accept it.
2. Preview: the account must be connected, enabled and not awaiting reconnect; the answer is `{ content, contentHash, display, summary, remote: { id, url } }` built with `buildNativeActionContent('delete', ...)` (`targetId` = remote id, `settings.releaseURL` = the https link when there is one).
3. Delete: approval present, then the same checks again, a durable store (Redis, else 503 `redis_required`), `verifyAndConsumeNativeActionApproval('delete', ...)` (signed-in person, organization, provider, account, local post, remote id, content hash, window, single use), a 300 second lock, then ONE `adapter.deletePost` inside `runWithApprovedNativePublish` (operation `delete`) behind the account's VPN egress. No retry, no token refresh, no MuAPI call.
4. Outcomes: `deleted` and `already_deleted` (the network answered not found) are stored for 30 days (a later attempt answers 409 `already_deleted`); any other adapter result or error is 502 `delete_failed` with `localDeleted: false`, state `failed`, and a new approval is needed to retry. A concurrent attempt answers 409 `delete_in_progress`. Every attempt writes the audit record `post.remote-delete` (`resource: post`, metadata outcome, native, approval id, counts) and a `delete_preview` / `delete_now` record on the `smartvideo_native_publish` entity. The local post is never changed by the remote delete.
5. Unsupported providers (no delete flag, `muapi-*`, anything not a native provider) answer 409 `REMOTE_DELETE_UNSUPPORTED` before any approval is looked at.

Bridge: the iframe asks the host through a new `action.request` message (kinds: `delete` only) and the host answers `action.approval` (`approved` with an `approvedBy`/`signature` document whose `action` is `delete_native`, `declined`, or `failed`). It shares the one-open-dialog rule, the six-per-minute limit and the ten minute timeout with `publish.request`; a host without the hook answers `action-unavailable`. The content guard allows the `at:` scheme (Bluesky post ids) on these two message types only. Postmill-side client: `bridge/src/nativeAction.ts` (carried into the frontend by patch 0073). Host dialog: `PostmillApprovalDialog` kind `native-action` (`nativeActionFacts` in `dialogModel.ts`).

## 12. Import of already published posts (PORT-FIX-03, patch 0080)

Upstream v2.0.0 imports an account's last 30 days when a channel is connected (`integration.service.ts` sends `post/import-published`, Inngest function `post-import-published`, `PostActivity.importPublishedPosts`). Patch 0001 keeps that function closed and 0080 stops the enqueue (`IMPORT_ON_CONNECT_ENABLED = false`), so nothing imports automatically and no timer or Inngest function was added.

- **Capability**: `providerImport.ts` (pure, carried verbatim from `muapi/src/providerImport.ts`, a sibling of `providerActions.ts`): true for Bluesky, Mastodon, GoToSocial, Akkoma and Friendica, the enabled providers whose adapter (or family base) implements `listPublishedPosts`. A spec reads the vendored adapters and fails on any mismatch. Threads and X implement it upstream but are not enabled; MuAPI platforms never get it.
- **One listing path**: `smartvideo/import/listPublishedForImport.ts` is the body of `PostActivity.importPublishedPosts` (per-channel VPN dispatcher, token refresh when the stored token expired, the organization's client information) moved unchanged; the activity and the new service both call it.
- **Preview** (`POST /smartvideo/import/preview`): organization from the session, the account must belong to it and be a usable native account whose provider supports import; reads one window (default 30 days, at most 365, 1 to 50 posts) from the network and returns it without writing. A network failure is an error, not an empty list.
- **Import** (`POST /smartvideo/import/now`): the body names remote ids only; the service re-reads the window from the network and inserts exactly those posts through the existing `PostsRepository.importPublishedPosts` (state PUBLISHED, creationMethod IMPORT, original date and link, a new group). The unique index on `(integrationId, releaseId)` makes a repeat add nothing, including for posts SmartSocial published itself.
- **Never publishable**: imported rows are PUBLISHED. The workflow claim selects QUEUE only, the native publish gate answers `already_published`, the finder and every other publish workflow stay closed by patch 0001, and the calendar offers no drag, edit or delete for an IMPORT row.
- **No provider write and no approval**: the only provider method called is `listPublishedPosts` (a read of the customer's own account; Bluesky logs in with the stored app password to read). No approved publish context is entered.
- **UI**: channel menu entry (hidden where the capability is false), a dialog with account, date range, text / hashtag / media / already-imported filters, `Import selected` and `Use as draft` (the existing composer, no channel, no date).

## 13. Drafts only for every automated path (PORT-FIX-04 part B, patch 0091)

Rule: an AI, agent, MCP, CLI or public-API request can save a DRAFT and nothing else. It cannot publish, queue, repeat or approve. The rule sits where every automated path passes: `PostsService.createPost` and `validateAndCreatePost` clamp when the creation method is `MCP`, `API`, `CLI` or `AUTOPOST` (`smartvideo/agent-draft-only.ts`, pure). A person's request (`WEB`) is not touched.

- `draft`, `schedule` and `update` are stored as `draft` (state DRAFT). A `schedule` date is kept as a planning date on the calendar; no workflow is asked for a channel-less draft, and publishing workflows are closed by patch 0001 in any case.
- `now`, `queue`, `QUEUE` and any other type are refused with HTTP 400 `draft_only` before the body is mapped, validated or stored. For the agent tool the refusal is an `errors` reply the model can read.
- `inter` (repeat) and the repeat-like keys are dropped.
- MCP, API and CLI drafts carry the "AI draft" tag (`ai-draft`), visible in the app; the creation method (`MCP`, `API`, `CLI`, `AUTOPOST`) is stored on the row as well. No migration.
- No path picks a channel: the agent tools need an explicit channel id from the user, the 0050 port stores channel hints only, and a MuAPI or native channel can only be published by the host-signed approval routes (0009, 0060, 0070 to 0073), which no tool, MCP client or API key can reach.
- No self-approval: `approveDraft` runs only inside a confirmed action the server recorded for exactly that tool (a person pressed Approve or answered YES); the model cannot send that record. Native publish, reply, like, thread, delete and spend approvals are host-signed single-use tokens that no agent tool imports or calls (pinned by `agent-draft-only.paths.spec.ts`).

| Path | What it can set | Guarantee | Check |
|---|---|---|---|
| Agent tool `integrationSchedulePostTool` (chat, comms, MCP `/mcp`) | type, date, channel, content | stored as draft with the AI draft tag; `schedule` becomes a draft with a planning date; `now` and queue refused (also before parking for approval); no repeat field; reply and description say "draft, nothing is published" | `agent-draft-only.spec.ts` (ran), `agent-draft-only.paths.spec.ts` (ran); tool spec cases in `integration.schedule.post.spec.ts`: written, not run here |
| Agent tool `reschedulePost` | date | changes the date only (`changeDate(..., 'update')`), no queue, no workflow | `agent-draft-only.paths.spec.ts` (ran); `posts.reschedule.tool.spec.ts` updated, not run here |
| Agent tool `approveDraft` | campaign draft approval | refused unless a server-recorded confirmation for this tool exists; never publishes | `agent-draft-only.spec.ts` (ran); tool spec: written, not run here |
| Agent tool `deletePost`, `commentReply`, `mediaStudioGenerate` | local delete, comment reply, spend | unchanged: parked for approval in chat and in the app; native reply, like and remote delete need the host-signed approval (0071, 0073); none imports an approval verifier | `agent-draft-only.paths.spec.ts` (ran) pins the no-import rule; the approval chain is covered by the 0071 and 0073 specs |
| SmartVideo hook tools and the 0050 agent port (`createDraft`) | video URL, caption, channel hints | channel-less draft only; a publishing class or any date, type or publish field is refused (patches 0003, 0050) | specs inside patches 0003 and 0050 |
| MCP `/mcp` (all tools) | whatever the tools above allow | there is no separate create route: every post tool is one of the rows above | `agent-draft-only.paths.spec.ts` (ran) reads every tool file |
| MCP `/media-mcp` | media generation only | creates no post; spend limits and scopes are those of `media-mcp-security` | not changed, not re-verified here |
| Public API `POST /public/v1/posts` | type, date, repeat, channel | clamped in the service as above; `now` and queue refused with 400 `draft_only` | service spec `posts.service.draft-only.spec.ts`: written, not run here; clamp itself `agent-draft-only.spec.ts` (ran) |
| Public API `PUT /public/v1/posts/:id/status` | draft or schedule | `schedule` refused with 403 `draft_only`; `draft` allowed | `public.integrations.posts.spec.ts` updated, not run here |
| Public API `PUT .../release-id`, `DELETE .../posts` | release id, local delete | neither publishes | not changed |
| Autopost "generate drafts" | creates drafts | upstream already stores `type: 'draft'`; the service clamp covers it too (patch 0090 owns the feature) | clamp: `agent-draft-only.spec.ts` (ran) |
| Calendar, preview, "add to calendar", drag to a date (app) | a person sets date and state | a person's choice; a QUEUE row is a planning item only, because no publishing workflow is registered (0001) and the calendar labels it planning (0011) | gate specs of 0001; no new check |
| Bulk Create and CSV import (app) | a person uploads rows | creates planning rows (`schedule`), never published (0001); not an automated path | no new check |
| Repeat and recurring fields | `inter` | dropped for automated paths; for a person the repeat workflow does not run (0001) | `agent-draft-only.spec.ts` (ran) |
| Plugs and comment auto-reply | plug text, reply text | plug and reply workflows are closed (0001); an agent reply is refused without approval (0071) | gate specs of 0001 and 0071 |
| AI chat "Approve and schedule" card | a person approves the parked call | the card now shows "Save as draft"; confirming runs the same clamp, so the result is a draft | `agent-draft-only.spec.ts` (ran); gate spec unchanged |

Not verified: nothing here was run in a browser, against a database, or against a live provider. The specs that import Nest or Mastra (tool, service, public controller) cannot run in this checkout because `vendor/postmill` has no `node_modules`; they were written against the existing harness and need a run in the patched tree with dependencies installed.

## 14. Autopost on demand (PORT-FIX-04 part A, patch 0090)

Upstream v2.0.0 autopost is an hourly loop: saving an active rule sends `autopost/process`; the Inngest function `autopost-process` runs `AutopostActivity.autoPost` (`AutopostService.startAutopost`), sleeps one hour and sends the event again. Patch 0001 keeps that function closed (it is not on the allow-list, and the gate specs still pin it). Patch 0090 keeps the saved sources and replaces the loop with a click.

- **No automation**: `processCron` and `changeActive` are removed from the service, `POST /autopost/:id/active` is removed from the controller, `createAutopost` stores `active: false` whatever the body says, `stopAll` only clears the stored flag, and `startAutopost` (the only thing the closed activity calls) returns without reading a feed. A gate spec strips comments and fails on `inngest`, `setInterval`, `setTimeout`, `@Cron`, `step.sleep` or `processCron` in the service, and on any `generateImage` or `type: 'schedule' | 'now'`.
- **Routes** (cookie session with CSRF, `posts:create`, organization from the session): `POST /autopost/:id/test` (10 per minute, dry run: reads the feed, lists what a click would draft, whether the organization's AI is configured; writes nothing) and `POST /autopost/:id/generate-drafts` (5 per minute). The source is loaded by id AND organization, so another organization's id answers 404 before any fetch.
- **One bounded run** (`AutopostService.generateDraftsNow`): a per-source in-process lock (second click: 409; multi-instance deployments would need a shared lock, not added), feed read through `smartvideo/autopost/autopost-feed.ts` (shared `safeFetch` with a 10 s timeout, body capped at 1 MB while streaming, at most 50 items, links must be http or https), then `pickNewItems`: items newer than `lastUrl`, oldest first, at most 5 (a first run or a feed that no longer contains `lastUrl` takes the newest 5), channels capped at 10 (selected channels that belong to the organization and are not disabled, or all of them when none is selected).
- **Text**: with "write with my AI provider" the text comes from `AIModelProvider.langchainModel('utility', orgId)`, which resolves only the organization's own configured provider; no provider means 422 `ai_not_configured` before any draft exists (upstream removed the environment-key fallback in v3.6.3). Without it the rule's fixed text (or the item title) is used and no model is called. No picture: the rule's `addPicture` is forced to false and nothing calls the media service, so there is no paid generation and no approval to bypass.
- **Draft**: `PostsService.createPost` with `type: 'draft'`, creation method `AUTOPOST`, the signed-in user as creator, a calendar slot from `findFreeDateTime` as a planning date only (a DRAFT row has no workflow: `startWorkflow` returns early for DRAFT), the item link as the last paragraph. `lastUrl` moves to that item only after its draft exists, so a failed item is retried and a created item is never repeated. A failure after some drafts keeps them and reports the failure; a failure before any draft is raised as the matching HTTP error.
- **UI**: the row shows "Generate on demand", **Generate drafts now**, **Test**, Edit and Delete; the AUTOPOST badge and filter read "AI draft". Patch 0091 (section 13) also clamps `AUTOPOST` in `PostsService` as a second line of defence.

Not verified: no live feed, AI provider, database, browser or build; the specs use fakes, and the real `safeFetch` only for address literals and schemes that are refused before any network access (a refused redirect hop relies on `safeFetch`'s own per-hop check, covered by its upstream specs).

## 15. The AI assistant on the customer's own OpenAI key (PORT-FIX-05 part A, patch 0100)

The original Postmill agents (supervisor plus the content, media, analytics and ops specialists, CopilotKit at `/copilot/agent`, MCP, the chat apps) run on Mastra. Patch 0100 makes them work end to end on the **customer's own OpenAI key and nothing else**. Upstream already did most of it; the patch closes the rest and fails closed.

- **Where the key lives.** Settings > AI (the upstream `/settings/ai` screen, reused) saves the key per organization in `AIOrgProviderConfig`, encrypted with the existing `EncryptionService` (AES through `AuthService`). `GET /settings/ai/config` and `/providers` never return it (secret fields are dropped, the active row's credentials are stripped); the audit log redacts it. The customer can enter, rotate (save again) and remove (delete) it, and switch it Off without deleting it.
- **No platform key, ever.** Upstream removed the deployment-key fallback (`AIModelProvider._resolveConfig`: no active provider for the organization means AI is OFF). Patch 0100 keeps that and adds: a stored provider that is not allowed is ignored in every resolution path (active, default model, both fallbacks), and preflight fails when `OPENAI_API_KEY`, `ANTHROPIC_API_KEY` or `GEMINI_API_KEY` is set on the service. With no usable key `/copilot/agent` and `/copilot/chat` answer 422 `ai_key_missing` "Add your OpenAI key in Settings > AI." and the agent page shows the same sentence with the button to Settings. Every other AI feature already degrades the same way (`resolveConfigForScope` returns null).
- **OpenAI only.** `SMARTVIDEO_AI_PROVIDERS=openai` (set by the deploy templates, the Beam pod and `gen-keys.mjs`; preflight requires exactly `openai`). The provider list in Settings > AI, `PUT config`, `set-active` and `test` accept only listed providers (HTTP 400 otherwise); the list is empty-and-closed if the variable is set but blank. In this mode a credential set is the API key only: a Base URL or any other filled field is refused, so the key can only reach OpenAI's own address (this also removes the customer-typed-URL SSRF surface). Unset keeps stock Postmill's full list. I chose OpenAI only because it is the one provider the task named; the other upstream providers do work with customer keys, and widening the list is one variable (`SMARTVIDEO_AI_PROVIDERS=openai,anthropic`), though preflight then needs its check relaxed.
- **Models.** Nothing is hard-coded: the model list comes from the OpenAI adapter (`listModels` with the customer's key), the defaults from Settings > AI > Model defaults, seeded from that list when the first key is saved (upstream `DefaultsSeedService`).
- **Fail-closed runtime.** In a SmartSocial deployment (`SMARTVIDEO_AI_PROVIDERS` or `SMARTVIDEO_SSO=1`) `MastraService` refuses to build the agents (HTTP 503 `agent_runtime_not_ready`, logged) when `SMARTVIDEO_MASTRA_SCHEMA` is missing or `public`, when `SMARTVIDEO_AI_PROVIDERS` is missing, or when the `mastra_threads`, `mastra_messages` or `mastra_resources` table is not in that schema (a read-only catalog query, once per process after it passes). With the variable set, patch 0013 keeps `PostgresStore` DDL-free (`disableInit`), so the runtime role never sends `CREATE`. The 38 tables of migration `0004` plus the baseline's thread and message tables are the reviewed source; no migration is added.
- **Limits** (only in this mode; env-tunable and clamped): 12 runs a minute per person and 30 per organization (429 `agent_rate_limited`, nothing counted for a refused call), 10 model/tool steps and 4096 output tokens per run (Mastra `defaultOptions` on the supervisor or flat agent; specialists keep Mastra's default step cap), and the request is closed after 120 seconds. Nothing runs in the background: no AI cron, queue or Inngest function was added, so the service still sleeps. The counters are in memory, per process (a restart resets them, two instances each allow the limit). The customer pays OpenAI for what the assistant uses; Settings > AI shows that notice and the existing per-organization budget caps stay.
- **Human approval is untouched.** Patch 0100 changes none of the confirmation code. Publish, reply, like, delete and spend still need a person's click (0071 to 0073, 0091, `CommsConfirmationGate`); a pin test fails if the patch touches those files.
- **Tests.** Pure: `customer-ai-key.spec.ts` (20) and `agent-limits.spec.ts` (11) run with plain vitest. Written, not run here (they need the patched tree's dependencies): the org settings service spec (list, refuse, encrypted at rest, never returned, no fallback), `mastra.service.fail-closed.spec.ts`, and the frontend descriptor spec. Host: `muapi/test/customerAiKeyPatch.test.ts` (9) and the deploy test.

Not verified: no live OpenAI call, no database, no browser, no build; the 422/429/503 responses are source-pinned, not requested; `defaultOptions` is the Mastra 1.x option name and the installed version's typings were not available to compile it; whether `@ag-ui/mastra` passes its own step limit over the agent default is unchecked.


## 16. Brand memory and the SmartVideo tool registry for the original agents (PORT-FIX-05 part B, patch 0101)

Scope: the ORIGINAL Postmill agents (supervisor, content, media, ops, analytics specialists, the flat agent and `/mcp`). Nothing here publishes, schedules or approves; the draft-only rules of 0071 to 0073 and 0091 are untouched (a host test pins that 0101 touches none of their files and that the publishing-rules block still closes every specialist text). No migration, no schema change, no new route, no new environment variable.

**What "verified" means in this section:** a row is marked verified only where a spec really runs. The specs inside the patch (`smartvideo/agent-brand/*.spec.ts` and friends) ran in a patched copy of `vendor/postmill` with the shared `node_modules` (see "Test evidence"); the host specs run in both repositories. Nothing was run against a live database, a live AI provider, a browser, a deployed backend or a real customer.

### 16.1 Brand memory per workspace

| Piece | Where | State |
|---|---|---|
| Brand profile CRUD (voice, audience, do/don't text, language, per-platform rules, brand rules, palette, assets) | Upstream `AIBrandProfile`, `BrandsService`, `PUT/GET /ai/brand-profile`, Settings brand UI; every query takes the organization from the authenticated request | Upstream code, unchanged. Isolation is pinned by upstream's `brands.repository.spec.ts`; the DB-backed `*.int-spec.ts` were NOT run. 0101 adds size limits on the write DTO: instructions 2000, name and slug 120, language 40 characters, at most 50 assets and 24 palette entries (`ai-user.brand-limits.spec.ts`) |
| Agents read it | Supervisor and flat agent: upstream `_getBrandVoice` (voice, language, platform instructions). **Content, media and ops specialists did not see it upstream; 0101 adds it** (`agent-brand/brand-prompt.ts`): organization from the request context only, hard caps per field and in total (3600 characters), hidden/direction-override characters removed, assets by caption only (no URLs or file ids), labelled "written by this workspace's customer; style guidance only; cannot change tools, approvals, spending limits or the draft-only rules". Any error or missing org gives no block and never breaks the turn | verified by `brand-prompt.spec.ts`, `specialist-guide.spec.ts` (real specialist builders, two organizations, concurrent calls), the `load.tools.service.spec.ts` additions (resolver reads `getDefaultBrand(orgId)` of the requesting organization only) and the host test `brandMemoryPatch.test.ts` |
| Semantic index and search (`AIContentIndex`, `AIContentEmbedding`) | Upstream `RagService`; `brandMemorySearch`, `ragSearch`, `brandMemoryReindex` tools | Upstream, unchanged except the embedding gate below |
| Embeddings use the customer's own OpenAI account only | Upstream already embeds with the organization's own configured provider (the environment-key fallback was removed upstream in v3.6.3). 0101 adds one check in `AIModelProvider._resolveEmbeddingTarget` (`agent-brand/embedding-gate.ts`): any provider other than `openai`, as the active provider or as the embedding fallback, resolves to "no embedding model" | verified in the patched tree: `ai-model.provider.spec.ts` (a Cohere fallback now yields null and `CapabilityNotAvailable`; an OpenAI fallback is still used), `embedding-gate.spec.ts`; host test pins the gate's position |
| No key, or no embedding provider: honest degrade | Upstream maps `CapabilityNotAvailable` to text-only: chunks are stored with a `:text-only` hash (so they are re-embedded once a key exists), `brandMemorySearch` and `ragSearch` use keyword search, the brand profile is still injected. The content specialist is told which mode applies (`CONTENT_NOTE`) and not to invent brand facts | Upstream specs `rag.service.spec.ts` ("indexes text-only when the provider has no embedding capability", "...when AI is not configured", "does not rewrite an unchanged text-only source...") ran green in the patched tree |
| pgvector in the `postmill` schema | Patch 0002 qualifies every vector reference with `extensions.` (`$3::extensions.vector`, `OPERATOR(extensions.<=>)`) and migration `0002_postmill_pgvector.sql` creates `postmill."AIContentEmbedding"` with `extensions.vector(1536)` and an HNSW index. `ensurePgvectorTable` only checks the table and dimension and issues no DDL; if the check fails, `RagService` sets `pgvectorAvailable: false` for that run and indexes and searches text-only, then tries again on the next call, so vector search is never disabled permanently. The pinned dimension is 1536 (`text-embedding-3-small`); another dimension needs its own reviewed migration and until then degrades the same way | `ai-rag.repository.spec.ts` and `rag.service.spec.ts` ("falls back to text search when pgvector is unavailable", "indexes chunks without embeddings when pgvector is unavailable") green in the patched tree; facts pinned by `brandMemoryPatch.test.ts`. **NOT verified here:** a real Postgres with pgvector 0.8.0 (the earlier local proof used 0.6.0, see `PGVECTOR_COMPATIBILITY.md`), and migration 0002 has not been applied to the real project |
| Per-organization isolation of memory | Every embedding row carries `organizationId`; searches filter on it; the `AIContentEmbedding` row is deleted with its `AIContentIndex` row (`ON DELETE CASCADE`), re-indexing replaces a source's chunks, deleting the organization cascades everything | Upstream SQL specs and the earlier local proof (`PGVECTOR_COMPATIBILITY.md`); migration text pinned by the host test. Not re-run against a database |
| Nothing goes to a third party except the customer's OpenAI | The gate above plus 0100 (chat providers allow-listed, key from the customer only). 0101 adds no URL, no `fetch`, no key handling (host test greps the patch) | verified at source level only |

Size limits that existed before: none on brand text. Customers with a profile larger than the new DTO limits can still read and use it; only a new edit above the limit is refused.

### 16.2 The agent tool registry (registered / read-works / paid-gated)

Registration path: `SMARTVIDEO_AGENT_TOOLS_MODULE` names the host module (`services/postmill/host-agent-tools`); patch 0003's loader validates it (policy for each tool, no publishing class, `readOnlyHint` rules), wraps every tool as `commsGate.wrap(firewall.wrap(tool))` and appends the assigned names to the media and ops specialists' lists (patch 0050 supplies the in-process draft and campaign service). Upstream tool names are not renamed. With the variable unset nothing is added (the specialist text gains no tool paragraph).

What each agent sees, when the module is configured: the **supervisor** owns only `integrationList` and reaches everything else by delegating to a specialist; the **media specialist** gets the 15 tools marked M, the **ops specialist** the 6 marked O; the **content** and **analytics** specialists get none; the **flat agent** (`AGENT_SUPERVISOR_ENABLED=false`) and **`/mcp`** see all 21. The media and ops instructions now include a paragraph generated from exactly the names that were registered (one line per tool, the not-entitled rule, and the spend rule only when `smartvideoMuapiGenerate` is present).

Columns: **Registered** = accepted by the real hook validation code and present in the specialist list (`agentRegistry.test.ts`, with the hook code produced by applying patch 0003 to the vendor files). **Read works** = every HTTP route the tool calls is on the host's real actor-token allow-list, parsed from the host source in the test (`src/lib/postmill/actorRoutes.ts` in OpenHiggsBolt, `netlify/functions/_shared/postmillActorAuth.js` in remix); port = answered in process through a port, not over HTTP. **Gated** = what stands between the model and an effect.

| Tool | Class | Spec | Backed by | Registered | Read works over the actor token | Gate |
|---|---|---|---|---|---|---|
| `smartvideoBusinessProfileList` | read | M | `GET /api/personalization/business-profiles` | yes | yes (route allowed) | entitlement |
| `smartvideoBusinessProfileGet` | read | M | same | yes | yes | entitlement |
| `smartvideoBulkCampaignStatus` | read | M | `GET /api/personalization/bulk-campaigns` | yes | yes | entitlement |
| `smartvideoBusinessDiscover` | read | M | `POST /api/personalization/find-businesses` | yes | yes | entitlement |
| `smartvideoMediaLibraryList` | read | M | `GET /api/assets/library` | yes | yes | entitlement |
| `smartvideoVideoPagesList` | read | M | `GET /api/landing-pages` | yes | yes | entitlement |
| `smartvideoOutreachCampaignList` | read | O | `GET /api/outreach/campaigns` | yes | yes | entitlement |
| `smartvideoOpenverseSearch` | read | M | `GET /api/openverse/{images,audio}/search` | yes | **NO: route is not on the actor allow-list in either app, the call answers 401 and the tool reports an error** | entitlement |
| `smartvideoPexelsSearch` | read | M | `GET /api/pexels/{photos,videos}/search` | yes | **NO (same)** | entitlement |
| `smartvideoPixabaySearch` | read | M | `GET /api/pixabay/{images,videos}/search` | yes | **NO (same)** | entitlement |
| `smartvideoBulkGenerationPlan` | read | M | port: host-core plan builder (free mode: no port call) | yes | port; free mode proven to make zero paid calls | entitlement |
| `smartvideoMuapiJobStatus` | read | M | port: MuAPI job store | yes | port | entitlement |
| `smartvideoMuapiAccountList` | read | O | port: `discoverAccounts` | yes | port | entitlement |
| `smartvideoRenderBatchPrepare` | read | M | port: projects | yes | port | entitlement |
| `smartvideoPostmillDraftGet` | read | O | port: in-process draft service (0050) | yes | port | entitlement |
| `smartvideoBulkProjectsCreate` | write | M | port: projects, `GET/POST /api/personalization/project` | yes | **NO: the project route accepts no actor token (known gap)** | entitlement, upstream approval parking |
| `smartvideoProfileProjectsCreate` | write | M | same | yes | **NO (same)** | entitlement, approval parking |
| `smartvideoPostmillDraftCreate` | write | O | port: in-process draft service (type `draft`) | yes | port | entitlement, approval parking, 0091 clamp |
| `smartvideoCampaignCreate` | write | O | port | yes | port | entitlement, approval parking |
| `smartvideoCalendarPlanEntry` | write | O | port | yes | port | entitlement, approval parking |
| `smartvideoMuapiGenerate` | **paid** | M | port: MuAPI generation | yes | n/a | entitlement, **SpendAuthorization for the exact plan hash** (single use, unexpired, at least the quote, per-call cap), approval parking, never reachable over MCP |

"Registered", "route allowed" and the gate behaviour are verified by specs that run (`services/postmill/agent-tools/test/agentRegistry.test.ts`, 34 tests, plus the existing `bundle.test.ts` and `permissions.test.ts`). The two lists of gaps above are asserted explicitly by that spec, so adding a route to either host fails the test until this table is updated. "Read works" is a statement about the allow-list and the request the tool makes; the tools were NOT run against a real host deployment, and the host route handlers are covered by their own existing tests (OpenHiggsBolt `tests/postmill-agent-entitlement.vitest.test.ts`, remix `netlify/functions/__tests__/postmill-agent-actor.test.js`).

**Paid tools and the approval panel.** `smartvideoMuapiGenerate` called without a SpendAuthorization starts nothing and returns `spend_authorization_required` with the plan hash and quote; the customer approves the spend in the host's `AgentSpendApprovalPanel` (both repositories contain it), which is how the SpendAuthorization reaches the tool. The specialist text tells the model that the approval happens in that panel and never in chat. One earlier limitation stands (`AGENT_TOOLS_HOOK.md`): upstream's confirmation re-run uses a fresh request context, so the host must supply the authorization into that context; the wiring in the deployed backend was not exercised here.

### 16.3 Entitlement required, honestly

Every tool checks the paid-access answer of the host (`GET /api/postmill/agent-entitlement`, actor token) before any other work. An unpaid customer now gets `{ status: "refused", code: "not_entitled", message: "Entitlement required: <feature> is part of a paid SmartVideo plan ... do not retry ...", entitlement: { required: true, feature, verified: true, retry: false } }`; when the check itself could not be completed (host down, 5xx, bad body) the answer says it could not be verified, with `verified: false, retry: true`, and does not suggest an upgrade. A 403 from a host data route is the same kind of answer. The specialist paragraph tells the model to relay it plainly, name the feature, say nothing was done and not to work around it. Verified for all 21 tools in `agentRegistry.test.ts` (no port is touched on refusal).

### 16.4 Not done, and why

- Stock search (3 tools) and the project tools (2) cannot work over the actor token until the hosts add those routes to their actor allow-lists. That is a host change with its own review (each route must derive the customer from the token only); it was not made here.
- No live check of pgvector 0.8.0, of migration 0002 on the real project, of any AI provider, of the deployed backend, or of the web agent in a browser.
- 14 specs fail identically in the patched tree with and without 0101 (checked against the stack through 0100): `ai-model.provider.spec.ts` `truncateContent` x5, `load.tools.service.spec.ts` "loads tools from ModuleRef..." x2 (the 0050 port lookup adds a `ModuleRef.get` call), the supervisor routing and flat-agent tool-list specs, three 0091 specs (agent draft, "now" refused, approval card) and two schedule-cap specs (1.3, 4.2d). Not caused by 0101 and not touched here; they need their own fix in the earlier patches.
- The upstream brand settings UI (`components/settings/brand`) was not changed and not run; the API now refuses oversized text with the server's validation error, and how the UI displays that was not checked.

### Test evidence

Patched copy (`vendor/postmill` + patches 0001 to 0101 through `apply-patches.sh`, zero reject, fuzz or offset; `vendor/postmill` untouched): `smartvideo/agent-brand` 3 spec files, `chat` area (specialist, publishing-rules, load.tools specs), `ai-model.provider.spec.ts`, `rag.service` and `ai-rag` specs, `apps/backend` `ai-user.brand-limits.spec.ts`. Host: `services/postmill/agent-tools` (342 tests), `services/postmill/muapi/test/brandMemoryPatch.test.ts` (10 tests), plus the other host suites listed in the tracker note.

## 17. Collaboration under SSO (PORT-FIX-06 part A, patch 0110)

Under `SMARTVIDEO_SSO=1` a Postmill member is a SmartVideo customer: signed in by the host app (Clerk), bridged by the existing broker session, with their own entitlement. Upstream's team flow assumed the opposite (the inviter types an e-mail address, a one-hour signed link goes out by mail, the invitee registers a Postmill account with a password), and the audit (`B-feature-audit.md`, item 14 and 15) could not show that it worked: e-mail is off in the SmartVideo deployments and every SSO account has a synthetic address (`<id>@<app>.sso.smartvid.app`). Patch 0110 replaces the flow in SSO mode only; with the variable unset nothing changes.

### 17.1 What upstream does, and what SSO did to it

| Step | Upstream | Under SSO before 0110 |
|---|---|---|
| Invite | `POST /settings/team` signs `{email, role, roleId, orgId, id, timeLimit}` into a link `/?org=<jwt>` (1 hour), optionally e-mailed | works, but the link is the only artifact: no list, no revoke, no state; e-mail goes nowhere when no provider is set |
| Used marker | one column, `User.inviteId`, overwritten by the user's next invite | a later invite re-opens an earlier link |
| Signed-out invitee | `/auth?org=` parks the jwt in a cookie, the login or register form joins | the broker sign-in ignored the cookie for a first-time customer: the invite was dropped without a word |
| Signed-in invitee | `proxy.ts` posts `/user/join-org`, always redirects to `/?added=true` | same; a refused join looked like success |
| "Create user" | `POST /settings/team/create-user` makes an account with a password | still open: a second login with a Postmill password |
| Mail | invitation, digests, notification mail to the member's address | synthetic addresses were only skipped by the welcome and newsletter paths |

### 17.2 The model

- **The invite is a link the inviter copies.** `POST /settings/team` (permission `members:manage`, the inviter's role ceiling unchanged) now returns `{ url, id, expiresAt, role, emailed, emailSkipped? }`. The link is shown once. No e-mail address is needed or stored.
- **A server-side ledger gives the link a life cycle** (`smartvideo/collab/invite-ledger.ts`, Redis only, no migration): one record per invite keyed by organization and a 128-bit id; default 72 hours (`SMARTVIDEO_INVITE_TTL_HOURS`, bounded 1 hour to 14 days); single use through an atomic read-and-delete; revocable (`DELETE /settings/team/invites/:id`, listed by `GET /settings/team/invites`, summary fields only, never the link); at most 25 open invites per organization and 30 created per hour; routes throttled. The signed link must match a live record, so an upstream style stateless link (5 character id) is refused in SSO mode. If Redis cannot be reached the answer is 503, never an accepted invite (without `REDIS_URL`, Postmill's in-memory stand-in has no `eval`, so invitations answer 503 instead of working unsafely).
- **Acceptance needs the invitee's own host session.** The link only parks a cookie (24 hours under SSO, so the invitee can sign up or buy at the host first). The join happens in the existing places (`/user/join-org` for a signed-in customer, the OIDC callback for a returning one, and now also the first sign-in of a new customer) and always through `OrganizationService.addUserToOrg`, which in SSO mode claims the ledger record first. A customer without the `social` entitlement never receives a handoff (broker `tokens.mjs`), so they stop at the host's locked preview and cannot reach acceptance; the same address in two apps stays two identities (`broker.test.mjs`). The invite carries no address and the join is by user id only: **no account is matched or merged by e-mail**.
- **An existing member opening a second link is told they are in and the link is not spent.** If the organization refuses the join (deleted, a seat limit when billing is on) the link is given back so it works after the cause is fixed. Seats are upstream's `_seatAvailable`; billing is off in the SSO deployments, so there is no seat cap and the UI claims none.
- **Roles are upstream RBAC roles** (`roleId`, or the system `admin` and `member`). The role is read from the server record when the member joins, not from the link.
- **No second login.** `POST /settings/team/create-user` answers 404 under SSO (`SsoNativeAuthDisabledGuard`); the Create User button is hidden; no password or registration code is added anywhere.
- **Audit.** `invite.created`, `invite.accepted` and `invite.revoked` are written to the organization's audit log (no link, no secret in the metadata).

### 17.3 E-mail, honestly

E-mail is an optional extra only when the inviter ticks "Also e-mail the link", typed a real address, and the deployment has an e-mail provider (`GET /settings/team/invites` reports `emailAvailable`). In every other case nothing is sent and nothing fails: the answer says `emailSkipped: not_requested | no_address | synthetic_address | no_email_provider`, and the page shows the link to copy. A failing send never fails the invite.

The synthetic SSO address is now treated as unmailable in the one function every e-mail path already asks (`isPlaceholderLoginEmail`): transactional mail, instant notification fan-out, the daily and weekly digest jobs restored by 0025 (queued rows for such a recipient are discarded, as upstream already does for placeholder addresses), the digest backfill. `EmailService.sendEmail` additionally skips the synthetic address before queueing. No bounce, no retry, no error line. The agent digest goes through the same notification path. Not changed: whether to pass the broker's real e-mail as the notification address (the audit's suggestion) is a separate decision and was not made here.

### 17.4 The customer's view

Team page: **Invite Member** opens "Create invite link" (optional note, role, optional e-mail); the link appears with "works once and expires in N hours, the person signs in to their own SmartVideo account", a Copy invite link button (and an honest message when the browser blocks copying), and **Open invitations** lists each one with Revoke. A customer whose link was used, revoked or expired, or whose workspace refused them, lands on the dashboard with a banner saying so and asking for a new link (`?inviteError=` from `proxy.ts`, reason words only).

### 17.5 Not done, and not verified

- Nothing in the broker, the bridge, host-core or the app routes changed; the entitlement and no-merge guarantees are the existing ones.
- Member rows still show the synthetic address as the member's e-mail; masking it in the table was not done.
- Revoking an invite does not remove a member who already joined (use Remove member).
- An entitlement that ends after joining is not detected by Postmill; the 8 hour session cap (0006) and the host's handoff checks apply as before.
- No live Redis (the Lua claim and counter scripts), no deployed backend, no browser run of the invite, host sign-in and join round trip.
- The Nest and Next specs carried in the patch (organization service wiring, first-sign-in join, create-user guard, e-mail queue skip, proxy) are written but were not run: the patched tree's dependencies are not installed in this environment.

### Test evidence

Patched copy (`vendor/postmill` + patches 0001 to 0110 through `apply-patches.sh`, zero reject, fuzz or offset; `vendor/postmill` untouched). Run here: the carried ledger and acceptance specs (`smartvideo/collab/*.spec.ts`), the e-mail placeholder spec, the copy-link form, open-invitation list and refusal banner specs in jsdom with the framework modules stubbed. Host: `services/postmill/muapi/test/collabInvitePatch.test.ts` (extracts the carried modules from the patch and runs them), `services/postmill/broker/test/broker.test.mjs` (entitlement and no-merge, unchanged), `services/postmill/hook/test/hook-patch.test.mjs` test 7 (the whole set applies).

## 18. Calendar sharing and organization settings (PORT-FIX-06 part B, patch 0111)

### 18.1 What upstream does, and what we changed

Upstream v2.0.0 lets a member make a link to the organization's calendar that anyone can open without logging in, and (optionally) approve posts or request changes; it also has public analytics, campaign-report and design-preview links. Until now `SMARTVIDEO_CALENDAR_SHARE=1` (patch 0010) was the only switch, it covered the calendar only, it was in no deploy template, and the analytics, campaign and design links were not behind any switch. Patch 0111 makes the calendar link safe to turn on, puts every logged-out share family behind the same switch, and turns the switch on in the deploy templates.

### 18.2 The calendar link (the model)

- **Who:** a workspace admin only. Reading, creating, changing and revoking the link need `organization:update` (the owner and admin roles; before 0111 `posts:update` was enough, which any editor holds). The "Share with client" button is hidden without it.
- **What the viewer sees:** the planning calendar of ONE organization (everything, one campaign, or one brand): post text, planned dates, state (draft, planned, published history), the platform's name and picture. The page says "Planning only. Nothing on this page publishes automatically." (the server also returns `planningOnly: true` and the same sentence). There is no publish, schedule, connect or delete call on the public routes (pinned), no account token, no provider credential, no MuAPI key, no organization id and not the share token itself (pinned by `calendar-share.planning-only.spec.ts`; the repository selects an explicit field list).
- **Approvals** stay what upstream made them: off unless the admin ticks the box, and the call only records a name and a note on a draft; it never schedules or publishes anything.
- **Token:** 32 random bytes (64 hex). Unguessable, unique, never derived from an id. Post references inside the page are HMACs of the token, so they are not post ids.
- **Expiry:** per link; default 7 days, at most 90 (upstream: one year). An expired link answers 404 the same as an unknown one, with no post read.
- **Revoke:** disabling answers 404 at once. Enabling the same scope again issues a NEW token; the old link stays dead.
- **Isolation:** one row per organization and scope; the posts query is bound to the row's organization. Two organizations never share a token or a result (pinned with an in-memory repository that behaves like the real one).
- **Rate limit:** every public route carries its own throttle (calendar 60 reads and 10 reviews per minute; analytics and campaign 30 per minute; design preview 600 per hour); link management 20 per minute.
- **A lapsed plan:** Postmill cannot see the host entitlement. The links of a customer whose plan ended keep answering until they expire (at most 90 days, default 7) or an admin revokes them. This is the reason for the 90 day cap. Not fixed here.

### 18.3 Every public route and its protection

`PUBLIC_ROUTE_INVENTORY` (`smartvideo/sharing/public-share.ts`) lists every backend controller under `/public`; `public-route-inventory.spec.ts` reads the source tree and fails when a new one is not listed. Verified = a spec that ran asserts it.

| Controller (prefix) | Anonymous? | Protection | Behind `SMARTVIDEO_CALENDAR_SHARE=1`? | Verified by |
|---|---|---|---|---|
| `PublicCalendarShareController` `/public/calendar-share` | yes | share token, expiry, revoke, throttle, no secrets in the payload | yes | inventory spec, `calendar-share.planning-only.spec.ts`, `calendar-share.switch.spec.ts` (all ran) |
| `PublicAnalyticsController` `/public/analytics-report` | yes | share token (rotate to revoke), whitelist report, throttle 30/min | yes (new in 0111) | inventory spec (guard and throttle ran); the report content is upstream's and was not re-audited |
| `PublicCampaignController` `/public/campaign-report` | yes | share token, throttle 30/min | yes (new) | inventory spec (guard and throttle ran); report content not re-audited |
| `PublicDesignShareController` `/public/design-share` | yes | share token, throttle (10 to 600), comments and approval need a name | yes (new) | inventory spec (guard and throttle ran) |
| `PublicController` `/public` (`POST /t`, `POST /modify-subscription`, `GET /stream`) | yes | `/t` writes an anonymous tracking row; `modify-subscription` needs a server-signed token; `/stream` proxies an mp4 URL the caller supplies, no organization data | no | listed in the inventory only; behaviour is upstream's and not run here |
| `PublicCatalogController` `/public/integrations` | yes | static provider list, no organization data | no | listed in the inventory only |
| `PublicIntegrationsController`, `PublicAnalyticsV1Controller` `/public/v1` | no | organization API key or session | n/a | listed only; upstream's guards |

The member side of every family (create or revoke a link: calendar, campaign, design, analytics) is behind the same switch, so the product never mints a link that answers 404. The designer's own team preview is not a link and is not gated (pinned).

### 18.4 Settings under SSO (organization, members, roles)

What upstream v2.0.0 has: Settings has no organization name or logo editor (the workspace name comes from the host company at first sign-in; there is no logo field in the schema), so none was invented. Workspaces are the organization selector; roles and members are on the Team page (patch 0110 owns invitations and membership).

- **Settings > SmartVideo account** (only under `SMARTVIDEO_SSO=1`, every member): the workspace name (read only), the member's role, whether they may change workspace settings and share links (only an admin may), and the host-managed list with a link back to the SmartVideo account (the first origin of `NEXT_PUBLIC_SMARTVIDEO_BRIDGE_HOSTS`, the variable Bulk Create and channel sync already use; plain https only, else `https://smartvid.app`).
- **Billing and payment:** hidden. The app layout forces `billingEnabled` false under SSO, so the Subscription page, checkout dialogs and billing prompts do not appear; the sentence "Your plan, billing and payment details are managed in your SmartVideo account." is shown instead. No Postmill billing.
- **Password and sign-in e-mail:** the Security tab shows the sentence and the link instead of the two forms (the routes already answer 404 under SSO, patch 0006).
- **Delete account:** `DELETE /organizations/:id` and `DELETE /user/me` answer 403 with "This account is managed in your SmartVideo account. Delete it there." under SSO; unset, nothing changes.
- **Roles:** upstream RBAC is untouched. Only `organization:update` edits workspace settings and share links; only `members:manage` changes members and roles (Team page, Part A); everyone else sees them read only or not at all.

### 18.5 Not done, and not verified

- No migration (none is needed: the existing `CalendarShare` row already has token, scope, expiry, enabled flag).
- Notifications about publishing results are PORT-FIX-07.
- No live backend, browser or deployed run: no real link was opened logged out, no throttle was exercised under load, the Settings page and the Security tab were rendered only in jsdom.
- The analytics and campaign report payloads and `/public/stream` were not re-audited; they are upstream's.
- An admin with an expired plan can still revoke; a customer whose entitlement ended keeps working links until expiry (18.2).
- The Settings > Organization name and logo editor does not exist upstream and was not added.

### Test evidence

Patched copy (`vendor/postmill` + patches 0001 to 0111 through `apply-patches.sh`, zero reject, fuzz or offset; `vendor/postmill` untouched). Run there (Postmill's vitest with the installed dependencies of a sibling checkout): backend `public-route-inventory.spec.ts` (7), `account-deletion.host-managed.spec.ts` (2), the updated `calendar-share.controller.spec.ts` (5) and the existing calendar, design and RBAC coverage specs; libraries `calendar-share.planning-only.spec.ts` (9), `org-settings.policy.spec.ts` (5), `org-settings.guard.spec.ts` (2), the updated `calendar-share.service.spec.ts`; frontend `host-managed-notice.spec.tsx` (3), `settings-nav.host-managed.spec.tsx` (4), `settings/account/page.spec.tsx` (2), `user/me/page.sso.spec.tsx` (2), the public-calendar planning-only case (1) and the updated nav, share dialog and button specs. Host: `muapi/test/calendarSharePatch.test.ts` (14), `deploy/test/deploy.test.mjs` (22 with the new template test), `hook/test/hook-patch.test.mjs` (7, the apply test included).


## 19. Notifications: in-app results (PORT-FIX-07 part A, patch 0120)

> Verified = a spec that ran in the patched copy (see "Test evidence" at the end of this section). Nothing here was run against a live Postgres, Redis or browser.

### 19.1 What upstream does, and why the feed was silent

Upstream tells the customer about a post through `notifyPostPublished`, `notifyPostPublishFailure` and `notifyChannelError`, all called from the Inngest publish workflow (`post-publish`, `post.activity.ts`). That workflow, and the other 43 post-publish workflows, are closed in this product (patch 0001 allow-list), so none of those notices ever fire. What is left of the feed is the bell and `/notifications` (upstream components, upstream read / unread / delete behaviour, recipient rows per member). Patch 0025 restored `refresh-token` and `streak-tracker`, and the channel-error notice still fires from the refresh path, but it e-mails (the SSO addresses are synthetic) and says nothing about what a customer's own Publish Now, reply, like, delete, import or draft run actually did.

### 19.2 The model

- **Inline, never in the background.** The notice is written at the ONE success / failure point of the service that did the work (`publishNow`, `perform`, `replyNow`, `deleteNow`, `importSelected`, `generateDraftsNow`, `informAboutRefreshError`). No cron, queue, timer, Inngest event, webhook, new route, migration or schema change (pinned by `notice-closed-paths.spec.ts` and the host test `noticesPatch.test.ts`).
- **The existing feed, in-app channel only.** `SmartVideoNoticeService` calls the existing `NotificationService.notify` with `channels: { email: false, push: false, inApp: true, comms: false }` and `digest: false`. Nothing is mailed (the SSO addresses are synthetic and patch 0110 already refuses them), nothing is pushed, nothing goes to a chat app. A member who switched the in-app channel off for that category gets no row (upstream preference behaviour, kept).
- **Never changes the action.** Every call is wrapped (`try { await this.deps.notices.record(...) } catch { }` at the call site, and `record` itself never throws). A broken feed leaves the publish, reply, like, delete, import or draft run exactly as it was (specs: a throwing writer on every source).
- **Only what happened.** A refusal before the provider was reached (no or replayed approval, wrong person, expired, a stale record from an earlier attempt, validation) changed nothing and the dialog already shows it, so it writes no notice. `trace.attempted` is set at the one place where the provider call is made; an "outcome uncertain" thrown for an EARLIER attempt is not a new result and adds nothing.
- **Honest wording.** Past tense, the customer's channel name, no "scheduled", "will publish", "queued" or "automatic" (pinned for every code by `notice-model.spec.ts`). A MuAPI row says "SmartVideo reported your post as published on Instagram. SmartSocial recorded that report; it did not contact Instagram itself." A thread that stopped says "2 parts of 4 are live on Bluesky. Part 3 did not go through, and the rest were not sent." A draft run says "drafts only: nothing is published unless you publish it yourself."
- **No secrets.** Free text (provider error detail) goes through `scrubText` (bearer tokens, JWTs, app passwords, key shapes, `password=`/`token=`/`approval=` pairs, bounded to 300 characters); the row metadata holds ids and counts only, never the reason, the approval or a token. The action id is the SHA-256 of the single-use approval document (first 32 hex), which cannot be read back.
- **Links.** Always an in-app path: `/posts?post=<id>` for a post, `/posts` for the calendar and for account events. A post id that is not a plain id falls back to `/posts`. The network's own URL is shown in the text only when it is a plain http(s) URL without credentials, and is never the link. The row opens in-app links in the same tab with "Open post", "Open calendar" or "Reconnect account" (frontend `sv-notice-link.ts`; a javascript:, protocol-relative or backslash link is not rendered).
- **One row per action and organization.** `dedupeKey = <family>:<action id>` stored in `metadata.svKey`; before writing, a probe inside the organization (`organizationId` + JSON path `svKey`) and a per-process in-flight set. The same approval is one action whatever its outcome. Organization isolation: the organization id is an argument of every call, the probe and the write are scoped to it, and the same action id in another organization is its own row.
- **Bounded retention, no new cron.** After a write, rows with `metadata.sv = 1` beyond the newest 200 for that organization are soft-deleted (`deletedAt`), oldest first, 100 at a time. Upstream's `retention-purge` (open in the allow-list) still removes old rows by age.
- **Read / unread** is upstream's (`NotificationDelivery` rows per recipient); this patch does not touch it.

### 19.3 What is written, and when

| Source (call point) | Notice | When | Category | Verified by |
|---|---|---|---|---|
| Native Publish Now (`publishNow`) | Published on X (with the network link in the text) / published and now recorded | the post is live and recorded (or recovered record) | `post_published` | `smartvideo-notices.wiring.spec.ts`, `notice-outcomes.spec.ts` |
| same | Not published on X | the provider was called and refused it before the write step | `post_failed` | wiring spec (secret scrubbed) |
| same | Check X: result not confirmed | the write step started and the answer was lost; a retry with a new approval is refused and adds nothing | `post_failed` | wiring spec |
| same | Published on X, not recorded | live on the network, calendar record failed (a retry only records) | `post_failed` | wiring spec |
| Thread (`runThread`, via `publishNow`) | Thread only partly published on X | a part stopped the thread: lists the parts that are live; a stale partial record adds nothing | `post_failed` | `nativeThread.spec.ts` (2 added cases), `notice-model.spec.ts` |
| MuAPI route (`publishNow`, host reported) | Reported as published on X / reported, not recorded | the host handed back an approval for a post its own adapter published; Postmill only records | `post_published` / `post_failed` | wiring spec (MuAPI block) |
| Telegram reply (`replyNow`) | Reply sent / not sent / not confirmed on X | after the one provider call | `comments` / `post_failed` family | `notice-outcomes.spec.ts`; the service path is shared code with `perform` and was not run separately for Telegram |
| Approved reply, like, unlike (`perform`) | Reply sent, Liked, Like removed; not sent / not changed; not confirmed | after the one provider call | `comments` | wiring spec |
| Approved remote delete (`deleteNow`) | Deleted from X (the SmartSocial post stays) / already gone / not deleted | after the one provider call | `post_published` / `post_failed` | wiring spec |
| Import click (`importSelected`) | Imported from X (count, already there) / nothing new | after the insert, only when at least one selected post was found | `post_published` | `smartvideo-import.notices.spec.ts` |
| Import read failed | Reconnect X / X returned an error (the account events below) | the saved login was refused, or the network answered with an error | `channels` | `smartvideo-import.notices.spec.ts` |
| Generate drafts now (`generateDraftsNow`) | N drafts created (drafts only) / drafts could not be created | after the run, once, with the real count; nothing when nothing new | `agent` | `autopost.service.notices.spec.ts` |
| Account events (`informAboutRefreshError`, under `SMARTVIDEO_SSO=1`) | Reconnect X / could not renew the login / X was disconnected | from the refresh sweep, the refresh step or a disconnect: ONE notice per account and day whichever reports first; outside SSO upstream's notice (and its 24 hour dedupe) is unchanged | `channels` | `integration.service.notices.spec.ts` |

### 19.4 Not done, and not verified

- **A host-reported MuAPI FAILURE has no way in.** Postmill only learns about a MuAPI post when the host hands back an approval after its adapter succeeded (`route: "muapi"`); when the host's adapter fails, nothing reaches Postmill. The wording exists (`muapi_failed`, pinned in `notice-model.spec.ts`) but nothing calls it. A report route would be a new write route; it was not added here. The host bridge (part B) or a later task can call `SmartVideoNoticeService.record` for it.
- **"Managed in SmartVideo" entitlement notices** were not built: the broker refuses an unentitled customer at hand-off, the settings pages already say what is managed in SmartVideo, and no event in the stack is a meaningful trigger for a notification. Nothing is invented.
- The feed text is the server's English; only the link labels are translated (3 strings, English text in the 15 other catalogs, as earlier patches).
- Two server processes writing the same action at the same millisecond could each pass the probe: there is no unique index (no migration), only the probe and a per-process set. The approval is single use, so the window needs two requests for one approval, and the second is refused by the store before it can reach a notice.
- The probe, the retention query and the in-app write were run against a recording fake and an in-memory feed, not a real Postgres. The JSON path filter is the same form as upstream's `hasRecentForIntegration`; the numeric `sv = 1` filter has not been run on a database.
- No browser run of the bell or the page (jsdom only). Preferences for the `agent` and `comments` categories behave as upstream does.
- Upstream's own publish notices (`notifyPostPublished` and the others) stay as they are; their workflows are closed and they were not re-routed.

### Test evidence

Patched copy (`vendor/postmill` + patches 0001 to 0111, then 0120 with zero reject, fuzz or offset; `vendor/postmill` untouched). Run there (Postmill's vitest with the installed dependencies of a sibling checkout): libraries `smartvideo/notices/*.spec.ts` (91: wording and links for all 28 codes, secrets, outcome mapping, writer, dedupe, concurrency, organization isolation, failure isolation, in-app only, retention, closed paths), `publish/smartvideo-notices.wiring.spec.ts` (16: Publish Now published / failed / uncertain / not recorded / refusals / replay, MuAPI route, reply, like, unlike, delete), two thread cases in `nativeThread.spec.ts`, `smartvideo-import.notices.spec.ts` (6), `autopost.service.notices.spec.ts` (5), `integration.service.notices.spec.ts` (6); frontend `notifications/sv-notice.spec.tsx` (9). Existing suites around the touched files (smartvideo, notifications, integrations, autopost, posts; frontend notifications) show the same failures as before the patch (134 in `post-deletion*`, native-gate and others that fail on the unpatched stack in this environment) and 126 more passing tests. Host: `muapi/test/noticesPatch.test.ts` (12), `hook/test/hook-patch.test.mjs` (the whole set applies).


## 20. Webhooks, chat channels and host notifications (PORT-FIX-07 part B, patch 0121)

> Verified = a spec that ran in the patched copy (see "Test evidence" at the end of this section). Nothing here was run against a live receiver, a live chat app, a deployed backend or a browser.

### 20.1 Webhooks: what upstream does, and why it was silent

Upstream's Settings > Webhooks stores an organization's webhook URLs (name, URL, subscribed events, optional channel list). It fires `post.published` and `post.failed` from its publishing workflows, which patch 0001 closes, so for SmartSocial those two events never fired. Upstream also has no signature on the events it dispatches (only on the "Test" ping and `/webhooks/send`), no delivery status, and no cap on how many webhooks an organization may have.

### 20.2 What fires now, and from where

Events fire INLINE, in the same request that completes the approved action: no cron, no queue worker, no Inngest event. `smartvideo/webhooks/webhook-sink.ts` (`emitWebhook`) is a bare, never-awaited call that hands the event to `WebhooksService` (which registers itself as the sink when it is constructed). It cannot throw and cannot change the action's result.

| Event | Fires when | Source | Verified |
| --- | --- | --- | --- |
| `post.published` | Publish Now finished: native channel, thread, or a MuAPI channel the HOST reported as published and handed back as an approval (`route: "muapi"`) | `SmartVideoNativePublishService.publishNow` | yes (`smartvideo-native-publish.webhooks.spec.ts`) |
| `post.failed` | Publish Now reached the provider and failed (`publish_failed`), its outcome is unknown (`publish_outcome_uncertain`), or a thread stopped part way (`thread_partial`). A refusal before anything was attempted (no approval, forged approval, wrong organization, text too long) fires nothing | `publishNow` | yes (spec above; `thread_partial` only by code table) |
| `post.deleted` | An approved remote delete was confirmed by the network | `SmartVideoNativeDeleteService.deleteNow` | yes (delete spec) |
| `comment.reply` | An approved reply was sent | upstream's own `SocialCommentsService` dispatch, unchanged | source pinned; not run (the comments service spec does not load in this environment, same before and after the patch) |
| `comment.like` | An approved like or unlike was sent | `SmartVideoNativeActionService.perform` | yes (action spec) |
| `posts.imported` | The customer clicked Import and at least one post was added | `SmartVideoImportService.importSelected` | yes (import spec) |
| `draft.created` | An AI path (agent, MCP, public API, autopost click) saved a draft | `PostsService.createPost` (patch 0091 paths only; a draft a person saves is not an "AI draft") | source pinned only (`posts.service.spec.ts` does not load in this environment, before or after the patch) |
| `comment.new` | A comment sync found a new comment | Inngest `comments-collection` (allow-listed; the sync starts when a person opens or refreshes comments) | registry pinned; not run |
| `analytics.snapshot_complete`, `analytics.anomaly_detected` | An analytics collection run finished / its anomaly check | Inngest `analytics-collection` (allow-listed) | registry pinned; not run |

`WEBHOOK_EVENT_SOURCES` (`webhook-events.ts`) is this table in code. Specs fail if the Settings list (`EVENT_OPTIONS` in `webhooks.tsx`) differs from `SUPPORTED_WEBHOOK_EVENTS` or from that table, if a workflow-sourced event names a function that is not on `SMARTVIDEO_ALLOWED_FUNCTION_IDS`, or if an inline event has no call site. So the page cannot offer an event that can never fire. Not offered because no approved path completes it: scheduled-publish results, `post.failed` for a MuAPI channel (the host does not report a MuAPI failure to Postmill; the person sees it in the host dialog), and failed deletes, likes, replies and imports.

### 20.3 Delivery rules

- **Where to:** the stored webhook URL, `https` only, public addresses only: the shared `safeFetch` (DNS pinned, loopback, private, link-local and cloud-metadata addresses, and IPv4-mapped IPv6 spellings refused). **Redirects are refused**: a 3xx answer is a failed delivery (`safeFetch` gained a `refuseRedirects` option; every other caller still follows and re-checks redirects). Verified (`safe.fetch.refuse-redirects.spec.ts`, 11 tests, with the real URL validator).
- **Signature:** the upstream scheme, `X-Postmill-Signature: sha256=<hex HMAC of the exact body>` keyed with `WEBHOOK_SIGNING_SECRET` (falls back to `JWT_SECRET`), plus `X-Postmill-Event`. The body is `{ "event": "...", ...fields }`, as before.
- **Timeout:** at most 5 seconds per delivery (`WEBHOOK_TIMEOUT_MS` may lower it, never raise it); all of an organization's webhooks are sent in parallel.
- **No secrets in payloads:** the payload is flat; any key that looks like a credential (`token`, `secret`, `password`, `authorization`, `approval`, `signature`, `api key`, ...) is dropped, strings are cut at 500 characters, and a failure is reported as a code (`timeout`, `blocked_url`, `redirect_refused`, `network_error`, `http_status`), never as provider or network text. Post text and tokens are not sent: a publish event carries the post id, channel type, link and route.
- **Caps (per organization):** at most 10 webhooks (`SMARTVIDEO_WEBHOOKS_MAX_PER_ORG`, 1 to 50; creating the 11th is a 400 with the reason, editing an existing one is always allowed) and at most 60 deliveries per minute on a server (`SMARTVIDEO_WEBHOOKS_MAX_PER_MINUTE`, 1 to 600; over the budget the event is dropped and logged, nothing is queued). The per-minute counter is in memory: it protects the receiver and this process, not a fleet.
- **Channel-limited webhooks** receive `post.published`, `post.failed` and `post.deleted` only for the channels they list when the event names its channel (upstream sent every `post.published` to every limited webhook); the other events go to webhooks that are not limited to channels.
- **Failure isolation:** a webhook that is down, slow, redirecting or blocked affects nothing but its own delivery; one failing webhook does not stop the others. Verified.
- **Best effort, no retry.** There is no worker, so a delivery that fails is not retried and the event is lost for that receiver. On a host that sleeps when idle, an instance may also be stopped right after it answered the request; a delivery still in flight can be cut short. Receivers must not rely on webhooks as their only source of truth. The Settings page says so.
- **Delivery status:** upstream has none and there is no table for it (no migration). Settings > Webhooks shows the last delivery of each webhook ("Delivered (200)", "Failed: timed out", "No delivery yet"), kept in memory on the server: it resets when the server restarts and is per server. The "Active" label it replaces was shown for every webhook whatever happened.

### 20.4 Chat-app channels (Settings > Chat)

Telegram and LINE are PUBLISHING channels here (a post to a Telegram channel or LINE account, with approval). Their separate CHAT adapters (talk to the agent, receive notifications in a chat app) cannot work: `sendDirectMessage` throws (patches 0021 and 0024) and no webhook is registered. Settings > Chat still listed them and a connect attempt failed. Now, when `SMARTVIDEO_SSO=1` (every SmartSocial deployment):

- they are not listed, existing links to them are not shown, and saving, minting a webhook for, connecting, testing or resolving them answers 400 "Telegram chat is not available in SmartSocial. Telegram channels can still publish posts." (LINE likewise), so a stored row or an old inbound call cannot revive them;
- Slack, Discord and Matrix are untouched, and Matrix keeps its "Sync now" button (patch 0025: its minutely poll is not scheduled, the member asks for a poll);
- without `SMARTVIDEO_SSO` the code behaves as upstream (the 26 existing Telegram-based comms specs run unchanged).

Verified: `chat-channels.spec.ts` (4), `comms-config.service.chat-channels.spec.ts` (4), `webhooks.smartvideo.spec.ts` (3, links), the 177 existing comms specs still pass. Not changed: notification e-mail (off by omission, see section 17), in-app notifications (part A, patch 0120).

### 20.5 Host notification bridge: NOT built

The task allowed surfacing a short toast in the SmartVideo shell only if (a) notification infrastructure exists in the host and (b) an EXISTING bridge message can carry it, without a new protocol. (a) holds: both apps have `owner_notifications`, `push-dispatch` and (remix) a `NotificationCenter`; OpenHiggsBolt writes `post_published` / `post_failed` there from its own scheduled MuAPI publisher. (b) does not: the bridge messages are `hello`, `start-batch`, `cancel`, `retry-row`, `status`, `channels.request`, `publish.request`, `action.request` (to the host) and `capabilities`, `progress`, `row-done`, `error`, `channels.snapshot`, `publish.approval`, `action.approval` (from it). None carries a result from Postmill to the host: the result of a publish, delete, like or import goes to the Postmill page that made the call. The only outcome the host itself learns (a MuAPI publish) is already shown to the person in the host's own approval dialog. A new `action.result` message and a host endpoint to write `owner_notifications` would be a new protocol and a new host surface, so nothing was added (`webhooksPatch.test.ts` pins that the patch touches no bridge or host file and the protocol has no notify message). If wanted later: add a signed `action.result` bridge message (new protocol version, both repos, host verifier and tests).

### 20.6 Not done, and not verified

- No migration (none needed: the webhook table, events column and channel list already exist; delivery status is in memory).
- Not run against a live receiver: the HTTP call itself was exercised with `safeFetch` mocked at undici (redirect, SSRF refusal with the real validator) and with an injected fetch (signature, timeout, classification); no real TLS connection, DNS pinning or timeout against a slow server happened here.
- `PostsService.createPost` (`draft.created`) and the upstream `comment.reply` dispatch were checked in the source only: their service specs (`posts.service.spec.ts`, `social.comments.service.spec.ts`) fail identically in this environment with and without the patch.
- The per-minute budget and last-delivery status are per server instance and in memory.
- Failed deletes, likes, replies and imports, and MuAPI failures, fire no webhook.
- Existing scheduled-publish results (the host's own scheduled MuAPI publisher in OpenHiggsBolt) are not Postmill events and fire nothing here.
- No browser run of the Settings > Webhooks page (jsdom only); the new i18n keys use English text in the 15 other catalogs.

### Test evidence

Patched copy (`vendor/postmill` + patches 0001 to 0111, then 0121; `vendor/postmill` untouched). Run there (Postmill's vitest with the installed dependencies of a sibling checkout): libraries `webhook-delivery.spec.ts` (11), `webhook-sink.spec.ts` (5), `webhook-events.spec.ts` (4), `webhook-call-sites.spec.ts` (6), `safe.fetch.refuse-redirects.spec.ts` (11), `webhooks.service.smartvideo.spec.ts` (10), `smartvideo-native-publish.webhooks.spec.ts` (5), new cases in the delete (2), action (2) and import (2) specs, `chat-channels.spec.ts` (4), `comms-config.service.chat-channels.spec.ts` (4), and the updated `webhooks.service.spec.ts` and `webhooks.dto.spec.ts`; backend `webhook-events.registry.spec.ts` (3), `webhooks.smartvideo.spec.ts` (3); frontend `webhooks.delivery-status.spec.tsx` (4) and the 12 existing webhook specs. Host: `services/postmill/muapi/test/webhooksPatch.test.ts` (12).

## 21. Upstream security fixes without a version upgrade (PORT-FIX-09 part A, patch 0130)

> Verified = checked by reading the vendored tree and upstream history, or by a test named below. Nothing here was installed, built, audited online or run against a registry: there is no network in the work environment, so `pnpm install --frozen-lockfile` and `pnpm audit` were NOT run.

`vendor/postmill` stays pristine v2.0.0 (`28dbf3bc`). Upstream's `origin/HEAD` is about 290 commits ahead; the audit of that delta (`A-post-pin-delta.md`) found the security-relevant ones listed below. Each was checked against the vendored `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `apps/frontend/package.json` and source; only the ones whose vulnerable dependency or code is really in our tree are carried, as one patch generated against the stack after 0121 (zero reject, fuzz or offset). Nothing else from upstream is carried: no feature, refactor, CI, Docker or Dependabot change and no spec burn-down.

### 21.1 Decision table

| Upstream commit | Issue | In our tree? (applicable) | Ported in 0130? | How verified |
|---|---|---|---|---|
| `86a0d6a8b` | http-cache-semantics <4.3.0, high, Vary wildcard matching (GHSA-f27v-pv5m-c5g6); reaches us through `@swc/cli` -> got -> cacheable-request (build tooling) | Yes: lock has `http-cache-semantics@4.2.0` | Yes: override `'http-cache-semantics@<4.3.0': '>=4.3.0 <5'`, lock resolves 4.3.0 | Lock vendored (4.2.0) read; upstream lock hunks applied with `patch -F0`; `securityFixesPatch.test.ts` |
| `01f28b80a` | parse5 >=7.0.0 <8.1.1, high (GHSA-wp8c-jm64-5g84); jsdom (frontend tests) and cheerio under `@copilotkit/runtime` -> `@langchain/community` | Yes: lock has `parse5@7.3.0` and `parse5@8.0.1` | Yes: override `'parse5@>=7.0.0 <8.1.1': '>=8.1.1 <9'`, lock resolves 8.1.1 (both) | As above. Upstream states cheerio loads the ESM-only parse5 8 through Node 24 `require(esm)` and that its suites pass; we did not run that |
| `2b54a7ad5` | probe-image-size <=7.4.0 (GHSA-gvwc-5hr5-44p8 and two siblings: WebP/AVIF unbounded buffering, EXIF sub-IFD event-loop block), via `@mastra/memory` | Yes: lock has `probe-image-size@7.4.0` (override `^7.4.0`) | Yes: override `^7.5.0`, lock resolves 7.5.0 (drops `stream-parser`) | As above |
| `4202eee79` (dependency half) | axios <1.21.0, high prototype-polluted signal cleanup DoS (GHSA-6746-99mh-37fc); es-toolkit >=1.26.0 <1.53.1, high code injection in compat template options (GHSA-mc5p-3gj7-h877), via mermaid -> streamdown | Yes: lock has `axios@1.20.0` and `es-toolkit@1.47.0` | Yes: overrides `axios ^1.21.0` (lock 1.23.0) and `es-toolkit ^1.53.1` (lock 1.54.0) | As above |
| `4202eee79` (workflow half), `a2540401e` | `security-audit.yml` exemptions for new advisories and domutils paths | No: GitHub Actions workflow; checks and deploys are Netlify only | No | n/a |
| `613386f91` | Restores form-data major floors (removes the global `form-data ^2.5.6` override that forced the 2.x line on 3.x and 4.x users) | No as a security fix: the lock holds only `form-data@2.5.6`, which is already above every advisory floor. It is a correctness change for a different dependency graph | No | Lock read. The global `form-data` override stays as pinned by v2.0.0 |
| `b63deac06`, `cf3b04bed`, `1bacb5f17`, `98fb54d55`, `47869a970`, `b2f73c1b2`, `746618598`, `bcb831ad0`, `1a80787dd`, `0a1a40811`, `1ab52f5f5` (audit-allowlist chain), `2d56455f7`, `1e22624f1` (SDK publish workflow) | CI tooling: `tools/security/check-audit-allowlist.mjs` and GitHub workflow hardening | No: CI scripts and workflows, never shipped, not used here | No | Diff stat read |
| `3477cee1c` (+ `405d805f9`) | Privacy: Settings -> Team sent every member's name (or e-mail local part) to the third-party `ui-avatars.com` | Yes: `teams.component.tsx` builds that URL in our tree (patches 0007, 0110, 0111 edit the same file) | Yes, the privacy part only: the URL builder is removed, the table shows the shared `UserAvatar` (upstream's final `user-avatar.tsx`, incl. the 405d805f9 alt text) through `AvatarCell`, which falls back to initials and never makes an external request. User-menu, member-profile and campaign-note avatar swaps (cosmetic) are not carried; neither are 6b4398ce2's name-casing and header edits | Source hunks re-diffed against the patched tree; new spec `user-avatar.spec.tsx` (4 tests, run with the host's vitest and a stub for the translation hook, not in the patched tree); `securityFixesPatch.test.ts` |
| Next.js advisory (`pnpm-workspace.yaml` comment: `<=16.4.4`, seven advisories) | GHSA-mfr8-8qww-v76h, GHSA-vc7v-qv4w-wrv8, GHSA-rhh4-g77r-r9qj, GHSA-vvgp-ww4w-46vf, GHSA-f3mh-rxg3-f5g2, GHSA-7qx7-33qx-rqx2, GHSA-pc58-hwjq-p385, all patched in 16.4.5 (ids read from the vendored comment; not looked up online) | No: the v2.0.0 snapshot already pins `next` 16.5.1 (`apps/frontend/package.json`, workspace override, lockfile `next@16.5.1`), above the patched 16.4.5. Upstream's `origin/HEAD` is also still on 16.5.1, so there is no newer pin to move to. `BLOCKERS.md` row 10 already records this | No change | Vendored files and upstream `origin/HEAD` read; asserted by `securityFixesPatch.test.ts` |
| `8eb1d7d9c`, `08bdaf222`, `2c6a41ae3`, `3799ee642`, Docker node bumps | Upload-origin attribution, login redirects, base image bumps | Not security fixes (behaviour or Docker); no `Dockerfile` of Postmill is used here | No | Diff stat read |

### 21.2 What the patch changes

- `pnpm-workspace.yaml`: five override edits (two added, three raised), each with upstream's advisory comment and the commit sha. No `minimumReleaseAge`, `trustPolicy`, or other upstream policy setting is carried.
- `pnpm-lock.yaml`: upstream's own lockfile hunks for the four dependency commits, applied in their order with no fuzz and no reject: the `overrides:` block (its five keys equal upstream's block at `4202eee79`), plus the resolved `parse5@8.1.1`, `http-cache-semantics@4.3.0`, `probe-image-size@7.5.0`, `axios@1.23.0`, `es-toolkit@1.54.0` packages and snapshots. A script check found every referenced version of those five packages defined in the packages section. The lockfile was not hand-edited and was not regenerated.
- Avatar: `ui/user-avatar.tsx` (new), `ui/data-table.tsx` (`AvatarCell` uses it), `settings/teams.component.tsx` (URL builder removed), spec `ui/user-avatar.spec.tsx`.
- No migration, no schema, no route, no env var, no publishing path.

### 21.3 Not verified, and why

- `pnpm install --frozen-lockfile` and `pnpm audit` (no network): the lock is upstream's own result for the same overrides, but its integrity against this exact tree is unproven. Run both before a deploy.
- parse5 8 under cheerio via `require(esm)` on Node 24, the axios 1.20 -> 1.23 and es-toolkit 1.47 -> 1.54 jumps: upstream ran its suites; we did not run the backend or frontend suites on the new graph.
- The advisory ids were read from upstream's commit messages and comments; they were not checked against the GitHub advisory database.
- Future fixes: re-run this comparison against upstream before each release; fixes upstream lands later (and new advisories on the other lock entries) are not covered.

### 21.4 Test evidence

Host: `services/postmill/muapi/test/securityFixesPatch.test.ts` (9 tests: file list, upstream shas present, no Next/policy lines, the five override lines, replaced lines, lockfile keys and resolutions, vendored tree still holds the vulnerable versions and `next` 16.5.1, avatar privacy). Patch application: `bash services/postmill/apply-patches.sh <copy of vendor/postmill>` with the brand step skipped, no `offset`, `fuzz`, `FAILED` or `.rej`. Frontend spec `user-avatar.spec.tsx` (4) ran with the host's vitest 3 in jsdom against the patched files with a stub for `useT`; it was not run in a full patched tree.

## 22. Upstream composer and data-integrity fixes without a version upgrade (PORT-FIX-09 part B, patch 0131)

> Applicable = the pre-fix code exists in the patched tree (`vendor/postmill` plus patches 0001 to 0130, checked by reading it and by running the new spec red, then green). Ported = in 0131. Spec ran = a spec ran in a patched copy of the snapshot, using the installed dependencies of the read-only upstream checkout. Nothing was built or deployed, and there is no browser or network in the work environment.

`vendor/postmill` stays pristine v2.0.0 (`28dbf3bc`). Of upstream's 201 non-merge commits after the pin, about 80 are composer fixes (KAN-2843 to KAN-2895). Almost all of them harden a dirty-state and reseeding design (`seededGroup`, `composerInstanceId`, `contentInitialized`, a dirty baseline in `manage.modal.tsx`) that the snapshot does not have, so their hunks do not apply to our tree. Only fixes whose pre-fix code is really present, that are small and self-contained, and that do not touch the area of patch 0130 were ported.

### 22.1 Ported fixes

| Upstream commit(s) | Issue | Applicable? | Ported in 0131? | Spec ran? |
|---|---|---|---|---|
| `6b4398ce2` (day-view hunk), `f5e48b442` | Calendar day view built each posting slot from the stored UTC minute, so west of UTC a slot landed on the previous day (row labelled "-6:00 AM", sorted out of order); on a DST fall-back day the repeated hour could resolve to the wrong occurrence. Wrong times | Yes: `day.view.tsx` has the plain `dayjs.utc(startDate)...add(slot.time)` | Yes, as upstream's final `slotOnShownDay` (keeps the stored instant when it is on the shown day, else the same wall time on that day, keeping the UTC offset when it exists there). The 12-hour label format change in the same upstream commit is cosmetic and not taken | Yes: `day.view.posting-slots.spec.tsx` (2 tests, upstream's, label text adapted to our time axis), the 4 existing day view specs still pass |
| `25469dd18`, `e32462991`, `c4897d824` | Dialog focus trap: Tab from the focused dialog container, or in a dialog with no focusable control, escaped the dialog. Accessibility blocker | Yes: `modal-focus.ts` has neither branch | Yes, verbatim | Yes: `new-modal.spec.tsx` (upstream's 2 added tests) |
| `c64a28cec` | Earlier-posts picker (canonical link of Dev.to, Hashnode, Medium, Reddit): (a) the dialog never rendered, because `{!noModal \|\| (data?.length > 0 && ...)}` evaluates to `true` in modal mode; (b) closing it wrote an empty string over the saved canonical link and did not mark the form dirty. Broken feature and data loss | Yes: both in the snapshot | Yes, verbatim (render fix, `cancel` returns `null`, `Canonical` ignores `null` and marks a selection dirty); `vitest.config.ts` includes the new spec folder | Yes: `post.url.selector.spec.tsx` (upstream's 3 tests) |
| `4626cdedb` | The picker cached its list under the constant key `old-posts`, so a second open for another date showed the first date's posts (wrong target). | Yes | Yes: key `['old-posts', requestDate]`. Upstream's loading and error panels in the same commit are not taken (they need new i18n keys) | Yes: my test asserts the request date (2026-12-23T12:00:00); there is no test of the cache hit itself, the fix is the key |
| `09e93c8a6` | A response that is not a list (an error body) was iterated and crashed the picker | Yes | Yes: a non-array body throws into SWR's error state and the list is empty; the visible error text is not taken | Yes: my test (a `{ message }` body keeps the dialog open and the saved value intact) |
| `f41fc6425`, `5c1ce7740` | The picker trigger was an unlabelled `<svg onClick>` (not focusable, no name); the dialog had no role, focus trap, Escape or backdrop cancel. Accessibility blocker | Yes | Yes: a named `<button type="button">` (`select_post`, one new key in all 16 catalogs, English text in the other 15), `role="dialog"`, `aria-modal`, labelled title, focus trap, Escape (capture phase), backdrop click only when the press also started on the backdrop. Upstream's 210-line spec is not carried (it depends on the loading panels) | Yes: my 2 tests (named button and dialog; Escape keeps the saved value and a clean form) and a catalog test (16 files) |
| `0470a3547`, `610d6338e` | Opening a post group seeded every other channel whose own `settings` were null with the settings of the channel the group was opened from. Wrong channel settings | Yes: `composer.tsx` has `parsePostSettings(root.settings, existingData.settings)` | Yes, adapted: the fallback applies only to the settings source channel (`posts[0]` integration, else `existingData.integration`); `getSettingsSourceIntegrationId` stays local because the snapshot has no `buildTemplateFallback` | Yes: upstream's spec adapted to our fixtures; run red without the fix, green with it |
| `6b4398ce2` (post-details hunk) | The "Post not found" state of the post detail modal had no way out: the modal chrome's close is hidden there | Yes | Yes: a Close button | Yes: upstream's test (`post.detail.modal.spec.tsx`) |

### 22.2 Considered and not ported

| Upstream commit(s) | Issue | Applicable? | Why not |
|---|---|---|---|
| `3477cee1c`, `405d805f9` | Team list sent member names to ui-avatars.com | Yes | Already in patch 0130 (part A owns it) |
| `4a6f928a4`, `29e875bbe`, `45c1b6813`, `8c21502a2`, `c89d0c11b`, `12705b787`, `f0e45dc41`, `672d1a377`, `cf15acb2d`, `801a66deb`, `fa14b43a9`, `2614b431d`, `86c2bc8fb`, `ef2f4e61e`, `053e31705`, `14605396a`, `ff140fd1e`, `a023d3727`, `8734aab26`, `97c391995`, `4a18b20dd`, `35470806a`, `5d782eeef`, `bc0c1e6a1`, `3bdde4efb`, `edaf6dda0`, `9af64bd4a`, `9d13b9fba`, `07b35fbb4`, `184040e5f`, `be506fef1`, `13290a265`, `67679c179`, `3f0f78f75`, `5666405d7`, `78ddc1fcd`, `89ff5498b`, `6345be647`, `76cc6c06d`, `af6447e8c`, `6d74da719`, `36d2cd438` and the spec follow-ups (KAN-2838 to KAN-2895) | Unsaved-changes baseline, recovery of provider data after transient failures, saved plug removal | No: the code they fix is not in the snapshot (`seededGroup`, dirty baseline, `composer-dirty.ts` are all absent) | A rewrite of the warn-on-close and recovery machinery, 11 files and about 60 follow-ups; hunks do not apply (dry run). Not small or self-contained |
| `313214018`, `d2d89d5e9`, `ee101fcc1`, `a4a6b0614`, `a55284655`, `1b71e0570`, `359f59062`, `1ba2f4b5e`, `5571d503f`, `c506c79ba`, `40f157799`, `0750b9364`, `43f7ce27f`, `855d4cfef`, `db09875b2`, `9da8ada84`, `d87b3428e` | Reseeding keeps edits, composer instance ownership, channel-less templates, stacked composer sessions | No | They build on `seededGroup` / `composerInstanceId` (absent); `855d4cfef` alone touches 26 files. Documented as the largest remaining upstream delta |
| `f9edf9fff` | Composer footer: Delete post overlaps Repeat | Yes | Layout only; cannot be checked without a browser, and `manage.modal.tsx` is the most edited file of our stack |
| `a6a0352e3`, `0f8bd785c`, `0a643e823`, `e593ffe2f`, `bfa6547ab`, `7654fc33e`, `65bfad606` | Media queue artifacts, retention, cleanup retries, cutout discard, render queue previews | No: the feature (File.queueArtifactExpiresAt, promote endpoint, purge job) is not in the snapshot | A 69-file feature plus two migrations. `media-queue-artifact-purge` (hourly) is NOT enabled: it would violate the closed Inngest allow-list (0001) and scale-to-zero (0005). A daily or on-demand form is not trivial (needs the column, the migration and the retention code first), so it is only documented |
| `5c0203eb9`, `1754c2613`, `e588e5ebe`, `4ee12fb3c`, `8eb1d7d9c`, `08bdaf222`, `20b31b954`, `1fb9c0a4c`, `4b220958b`, `4672246f4` | Template Store: parked submissions, expiry, upload origins, retention copy | Yes (service present, inert without `TEMPLATE_STORE_URL`) | Protocol chain with 19 to 23 files of locale copy each; the parking fix needs its expiry sibling or files are kept for ever. The service spec needs Redis and timed out in this environment (22 failures, `ECONNREFUSED` on the Redis port; the baseline was not compared), so no spec could confirm the port |
| `807bda621` | Removes self-service Leave organization | Yes | A product decision, not a bug fix; 41 files and it breaks the context of 0006, 0008 and 0009 (`api.module.ts`, `organization.repository.ts`) |
| `766ffc832`, `55f77d85e`, `d7f5ef2eb` | AI picture storage headroom gate | Yes | A feature in the agent path (8 to 15 files), no data loss |
| `2c6a41ae3`, `3799ee642` | Login redirect for signed-out visits | Yes | Conflicts with the SSO bounce of patch 0006 |
| `551a4b636`, `9c8e51ae8`, `a4a1a3059`, `6b4398ce2` (rest), `a5fdbb69d`, `5ce1cff45` | Features and UI copy sweeps | n/a | Features, or sentence-case copy that collides with 0011 and 0015 |
| Docker, CI, Dependabot, lockfile tooling, spec type debt (`af1ae02b4`) | Tooling | n/a | Checks and deploys are Netlify only; no runtime change |

### 22.3 What the patch changes

- 29 files: seven source files (`day.view.tsx`, `modal-focus.ts`, `post.url.selector.tsx`, `canonical.tsx`, `composer.tsx`, `post.detail.modal.tsx`, `vitest.config.ts`), the 16 catalogs and six spec files. No migration, schema, route, env var, dependency, job or publishing path; it does not touch the files of patch 0130.
- One new i18n key, `select_post`, appended after `webhooks_best_effort_note` in all 16 catalogs (English text in the other 15, like the 0002 i18n patch).

### 22.4 Test evidence and what was not verified

- Patched copy: `vendor/postmill` copied under `/tmp`, patches 0001 to 0131 applied through `services/postmill/apply-patches.sh` (brand step included): zero offset, fuzz or reject. In it, the 6 spec files this patch adds or changes ran: 141 tests passed; the wider run of `post-url-selector`, `composer`, `layout`, `launches/calendar`, `launches/post-detail`, `shared`, `settings` and `ui`: 244 files, 2169 tests passed. The one spec that exercises a fix I adapted (composer, null-settings sibling) was run red without the fix.
- Host: `services/postmill/muapi/test/composerFixesPatch.test.ts` pins the file list, the shas in the patch header and in this table, the pre-fix code in the pristine vendored tree, the added code, the 16 catalogs, and that the patch adds no job, queue, migration or dependency change.
- Not verified: no browser run of the day view, the picker or the dialog (jsdom only); `tsc` over the frontend reported only unrelated declaration errors from the sibling checkout's `node_modules`, none in the touched files, but the project's own lint and `next build` were not run; the Template Store spec could not run (Redis); a DST day view in a real browser time zone; the `select_post` text is English in 15 catalogs.
