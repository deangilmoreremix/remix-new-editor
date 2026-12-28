# Source comparison: vendored Postmill vs SmartVideo (what is the same, what is not)

> Written 2026-12-16 from the working trees. `remix-new-editor` HEAD `2fa5d8d8513e942d1ce16b63e30b8a0d06e1c0ab` (base `develop`), `OpenHiggsBolt` HEAD `b73133338bcc996636db47b12de9f19f0b207fae` (base `main`); later commits supersede these SHAs, use `git log`. Pinned upstream: `postmill-ai/postmill-app` `21505377e1fdb4560b26856d86c9ab19465953c4` (v1.6.0). This file is identical in both repositories; host-specific facts are in clearly labelled rows or sections. Statuses follow the ladder in `scripts/postmill-tracker-verify.mjs`; where nothing was run, the document says so.

| Aspect | Upstream Postmill (read from `vendor/postmill`) | SmartVideo today |
|---|---|---|
| Runtime | Node >=24 <25; NestJS backend :3000, Next 16 frontend :4200, nginx :5000 in one image | remix: Vite SPA + Netlify functions; OHB: Next 15 + React 19 + Netlify functions. Neither can host Postmill's processes |
| Database | PostgreSQL via Prisma 6.5, 98 models, pgvector required | Supabase Postgres 17 (`VideoRemix Product`), many existing schemas; `postmill` schema **planned, not created** |
| Jobs | Inngest v4 only (Temporal appears only in comments of the pinned source) | none for Postmill; Netlify functions/background functions for existing features |
| Auth | own users/orgs, generic OIDC provider available | Clerk; handoff function + broker bridge them |
| Output formats | static designs (PNG) from Bulk Create; server-side video rendering in `docker/Containerfile.render` | personalized MP4 rendered **in the browser** (`@remotion/web-renderer`, `webExport.ts`), one render at a time |
| Publishing | many direct social providers + autopost workflows | MuAPI publishing only (`socialPublishing.js` / OHB `publishOrchestrator.ts`); direct providers are blocked by the carried patch |
| AI providers | per-organization keys configured in app | MuAPI key per signed-in user |
| Media library stock | Postmill stock providers | Pexels, Pixabay and now Openverse proxies |
| License | AGPL-3.0 | proprietary application; AGPL obligations for the running Postmill service are discussed in `DEPLOYMENT_CONFIGURATION.md` |

## Differences found while reading, relevant to the port
- Upstream Bulk Create produces **images**; video output is new work (`BULK_CREATE_SOURCE_PORT.md`, `BULK_VIDEO_FACTORY.md`).
- Upstream session cookie lifetime is long (recorded in the architecture record as one year); the SmartVideo bridge needs its own re-validation step that is **not built**.
- The two host repos differ in stack (remix Vite, OHB Next 15); the same adapter source is therefore duplicated under different paths (see `CROSS_REPOSITORY_PARITY.md`).

No code-level diff tool was run between upstream and SmartVideo code, because no upstream module has been ported into host code yet: the comparison above is of architecture and behaviour.
