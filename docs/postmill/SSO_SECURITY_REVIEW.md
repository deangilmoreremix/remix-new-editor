# SSO security review: seamless login on Postmill v2.0.0 (patch 0006, slice B3a)

Scope: `services/postmill/patches/0006-smartvideo-seamless-login.patch` (the patched tree is vendor v2.0.0 + patches in order), the identity broker `services/postmill/broker/**`, and the host endpoint `netlify/functions/postmill-session.js` (remix; the OpenHiggsBolt twin is `src/lib/postmill/bridgeToken.ts` plus its route and was NOT driven here).

Evidence: unit and live tests are listed per claim. Live evidence is in `docs/postmill/evidence/v2-b3a/` (README there says exactly what ran). Nothing here was run against real Clerk, production sites or a network database. Paths such as `apps/backend/...` are inside the patched Postmill tree; line numbers are those of the tree produced by 0001-0005, 0006, 0008-0010 (they move if a later patch touches the same file).

## 1. Design in one page

1. The customer is signed in to the host app with Clerk. The host page calls `POST /.netlify/functions/postmill-session` with the Clerk bearer token. The function verifies the Clerk JWT, loads the Clerk user server-side, requires `smartvideo_full_access` or `legacy_access` (`hasPostmillAccess`, postmill-session.js:50, 403 `not_entitled`) and a verified primary email (`primaryVerifiedEmail`, :42, 403 `email_not_verified`), and returns a URL `https://social.smartvid.app/sso/handoff?token=<JWT>`. The JWT is Ed25519, `iss` = host app id, `aud` = `postmill`, `sub` = Clerk user id, `ent: ['social']`, `exp = iat + 60 s`, random `jti` (:28, :131).
2. **Arrival design: the host page loads that URL in an iframe** (remix `src/components/SocialPage.js`, OHB `app/social/page.tsx`); top-level redirect also works (driven as `mode=top`). The host apps and `social.smartvid.app` are same-site (registrable domain `smartvid.app`), so every cookie below is first-party for the iframe and no third-party-cookie rule applies. Patch 0004 must therefore list the host origins in `SMARTVIDEO_FRAME_ANCESTORS` at Next BUILD time; the default `'none'` blocks the iframe (seen in the first rig run, fixed by rebuilding with the variable). This is a deployment requirement, listed in section 5.
3. The broker (`/sso/*`, nginx in front of Postmill) verifies the JWT against the public key registered for that `iss` (`SSO_HOST_APPS`), checks single use, and sets a 10 minute `sv_sso` cookie (HttpOnly, SameSite=Lax, Secure, Path=/sso). It is Postmill's generic OIDC provider (`/sso/authorize`, `/sso/token`, `/sso/userinfo`).
4. The frontend (`SmartVideoSignIn`, patched into `/auth/login` and `/auth`) starts Postmill's own `GENERIC` OAuth flow without any click. v2.0.0's browser-bound `postmill_oauth_state` cookie and signed single-use provider login ticket are used unchanged.
5. NEW in 0006, in `AuthService.checkExists` (auth.service.ts:1414): when `SMARTVIDEO_SSO=1` and the provider is `GENERIC`, the server registers or finds the user itself through `issueProviderLoginTicket` + `loginOrRegisterProvider` (no register form), creates a Postmill session and returns the normal cookies. The organization is created with `setupCompletedAt` set (organization.repository.ts:748) so the setup wizard does not appear.
6. Identity: one Postmill user per (host app, Clerk user id), `providerName=GENERIC`, `providerId="<app>:<clerkId>"`, synthetic address `<clerkid>@<app>.sso.smartvid.app` (identity.mjs:17-29). One organization per user, role `owner` of that organization only, `isSuperAdmin=false`.

## 2. Findings (summary)

| # | Finding | Severity | Status |
|---|---|---|---|
| F1 | `aud` is the constant `postmill`; per-deployment binding exists only through the per-deployment public-key registry (`SSO_HOST_APPS`). Two Postmill deployments that registered the same host public key would accept each other's assertions. | Low | Open (design). Mitigation: use a separate host key pair per deployment; add a deployment-specific audience on the host and broker if a second deployment is ever created. |
| F2 | No push revocation. Entitlement loss, host sign-out or a deleted Clerk user end Postmill access only when the Postmill session ends: absolute cap `SMARTVIDEO_SSO_SESSION_SECONDS` (default 8 h, clamped 5 min to 24 h, never extended). | Medium | Mitigated by cap; residual window up to 8 h. Open item: a host-to-Postmill revoke call (`DELETE sessions where providerId=...`) on Clerk `user.deleted` / subscription webhooks. |
| F3 | `sv_sso` (10 min) can silently re-issue a Postmill session after expiry or revocation of the session, but only within 10 minutes of the host handoff and never after sign-out (logout clears it). Driven live (d1 in the evidence): an expired session re-minted from `sv_sso`; with the cookie gone it ends at the host (d2). | Low | Accepted: bounded by the host's own check at handoff time (the host re-verified Clerk and entitlement <= 10 min ago). Shorten `COOKIE_TTL` (server.mjs:10) if the owner wants a tighter bound. |
| F4 | Broker handoff/authorize endpoints have no rate limit of their own. Failed signature checks are cheap and do not touch Redis (the replay store is written only after the signature and claims verify). Postmill's `/auth/oauth/:provider/exists` keeps upstream throttling. | Low | Open: add an nginx `limit_req` on `/sso/handoff` in the deployment. |
| F5 | The Redis replay store reports `reason: replayed` when Redis is unavailable (fail closed, correct, but the reason string is misleading). | Info | Open, cosmetic. |
| F6 | Host `postmill-session` CORS: `Access-Control-Allow-Origin` is `ALLOWED_ORIGINS || '*'` (`_shared/clerkAuth.js:219`). Not exploitable for CSRF because the function takes the Clerk token only from the `Authorization: Bearer` header, never from a cookie (so a cross-site page cannot make an authenticated call), but `ALLOWED_ORIGINS` should be set in production. | Low | Open (host config). |
| F7 | Clerk organization (agency) mapping is not built: the `org` claim is passed but unused, so every Clerk user gets a personal Postmill organization (least privilege, no shared workspaces). | Info | Open feature, not a security gap. |
| F8 | Two different Clerk ids that differ only by case or by characters stripped in `toPostmillIdentity` would map to the same synthetic email and the second sign-in would fail on `@@unique([email, providerName])` instead of merging. Clerk ids are case-sensitive alphanumerics (`user_...`), so this is theoretical. | Info | Fails closed. |
| F9 | The `auth` and `refresh_token` cookies keep upstream's expiry (cookie `Expires` about a year / 30 days) while the server-side session ends at the 8 h cap. The cookie is useless after the cap (401, driven live), but the browser keeps carrying it. | Info | Accepted. |
| F10 | `NOT_SECURED=true` (upstream dev switch) has no server-side session, so logout cannot revoke there. Must never be set in production (the preflight already warns). | Info | Documented. |
| F11 | The OHB host function was not run; the fake host used remix's real `createHandler` for both app ids. | Medium for confidence only | Open: run the OHB handler against the same rig. |

No Critical or High finding is open.

## 3. Claim by claim

### 3.1 Assertion format and signature
- Ed25519 JWT, `alg` must be `EdDSA`; `none`, HS256 and anything else give 401 `bad-alg`. Signature is checked with the public key registered for `iss` only (`verifyHandoffJwt`, tokens.mjs:66-80; `Object.hasOwn` so `constructor`/`__proto__` give `unknown-app`, tokens.mjs:72).
- Live (`data/results-assertions.json`): valid 302; tampered payload `bad-signature`; signed with another app's key `bad-signature`; unregistered key `bad-signature`; alg none `bad-alg`; unknown issuer and `constructor` `unknown-app`; garbage `malformed`; no `ent` `not-entitled`; no `jti` `no-jti`. None set a cookie.
- Unit: `services/postmill/broker/test/broker.test.mjs` (21 tests).

### 3.2 Audience
`aud` must equal `postmill` (`bad-audience`, driven live). It does not name the deployment (F1).

### 3.3 jti single use, failing closed
`handoffs.consume(iss:jti, exp)` (server.mjs:49). With `REDIS_URL` or `SSO_REPLAY_REDIS_URL` set (the production path) the guard is `SET key 1 NX EX` in Redis (`replay-redis.mjs`); any Redis error or timeout refuses. Live: second use of the same assertion 401 `replayed` (a Redis `SET NX` on :6391); with Redis stopped a perfectly valid assertion gives 401 and no cookie, and after Redis came back the next assertion gave 302 (`data/redis-down.txt`). The authorization code is also single use in the broker (`codes.consume`, server.mjs:79) and Postmill's v2 provider login ticket is redeemed once (`getdel`).
The in-memory guard is only used when no Redis URL is set (single instance, local runs) and is explicitly selectable with `SSO_REPLAY_STORE=memory`.

### 3.4 Expiry and clock skew
`exp` and `iat` required; lifetime above 120 s is `ttl-too-long`; an expired assertion is `expired`; an `iat` more than 30 s in the future is `iat-in-future` (added in this slice, tokens.mjs). The broker has no leeway for `exp` (strict), so host and broker clocks must be NTP-synced; the 60 s host TTL leaves room for normal skew only in the `iat` direction. Live: expired and ttl-too-long rejected. Broker cookie 10 min, authorization code 60 s, access token 1 h (used once, server-to-server).

### 3.5 Identity mapping
- Key is (host app, Clerk user id): `providerId = "<app>:<clerkId>"` (identity.mjs:21). Email is never used to find or merge users: the address Postmill stores is synthetic and derived from the id.
- Live: `ada` and `bo` on `smartvid` and `bo` on `go` produced three users and three organizations, although ada and bo share one real email (`data/results-arrive.json`, "separate accounts, same real e-mail").
- Clerk email change: nothing happens, the identity does not depend on it. Collision with a native user: native users cannot register when SSO is on (3.10) and the synthetic domain is ours; a collision would hit `@@unique([email, providerName])` and fail, never merge. The partial unique index `User_providerName_providerId_key` (migration 0003) prevents two rows for one subject. Unit tests: `auth.service.spec.ts` "SmartVideo SSO" (9 tests).
- `isSsoSyntheticEmail` addresses are excluded from the welcome/newsletter send (auth.service.ts:832); nothing is ever mailed to them.

### 3.6 Organization, role, least privilege
Each user gets their own organization (`createOrgAndUser`) and the `owner` role of it. `isSuperAdmin` stays false (checked live: `ada@...|GENERIC|smartvid:ada|t|t|f|...`, `owner`). No SSO user can see another customer's data; the host app id is part of the key so go and smartvid customers never share an organization. Workspace name comes from the broker userinfo `company`, cleaned (`ssoWorkspaceName`, control characters stripped, 128 chars).

### 3.7 Entitlement (paid) check
Enforced server-side at the host before any URL exists: unpaid 403 `not_entitled`, unverified email 403 `email_not_verified`, not signed in 401 (live, `b1-unpaid-no-session.png`; no Postmill user was created by any of these, DB count 0). It is re-checked on every handoff, i.e. on every new Postmill session. It is NOT re-checked while a session lives (F2): sessions do not refresh (3.8), so the host is asked again at most 8 h later. The broker and Postmill never trust a request that did not carry a host signature; `ent` must contain `social` (`not-entitled`).

### 3.8 Session lifetime and revocation
- Absolute cap: `createSession` uses `SMARTVIDEO_SSO_SESSION_SECONDS` (auth.service.ts:300). Neither `/auth/refresh` (skip of `extendSession`, :1518) nor the middleware sliding renewal (auth.middleware.ts:101, `!ssoEnabled()`) extends it. Live: three API calls and a refresh left `expiresAt` unchanged (`results-logout.json`), session lifetime 8.00 h, and after the stored expiry was moved to the past both `/user/self` and `/auth/refresh` returned 401.
- Logout: the Postmill UI calls `POST /user/logout` (revokes every session of the user, v2 behaviour) then `/auth/logout`; in SSO mode the proxy sends the browser to `/sso/logout`, which clears `sv_sso`, and returns to the host. Live: sessions revoked in the DB, the old `auth` and `refresh_token` cookies replayed afterwards give 401 on `/user/self` and `/auth/refresh`; a fresh visit to `/auth/login` ends at the "Open Social from SmartVideo" page, not a session (`c2`). In the host's iframe the broker serves a page with links that target the top window (a redirect would load the host inside the frame); a top-level logout 302s to the host (`c3`).
- Host sign-out and a deleted Clerk user: not pushed (F2). The Postmill session ends at the cap, and the next handoff fails at the host (Clerk verification fails).

### 3.9 CSRF and origin binding, cookie attributes
- Session endpoint: Clerk token only from the `Authorization` header, so no cookie-borne CSRF; CORS note in F6.
- Postmill side: v2.0.0 `assertTrustedAuthOrigin` and the browser-bound `postmill_oauth_state` cookie are unchanged and active (the smoke run used them). The SSO-created cookies are `auth` HttpOnly/Secure/SameSite=None, `refresh_token` HttpOnly/Secure/SameSite=None, `csrf_token` Secure/SameSite=None, domain from `FRONTEND_URL` (live cookie dump in `data/results-arrive.json`). SameSite=None is upstream's choice and is what lets the app work inside an iframe on a same-site parent; the `csrf_token` cookie and upstream's origin checks are unchanged by 0006 (not re-audited route by route here). Broker cookies: `sv_sso` HttpOnly, SameSite=Lax, Secure, Path=/sso, 600 s; `ss_brand` is a plain, non-secret cookie.
- Domain and third-party cookies: the cookie domain is the registrable parent of the Postmill host (`.smartvid.app` in production) and the hosts are `smartvid.app` and `go.smartvid.app`; all are same-site, so the iframe is first-party and Chrome's third-party-cookie phase-out and Safari ITP do not block it. If a host were ever on another registrable domain the iframe would break and the design would have to switch to the top-level redirect (works today, driven as `mode=top`, `a6`).
- Framing: `frame-ancestors 'self' <hosts>` comes from 0004 and must be set at build time (live header checked after the second build). No other site can frame Postmill.

### 3.10 Open redirect
`/sso/logout` redirects only to a `home` taken from the operator's `SSO_HOST_APPS`, selected by the `ss_brand` cookie via `Object.hasOwn`, passed through `safeHome` (http/https only) (server.mjs:96). No request parameter chooses the destination. The OAuth `redirect_uri` is pinned to `${FRONTEND_URL}/settings` (server.mjs:61, otherwise 400, driven with a wrong client). The frontend proxy in SSO mode redirects to `/sso/logout` with no `returnUrl` (proxy.ts) so there is no return-URL sink. `/auth/login` and `/auth/login-required` stay the only reachable `/auth/*` pages.

### 3.11 Native login routes disabled
With `SMARTVIDEO_SSO=1` these answer 404 (`SsoNativeAuthDisabledGuard`, sso.ts:58): `POST /auth/register`, `/auth/login`, `/auth/forgot`, `/auth/forgot-return`, `/auth/activate`, `/auth/verify-email`, `/auth/resend-activation`, `/auth/native/v1/oauth/:provider/exists`, `GET /auth/oauth-mobile-callback`, `POST /user/email-verification`, `POST /user/change-password`. `GET /auth/oauth/:provider` and `POST /auth/oauth/:provider/exists` answer 404 for every provider except `GENERIC` (`SsoGenericProviderOnlyGuard`, sso.ts:67). Left open on purpose: `GET /auth/can-register`, `GET /auth/providers` (both disclose only that SSO exists), `POST /auth/refresh` (needs a refresh cookie, 401 otherwise).
Live through the edge (`data/results-native.json`): all of the above 404 (GITHUB/GOOGLE/LOCAL oauth included), `GENERIC` 200, `can-register` 200, `refresh` 401 without cookies. Frontend pages `/auth/register`, `/auth/forgot`, `/auth/forgot/x`, `/auth/activate/x`, `/auth/verify-email/x`, `/auth/native/*`, `/auth/callback/apple` answer 307 to `/auth/login`, which starts the SSO flow and, without a host handoff, lands on the broker's "Open Social from SmartVideo" page with zero inputs or buttons (`a5`). Unit: `auth.controller.sso.spec.ts` asserts the open routes are exactly the three above, so a new upstream route without a guard fails the test (a mutation check removing the login guard failed two tests).

### 3.12 Public API, MCP, OAuth tokens
Not touched by the guards. A public API key of an SSO organization works (`GET /public/v1/integrations` 200 with the key, 401 with a wrong key). These keys exist only for organizations that a paid, host-verified customer opened, so they are not an escape hatch for unpaid users: no organization is created without a valid host assertion, and native registration is closed. They survive session expiry by design (service credentials); disabling a customer therefore needs the org-level revoke from F2.

### 3.13 Account enumeration
No endpoint takes an email or username that is looked up for SSO customers: native login, register and forgot-password are 404 (identical for every input). The synthetic address is derived from the Clerk id, which only the host knows. `/auth/providers` and `/auth/can-register` are static.

### 3.14 Rate limiting
Upstream `@Throttle` on `/auth/*` stays; the native routes it protected are 404 in SSO mode. Broker: F4.

## 4. v2.0.0 interactions reviewed

| v2.0.0 feature | How it meets SSO |
|---|---|
| `User.emailVerified` and verification gates | The broker userinfo returns `email_verified: true` because the host only signs for a Clerk-verified primary email (trust basis stated in identity.mjs:24-27). The Postmill-side verification routes are 404 in SSO mode. Tests: `auth.adapter.spec.ts` (2), `auth.service.spec.ts`. |
| Cross-site login POST rejection | Unchanged; the SSO path does not POST a form cross-site. |
| OAuth state bound to browser | Used unchanged (`postmill_oauth_state`); the live flow depends on it. |
| Single-use auth codes / login ticket | Used unchanged; the SSO branch redeems the ticket in the same request. |
| Session revocation on logout | Kept; plus `/sso/logout` and the cap (3.8). |
| Org pause fields | Not touched. |
| Provisioning routes behind auth | Not touched; reachable only with a session. |

## 5. Deployment requirements that follow from this review

1. `SMARTVIDEO_SSO=1` on the backend AND the frontend (the proxy and pages read it at runtime).
2. `SMARTVIDEO_FRAME_ANCESTORS=https://smartvid.app,https://go.smartvid.app` when building the frontend; the default blocks the iframe.
3. `REDIS_URL` (or `SSO_REPLAY_REDIS_URL`) on the broker; do not set `SSO_REPLAY_STORE=memory` with more than one instance.
4. A separate host key pair per Postmill deployment (F1); `ALLOWED_ORIGINS` on the host (F6); NTP.
5. `NOT_SECURED` unset.

## 6. Tests behind this review

- Patched tree vitest: backend auth (4 files, 361 passed), libs (2 files, 109), providers/generic adapter (14), frontend (12 files, 148). Of those, the 0006-specific ones: `sso.spec.ts`, `auth.controller.sso.spec.ts` (13), `auth.service.spec.ts` SSO block (9), `auth.middleware.spec.ts` (1), `organization.repository.spec.ts` wizard block (4), `auth.adapter.spec.ts` (2), `proxy.sso.spec.ts`, `smartvideo-sign-in.spec.tsx`.
- Repo node tests: broker 21, deploy 19 (seamless-login row now reads `patches/0006`), brand 13. Repo vitest: bridge 251, muapi 218.
- Live: built Nest backend + built Next frontend + broker + edge proxy on local Postgres 16 / Redis, Chromium via Playwright: see `docs/postmill/evidence/v2-b3a/README.md`.
