# Vendored: AgentSDR (https://github.com/Kandid-ai/AgentSDR), shown as SmartAgentSDR

MIT-licensed upstream code (see `LICENSE`) from commit `0eb81a2` (`main`, 2026-12-17; first vendored at `968a4c4`), copied **unmodified**
except for what is listed below. Upstream's `.git` and `.github` are not included (this project uses Netlify only, no GitHub Actions).

AgentSDR is a self-hosted AI sales development platform (lead database, enrichment tables, email / LinkedIn / WhatsApp outreach, AI CRM).
It is a full Next.js 16 + PostgreSQL + Bun server with in-process background jobs and root-relative URLs, so it runs on **its own origin**
(e.g. `agentsdr.smartvid.app`) and SmartVideo frames it (`src/components/AgentSDRPage.js`, route `#/agentsdr`). It is not part of the
root install or build. See `docs/AGENTSDR_DEPLOYMENT.md`.

## Host layer (new files, not upstream)
| File | Purpose |
|---|---|
| `Dockerfile.beam`, `beam/entrypoint.sh`, `beam/app.py` | One container: PostgreSQL 16 on a Beam durable disk + the Next.js standalone server, with a `pg_dump` to `/data/backups` at start and every 2 hours while awake (newest 36). **Deployed and verified on Beam 2026-12-02** (it builds and runs). |
| `host/` (`apply.mjs`, `overlay/`, `hosts.json`, `README.md`, `ssoToken.test.ts`, `apply.test.ts`) | **Single sign-on through SmartVideo (Clerk), no login page.** Runs at Docker build time on the build copy only (`bun host/apply.mjs --apply`, then `--check`): disables email + password, password reset and email verification, Google sign-in and first-run `/setup`, adds `/api/auth/sso/exchange`, replaces the credential pages with a notice, restricts framing to the SmartVideo origins. Anchored patches to `src/lib/auth/server.ts`, `src/lib/auth/setup.ts`, `next.config.ts`; the build fails if one does not match. See `host/README.md`. |
| `brand/` (`rebrand.mjs`, `brand.json`, `README.md`) | Shows the app as **SmartAgentSDR**. Runs at Docker build time on the build copy only (`bun brand/rebrand.mjs --apply`, then `--check`), renaming user-visible text in an allowlist of files (titles, sidebar and logo, auth emails, Settings copy). The files in this repository stay exactly as upstream wrote them. External identifiers (OpenRouter `X-Title`, `X-AgentSDR-Send-Id`, MCP server identity, webhook and agent names in other products) and credit to upstream keep the name AgentSDR. |
| `beam/post-setup.sql` | Idempotent fixes run on every start after `db:setup --if-empty`. Upstream's `db/schema.sql` snapshot lags its code at `968a4c4`: it lacks `outreach_emails.attempts` (upstream's `scripts/add-outreach-email-attempts.ts`). Measured by comparing every Drizzle table and column to a fresh `db:setup` database: 1 missing column, 0 missing tables. Indexes, constraints and functions were not compared. |
| `Dockerfile.call-worker` | OPTIONAL call worker (upstream's `services/call-worker/Dockerfile` plus one step that patches the extension for this address). **Not built** (no Docker daemon). |
| `proxy/` | A tiny Netlify site that serves agentsdr.smartvid.app and forwards to the Beam pod (a plain CNAME to Beam fails TLS). See `proxy/README.md`. |
| `beam/migrations.txt` | Upstream's migrations since `968a4c4`. The image bundles them and `beam/entrypoint.sh` runs each once, after a `pg_dump`. Upstream's `apply-*` scripts (one organization's own templates) are not run. |
| `host/apply.mjs` patches marked "upstream bugs found in review" | Google Calendar connect from inside a frame; send checks before the meeting is booked; calendar sync retries a failed event; former members are not synced; re-accepted meetings reopen; failed Fathom recordings and interrupted notes are retried; a Fathom-made meeting can be moved or unlinked, and an unlink sticks. Drop each when upstream fixes it. |
| `host/overlay/src/components/help/` | Tooltips on menu items, buttons, tabs, filters and fields (`host/tipText.test.ts` fails when an upgrade adds a menu page without one). A new button or field upstream only gets a tip once its label is added to `tipText.ts`. |
| `host/overlay/src/components/help/featureTips.ts` | What each feature is, how to use it and what it needs: on its menu entry and the "?" button. |
| `UPSTREAM.md` | This file |

## `[host patch]` edits to upstream files
None. (The schema lag is handled by `beam/post-setup.sql`, not by editing `db/schema.sql`.)

## Restored upstream file
`src/app/crm/pipeline/page.tsx` (the Funnel page, `/crm/pipeline`) is upstream's page, restored. The repository's root `.gitignore` rule `pipeline/`
(meant for video-pipeline output) had excluded the folder from the first import, so the sidebar's Funnel link returned a 404. The page is the
same three lines as `src/app/crm/actions/page.tsx`: `CrmLayout` around `CrmPipelineClient`. The root `.gitignore` now has
`!apps/agentsdr/src/app/crm/pipeline/`. A test (`src/test/agentsdr-funnel-page.test.js`) fails if the page goes missing or is ignored again.

## Not shipped
`extensions/whatsapp-recorder` (Chrome extension) and `services/call-worker` are vendored but not built or deployed here.

## Upgrading
1. Apply `git diff <old> <new>` of upstream to this folder, then compare every upstream file (the root `.gitignore` can swallow new ones).
2. Add new `scripts/add-*.ts` and `create-*.ts` to `beam/migrations.txt`, and test them against a database made from the old `db/schema.sql`.
3. `bun test host/`, apply `host/` and `brand/` to a copy and build it. Update `apps/smartagentsdr-help/help.json`.
