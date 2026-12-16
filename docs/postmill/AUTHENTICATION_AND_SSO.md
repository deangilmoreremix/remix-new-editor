# Authentication and single sign-on

> Written 2026-12-16 from the working trees. `remix-new-editor` HEAD `2fa5d8d8513e942d1ce16b63e30b8a0d06e1c0ab` (base `develop`), `OpenHiggsBolt` HEAD `b73133338bcc996636db47b12de9f19f0b207fae` (base `main`); later commits supersede these SHAs, use `git log`. Pinned upstream: `postmill-ai/postmill-app` `21505377e1fdb4560b26856d86c9ab19465953c4` (v1.6.0). This file is identical in both repositories; host-specific facts are in clearly labelled rows or sections. Statuses follow the ladder in `scripts/postmill-tracker-verify.mjs`; where nothing was run, the document says so.

Goal: existing SmartVideo customers open the shared Postmill service from smartvid.app (remix) or go.smartvid.app (OHB) without a second signup, and are never merged across the two apps.

## Flow (as coded)
1. Browser calls the host's `netlify/functions/postmill-session.js` (POST) with its Clerk session. `withClerkAuth` verifies the JWT server side.
2. The function requires the Clerk Billing feature `smartvideo_full_access` in the token's `fea` claim, or `legacy_access` in public metadata; otherwise `403 not_entitled`. It also requires a Clerk-**verified** primary email (`403 email_not_verified`). Nothing new is sold or granted.
3. It signs an Ed25519 (`EdDSA`) JWT with this app's own private key: `iss` = host app id, `aud` = `postmill`, `sub` = Clerk user id, `ent: ['social']`, `exp = iat + 60`, a random `jti`. It returns a URL on the Postmill origin carrying the token. Not configured -> `503 not_configured`.
4. Broker `GET /sso/handoff` verifies the signature against the **public key registered for `iss`** (`SSO_HOST_APPS`), checks alg, audience, expiry and that `exp - iat` is within the maximum, then sets an HttpOnly, SameSite=Lax, `Secure` cookie (10 minute life) and redirects to Postmill.
5. Postmill's generic OIDC login goes `GET /sso/authorize` (needs the cookie and the exact redirect URI `FRONTEND_URL/settings`), `POST /sso/token` (client id and constant-time-compared secret), `GET /sso/userinfo` (1 hour access token).
6. `toPostmillIdentity` namespaces the identity: `sub = "<app>:<clerk id>"` and a synthetic email `<id>@<app>.sso.smartvid.app`, so one person using both apps is two Postmill users, and a real email is never the join key.

## Verified vs not
| Claim | Evidence | Limit |
|---|---|---|
| Handoff function: entitlement, verified email, signature, TTL, config errors | `netlify/functions/__tests__/postmill-session.test.js`; ran in both repos on 2026-12-16 as part of a 43-test run, all passing | unit tests with fake Clerk |
| Broker token and identity logic, namespacing, one app cannot mint the other's identities | `services/postmill/broker/test/broker.test.mjs`, 10 tests (3 cover replay), pass in both repos on 2026-12-16 | no network, no real Clerk |
| Real upstream Postmill accepts the broker as its generic OIDC provider | `docs/integrations/evidence/postmill-sso-loggedin.png` (landed in Postmill's first-run setup; stored `providerId = smartvid:user_QA1`) | simulated host app, local self-signed TLS proxy, not deployed |
| Real Clerk session -> handoff -> Postmill | **Not run.** No Clerk sign-in against a deployed handoff, no entitlement check on real accounts | blocked on deployment and approval to use QA accounts |

## Known gaps (stated, not hidden)
- **Replay protection is per process:** the broker requires a `jti` of at least 16 characters on the handoff token and refuses a second use (`replayed`), and each OIDC authorization code is single use (`invalid_grant` on the second exchange). Both stores are in memory (`createReplayGuard` in `services/postmill/broker/src/tokens.mjs`, fail-closed when full, entries dropped after expiry). They are not shared between instances and are lost on restart; a multi-instance deployment needs sticky routing or a shared store. Verified locally in `evidence/backend-e2e/README.md`.
- **Session re-validation:** Postmill's own session cookie is long-lived (about one year per the architecture record); there is no re-check against Clerk or entitlements, and no revocation path. Not built.
- **Org/workspace mapping and permissions** (agency, client, member roles): not designed or built; `org` is passed through but unused by Postmill.
- First-time SSO users are asked for a company name by Postmill; no pre-provisioning step exists.
- Key generation/rotation procedure and the real `SSO_HOST_APPS` values are not set anywhere.
- Test PM-04 (SSO from both hosts) and PM-05 (entitlements preserved) are `not-started` in the tracker.
