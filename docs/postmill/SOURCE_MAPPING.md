# Source mapping: upstream Postmill -> SmartVideo locations

> Written 2026-12-16 from the working trees. `remix-new-editor` HEAD `2fa5d8d8513e942d1ce16b63e30b8a0d06e1c0ab` (base `develop`), `OpenHiggsBolt` HEAD `b73133338bcc996636db47b12de9f19f0b207fae` (base `main`); later commits supersede these SHAs, use `git log`. Pinned upstream: `postmill-ai/postmill-app` `21505377e1fdb4560b26856d86c9ab19465953c4` (v1.6.0). This file is identical in both repositories; host-specific facts are in clearly labelled rows or sections. Statuses follow the ladder in `scripts/postmill-tracker-verify.mjs`; where nothing was run, the document says so.

Rule: `vendor/postmill/**` is never edited. SmartVideo code lives outside it. Rows say whether the mapped code exists today.

| Upstream area (in `vendor/postmill`) | SmartVideo counterpart | State |
|---|---|---|
| `docker/`, `Dockerfile`, `docker-compose.yaml`, `docker/entrypoint.sh` | `services/postmill/bin/start.sh` (starts backend and frontend without upstream's auto-migrating entrypoints) | start script exists; **no container image built, nothing deployed** |
| Prisma schema + migrations (`libraries/nestjs-libraries/src/database/prisma`) | `services/postmill/db/migrations/0001_postmill_baseline.sql`, `db/guard.mjs`, `db/cli.mjs`, `db/admin/00_prepare_postmill.sql` | rehearsed against a throwaway local Postgres only; **not applied to Supabase** (see `DATABASE_MIGRATIONS.md`) |
| Login via generic OIDC (`PROV-AUTH`, `docs/operations-guide/oauth-sso.md`) | `services/postmill/broker/` (identity broker) + `netlify/functions/postmill-session.js` (host handoff) | both exist with unit tests; end-to-end only against a simulated host (see `AUTHENTICATION_AND_SSO.md`) |
| Publishing: Inngest `post-publish-*`, `autopost-process`, `missing-post-finder`; social providers registry (`apps/backend/src/providers.bootstrap.ts`) | `services/postmill/patches/0001-smartvideo-publish-gate.patch` | patch exists and was run against a patched backend locally; **MuAPI publish provider not built** |
| Bulk Create (`apps/frontend/src/components/media-tools/designer/bulk-create-dialog.tsx`, `libraries/nestjs-libraries/src/media/designer-doc/bulk-variables.ts`, `design-render/design-bulk-create.service.ts`) | remix: `src/features/personalization/shared/personalization/bulkVideoFactory.ts`; OHB: `src/shared/personalization/bulkVideoFactory.ts` | adapter module + unit tests only; **not wired to any UI, original dialog not running inside SmartVideo** |
| (none upstream: sequential video rendering) | `bulkRenderQueue.ts` beside it, over `webExport.ts` (`exportPersonalizedVideo`) | module + 7 unit tests; not wired to UI |
| Stock/media providers (`PROV-MEDIA`, `libraries/nestjs-libraries/src/media/stock`) | `netlify/functions/openverse.js`, `_shared/stockProxy.js`, `openverseMedia.ts` | Openverse added to SmartVideo's own pickers; **not added to Postmill's media library** (see `OPENVERSE_INTEGRATION.md`) |
| Designer / AI Designer (`apps/frontend/src/components/media-tools/designer`, `media-tools/ai-designer`; `libraries/nestjs-libraries/src/ai-designer`, `media/designer-doc`, `media/design-render`) | none | source imported only |
| Calendar (`apps/frontend/src/components/launches/calendar*`) | none | source imported only |
| Agents (`libraries/nestjs-libraries/src/chat`, `src/agent`, `agents/`) | none; SmartVideo tools for them not written | source imported only |
| Video editor / creative suite (media providers, `media/studio`, `media/design-export`, `media/replicate-studio`) | none | source imported only |
| MuAPI | existing SmartVideo clients (`src/lib/muapi.js`, `src/lib/socialPublishing.js`; OHB `src/lib/muapi.js`, `packages/studio/src/muapi.js`) | exist independently of Postmill; **no Postmill provider adapter** |
| Notifications | existing SmartVideo notification system | not connected |
| `social.smartvid.app` routing, branding | none | not created |

## Verifying a mapping
The tracker (`docs/postmill/tracker.overrides.json`) holds `targets` (file + symbol) for every status at `integrated` or above, and `scripts/postmill-tracker-verify.mjs` fails if a target file or symbol is missing.
