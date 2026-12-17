# Authentication and single sign-on

> Written 2026-12-16 from the working trees. `remix-new-editor` HEAD `2fa5d8d8513e942d1ce16b63e30b8a0d06e1c0ab` (base `develop`), `OpenHiggsBolt` HEAD `b73133338bcc996636db47b12de9f19f0b207fae` (base `main`); later commits supersede these SHAs, use `git log`. Pinned upstream: `postmill-ai/postmill-app` `21505377e1fdb4560b26856d86c9ab19465953c4` (v1.6.0). This file is identical in both repositories; host-specific facts are in clearly labelled rows or sections. Statuses follow the ladder in `scripts/postmill-tracker-verify.mjs`; where nothing was run, the document says so.

Goal: existing SmartVideo customers open the shared Postmill service from smartvid.app (remix) or go.smartvid.app (OHB) without a second signup, and are never merged across the two apps. Owner's requirement (2026-12-17): "there should not be a different login, the original login should log users in so there is no login page and it takes the original login from Clerk". Carried patch `0006-smartvideo-seamless-login` does that (flag `SMARTVIDEO_SSO=1`); see "Seamless login" below.

## Flow (as coded)
1. Browser calls the host's `netlify/functions/postmill-session.js` (POST) with its Clerk session. `withClerkAuth` verifies the JWT server side.
2. The function requires the Clerk Billing feature `smartvideo_full_access` in the token's `fea` claim, or `legacy_access` in public metadata; otherwise `403 not_entitled`. It also requires a Clerk-**verified** primary email (`403 email_not_verified`). Nothing new is sold or granted.
3. It signs an Ed25519 (`EdDSA`) JWT with this app's own private key: `iss` = host app id, `aud` = `postmill`, `sub` = Clerk user id, `ent: ['social']`, `exp = iat + 60`, a random `jti`. It returns a URL on the Postmill origin carrying the token. Not configured -> `503 not_configured`.
4. Broker `GET /sso/handoff` verifies the signature against the **public key registered for `iss`** (`SSO_HOST_APPS`), checks alg, audience, expiry and that `exp - iat` is within the maximum, then sets an HttpOnly, SameSite=Lax, `Secure` cookie (10 minute life) and redirects to Postmill.
5. Postmill's generic OIDC login goes `GET /sso/authorize` (needs the cookie and the exact redirect URI `FRONTEND_URL/settings`), `POST /sso/token` (client id and constant-time-compared secret), `GET /sso/userinfo` (1 hour access token).
6. `toPostmillIdentity` namespaces the identity: `sub = "<app>:<clerk id>"` and a synthetic email `<id>@<app>.sso.smartvid.app`, so one person using both apps is two Postmill users, and a real email is never the join key.

## Seamless login (patch 0006, `SMARTVIDEO_SSO=1`)
What a customer sees: `/social` in the host app -> the iframe shows the Postmill dashboard. No Postmill login page, no "Sign in with SmartVideo" click, no popup, no "Company" prompt, no setup wizard. The Postmill dashboard's own dismissible "Welcome to Postmill / Let's get you set up" checklist card is still shown (it is not a gate).

How it works (all server-side values come from the broker, none from the browser):
1. The host iframe loads `<postmill>/sso/handoff?token=...`; the broker sets its short cookie and redirects to Postmill, unchanged.
2. Postmill's frontend (`SMARTVIDEO_SSO=1` on the frontend server) has no login form: `/auth` and `/auth/login` render `SmartVideoSignIn` ("Signing you in..."), which fetches the generic-OIDC authorize link and navigates the **same frame** to it (`markSsoFullPage()` first, so the callback behaves like upstream's full-page flow, never as a popup). The callback `/auth?code=...&provider=GENERIC` is upstream's own page.
3. Automatic attempts are capped (2 within 2 minutes, counted in `sessionStorage`). After that, or when the link request fails, the page shows a message and a "Try again" link instead of redirecting again. If storage is unusable no automatic attempt is made.
4. `POST /auth/oauth/GENERIC/exists` (backend, `SMARTVIDEO_SSO=1`): for a customer Postmill has not seen, `AuthService.checkExists` registers them right there (the broker only issues a code after the host verified entitlement and e-mail) and returns the normal cookies and `reload` header. The organization name is the broker's `company` userinfo field: the host-signed `company` claim if a host ever sends one (none does today), otherwise `<app label> workspace` (`SmartVideo AI workspace`, `SmartVideo GO AI workspace`), sanitised and capped at 128 characters. The adapter passes it through (`AuthUserInfo.company`). Only for provider GENERIC; every other provider keeps upstream's two-step flow. The e-mail-required branch cannot trigger: the identity always carries the synthetic `<id>@<app>.sso.smartvid.app` address.
5. `OrganizationRepository.createOrgAndUser` sets `setupCompletedAt` when the provider is GENERIC and the flag is on, so `/setup` never shows. Nothing is supplied for AI: no provider key exists, so the AI Designer and agents keep their "not configured" gates (customer-owned keys). E-mail/password organizations and the flag-off path are unchanged. Organizations created before the flag was on are not updated.
6. The welcome e-mail and newsletter sign-up skip the synthetic `*.sso.smartvid.app` address (as upstream already does for `*.login.postmill.local`).
7. `DISABLE_REGISTRATION=true` keeps its meaning: e-mail/password sign-up stays closed (`/auth/can-register` -> `{"register":false}`, `POST /auth/register` refused). Upstream's `canRegister` already allows the generic provider, so SSO provisioning works with registration closed; verified.
8. Opening Postmill directly with no (or an expired) handoff cookie: the frontend starts the same flow, `/sso/authorize` has no cookie, and the broker answers **401 with a small HTML page** ("Open Social from SmartVideo", links to each host app's `home` from `SSO_HOST_APPS`, no form, `Cache-Control: no-store`, restrictive CSP) instead of JSON. A wrong `client_id`/`redirect_uri` is still a JSON 400.
9. Every broker security property is unchanged: single-use handoff (`jti` required, `replayed`), single-use code, exact `redirect_uri`, `alg` check, per-app keys, namespaced identities.

Not changed: entitlement. A customer who is not entitled still gets `403 not_entitled` from `postmill-session` and never reaches Postmill; there is no view-only mode.

Evidence: `evidence/seamless-login/README.md` (real Chromium, local rig, simulated Clerk). **Not verified: a real Clerk session, a deployed Postmill, a cross-site embedder.** Tests: `services/postmill/broker/test/broker.test.mjs` (13) here; the frontend, backend, provider and repository specs live inside the patch and were run on a patched copy.

## Verified vs not
| Claim | Evidence | Limit |
|---|---|---|
| Handoff function: entitlement, verified email, signature, TTL, config errors | `netlify/functions/__tests__/postmill-session.test.js`; ran in both repos on 2026-12-16 as part of a 43-test run, all passing | unit tests with fake Clerk |
| Broker token and identity logic, namespacing, one app cannot mint the other's identities | `services/postmill/broker/test/broker.test.mjs`, 13 tests (3 cover replay, 2 the no-cookie page, 1 the workspace name), pass in both repos (10 on 2026-12-16, 13 on 2026-12-17) | no network, no real Clerk |
| Real upstream Postmill accepts the broker as its generic OIDC provider | `docs/integrations/evidence/postmill-sso-loggedin.png` (landed in Postmill's first-run setup; stored `providerId = smartvid:user_QA1`) | simulated host app, local self-signed TLS proxy, not deployed |
| Real Clerk session -> handoff -> Postmill | **Not run.** No Clerk sign-in against a deployed handoff, no entitlement check on real accounts | blocked on deployment and approval to use QA accounts |

## Known gaps (stated, not hidden)
- **Replay protection is per process:** the broker requires a `jti` of at least 16 characters on the handoff token and refuses a second use (`replayed`), and each OIDC authorization code is single use (`invalid_grant` on the second exchange). Both stores are in memory (`createReplayGuard` in `services/postmill/broker/src/tokens.mjs`, fail-closed when full, entries dropped after expiry). They are not shared between instances and are lost on restart; a multi-instance deployment needs sticky routing or a shared store. Verified locally in `evidence/backend-e2e/README.md`.
- **Session re-validation:** Postmill's own session cookie is long-lived (about one year per the architecture record); there is no re-check against Clerk or entitlements, and no revocation path. Not built.
- **Org/workspace mapping and permissions** (agency, client, member roles): not designed or built; `org` is passed through but unused by Postmill.
- Postmill organizations created for SSO customers are named `<app label> workspace` (or the host's `company` claim, which no host sends yet). Names are not unique.
- Organizations created before `SMARTVIDEO_SSO=1` was on keep their setup wizard; there is no backfill.
- After a logout inside Postmill, or once the broker's 10-minute cookie has expired, the customer must reopen Social from the host app (the "Open Social from SmartVideo" page says so).
- Key generation/rotation procedure and the real `SSO_HOST_APPS` values are not set anywhere.
- Test PM-04 (SSO from both hosts) and PM-05 (entitlements preserved) are `not-started` in the tracker.

## Which app's icon set to show (`ss_brand`, patch 0007)
One Postmill service serves both SmartVideo apps, and each app has its own SmartSocial icon colours (lime for smartvid.app, cyan-to-violet for go.smartvid.app). At `/sso/handoff` the broker also sets a plain cookie `ss_brand=<host app id>` (`SameSite=Lax; Path=/; Max-Age=31536000`, `Secure` unless local testing, **not** `HttpOnly` because the page script reads it). It only holds the host app's id when that id is a short lowercase token; it carries no identity and no entitlement, and nothing is decided by it except which icon files are drawn. The frontend accepts only `smartvid` or `go` and falls back to `smartvid` for anything else or when the cookie is missing. A customer who uses both apps in one browser sees the icon of the app they entered from most recently.
