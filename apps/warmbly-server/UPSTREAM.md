# Upstream backend and services (vendored)

The backend and its services from https://github.com/warmbly/warmbly, vendored with upstream's own root layout
(`go.mod`, `cmd/`, `internal/`, `deploy/`, compose files, `Makefile`) so its build and run instructions work unchanged.
Licence: Apache License 2.0 (`LICENSE`). Source commit: `c2e36cc`. Nothing here is rewritten.

| Included | |
|---|---|
| `cmd/`, `internal/`, `go.mod`, `go.sum` | The Go control plane and execution plane: `backend` (API), `consumer`, `worker`, `forms`, `migrate`, `seed`, `sandbox`, `cli`, `warmblyctl`, `updater` |
| `deploy/`, `docker-compose*.yml`, `Makefile`, `scripts/` | Deployment manifests and tooling (Docker, systemd, Cloudflare, Coolify, split cloud) |
| `tracking/`, `realtime/`, `forms/`, `portal/`, `admin/` | Open/click tracking (Rust), realtime socket (Elixir), public forms and client portal apps, platform admin panel |
| `integrations/`, `hubspot-app/`, `pipedrive-app/`, `resources/` | Zapier/Make/HubSpot/Pipedrive integrations |
| `docs/embed.go`, `docs/content/docs`, `docs/public/openapi.json` | The `docs` Go package the backend embeds (its AI assistant and API catalog read it); identical to the docs ported to the Help site |

Also vendored byte-identical (`site/` Astro marketing site, `docs/` Fumadocs app source, `ios/` app, `qa/` harness, `skills/`, `.github/`, `.greptile/`): the full upstream tree is now present apart from the dashboard (`../warmbly-web`) and the docs content shown in the Help site (`../smartwarmupai-help`). `.github/` here is inert (GitHub only reads the repository root); the marketing site, docs app, iOS app and QA harness are source only and are not built or hosted by the studio. `npm run verify:upstream -- <upstream clone>` checks all of it.

## Run it

```bash
# with Docker (upstream's route): infra + services
cd apps/warmbly-server && make infra && make run      # see the Makefile; the dashboard is served by the studio, not the compose `web` service

# without Docker: build the binaries, then run them against your own Postgres 16, Redis and NATS (JetStream)
npm run server:build
source apps/smartwarmupai-brand/native-stack/env.sh   # dev settings; edit the DB/Redis/NATS URLs for your hosts
cd apps/warmbly-server && ../../bin/migrate && ../../bin/backend   # API on :8080, applies migrations
../../bin/seed   # optional demo workspace ("Sunrise Labs"); sandbox@warmbly.test / password123
```

Verified here: all eight services build from this copy, `migrate` applies all 400 migrations, `backend` answers `/health`, and the dashboard built from `../warmbly-web` logs in and reads real data from it.

## Connect the studio to it

The same dashboard build serves both modes. Demo mode is the default; to use this backend, serve a `config.js` next to the built app
(`public/smartwarmupai-app/config.js`) containing:

```js
window.__WARMBLY_ENV__ = { DEMO: "0", API_URL: "https://api.example.com", APP_URL: "https://app.example.com" };
```

and add the studio's origin to the backend's `CORS_ALLOW_ORIGINS`. No rebuild is needed. Set `EMAIL_BRAND_NAME=SmartWarmupAI` (and the other `EMAIL_BRAND_*` settings in `.env.example`) so mail and sign-in screens use the new name.

## What still needs you

- **Hosting:** the backend is long-running services plus Postgres, Redis and NATS. It cannot run on Netlify or Vercel. Use a VPS, Fly, Render or Kubernetes.
- **Real sending and syncing** need real mailboxes: Google and Microsoft OAuth apps (`BOX_GOOGLE_*`, `BOX_OUTLOOK_*`), DNS (SPF, DKIM, DMARC) for your domains, and an SMTP relay for the app's own email.
- **Not rebranded:** text produced by the backend itself (emails, API messages, the AI assistant's answers) comes from upstream's code and uses its own name unless set through the brand environment variables above. The dashboard and Help site are rebranded at build time.
- Cloud-only upstream features (its hosted warmup pool, billing) are not available to a self-hosted backend.

## One login with the host app (Clerk)

Added, not rewritten: `POST /v1/auth/clerk` exchanges the Clerk session token of a person signed in to the host app for a normal
Warmbly session, so SmartWarmupAI has no second login. It sits beside the native Apple/Google token sign-in and reuses its account
logic (find by `(issuer, subject)`, else by verified email, else create the account and workspace).

| File | Change |
|---|---|
| `internal/pkg/idtoken/clerk.go`, `clerk_test.go` | added: Clerk session-token verifier (JWKS, issuer, authorized parties); reads the verified email from the Clerk Backend API |
| `internal/pkg/idtoken/idtoken.go` | optional `noAudience` and `authorizedParties` on `Verifier` (Clerk tokens carry no `aud`) |
| `internal/app/auth/external_idtoken.go`, `service.go`, `clerk_test.go` | `ClerkTokenAuth`, `WireClerk`; the shared flow takes a separate session provider |
| `internal/app/token/config.go`, `internal/app/opsnotify/signin.go` | `AuthProviderClerk` ("SmartVideo account") |
| `internal/api/handler/auth_external.go`, `internal/api/routes.go` | `ClerkTokenLogin`, `POST /auth/clerk` |
| `internal/config/config_auth.go`, `cmd/backend/main.go` | settings and wiring; off unless `CLERK_ISSUER` is set |

Settings (environment or secret store): `CLERK_ISSUER` (the Clerk Frontend API URL, e.g. `https://clerk.example.com`),
`CLERK_SECRET_KEY` (Backend API key; reads the verified email, optional only if the Clerk session token is customized to carry
`email` and `email_verified`), `CLERK_AUTHORIZED_PARTIES` (comma-separated origins of the host app, e.g. `https://smartvid.app`).
Identities are stored as provider `oidc` with the Clerk issuer, so no migration is needed. An account that needs two-factor or a
password link has no screen in the embedded dashboard and is refused.

## SmartVideo paid access (server-side entitlement gate)

Added, not rewritten. SmartWarmupAI is part of SmartVideo's paid plan, so the backend enforces the same rule as the host app
(`src/lib/clerkEntitlements.js`, `netlify/functions/website-builder-session.js` `claimsHaveFeature`): the Clerk Billing feature
`smartvideo_full_access` in the verified session token's `fea` claim (any lower-case scope prefix such as `u:` or `o:`, comma
list or array), **or** `public_metadata.legacy_access === true` on the Clerk user. There are no separate accounts: people only
come in through their SmartVideo (Clerk) login, and every member of a workspace must pass the rule themselves.

| File | Change |
|---|---|
| `internal/pkg/idtoken/idtoken.go` | `Claims.Features` (from `fea`), `LegacyAccess`, `Entitled` |
| `internal/pkg/idtoken/clerk.go`, `clerk_test.go` | `HasFeature`, `SmartVideoFeature`; with a secret key the Clerk user is always read (5 s timeout) for `legacy_access`, and a failed read fails the exchange |
| `internal/app/entitlement/` | added: the gate (`Gate`, `PGStore`), `SMARTVIDEO_ENTITLEMENT` / `SMARTVIDEO_ACCESS_MAX_AGE` / `SMARTVIDEO_BACKGROUND_MAX_AGE`, `ErrNotEntitled` (403, code `not_entitled`), tests |
| `internal/infrastructure/db/migrations/000401_smartvideo_access.*` | added: `smartvideo_access(clerk_subject, user_id, entitled, checked_at)`, rewritten on every Clerk exchange |
| `internal/app/auth/external_idtoken.go`, `service.go`, `clerk_test.go` | `WireEntitlement`; `ClerkTokenAuth` refuses with `not_entitled` **before** any account lookup or creation (no user, workspace or trial) and records the refusal; a grant is recorded before the session is minted, and a failed write fails the sign-in |
| `internal/api/middleware/entitlement.go`, `entitlement_test.go`, `handler.go`, `auth.go`, `apikey.go`, `mcp.go`, `agency_key.go` | `Handler.Entitlement`; session (`AuthMiddleware`, `CombinedAuthMiddleware`), API key, OAuth app token (REST and MCP) and agency key all need a fresh entitled row for the calling user (or the key's creator); unknown answers are refused |
| `internal/tasks/dispatch.go`, `service.go`, `dispatch_entitlement_test.go` | `SetEntitlement`; `HandleTask` holds (leaves pending) due tasks whose mailbox's workspace owner is not entitled; the local dispatcher offers them again after its retry delay |
| `internal/app/email/loader.go`, `service.go` | `WireEntitlement`; `LoadAccountOntoWorker` (reconciler, worker boot reload, onboarding) skips such mailboxes |
| `internal/app/consumer/service.go`, `warmup_engagement_poller.go`, `event_new_email.go`, `warmup_action_target.go`, `warmup_filing_recovery.go`, `warmup_entitlement_test.go` | `JobsService.Entitlement`; the engagement poller, new-email events, warmup action targets and filing recovery act for no such mailbox |
| `internal/app/email/loader_entitlement_test.go` | added: tests for the loader's access check |
| `cmd/backend/main.go`, `cmd/consumer/main.go` | build and wire the gate; refuse to start if it is required but not wired |
| `internal/config/config_api.go` | `WEBSOCKET_URL` optional (the Beam pod runs no realtime service) |

Settings:

- `SMARTVIDEO_ENTITLEMENT`: `required` (the default, also when unset or unknown). `off` is accepted only with `APP_ENV=dev`;
  anywhere else the backend and consumer refuse to start. There is no other value.
- `SMARTVIDEO_ACCESS_MAX_AGE` (Go duration, default and maximum `24h`): how long one exchange keeps interactive access (dashboard,
  API keys, OAuth apps). The dashboard re-exchanges on every load, so an active buyer's row stays fresh. Can only be shortened.
- `SMARTVIDEO_BACKGROUND_MAX_AGE` (default and maximum `168h`): how long the workspace owner's last exchange keeps background work
  (sends, mailbox sync, warmup engagement) running while nobody opens the app. Can only be shortened.
- The feature name is fixed in code (`idtoken.SmartVideoFeature`); a SmartWarmupAI-specific Clerk feature would be a code change.

Limits: a mailbox already loaded on the worker is dropped at its next reconciler turn (within about 30 minutes), not at once;
held tasks run late, not lost, when access comes back. Migration number `000401` follows upstream's sequence; if upstream later adds its
own `000401`, renumber ours (the embedded-migrations test fails on a collision).

## MCP server and consent branding

Added at the owner's request (2026-12-09), not rewritten: what an MCP client and its person see uses the deployment's brand, and the
approval page can live in the SmartVideo studio. Nothing else about the MCP server or OAuth changes.

| File | Change |
|---|---|
| `internal/api/handler/mcp_brand.go`, `mcp_brand_test.go` | added: `brandMCPText` (the product name in text for people and agents; `X-Warmbly-*` headers, the `warmbly` CLI and every lowercase word stay), `mcpServerIdentity` (serverInfo name and title), `mcpDocumentationURL`, `oauthAuthorizationEndpoint` |
| `internal/api/handler/mcp_server.go` | `initialize` reports the brand as `serverInfo` (name slug and `title`) and brands the instructions; tool descriptions in `tools/list` and `find_tools` are branded |
| `internal/api/handler/oauth.go` | the authorization-server metadata's `authorization_endpoint` and the protected-resource metadata's `resource_documentation` come from the two helpers above |

Settings: the brand is `EMAIL_BRAND_NAME` (unset or `Warmbly` leaves upstream's text exactly as it was). `OAUTH_AUTHORIZE_URL` replaces the
dashboard's `/oauth/authorize` as the authorization endpoint (the Beam pod sets it to the studio's `https://smartvid.app/smartwarmupai/connect`).
`MCP_DOCUMENTATION_URL` replaces upstream's documentation link. Not rebranded: the embedded documentation the `search_docs` tool reads and
tool results (they come from upstream's content and data).
