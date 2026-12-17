# Deployment configuration

> Written 2026-12-16 from the working trees. `remix-new-editor` HEAD `2fa5d8d8513e942d1ce16b63e30b8a0d06e1c0ab` (base `develop`), `OpenHiggsBolt` HEAD `b73133338bcc996636db47b12de9f19f0b207fae` (base `main`); later commits supersede these SHAs, use `git log`. Pinned upstream: `postmill-ai/postmill-app` `21505377e1fdb4560b26856d86c9ab19465953c4` (v1.6.0). This file is identical in both repositories; host-specific facts are in clearly labelled rows or sections. Statuses follow the ladder in `scripts/postmill-tracker-verify.mjs`; where nothing was run, the document says so.

**Nothing is deployed.** No infrastructure was created, purchased or contacted; no DNS record for `social.smartvid.app` exists; no image has been built. This document lists what a deployment needs, read from the source, so the missing pieces are explicit.

## Components
| Component | Source | Needs |
|---|---|---|
| Postmill all-in-one (nginx :5000, NestJS :3000, Next :4200) | upstream `Dockerfile`, `docker/entrypoint.sh` (Node 24.19.0 bookworm-slim image, `pnpm@10.34.4`) | Postgres with pgvector, external Redis, Inngest, native libs for `canvas` |
| Start without auto-migration | `services/postmill/bin/start.sh` (needs `POSTMILL_SRC` = patched copy of `vendor/postmill`) | built source tree on the host |
| Patch application | `services/postmill/apply-patches.sh <copy>` | a **copy** of the snapshot; refuses to patch `vendor/postmill` |
| SSO identity broker | `services/postmill/broker` (zero dependencies, Node >=22, port `SSO_PORT`) | public HTTPS hostname (Postmill's SSRF guard refuses non-HTTPS and loopback OIDC endpoints) |
| Host handoff function | `netlify/functions/postmill-session.js` in each host app | Netlify env vars below |
| Openverse proxy | `netlify/functions/openverse.js`, route `/api/openverse/*` in `netlify.toml` | optional `OPENVERSE_API_TOKEN` |

## Environment variables seen in the code
| Variable | Used by | Notes |
|---|---|---|
| `DATABASE_URL` (runtime role, `?schema=postmill`), `POSTMILL_ALLOWED_DB_HOST`, `POSTMILL_ALLOWED_DB_NAME`, `POSTMILL_ALLOW_OWNER_ROLE` | `services/postmill/db/cli.mjs`, `guard.mjs`, `start.sh` | guard refuses to run if the target does not match |
| `MIGRATION_DATABASE_URL`, `POSTMILL_APPROVED_MIGRATION` | `db/apply-baseline.sh` | apply only runs when the approval value equals the SQL file's sha256 prefix |
| `SSO_HOST_APPS` (JSON of host app id -> Ed25519 public key, label, home), `SSO_SIGNING_SECRET`, `SSO_CLIENT_ID`, `SSO_CLIENT_SECRET`, `FRONTEND_URL`, `SSO_PORT`, `SSO_INSECURE_COOKIE` | broker | `SSO_INSECURE_COOKIE=1` is for local testing only |
| `CLERK_SECRET_KEY`, `POSTMILL_SSO_PRIVATE_KEY` (Ed25519 PKCS8 PEM), `POSTMILL_URL` (https origin), `POSTMILL_HOST_APP` | `postmill-session.js` | host default id: remix `smartvid`, OHB `go` (this is the one host-specific value) |
| `POSTMILL_WAKE_PROBE` | `postmill-session.js` | optional; `off` skips the health check that wakes a sleeping Postmill (default: on). Not a secret |
| **remix-new-editor:** `CLERK_SECRET_KEY`, `POSTMILL_BRIDGE_PRIVATE_KEY` (Ed25519 PKCS8 PEM, not the SSO key), `POSTMILL_BRIDGE_ORIGINS` (comma-separated exact https Postmill origins; default: the origin of `POSTMILL_URL`) | `postmill-bridge-token.js` | mints the 10-minute `render`-only Bulk Create bridge token; any of the three missing = 503. Host app id is fixed in the file: remix `smartvid`, OHB `go` |
| **remix-new-editor:** `VITE_POSTMILL_BRIDGE_PUBLIC_KEY` (Ed25519 SPKI PEM, the public half of `POSTMILL_BRIDGE_PRIVATE_KEY`), `VITE_POSTMILL_BRIDGE_ORIGINS` (same origins) | `PostmillBulkBridgeHost.tsx` (build time, public values) | either missing = the bridge is not started on the Social page. Also set `NEXT_PUBLIC_SMARTVIDEO_BRIDGE_HOSTS` on Postmill (see `services/postmill/bridge/README.md`) |
| **OpenHiggsBolt:** `POSTMILL_BRIDGE_PRIVATE_KEY` (Ed25519 PKCS8 PEM, not the SSO key), `POSTMILL_BRIDGE_ORIGINS` (comma-separated exact https Postmill origins; default: the origin of `POSTMILL_URL`) | `app/api/postmill/bridge-token/route.ts` (`src/lib/postmill/bridgeToken.ts`) | mints the 10-minute `render`-only Bulk Create bridge token; key or origins missing = 503. Host app id is fixed in the file: OHB `go`, remix `smartvid`. Also needs the Clerk settings the app already has |
| **OpenHiggsBolt:** `NEXT_PUBLIC_POSTMILL_BRIDGE_PUBLIC_KEY` (Ed25519 SPKI PEM, the public half of `POSTMILL_BRIDGE_PRIVATE_KEY`), `NEXT_PUBLIC_POSTMILL_BRIDGE_ORIGINS` (same origins) | `PostmillBulkBridgeHost.tsx` (build time, public values) | either missing = the bridge is not started on `/social`. `middleware.js` allows framing `POSTMILL_URL`'s https origin. Also set `NEXT_PUBLIC_SMARTVIDEO_BRIDGE_HOSTS` on Postmill (see `services/postmill/bridge/README.md`) |
| `SMARTVIDEO_ALLOWED_SOCIAL_PROVIDERS` | carried patch | empty by default: **0 social providers register** |
| `SMARTVIDEO_SCALE_TO_ZERO` | carried patch `0005-smartvideo-scale-to-zero-schedules.patch` (runtime) | `1` on a host that sleeps when idle: the minutely and hourly Inngest jobs are not registered, media-job polling becomes event-driven, and what is left runs once a day. Unset = upstream's full schedule. Details in the runbook, "Beam" |
| `SMARTVIDEO_SSO` | carried patch `0006-smartvideo-seamless-login.patch` (runtime, read by the Postmill frontend server **and** backend) | `1` = no Postmill login. The login route starts the SmartVideo (generic OIDC) sign-in in the same frame; a first-time customer is registered on the server with a workspace name from the broker (no "Company" prompt) and the organization is created with the setup wizard already completed; e-mail/password forms and provider buttons are never shown. Unset = upstream login, registration prompt and wizard unchanged. Set it on the **whole container** (the frontend and backend both read it); `gen-keys.mjs`, `env.example` and `beam_app.py` set it, and preflight warns when it is missing. Not a secret. Details in `AUTHENTICATION_AND_SSO.md` |
| `MAIN_URL`, `FRONTEND_URL`, `NEXT_PUBLIC_BACKEND_URL`, `BACKEND_INTERNAL_URL`, `JWT_SECRET`, `REDIS_URL`, `UPLOAD_DIRECTORY`, `USE_INNGEST`, Inngest event/signing keys, `INNGEST_DEV` | upstream (`docker-compose.yaml`, `docs/operations-guide/configuration.md`) | provider credentials and AI keys are per-organization in the app, not env vars |
| `SSRF_ALLOWED_PRIVATE_CIDRS` | upstream | used locally only with a loopback proxy; **must not be set in production** |
| `SMARTVIDEO_FRAME_ANCESTORS` | carried patch `0004-smartvideo-frame-ancestors.patch` (Postmill frontend, **build time**) | unset = upstream default `frame-ancestors 'none'` (cannot be framed). Comma-separated exact origins that may embed Postmill. See "Embedding Postmill in a host page" |

Templates now exist: `services/postmill/deploy/env.example` (the service) and `env.hosts.example` (both host apps), generated from `gen-keys.mjs` so they cannot drift. The step-by-step procedure, the image definition and the pre-deploy checker are in `DEPLOYMENT_RUNBOOK.md`.

## Embedding Postmill in a host page (frame-ancestors)
Upstream Postmill sends `Content-Security-Policy: frame-ancestors 'none'` from the Next.js frontend (`apps/frontend/next.config.ts`) and sends no `X-Frame-Options`. The Social pages of both host apps put Postmill in an iframe (`<postmill>/sso/handoff?token=...`), so a deployment must allow exactly the host origins. Patch `0004-smartvideo-frame-ancestors.patch` does this and nothing else.

- **Variable:** `SMARTVIDEO_FRAME_ANCESTORS`, comma-separated, for example `https://smartvid.app,https://go.smartvid.app`.
- **Build time, not runtime.** Next bakes `headers()` into `.next/routes-manifest.json` during `next build`. Changing the variable needs a rebuild of the frontend (the same applies to `NEXT_PUBLIC_*` variables).
- **Unset or empty:** header is exactly `frame-ancestors 'none'` (upstream behaviour, deny).
- **Set:** header becomes `frame-ancestors 'self' <origin> <origin>`. No `X-Frame-Options` is emitted (upstream emits none; `ALLOW-FROM` is obsolete and `SAMEORIGIN` would contradict the list).
- **Accepted entries:** `https://` origins with a dotted host name, plus `http://localhost` (any port) for development. Normalised through `URL.origin` and de-duplicated; at most 10.
- **Rejected entries** (dropped with a `console.warn`, the rest still apply; if none survive the result is `'none'`): `*` or any wildcard host, `http://` other than localhost, `data:`/`blob:`/`javascript:` and other schemes, credentials, a path other than `/`, query or fragment, single-label or IP-literal https hosts, whitespace, quotes, semicolons and other CSP syntax characters.
- **Test:** `apps/frontend/src/frame-ancestors.spec.ts` (27 tests, added to `apps/frontend/vitest.config.ts` by the patch).
- **Verified in Chromium** (`evidence/backend-e2e/README.md`): a page on a listed origin renders the Postmill login in an iframe; an unlisted origin, an unlisted port on a listed host, and a default (unset) build are all blocked by the browser with the `frame-ancestors` violation.
- **Host side:** remix production sends no `frame-src` restriction (see the comment in `vite.config`); OpenHiggsBolt `middleware.js` appends the https origin of `POSTMILL_URL` to `frame-src`. Both therefore already allow framing the Postmill origin; the Postmill origin must be the same value as `POSTMILL_URL`.
- **Cookies in the iframe:** Postmill sets `auth`, `refresh_token` and `csrf_token` as `Secure; SameSite=None; Domain=.<registrable domain>`. With the planned hosts (`smartvid.app`, `go.smartvid.app`) and `social.smartvid.app` the iframe is same-site, so SameSite and third-party-cookie blocking do not apply. A host on a different registrable domain (for example a `*.netlify.app` deploy preview) would be cross-site and its Postmill cookies are third-party cookies: that case was **not** tested under Chromium's third-party-cookie blocking and should be expected to fail. For such hosts use the top-level path (open Postmill in a new tab or redirect), not the iframe.
- **Login (without `SMARTVIDEO_SSO=1`):** upstream's "Sign in with SmartVideo" opens a popup, so the iframe handoff ends on Postmill's sign-in page and needs one click. With `SMARTVIDEO_SSO=1` (patch 0006) there is no sign-in page and no popup: the frame navigates itself through the broker (a same-site `SameSite=Lax` cookie, so the host and Postmill must be same-site, as above). Not run: a cross-site embedder.
- **Backend origin:** the browser must reach the Postmill backend on its own origin (for example `https://api.social.smartvid.app`), set as `NEXT_PUBLIC_BACKEND_URL` **at frontend build time**. With a path prefix such as `https://social.smartvid.app/api` the AI Designer socket.io client requests `/socket.io` on the frontend and namespace `/api/ai-designer`, and fails with `Invalid namespace` (observed).
- **Registration:** without patch 0006 the sign-in page also shows the e-mail/password sign-up form (`/auth/can-register` returned `{"register":true}` locally). Set `DISABLE_REGISTRATION=true` in production so SSO is the only way in. With `SMARTVIDEO_SSO=1` no form is rendered at all and SSO provisioning still works with registration closed (`canRegister` always allows the generic provider; verified in `evidence/seamless-login/`).

## Undecided (not evaluated)
- Hosting runtime: Beam, other scale-to-zero platforms, an always-on VM/container. No WebSocket, streaming, cold-start, shutdown or idle-cost measurement exists. See `COST_AND_INFRASTRUCTURE_REPORT.md`.
- Hosted vs self-hosted Inngest.
- Whether `social.smartvid.app` is served through Netlify rewrites or its own origin; `netlify.toml` contains no Postmill rule today.
- Object storage for uploads (upstream default is a local `/uploads` volume).

## Licence obligation that affects deployment
Upstream is AGPL-3.0 and the carried patch modifies it, so the running service must offer its corresponding source to its network users. The licence basis statement is in `docs/integrations/POSTMILL_REQUIREMENT_INVENTORY.md`. Legal review of the obligation was not performed.

## SmartSocial brand layer (patch 0007 and `services/postmill/brand/`)
Inside the Postmill workspace the product is called **SmartSocial**. Two pieces, both applied to the copy of the snapshot by `apply-patches.sh` (never to `vendor/postmill`):
- **Patch `0007-smartvideo-smartsocial-brand.patch`** (code): the logo is the SmartSocial icon, the wordmark is "Smart" in the theme colour plus "Social" in the brand accent, the default page title and the `<head>` icon links (favicon, 32 px, 192 px, Apple touch icon) follow the `ss_brand` cookie, and the public preview page uses the same icon and wordmark.
- **Brand layer `apply-brand.mjs`** (repetitive text): copies the icon files for both apps into `apps/frontend/public/smartsocial/<smartvid|go>/` (and the smartvid favicon as the default `/favicon.ico`), renames the product in the page titles of the app routes, and renames it in a curated list of interface strings in every locale file (keys never change). It stops the build if upstream moved a title or removed one of the curated keys.
- **Left as "Postmill" on purpose:** billing and marketing text (FAQ, "proudly open-source", customer counts, tutorials), "Postmill Templates" and "Postmill ID" (separate Postmill services), the liability disclaimer, the CLI package name and the upstream project's name. Renaming them would put claims in SmartSocial's mouth that are not true of it. The licence notices stay.
- **Not covered:** e-mails sent by the backend, the Chrome extension, the docs at docs.postmill.ai (links still point there), Sentry and analytics settings.
- **Licence:** the rename assumes the owner's Postmill licence allows it (confirmed only as "I have a license" so far). Upstream's AGPL notices are kept, and the corresponding source, including patches 0001 to 0007 and the brand layer, has to be offered to users.
