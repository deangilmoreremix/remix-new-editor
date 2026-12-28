# Host app configuration for SmartSocial (Postmill)

> Written 2026-12-28 (PORT-FIX-08 part B) from the working trees: `remix-new-editor` (smartvid.app, SmartVideo AI, Vite + Netlify functions, base `develop`) and `OpenHiggsBolt` (go.smartvid.app, SmartVideo GO AI, Next 15, base `main`). Identical in both repositories; rows that differ per app say so. Nothing here was deployed, no key was generated or used, no live call was made, no migration was applied. The Postmill service side (its own variables, hosting, DNS) is in `DEPLOYMENT_CONFIGURATION.md` and `services/postmill/deploy/` (owned by a different change); this file is only what the **two host apps** need.

## How the customer gets in (the mode that is built)

Proposed service hostname: `https://social.smartvid.app`. Each host app shows SmartSocial on its own first-party route (`/social`: remix `src/components/SocialPage.js`, OHB `app/social/page.tsx`), under its own Clerk session. **Mode: iframe of the Postmill origin, opened through a broker handoff** (not a popup, not a redirect away from the app):

1. The page POSTs the host's own function (`/.netlify/functions/postmill-session`) with the Clerk session token. Signed out or not entitled (Clerk Billing feature `smartvideo_full_access`, or `legacy_access`): the page shows a locked preview with the upgrade modal and the service is never contacted. Unverified e-mail: refused (`email_not_verified`).
2. For an entitled customer the function checks that the service is awake (`GET <POSTMILL_URL>/api/health/live`, 6 s timeout; this is what wakes a scaled-to-zero service; `POSTMILL_WAKE_PROBE=off` skips it) and returns `202 starting` until it answers, then a URL `<POSTMILL_URL>/sso/handoff?token=<60 s Ed25519 JWT signed with this app's POSTMILL_SSO_PRIVATE_KEY>`.
3. The page puts that URL in an `<iframe>`; the broker verifies the token against this app's public key (`SSO_HOST_APPS`), sets its own cookie and the Postmill session follows. No second login page.

**Cookies and SameSite.** `smartvid.app`, `go.smartvid.app` and `social.smartvid.app` share the registrable domain `smartvid.app`, so the iframe is **same-site**: the broker's `SameSite=Lax` handoff cookie and Postmill's own session cookies are first-party and are sent inside the frame. This is why no `SameSite=None` is configured anywhere. Consequence: if the service is ever moved to a different registrable domain (for example a `*.beam.cloud` address) the cookies become third-party, browsers that block third-party cookies break the frame, and the plan must change (top-level redirect instead of an iframe, or `SameSite=None; Partitioned` in the broker). Keep it under `smartvid.app`.

**Who may frame whom.**
- Host side (this file): the host page must be allowed to load `https://social.smartvid.app` in a frame. OHB sets `frame-src ... <POSTMILL_URL origin>` in `middleware.js` (one exact `https` origin parsed from `POSTMILL_URL`, no wildcard, nothing when unset or `http`). Remix sets **no** `frame-src` and no `default-src`, so nothing blocks the frame there; adding a restrictive CSP later needs `frame-src https://social.smartvid.app`.
- Service side (not this file): Postmill must be allowed to be framed **by** the host origins (`SMARTVIDEO_FRAME_ANCESTORS=https://smartvid.app,https://go.smartvid.app`, patch 0004, and the reverse proxy headers in `services/postmill/deploy/`). Remix's own `frame-ancestors` (netlify.toml) controls who may frame remix, a different thing, and lists exact origins, no wildcard.
- The Bulk Create "Personalized video" bridge uses `postMessage` between host page and frame, locked to exact origins (`*_POSTMILL_BRIDGE_ORIGINS`), no network call to Postmill from the browser, so no `connect-src` entry is needed.

**Nothing publishes by itself.** The host functions only sign short-lived tokens (`postmill-session`, `postmill-bridge-token`), verify an agent's identity (`postmill-agent-entitlement`), and sign single-use approvals a person clicked (`postmill-approvals`). None calls a publishing API (a source test in `src/test/postmillHostConfig.test.ts` / `tests/postmill-host-config.vitest.test.ts` pins that). Publishing needs a server-signed Publish Now approval for the exact content; automatic publishing is filtered out of the service (patch 0001) and paid generation needs a signed spend authorization plus the ledger caps below.

## Which site, which context, build time or runtime

Set every value in the **Netlify site settings of the app that owns it** (Site configuration > Environment variables), never in a committed file; `.env.example` lists names only. Netlify sites: remix = project `smartvideo2` (smartvid.app); OHB = site id `76f606a3-8546-440f-8469-33a0236a8a23` in its `netlify.toml` (go.smartvid.app). Use scope "Production" first; give "Deploy Previews" and "Branch deploys" **no** Postmill keys unless a staging Postmill service exists (without them every Postmill route answers `503 not_configured`, which is the safe state; previews then show the "not set up on this site yet" message). Mark every private key and `SUPABASE_SERVICE_ROLE_KEY` as a **secret** variable (Netlify "Contains secret values").

- **Build-time (public, inlined into the browser bundle; changing one needs a new deploy):** `VITE_POSTMILL_BRIDGE_PUBLIC_KEY`, `VITE_POSTMILL_BRIDGE_ORIGINS`, `VITE_POSTMILL_BRIDGE_PAID_GENERATION`, `VITE_POSTMILL_APPROVAL_FLOW` (remix) and the `NEXT_PUBLIC_POSTMILL_*` equivalents (OHB). OHB also reads `POSTMILL_URL` for the CSP in `middleware.js`; set it before the build and redeploy after changing it.
- **Runtime (Netlify functions / route handlers, read per call; a change applies on the next invocation after a deploy or restart):** everything else.
- Secrets scan: **remix-new-editor** adds no Postmill name to `SECRETS_SCAN_OMIT_KEYS` (its `docs/NETLIFY_CONFIG_REGRESSION.md` forbids it and `npm run check:netlify` enforces it). Set the public Postmill variables (`VITE_POSTMILL_BRIDGE_PUBLIC_KEY`, `VITE_POSTMILL_BRIDGE_ORIGINS`, `POSTMILL_BRIDGE_ORIGINS`, `POSTMILL_URL`) in the Netlify site settings with **Contains secret values switched off**; if a deploy still fails the scan, find where the value reaches the build output instead of extending the list. **OpenHiggsBolt** lists its public values in its own `netlify.toml` (it has no such guard). No private or signing key may ever be listed or set as non-secret.

## Variables, per app

`R` = remix-new-editor, `O` = OpenHiggsBolt. Same meaning in both unless noted. "Fails closed" = unset gives a refusal, never a weaker mode.

### A. Sign-in handoff (`postmill-session`)
| Variable | Apps | Time | Secret | Value / rule | If unset |
|---|---|---|---|---|---|
| `POSTMILL_URL` | R, O | runtime (O: also build, CSP) | no | `https://social.smartvid.app` (https only; `http://localhost` outside production) | `503 not_configured`; O: no `frame-src` entry |
| `POSTMILL_HOST_APP` | R, O | runtime | no | R `smartvid`, O `go`. Must equal the key in the broker's `SSO_HOST_APPS` | defaults to `smartvid` in **both** copies of the function (`DEFAULT_HOST_APP`): **O must set `go`**, otherwise its tokens claim to be remix and fail |
| `POSTMILL_SSO_PRIVATE_KEY` | R, O | runtime | **yes** | Ed25519 PKCS8 PEM (newlines as `\n`). One pair per app, different from every other key below | `503 not_configured` |
| `POSTMILL_WAKE_PROBE` | R, O | runtime | no | `off` skips the health probe (only for a service that never sleeps) | probe on |
| `CLERK_SECRET_KEY` + the Clerk settings of the existing sign-in | R, O | runtime | **yes** | existing variable; also used for the entitlement and verified-email lookups | `503` |

### B. Bulk Create render bridge (`postmill-bridge-token` + browser)
| Variable | Apps | Time | Secret | Value / rule | If unset |
|---|---|---|---|---|---|
| `POSTMILL_BRIDGE_PRIVATE_KEY` | R, O | runtime | **yes** | Ed25519 PKCS8 PEM, **different** from the SSO key (its public half ships to browsers) | `503`, bridge off |
| `POSTMILL_BRIDGE_ORIGINS` | R, O | runtime | no | comma-separated exact `https` Postmill origins allowed to receive a token; default the origin of `POSTMILL_URL` | falls back to `POSTMILL_URL`, none = `503` |
| `VITE_POSTMILL_BRIDGE_PUBLIC_KEY` (R) / `NEXT_PUBLIC_POSTMILL_BRIDGE_PUBLIC_KEY` (O) | R / O | **build** | no | SPKI PEM public half of `POSTMILL_BRIDGE_PRIVATE_KEY` | bridge not started |
| `VITE_POSTMILL_BRIDGE_ORIGINS` (R) / `NEXT_PUBLIC_POSTMILL_BRIDGE_ORIGINS` (O) | R / O | **build** | no | exact Postmill origins the page talks to; same list as `POSTMILL_BRIDGE_ORIGINS`; no wildcard, http only for localhost outside production builds | bridge not started |
| `POSTMILL_BRIDGE_PAID_GENERATION` | R, O | runtime | no | `1` lets the server sign a `generate` scope with a `spend` claim. **Leave unset** until the ledger works. Needs both ceilings below | render-only tokens |
| `POSTMILL_BRIDGE_MAX_JOBS`, `POSTMILL_BRIDGE_MAX_SPEND_USD` | R, O | runtime | no | per-batch ceilings that bound what a person can approve (required when the flag is `1`) | paid grant refused |
| `VITE_POSTMILL_BRIDGE_PAID_GENERATION` (R) / `NEXT_PUBLIC_POSTMILL_BRIDGE_PAID_GENERATION` (O) | R / O | **build** | no | `1` only shows Hybrid / Full AI in Bulk Create; it spends nothing alone (the server flag above must also be on) | Hybrid / Full hidden |

### C. Approvals (Publish Now and spend authorizations, `postmill-approvals`)
| Variable | Apps | Time | Secret | Value / rule | If unset |
|---|---|---|---|---|---|
| `POSTMILL_APPROVAL_SIGNING_KEY` | R, O | runtime | **yes** | Ed25519 PKCS8 PEM, **different** from the SSO and bridge keys | `503 not_configured`, nothing is signed |
| `POSTMILL_APPROVAL_PUBLIC_KEY` | R, O | runtime | no | optional SPKI PEM; derived from the signing key when absent (set it only to publish a rotation key) | derived |
| `POSTMILL_APPROVAL_MAX_SPEND_USD`, `POSTMILL_APPROVAL_MAX_JOBS` | R, O | runtime | no | ceilings for one spend authorization (defaults 100 and 200) | defaults |
| `VITE_POSTMILL_APPROVAL_FLOW` (R) / `NEXT_PUBLIC_POSTMILL_APPROVAL_FLOW` (O) | R / O | **build** | no | `1` turns on the opt-in approval flow in the Social Publish modal (off = the existing publish path stays the default and the rollback) | off |
| `SUPABASE_URL` (R also `VITE_SUPABASE_URL`; O also `NEXT_PUBLIC_SUPABASE_URL`) | R, O | runtime | no | existing | `503` |
| `SUPABASE_SERVICE_ROLE_KEY` | R, O | runtime | **yes** | existing; used for the single-use approval rows in `public.postmill_approvals` and for the spend ledger | `503` |

### D. Spend ledger (per customer, UTC day and month; used by the bridge token and approvals)
| Variable | Apps | Time | Secret | Value / rule | If unset |
|---|---|---|---|---|---|
| `POSTMILL_SPEND_DAILY_CAP_USD`, `POSTMILL_SPEND_MONTHLY_CAP_USD` | R, O | runtime | no | numbers greater than 0, monthly at least daily; at least one is required for any paid spend | both unset = no ledger = **no paid spend is ever granted** (render-only tokens, agents cannot spend). A non-number or daily above monthly throws |
| `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` | R, O | runtime | key: **yes** | the ledger tables live in schema `postmill` (migration 0005) and are reached through PostgREST with `Accept-Profile: postmill`. **Needs the `postmill` schema in the project's exposed schemas and the `service_role` grants**, see `MIGRATION_PLAN.md` step 6 | ledger calls fail, paid grants refused |

### E. Agent tools (`postmill-agent-entitlement`; the host only verifies, the service signs)
| Variable | Apps | Time | Secret | Value / rule | If unset |
|---|---|---|---|---|---|
| `POSTMILL_AGENT_ACTOR_PUBLIC_KEY` | R, O | runtime | no | SPKI PEM, public half of the service's `POSTMILL_AGENT_ACTOR_PRIVATE_KEY`; a dedicated pair per host app | every actor-token request `503` |
| `POSTMILL_AGENT_ACTOR_ORIGINS` | R, O | runtime | no | exact `https` Postmill origins the token may be bound to; default the origin of `POSTMILL_URL` | default |
| `POSTMILL_AGENT_PAID_GENERATION` | R, O | runtime | no | `1` allows agents to *propose* paid generation (a person still approves each one; needs section D). Leave unset first | agents cannot spend |
| `POSTMILL_AGENT_MAX_SPEND_USD_PER_CALL` | R, O | runtime | no | hard ceiling per paid agent request (default 5) | 5 |
| `CLERK_SECRET_KEY` | R, O | runtime | **yes** | entitlement lookup of the token's subject, including Clerk Billing | only `legacy_access` customers pass |

### Not host variables (do not set on a host app)
The service's `SMARTVIDEO_FRAME_ANCESTORS`, `NEXT_PUBLIC_SMARTVIDEO_BRIDGE_HOSTS` (the "SMARTVIDEO host list": which host origins may frame or be asked), `SSO_HOST_APPS`, `SMARTVIDEO_APPROVAL_PUBLIC_KEYS`, `POSTMILL_AGENT_ACTOR_PRIVATE_KEY`, `POSTMILL_AGENT_ACTOR_ORIGIN`, `SMARTVIDEO_HOST_BASE_URL`, `DATABASE_URL`, `JWT_SECRET`, `REDIS_URL`, Inngest keys. No host app ever holds a MuAPI key for Postmill, the service's database URL or the service's private actor key.

## Pairing table: host value must equal service value

| Host app variable | Must equal / match | Service variable (where it is set) | Checked by |
|---|---|---|---|
| `POSTMILL_SSO_PRIVATE_KEY` (R) | its public half | `SSO_HOST_APPS["smartvid"].publicKeyPem` (broker) | `deploy/preflight.mjs` ("broker has this host's public key") |
| `POSTMILL_SSO_PRIVATE_KEY` (O) | its public half | `SSO_HOST_APPS["go"].publicKeyPem` | same |
| `POSTMILL_HOST_APP` (R / O) | exactly | the `SSO_HOST_APPS` key `smartvid` / `go`; also the id baked into the bridge (`BRIDGE_APP_ID` in `netlify/functions/postmill-bridge-token.js`, `src/lib/postmill/bridgeToken.ts`) | token `iss` check in the broker |
| `POSTMILL_BRIDGE_PRIVATE_KEY` | its public half | `VITE_POSTMILL_BRIDGE_PUBLIC_KEY` / `NEXT_PUBLIC_POSTMILL_BRIDGE_PUBLIC_KEY` (same host, build-time) | preflight ("matches the private key") |
| `*_POSTMILL_BRIDGE_ORIGINS`, `POSTMILL_BRIDGE_ORIGINS` | exactly the service's own origin | the service's `FRONTEND_URL` / `MAIN_URL` (`https://social.smartvid.app`) | preflight |
| `POSTMILL_URL` | exactly | the service's `MAIN_URL` / `FRONTEND_URL` origin | preflight |
| `POSTMILL_APPROVAL_SIGNING_KEY` | its public half | `SMARTVIDEO_APPROVAL_PUBLIC_KEYS["smartvid" or "go"]` (service) | by hand (preflight only parses the service JSON, it does not pair it) |
| `POSTMILL_AGENT_ACTOR_PUBLIC_KEY` | public half of | `POSTMILL_AGENT_ACTOR_PRIVATE_KEY` (service) | by hand (see below) |
| `POSTMILL_AGENT_ACTOR_ORIGINS` / `POSTMILL_URL` | the origin the service signs for | `POSTMILL_AGENT_ACTOR_ORIGIN` (service) | by hand |
| `POSTMILL_AGENT_PAID_GENERATION` | same on/off | `POSTMILL_AGENT_PAID_GENERATION` (service) | by hand |
| the host's own origin | listed in | service `SMARTVIDEO_FRAME_ANCESTORS`, `NEXT_PUBLIC_SMARTVIDEO_BRIDGE_HOSTS`, `SSO_HOST_APPS[id].home`, and `SMARTVIDEO_HOST_BASE_URL` | preflight / by hand |

Key rules: a pair is two files from one `generateKeyPairSync('ed25519')` (`node services/postmill/deploy/gen-keys.mjs` writes the git-ignored `.postmill-secrets/`; the one-liner for a single pair is in `DEPLOYMENT_CONFIGURATION.md`, "Generating the actor key pair"). Four different key pairs exist per host app (SSO, bridge, approvals, agent actor), never reused across purposes and never shared between the two apps. Rotation: replace both halves (tokens live 60 s to 10 min); the service accepts up to 4 approval public keys per host during a rotation.

## What was checked, and the gaps found and fixed

Derived by grepping the host code (`netlify/functions/postmill-*.js`, `_shared/postmillActorAuth.js`, OHB `app/api/postmill/*`, `src/lib/postmill/*`, `src/features/personalization` / `src/shared/personalization`) and `services/postmill/host-core`, `bridge`, `host-agent-tools`; a test (`src/test/postmillHostConfig.test.ts` in remix, `tests/postmill-host-config.vitest.test.ts` in OHB) fails when a Postmill variable that the host code reads is missing from `.env.example`.

| Gap found | Fix |
|---|---|
| Neither `.env.example` mentioned any Postmill variable (only the broker side was templated in `deploy/env.hosts.example`, which has 6 of the ~25 host variables) | Both `.env.example` files now list every host variable by name (no values), with build-time and runtime grouping |
| The public bridge key, bridge origins and service origin are inlined into the bundle / middleware output; Netlify's secrets scan can fail a deploy that finds a configured value in its output (the failure already documented for `CLERK_ISSUER_URL`) | remix: set them as non-secret variables, never extend the omit list (repo rule); OpenHiggsBolt: public values only in its own omit list |
| `POSTMILL_HOST_APP` defaults to `smartvid` in OHB's copy of `postmill-session.js` too | Documented as required on OHB (`go`); not changed in code (a default of `go` would silently change behaviour; the preflight and the table above catch it) |
| `deploy/preflight.mjs` `checkHost` accepts an **unset** `POSTMILL_HOST_APP` for OHB although the function then signs as `smartvid` | Documented (OHB must set `go`); the script belongs to the deploy package and was not edited |
| `deploy/env.hosts.example` omits the approval, spend, agent and paid-generation variables | Documented here; that file belongs to the deploy package and was not edited |

Not found to be defects (left unchanged): redirects (remix has `/api/postmill/agent-entitlement` -> function; the other Postmill functions are called by their `/.netlify/functions/` path from the page, OHB serves `/api/postmill/*` as Next route handlers); function bundling (`node_bundler = "esbuild"` for the three functions that import TypeScript, in remix; OHB's route handlers are bundled by Next); `frame-ancestors` in remix is an exact list; OHB `frame-src` is one exact origin.

**Function timeouts.** No per-function timeout is set in either `netlify.toml` (Netlify's synchronous default applies; the repo comment in remix cites a 60 s sync limit and a 6 MB payload cap, and no Postmill route moves media). The slowest path is `postmill-session`: one Clerk user lookup plus the 6 s health probe, then it answers `202 starting` and the page asks again (`waitForPostmillUrl`, `src/lib/postmill/sessionClient.ts`), so no request waits for a cold start. If the account's sync limit is 10 s, that path (about 1 s + 6 s) still fits; do not raise `PROBE_TIMEOUT_MS` above it.

## Not verified

No deployed service, real Clerk session, real Netlify build, real Supabase PostgREST, or browser frame was exercised; the config files and tests above are static checks. Whether `POSTMILL_URL` is visible to OHB's Edge middleware at runtime on Netlify (rather than inlined at build) was not observed, which is why it is documented as "set before the build".
