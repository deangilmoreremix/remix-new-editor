# SmartSocial platform coverage audit (PUB-01)

> Audit of 2026-12-22 (UTC). Documentation and code inspection only: **no MuAPI call with a key, no social-network call with credentials, no account connection, no test post was made**. Public documentation pages and the public MuAPI OpenAPI file were read (fetched 2026-12-22, listed in section 2). Audited against vendored upstream **Postmill v2.0.0** (`vendor/postmill/`, commit 28dbf3bc), not the old pin 21505377. Identical in `OpenHiggsBolt` and `remix-new-editor`. Nothing was enabled or registered; no patch, vendor file or registry was changed.

Status labels (exactly these five): **Implemented and tested** (works against the real service or an integration test with the real contract), **Implemented but unverified** (code exists, mocks/unit tests only, never run against the real service), **Upstream available but not connected** (eligible upstream provider, not registered here), **Blocked by developer application requirements** (needs SmartVideo or the customer to register a developer app with that network), **Unsupported** (insecure or unfit auth, not a publishing channel, or self-host only). Nothing in this repo is "Implemented and tested" against a live service, so that label has zero rows.

## (a) Summary table

Route: MuAPI is the exclusive publisher for its eight platforms; native Postmill providers are allowed only where the customer authorizes with a token, app password, bot token, instance credentials or automatic app registration.

| Platform | Route | Authentication | Media | Status | Evidence | Blocker |
|---|---|---|---|---|---|---|
| YouTube | MuAPI `youtube-publish` | OAuth in app (`social/youtube/connect-url`) | video | Implemented but unverified | `services/postmill/muapi/src/publish/capabilities.ts`, `src/shared/api/socialPayloads.ts`; mock tests; docs say "live and fully supported" | never run live (needs owner-approved test account) |
| Instagram | MuAPI `instagram-publish` | OAuth in app (Business account) | image, video (Reels) | Implemented but unverified | same; docs "live and fully supported" | never run live |
| TikTok | MuAPI `tiktok-publish` | OAuth in app | video | Implemented but unverified | same; docs "live and fully supported" | never run live |
| Facebook | MuAPI `facebook-publish` | OAuth in app (`connect-url` exists in OpenAPI) | image, video (docs: also text-only) | Implemented but unverified | same; docs page gives no status wording | never run live; not covered by the docs page's status sentence |
| LinkedIn | MuAPI `linkedin-publish` | MuAPI dashboard (`GET /social/linkedin/connect`, "via PostForMe") | image, video (docs: also text-only) | Implemented but unverified | same; playground page, OpenAPI | in-app connect not wired; customer access not verified |
| Pinterest | MuAPI `pinterest-publish` | MuAPI dashboard | image, video (`media_url` required) | Implemented but unverified | same | same |
| Threads | MuAPI `threads-publish` | MuAPI dashboard | image, video (docs: also text-only) | Implemented but unverified | same | same; `placement` strings inconsistent in docs |
| X / Twitter | MuAPI `x-publish` | MuAPI dashboard | image, video (docs: also text-only), 280 chars | Implemented but unverified | same | same |
| Bluesky | native, registered (patch 0009) | handle + app password, host fixed `bsky.social` | up to 4 images, 1 video | Implemented but unverified | `docs/postmill/BLUESKY_SECURITY_REVIEW.md`, tracker `PM-PUB-02-bluesky` (unit-tested, live boot with fakes) | never run against real Bluesky; browser run on v2.0.0 not repeated |
| Telegram | native | customer-owned bot token from @BotFather, then `/connect <server-generated word>` in the channel | photo, video, document; 10 media, 4096 chars (1024 caption) | Implemented but unverified | `TELEGRAM_SECURITY_REVIEW.md` section 12-13; `evidence/v2-telegram-t2/` (local fake Bot API only) | registered by patch 0021 behind the same approval gate as Bluesky (post, comment and reply need the host-signed approval; like and remote delete refused); never run against the real Telegram; needs an owner bot token and chat for a live test |
| Mastodon | native (patch 0023, shared base) | instance hostname, automatic app registration | image, video, 4 media, instance's own character limit (500 default) | Implemented but unverified | `PUBLISHING_ARCHITECTURE.md` section 8, tracker `PM-PUB-06-shared-native-gate` (fake-instance tests, built backend and browser against fakes) | never run against a real instance |
| GoToSocial, Akkoma, Friendica | native (Mastodon family base, patch 0023) | same as Mastodon | image, video, 4 media, 5000 chars | Implemented but unverified | same | never run against a real instance |
| Misskey, Sharkey | native (Misskey family base) | instance hostname, MiAuth (no app) | up to 16 media | Upstream available but not connected | section (c) | same |
| Pixelfed | native | instance URL + access token | images only (up to 10) | Upstream available but not connected | section (c) | `eligible-pending-tests` (c,d,e): weak instance validation (allows `http://`), no approval check on writes |
| WordPress | native | site URL + username + application password | image, video, posts | Upstream available but not connected | section (c) | instance-URL SSRF work |
| Matrix | native | homeserver URL + access token + room id | image, video | Upstream available but not connected | section (c) | instance-URL SSRF work |
| PeerTube | native | instance URL + account password | one mp4 | Unsupported (for now) | section (c) | stores the account password; no 2FA path |
| Lemmy | native | instance URL + account password | one image | Unsupported (for now) | section (c) | same |
| All other native modules (see section c) | not enabled | per table | per table | Blocked by developer application requirements or Unsupported | section (c) | per row |

Counts (after patches 0022 and 0023, table `providerClassification.ts`). MuAPI route (8 platforms): 8 Implemented but unverified, 0 Implemented and tested. Native route, all 45 upstream social modules (the 8 MuAPI platforms are among them and are listed there as Blocked, because MuAPI is their exclusive publisher): **6 `enabled`, all Implemented but unverified** (Bluesky, Telegram, Mastodon, GoToSocial, Akkoma, Friendica), **10 `eligible-pending-tests`** shown as Upstream available but not connected (Misskey, Sharkey, Pixelfed, WordPress, Matrix, Discourse, Dev.to, Hashnode, Medium, LINE), **22 `blocked`** by developer application requirements (the 8 MuAPI platforms plus instagram-standalone, linkedin-page, reddit, gmb, dribbble, discord, slack, kick, twitch, tumblr, vk, whop, mewe, wrapcast), **7 `unsupported`** (PeerTube and Lemmy: rule b, stored account password; ListMonk: rule b; Nostr: rule b, key custody; Skool: rule b, session cookies; Odysee: rule c; Moltbook: rule e). 6 + 10 + 22 + 7 = 45. Section (c) and section (g) are authoritative. No provider is `Implemented and tested`: nothing has run against a live network.

## (b) The MuAPI eight

What each repo declares. The registries are **identical in both repos**: `services/postmill/muapi/src/publish/capabilities.ts` (`PLATFORM_CAPABILITIES`, byte-identical, `diff -rq` clean) and `PLATFORM_SPECS` in `socialPayloads.ts` (remix: `src/features/personalization/shared/api/socialPayloads.ts`, OHB: `src/shared/api/socialPayloads.ts`; the `PLATFORM_SPECS` block is identical). `SOCIAL_CONNECT_UNAVAILABLE = ['linkedin','pinterest','threads','x']` is identical in both (`src/features/personalization/lib/muapi.js:719`, `src/lib/muapi.js:731`). The brief's claim that the registry is OpenHiggsBolt-only is wrong: it is mirrored.

| Platform | Declared media | Declared limits | `connectFromApp` | Endpoint | Confidence |
|---|---|---|---|---|---|
| YouTube | video | title 100 | true | `youtube-publish` | documented |
| Instagram | video, image | none | true | `instagram-publish` | documented |
| TikTok | video | title 150 | true | `tiktok-publish` | documented |
| Facebook | video, image | none | true | `facebook-publish` | basic |
| LinkedIn | video, image | none | false | `linkedin-publish` | basic |
| Pinterest | video, image | none | false | `pinterest-publish` | basic |
| Threads | video, image | none | false | `threads-publish` | basic |
| X | video, image | caption 280 | false | `x-publish` | basic |

What MuAPI says (fetched 2026-12-22):
- https://muapi.ai/docs/social-publishing: YouTube, TikTok, Instagram "are live and fully supported" (account id enum 1/2/3; Instagram Business accounts only). Facebook appears only in the end-user connect and publish sections with **no status wording and no field list**. LinkedIn, Pinterest, Threads, X are not on this page. Connect for end users: `POST /api/v1/social/{youtube|tiktok|instagram|facebook}/connect-url`. Accounts: `GET /api/v1/social/ext/accounts?external_user_id=`, `PATCH|DELETE /api/v1/social/ext/accounts/{id}`, `POST .../disconnect`. Submit-then-poll (`request_id`, `GET /api/v1/predictions/{id}/result`). Price $0.01 per publish (listed pages).
- https://muapi.ai/playground/facebook-publish, `/linkedin-publish`, `/pinterest-publish`, `/threads-publish`, `/x-publish` (all "Updated Jul 16, 2026", none labelled beta or coming soon): parameters, $0.02 per publish; connect "through muapi's authorization flow"; no steps. X: OAuth 2.0, text up to 280, `reply_settings`. Threads page is internally inconsistent: `placement` options `timeline`/Reels vs guide `feed`; carousel mentioned without a parameter.
- https://api.muapi.ai/openapi.json (public, read 2026-12-22, no key): has `POST /api/v1/{youtube,tiktok,instagram,facebook,linkedin,x,threads,pinterest}-publish` (all eight exist); `connect-url` routes for exactly four platforms; dashboard-session routes `GET /social/{linkedin,x,threads,pinterest,instagram,facebook,tiktok}/connect` (LinkedIn's described as "via PostForMe", a third-party aggregator); `POST /social/publish` which "publishes or schedules" with `scheduled_at`; `PATCH|DELETE /social/posts/{id}`; `POST /social/integration-interest` described as registering interest "in a coming-soon integration". Request bodies: LinkedIn/X/Threads/Facebook make `media_url` optional (text-only allowed), Pinterest requires it; X adds `reply_settings`; Threads/Facebook `placement`; Pinterest `title`, `board_id`, `link`; all accept `webhook_url`.

Findings:
1. **Brief claim confirmed in substance**: MuAPI documents only YouTube, TikTok, Instagram as "live and fully supported"; Facebook has connect and publish routes but no status; LinkedIn, Pinterest, Threads, X have publish endpoints and playground pages without any status label but no end-user connect route. Customer access for those four is **not verified**: an owner-approved test with a dashboard-connected account is needed before promising it.
2. Registry vs docs: every registry row requires media (`media: ['video','image']`), but MuAPI accepts text-only posts for Facebook, LinkedIn, Threads, X. Our code is stricter than MuAPI (safe). Not changed.
3. Registry vs connect docs: `connectFromApp` matches the docs/OpenAPI `connect-url` set exactly (4 true, 4 false). The code comment says LinkedIn etc. use a different `GET /social/{platform}/connect` redirect flow that the app does not call (agrees with the OpenAPI above; that route needs a dashboard session, so whether it can serve end users was **not verified**).
4. Stale doc: `MUAPI_PUBLISHING_CAPABILITY_MATRIX.md` said LinkedIn/Pinterest/Threads/X publish was "not exposed" in remix (corrected 2026-12-23). The remix personalization lib (`src/features/personalization/lib/muapi.js:778-804`), `publishOrchestrator.ts` and `SocialPublishModal.tsx` (`PLATFORM_ORDER`, all eight) expose them; only the legacy `src/lib/socialPublishing.js` `SOCIAL_PLATFORMS` lists four. Recommended doc fix (not done here, the matrix is a shared active doc).
5. Unexposed MuAPI capabilities worth noting: `/social/publish` scheduling and `/social/posts` edit/delete. Not used; scheduling by MuAPI would bypass explicit per-publication approval and must stay unused.
6. Contract fidelity: the code sends only documented fields (`confidence: 'basic'` platforms send exactly the playground-named fields). I did not re-diff every payload field against the OpenAPI schemas beyond the field names above.

Classification: all eight **Implemented but unverified** (code exists, fake-transport tests only, `PM-SV-muapi-publish-adapter` unit-tested, never live). LinkedIn/Pinterest/Threads/X additionally have no in-app connection.

## (c) Native Postmill providers (all 45 social modules in v2.0.0)

Inventory check: `PROVIDERS_INVENTORY.md` v2.0.0 lists 45 social modules (claim confirmed), the **same 45 names** as at pin 21505377 (compared with `git show`); no provider was added or removed. Provider dirs are `vendor/postmill/libraries/providers/<name>/` (adapter in `src/v1/social.adapter.ts`); the Mastodon-API providers extend `kernel/src/domains/social-families/mastodon-base.ts`, the Misskey ones `misskey-base.ts`, LinkedIn `linkedin-base.ts`, Instagram `instagram-base.ts`. Capabilities are the upstream declared table `kernel/src/domains/social-capabilities.ts`. "Dev app" means a client id/secret entered in the channel setup form (upstream asks the **tenant** for them; either SmartVideo or each customer would have to register an application with that network).

How the gate works today (patches 0022 and 0023): `apps/backend/src/providers.bootstrap.ts` (patch 0001, amended by 0009 and 0022) registers a `social` provider only if the frozen classification table (`smartvideo/providerClassification.ts`, see `PUBLISHING_ARCHITECTURE.md`) marks it `enabled` on the native route; `SMARTVIDEO_NATIVE_SOCIAL_PROVIDERS` is derived from the table (still a frozen constant, **not an environment variable**), and `SMARTVIDEO_ALLOWED_SOCIAL_PROVIDERS` (empty by default) can only narrow that set, never add to it. Publish workflows are removed (0001); a native provider posts only through `SmartVideoNativePublishService` with a host-signed, single-use, content-bound approval (0009). Registered social providers on the patched backend: exactly the enabled set (6). The per-row status below was written for the original two-provider gate; the rows for the Mastodon family are updated, section (g) is the current table.

| Provider (dir) | Authentication (customer does) | Dev app needed | Media as coded / declared | Comments / analytics (declared) | Instance URL / SSRF | Credential risk | Status label | Eligibility verdict |
|---|---|---|---|---|---|---|---|---|
| bluesky | handle + app password | no | 4 images, 1 video | yes / yes | fixed `bsky.social` after patch 0009 | scrubbed (F2 in review) | Implemented but unverified | Enabled; gate pattern reference |
| telegram | bot token from @BotFather, then `/connect <word>` in the channel | no (BotFather bot, customer-owned) | photo, video, document; 10 media, 4096 chars | yes / yes | fixed host (`api.telegram.org`); none user-supplied | token lives in the Bot API URL (library errors can carry it); `processMedia` maps `/uploads/..` onto `UPLOAD_DIRECTORY` without normalising (traversal if that env is set; unset with remote storage) | Implemented but unverified | **Eligible** (token); the two risks in the previous column are fixed by patch 0020 (T1); registered behind the approval gate by patch 0021 (T2, local fake Bot API only, never live) |
| mastodon | instance hostname; app registered automatically (`POST {instance}/api/v1/apps`) | no | image, video, 4 media, 500 chars, alt text | yes / yes | user host; `normalizeExternalInstanceUrl` (https, bare origin, IP literals not rejected) then `safeFetch` / `SocialAbstract.fetch` (connect-time pinned dispatcher) | per-instance client secret and token stored encrypted | Implemented but unverified | Enabled (patch 0023, shared base hardened; fake-instance tests only) |
| gotosocial | same as Mastodon | no | image, video, 4 media | yes / yes | same | same | Implemented but unverified | Enabled (patch 0023, shared base hardened; fake-instance tests only) |
| akkoma | same | no | image, video, 4, 5000 chars | yes / yes | same | same | Implemented but unverified | Enabled (patch 0023, shared base hardened; fake-instance tests only) |
| friendica | same | no | image, video, 4 | yes / yes | same | same | Implemented but unverified | Enabled (patch 0023, shared base hardened; fake-instance tests only) |
| misskey | instance hostname; MiAuth permission page, no app | no | up to 16 media | yes / yes | user host via `externalUrl` -> `safeFetch /api/meta`; same normaliser | token encrypted | Upstream available but not connected | Eligible (family) |
| sharkey | same as Misskey | no | up to 16 media | yes / yes | same | same | Upstream available but not connected | Eligible (family) |
| pixelfed | instance URL + access token | no | images only, up to 10; 500 chars | no / no | user host; form regex allows `http://`; no IP/host check; only the connect-time dispatcher | token sent to whatever host (http allowed) | Upstream available but not connected | Eligible after the instance check is fixed |
| wordpress | site URL + username + application password | no | image, video; posts and pages | yes / no | https, no localhost, no IP literal; `safeFetch` on auth | application password stored encrypted | Upstream available but not connected | **Eligible** (high marketing value) |
| matrix | homeserver URL + access token + room id | no | image, video, 10 | no / no | https, no IP literal, `safeFetch` | access token stored (full-account token) | Upstream available but not connected | Eligible |
| discourse | forum URL + API key + API username (needs forum admin) | no | image, video links, 10 | no / no | https, no IP literal, `safeFetch` | admin-issued key | Upstream available but not connected | Eligible, narrow audience (admins) |
| devto | API key from dev.to settings | no | text articles, no media | yes / no | fixed host | key encrypted | Upstream available but not connected | Eligible, low value |
| hashnode | personal access token | no | text articles, no media | yes / no | fixed host | token encrypted | Upstream available but not connected | Eligible, low value |
| medium | integration token | no | text articles | no / no | fixed host | token encrypted; whether Medium still issues new tokens was **not verified** | Upstream available but not connected | Eligible only if tokens are issuable (unverified) |
| peertube | instance URL + username + **account password** (password grant) | no | one mp4 | no (declared) / no; code has comments | https, no IP literal; `this.fetch` | **stores the account password**; no 2FA field, so 2FA accounts fail (customer would disable 2FA) | Unsupported | Not eligible until token or OTP auth; password storage rejected |
| lemmy | instance URL + username + **password** | no | one image | no / no | https, no IP literal; `safeFetch` | stores the password; no 2FA | Unsupported | Not eligible (same) |
| listmonk | instance URL + admin username/password | no | none | no / no | https, `safeFetch` | admin password | Unsupported | Not a social channel (email lists); admin password |
| nostr | **raw HEX private key** (nsec) | no | none | no / no | fixed relay list (wss) | key controls the customer's identity forever | Unsupported | Rejected (key custody) |
| moltbook | auto-registers an "agent", customer claims it | no | none | no / no | fixed `www.moltbook.com` | agent API key | Unsupported | Not a marketing channel; unverified service |
| odysee | self-hosted LBRY daemon URL | no | one video | no / no | operator allows private CIDRs (`SSRF_ALLOWED_PRIVATE_CIDRS`) | none | Unsupported | Self-host only; needs private-network SSRF allowance |
| skool | **browser session cookies** via extension | no | 10 | no / no | n/a | session cookies | Unsupported | Rejected (insecure session cookies) |
| line | channel access token from a customer LINE Messaging API channel | customer creates a LINE channel (console); no SmartVideo app | image, video, 4 | no / yes | fixed host | broadcasts to every friend; per-message cost on LINE | Upstream available but not connected | Possible, low priority, cost risk |
| wrapcast | Neynar client id + API key | yes (Neynar developer account) | images 4, no video | no / no | fixed | key | Blocked by developer application requirements | Blocked |
| x | OAuth1 consumer key/secret | yes | MuAPI owns | yes / yes | fixed | n/a | Blocked by developer application requirements | Blocked; MuAPI exclusive |
| youtube | OAuth client id/secret | yes | MuAPI owns | yes / yes | fixed | n/a | Blocked by developer application requirements | Blocked; MuAPI exclusive |
| tiktok | OAuth client key/secret (+ app review) | yes | MuAPI owns | no / yes | fixed | n/a | Blocked by developer application requirements | Blocked; MuAPI exclusive |
| instagram | Meta app id/secret (+ review) | yes | MuAPI owns | yes / yes | fixed | n/a | Blocked by developer application requirements | Blocked; MuAPI exclusive |
| instagram-standalone | Meta Instagram app id/secret | yes | MuAPI owns | yes / yes | fixed | n/a | Blocked by developer application requirements | Blocked; MuAPI exclusive |
| facebook | Meta app id/secret (+ review) | yes | MuAPI owns | yes / yes | fixed | n/a | Blocked by developer application requirements | Blocked; MuAPI exclusive |
| linkedin | OAuth client id/secret | yes | MuAPI owns | yes / yes | fixed | n/a | Blocked by developer application requirements | Blocked; MuAPI exclusive |
| linkedin-page | OAuth client id/secret + Community Management API | yes | up to 20 | yes / yes | fixed | n/a | Blocked by developer application requirements | Blocked (MuAPI covers LinkedIn; pages unverified) |
| threads | Threads app id/secret | yes | MuAPI owns | yes / yes | fixed | n/a | Blocked by developer application requirements | Blocked; MuAPI exclusive |
| pinterest | app id/secret | yes | MuAPI owns | no / yes | fixed (env `PINTEREST_API_BASE` override) | n/a | Blocked by developer application requirements | Blocked; MuAPI exclusive |
| reddit | OAuth client id/secret ("web app") | yes | 1 media | yes / yes | fixed | n/a | Blocked by developer application requirements | Blocked |
| gmb | Google Cloud OAuth client + Business Profile API access | yes | 1 image, no video | no / yes | fixed | n/a | Blocked by developer application requirements | Blocked |
| dribbble | OAuth client id/secret | yes | 1 image | no / yes | fixed | n/a | Blocked by developer application requirements | Blocked |
| discord | OAuth client + bot | yes | 10 media | yes / yes | fixed | n/a | Blocked by developer application requirements | Blocked |
| slack | OAuth client + bot scopes | yes | 10 media | yes / no | fixed | n/a | Blocked by developer application requirements | Blocked |
| kick | OAuth client | yes | none | no / no | fixed | n/a | Blocked by developer application requirements | Blocked |
| twitch | OAuth client | yes | none | no / no | fixed | n/a | Blocked by developer application requirements | Blocked |
| tumblr | OAuth consumer key/secret | yes | 10 media | no / no | fixed | n/a | Blocked by developer application requirements | Blocked |
| vk | VK ID application id (PKCE) | yes | 10 media | no / no | fixed | n/a | Blocked by developer application requirements | Blocked |
| whop | OAuth client id (PKCE) | yes | none | no / no | fixed | n/a | Blocked by developer application requirements | Blocked |
| mewe | OAuth app id/key; developer approval is manual | yes | 10 media | no / no | fixed | n/a | Blocked by developer application requirements | Blocked |

Notes: (1) Where upstream's own declared capabilities and code disagree (PeerTube declares comments false but has comment code and is in `SCHEDULED_COMMENT_PROVIDERS`), the row shows both; capability tables were not changed. (2) "Eligible" is an eligibility verdict only; nothing was enabled. (3) Customer BYOK of a developer app (customer registers their own app) is also excluded by the owner decision, so the 20 OAuth-app rows stay blocked even though upstream accepts tenant-supplied client ids.

## (d) SSRF and instance-URL risk (instance-based providers)

Instance-based: Mastodon, GoToSocial, Akkoma, Friendica, Misskey, Sharkey, Pixelfed, WordPress, Matrix, Discourse, PeerTube, Lemmy, ListMonk, Odysee. A customer-typed host makes the SmartVideo backend an outbound HTTP client to an arbitrary host and sends credentials to it, so it needs the rigor Bluesky received (`BLUESKY_SECURITY_REVIEW.md` section 8: fixed allow-list, no redirects, scrubbed errors).

What upstream already gives: all calls go through `SocialAbstract.fetch` (connect-time DNS pin, private-range refusal, timeout) or `safeFetch` (per-hop redirect revalidation); several adapters add https-only, no `localhost`, no IP literal checks (Matrix, Discourse, PeerTube, Lemmy, WordPress); the Mastodon/Misskey `normalizeExternalInstanceUrl` is https-only, bare origin, no userinfo. Its own comment says this "is request-shape validation, not SSRF protection". Gaps (from reading the source, none exercised):
- **No host allow-list or deny-list of cloud-metadata names**; protection depends entirely on the connect-time dispatcher. DNS rebinding is claimed handled by upstream and was not re-tested (same caveat as Bluesky's review).
- The Mastodon normaliser accepts IP literals; Pixelfed accepts `http://` and any host, so a token can be sent in clear.
- Redirects: `SocialAbstract.fetch` follows redirects unless `validateRedirects` is set; credentials in the `Authorization` header could follow a cross-origin redirect on providers that do not set it. Bluesky solved this with `redirect: 'error'`.
- User-supplied media URLs are fetched server-side by `safeFetch(media.path)` in most adapters (media from our own storage in practice).
- `SocialAbstract.fetch` keeps the request body on thrown errors (Bluesky F2): password logins (PeerTube, Lemmy) and token bodies can reach logs, audit rows and Sentry unless scrubbed.
- Operators can open private ranges with `SSRF_ALLOWED_PRIVATE_CIDRS`; it must stay unset for SmartVideo.
Work needed per provider before enabling: a code-level provider id in the native list, an approval-bound `post`/`comment`/`reply`/`like`/`delete` refusal outside the approved context (Bluesky F5/F6), a shared `instanceHost` validator (https only, no port, no IP literal, no userinfo, punycode normalised, optional deny of internal TLDs), `redirect: 'error'` or per-hop host pinning, error scrubbing, and tests with fake transports mirroring `social.adapter.security.spec.ts`.

## (e) Brief claims that proved wrong, outdated or unverifiable

- "Defined in OpenHiggsBolt's `PLATFORM_CAPABILITIES`": true but incomplete; the same registry is byte-identical in remix-new-editor.
- "Existing connection method in-app / MuAPI dashboard": matches the code (`connectFromApp`) and the MuAPI `connect-url` routes; Facebook's in-app connect exists in MuAPI's OpenAPI and docs but has no documented status.
- "MuAPI identifies only YouTube, Instagram and TikTok as fully live": confirmed against https://muapi.ai/docs/social-publishing (2026-12-22). The other five are neither "coming soon" nor documented live; unverified.
- "Upstream inventory has 45 social modules": confirmed, and identical at v2.0.0 and at the old pin.
- "Connection methods that need no developer app" for the twelve candidates: confirmed for Bluesky (app password), Mastodon (automatic registration), Telegram (BotFather token), Pixelfed (token), WordPress (application password), Matrix (token), GoToSocial/Akkoma/Friendica (family base registration), Misskey/Sharkey (MiAuth, no app). **Wrong or incomplete for PeerTube**: it is the account **password** (OAuth password grant against the instance's built-in local client), stored by us, with no 2FA path. Lemmy is likewise password-based.
- "WordPress site credentials": it is an application password (WordPress 5.6+); the brief did not say this.
- Not verified: live behaviour of every provider and every MuAPI route; MuAPI's pricing beyond the pages read; whether Medium still issues integration tokens; whether LinkedIn/Pinterest/Threads/X can be connected by end users; the Threads placement values; DNS-rebinding protection (upstream, untested).
- Stale doc found: matrix row for LinkedIn/Pinterest/Threads/X in remix (section (b) item 4).

## (f) Next integration and grouping

**Single next provider: the Mastodon-API family, starting with Mastodon** (Telegram was completed as the second native provider by patch 0021, status Implemented but unverified until the owner runs a live test with their own bot). Reasons: (1) eligible by the owner rule (automatic app registration on the instance, no developer app made by us); (2) one shared instance-host validator and registration lifecycle unlocks GoToSocial, Akkoma, Friendica and Pixelfed afterwards; (3) the approval gate (patch 0009, extended to reply approval by 0021) is reused unchanged. Risk to state first: the instance URL is user supplied, so the SSRF dispatcher and DNS-rebinding behaviour need their own security review slice before registration (the same shape as `BLUESKY_SECURITY_REVIEW.md` and `TELEGRAM_SECURITY_REVIEW.md`).

Ordered groups for later tasks (each shares one auth architecture):
1. Telegram (fixed host, bot token): done in patch 0021, Implemented but unverified.
2. Mastodon-API family: Mastodon, GoToSocial, Akkoma, Friendica, Pixelfed (instance host + automatic registration / token). One shared instance-host validator and registration lifecycle.
3. Misskey family: Misskey, Sharkey (MiAuth, same validator).
4. Instance + credential publishing: WordPress, Matrix, Discourse (site/homeserver URL + application password or token).
5. Fixed-host article APIs: Dev.to, Hashnode, Medium (verify Medium token availability first).
6. Deferred: PeerTube and Lemmy until token or OTP auth exists; LINE only with an explicit cost-approval design.
Not to be built: Nostr (private key), Skool (cookies), Odysee (self-host), the 20 OAuth-app providers and the 8 MuAPI platforms natively.

## (g) Current classification (patches 0022 and 0023, 2026-12-24)

Source: `libraries/nestjs-libraries/src/smartvideo/providerClassification.ts` (mirrored in `services/postmill/muapi/src/providerClassification.ts`). Rules a to e are in `PUBLISHING_ARCHITECTURE.md`. **Nothing here was run against a live network; every `enabled` provider is Implemented but unverified.**

| Verdict | Count | Providers and the rule that decides |
|---|---|---|
| `enabled` | 6 | bluesky, telegram (patches 0009, 0021), mastodon, gotosocial, akkoma, friendica (patch 0023, shared Mastodon-API base) |
| `eligible-pending-tests` | 10 | misskey, sharkey (c, d, e: Misskey base keeps the upstream instance check, unscrubbed errors, no approval check); pixelfed (c, d, e: accepts `http://` and any host); wordpress, matrix, discourse (c, d, e: own URL checks without hostile-input tests, no approval check, no fake server); devto, hashnode, medium (d, e: fixed host and token, but no approval check on writes and no fake server; Medium token availability unverified); line (d, e: a post is a paid broadcast to every friend) |
| `blocked` | 22 | rule a: the MuAPI eight (youtube, instagram, tiktok, facebook, linkedin, pinterest, threads, x: MuAPI is the exclusive publisher) and instagram-standalone, linkedin-page, reddit, gmb, dribbble, discord, slack, kick, twitch, tumblr, vk, whop, mewe, wrapcast (each needs a developer application) |
| `unsupported` | 7 | peertube, lemmy (b: store the account password, no 2FA path); listmonk (b: admin password, not a social channel); nostr (b: private key custody); skool (b: session cookies); odysee (c: works only with private-network SSRF allowance); moltbook (e: service cannot be verified) |

The owner's list of "direct-auth providers that need no developer application" is not the same as "eligible": PeerTube and Lemmy ask for the account password, Skool for session cookies, Nostr for a private key, Odysee for a self-hosted daemon on a private network, Listmonk for an admin password. They stay `unsupported` with the exact rule; each would need an upstream token or OTP flow before it could pass rule b.

### Owner steps for the first live test of a non-MuAPI provider (not done here)

1. Use a throwaway account on a small instance you control (a Mastodon-family server; Telegram needs your own bot). Never use a production account first.
2. Deploy nothing yet: run the patched service locally or in a staging environment with `SMARTVIDEO_APPROVAL_PUBLIC_KEYS` set to the host's public key.
3. Add Channel, choose the provider, enter the instance hostname, authorize on the instance, then compose a post, press Publish now, and read the approval dialog.
4. Expect exactly one post on that account; a second press without a new approval must not post. Report the instance software and version with the result.
5. Only after that, change the status in `docs/postmill/tracker.overrides.json` to `live-provider-verified` for that provider.
