# Shared Postmill service: architecture and verification record

Approved 2026-12-16: **one** shared Postmill deployment (proposed host `social.smartvid.app`) serving both smartvid.app (`remix-new-editor`) and go.smartvid.app (`OpenHiggsBolt`), pinned to upstream `21505377e1fdb4560b26856d86c9ab19465953c4` (v1.6.0). Identical in both repos.

## What the pinned upstream actually needs (read from source, not assumed)
| Item | Finding |
|---|---|
| Runtime | Node `>=24 <25` (package.json). Single image: nginx :5000 in front of NestJS :3000 and Next 16 :4200 (`docker/entrypoint.sh`); health `/api/health/live`. |
| Database | PostgreSQL, Prisma 6.5, 98 models. Upstream's own migrations applied cleanly to a stock Postgres 16. Vector storage is created by raw SQL, so **pgvector is required** (`postgresql-16-pgvector`). |
| Redis | External `REDIS_URL`; health check reports it. |
| Background jobs | **Inngest v4** (`USE_INNGEST`, event/signing keys, `INNGEST_DEV=1` for dev). **Temporal is not used**: it appears only in comments of the pinned source. |
| Realtime | `socket.io` (backend) and `socket.io-client` (frontend). |
| AI | Mastra, LangChain and CopilotKit; provider keys are per-organization in the app (not env vars). |
| Native deps | `canvas` needs cairo/pango/jpeg/pixman system libraries (from upstream `railway.toml`). |

## Decisions and how each was verified
| Decision | Status | Evidence |
|---|---|---|
| Original app runs | **Verified locally** (not deployed) | Real upstream build (frontend and backend, exit 0); backend `/health/live` and `/health/ready` report database and Redis OK; frontend renders `/auth` with 0 page errors (`evidence/postmill-auth.png`). |
| Single sign-on with existing Clerk apps, no Postmill signup | **Broker built; verified against real Postmill with a simulated host app** | `services/postmill/broker` (zero dependencies, 7 tests pass). Postmill's own generic-OIDC login redirected through the broker and landed in Postmill's first-run setup (`evidence/postmill-sso-loggedin.png`). Postmill stored `providerId = smartvid:user_QA1` and a namespaced email. **Not yet done**: the host-side handoff functions that verify the real Clerk session and entitlement and sign the handoff token. |
| No merging of customers across apps | **Verified in broker tests and the stored row** | `sub` and the synthetic email are namespaced by host app; the same real email in two apps yields two identities. Each host app signs with its own Ed25519 key; one app cannot mint the other's identities. |
| No automatic publishing, no direct social providers | **Verified on the running patched backend** | Carried patch `0001-smartvideo-publish-gate.patch`: social providers register only if named in `SMARTVIDEO_ALLOWED_SOCIAL_PROVIDERS` (empty by default: **0 social providers registered**, 148 others load); Inngest registers 29 functions with `post-publish-*`, `autopost-process` and `missing-post-finder` removed and no switch to re-enable them. The unpatched snapshot has no such switch. The patch applies cleanly to a copy of `vendor/postmill` (`apply-patches.sh`), which itself stays byte-identical to upstream. |
| Inngest stays on | **Verified** | Patched backend runs with `USE_INNGEST=true`, `INNGEST_DEV=1`; introspection shows 29 functions. Hosted vs self-hosted Inngest is **not yet decided** (needs real usage and cost numbers). |
| SSRF guard kept | **Observed** | Upstream refuses non-HTTPS and loopback hostnames for the OIDC calls; the broker must be reached at its public HTTPS hostname in production. Locally it was reached through a self-signed TLS proxy plus `SSRF_ALLOWED_PRIVATE_CIDRS=127.0.0.1/32`, which must not be set in production. |

## Not done yet (nothing here is claimed)
- **Hosting runtime**: Beam, other scale-to-zero options and an always-on fallback are **not evaluated**. WebSocket, streaming, cold-start, graceful-shutdown and idle-cost measurements do not exist. No infrastructure has been created or purchased.
- **Database placement**: whether to use an isolated schema in the existing Supabase Postgres or a separate database is undecided. Prisma's `db push --accept-data-loss` and `migrate` must never run against the shared SmartVideo schema; use a dedicated database or schema and the upstream `migrate-deploy-safe` script.
- **Host-side handoff** in both apps (Clerk verification + entitlement), key generation, the workspace/org permission mapping and session-expiry revalidation (Postmill's own session cookie lasts a year; the bridge needs a re-check).
- **MuAPI provider** for the ProviderKernel (explicit-approval publishing, media generation), the SmartVideo tools for Postmill's agents, the Bulk Create video adapter, the Openverse picker in Postmill's media library, and `social.smartvid.app` routing/branding.
- First-time SSO users are asked for a company name by Postmill; a provisioning step could pre-fill it.
- All the live-account, paid-generation, publishing and cost tests remain gated on explicit approval.

## Compliance notes
- AGPL-3.0: the carried patches are modifications of Postmill and the running service must offer its corresponding source to network users. The broker and the host-app code are separate programs. The owner has confirmed the licence basis; record it in `POSTMILL_REQUIREMENT_INVENTORY.md`.
- `next build` printed a security notice that the pinned Next.js 16.4.2 is affected by a known vulnerability and the build retried fine. The version is pinned by upstream; whether to bump it is an owner decision (it would diverge from the verbatim snapshot).
