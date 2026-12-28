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
