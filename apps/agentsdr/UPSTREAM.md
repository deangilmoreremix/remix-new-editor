# Vendored: AgentSDR (https://github.com/Kandid-ai/AgentSDR)

MIT-licensed upstream code (see `LICENSE`) from commit `968a4c4c19ebef9350fb2a830f3a3a8c9f4c88bc` (`main`), copied **unmodified**
except for what is listed below. Upstream's `.git` and `.github` are not included (this project uses Netlify only, no GitHub Actions).

AgentSDR is a self-hosted AI sales development platform (lead database, enrichment tables, email / LinkedIn / WhatsApp outreach, AI CRM).
It is a full Next.js 16 + PostgreSQL + Bun server with in-process background jobs and root-relative URLs, so it runs on **its own origin**
(e.g. `agentsdr.smartvid.app`) and SmartVideo frames it (`src/components/AgentSDRPage.js`, route `#/agentsdr`). It is not part of the
root install or build. See `docs/AGENTSDR_DEPLOYMENT.md`.

## Host layer (new files, not upstream)
| File | Purpose |
|---|---|
| `Dockerfile.beam`, `beam/entrypoint.sh`, `beam/app.py` | One container: PostgreSQL 16 on a Beam durable disk + the Next.js standalone server, with a nightly `pg_dump` to `/data/backups` (newest 7). **Not tested as an image** (no Docker daemon in the build sandbox). |
| `beam/post-setup.sql` | Idempotent fixes run on every start after `db:setup --if-empty`. Upstream's `db/schema.sql` snapshot lags its code at `968a4c4`: it lacks `outreach_emails.attempts` (upstream's `scripts/add-outreach-email-attempts.ts`). Measured by comparing every Drizzle table and column to a fresh `db:setup` database: 1 missing column, 0 missing tables. Indexes, constraints and functions were not compared. |
| `UPSTREAM.md` | This file |

## `[host patch]` edits to upstream files
None. (The schema lag is handled by `beam/post-setup.sql`, not by editing `db/schema.sql`.)

## Not shipped
`extensions/whatsapp-recorder` (Chrome extension) and `services/call-worker` are vendored but not built or deployed here.
