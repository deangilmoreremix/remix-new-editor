# SmartAgentSDR deployment

SmartAgentSDR is the product name; the vendored upstream project is called AgentSDR. It (`apps/agentsdr`, vendored from Kandid-ai/AgentSDR, MIT) is a Next.js + PostgreSQL server with in-process background jobs. It does **not** run on Netlify and cannot be served under a path of this site (it uses root-relative URLs), so it runs on its own origin and SmartVideo frames it.

```
smartvid.app  --iframe-->  https://agentsdr.smartvid.app  -->  Beam pod (PostgreSQL 16 + Next.js, data on a durable disk)
```

## 1. Create the Beam secrets
Run these on a machine where you are logged in to Beam (`beam login`). The Beam CLI talks gRPC to `gateway.beam.cloud`, which the Claude Code cloud sandbox cannot reach.
```bash
beam secret create BETTER_AUTH_SECRET "$(openssl rand -hex 32)"
beam secret create INTEGRATION_CREDENTIALS_KEY "$(openssl rand -hex 32)"
beam secret create UNSUBSCRIBE_SECRET "$(openssl rand -hex 32)"
beam secret create APP_URL "https://agentsdr.smartvid.app"
beam secret list
```
`BETTER_AUTH_SECRET`, `INTEGRATION_CREDENTIALS_KEY`, `UNSUBSCRIBE_SECRET`: each a random value (`openssl rand -hex 32`). **Back up `INTEGRATION_CREDENTIALS_KEY`**: it encrypts every user's saved Gmail / Unipile / enrichment keys, and losing it makes them unreadable.
`APP_URL`: `https://agentsdr.smartvid.app` (no trailing slash).
Only these four are listed in `beam/app.py`, because Beam requires every listed secret to exist. **Email is required for a real team deployment, even though it is not in the four.** The first admin (created on the setup page) is verified automatically and can sign in without email, but every invited user must verify their email and password reset sends email, so set up Resend before inviting anyone: `RESEND_API_KEY` + `AUTH_EMAIL_FROM`. Other optional extras: `CRON_SECRET`, `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET`. Create each with `beam secret create`, add its name to `SECRETS` in `beam/app.py`, and redeploy.
Sign-up is `invite-only` (`AUTH_SIGNUP` in `beam/app.py`): the first-run page creates the admin, who invites everyone else.

## 2. Deploy
```bash
beam deploy apps/agentsdr/beam/app.py:pod
```
Run from the repository root. Exactly one instance (the scheduled jobs run inside the app). `keep_warm_seconds` is 1800: jobs pause while the pod is scaled to zero.

## 3. Point the subdomain at it
Create `agentsdr.smartvid.app` (a CNAME to the pod's URL, or a proxy that forwards to it). It must be a subdomain of `smartvid.app` so the login cookie is first-party inside the frame.

## 4. Tell SmartVideo where it is
Netlify env var `VITE_AGENTSDR_URL=https://agentsdr.smartvid.app`. Without it the SmartAgentSDR page shows "not set up yet" and nothing breaks.

## Status
The Beam image and entrypoint (`Dockerfile.beam`, `beam/entrypoint.sh`) have **not been run**: the sandbox they were written in has no Docker. Expect to debug the first build. AgentSDR's own Docker image (`apps/agentsdr/Dockerfile`, `docker-compose.yml`) is upstream's tested path if you would rather host it elsewhere.

## Local
```bash
npm run agentsdr:install
npm run agentsdr:typecheck
npm run agentsdr:build
```
Running it needs Bun 1.2+ and PostgreSQL 16+ (see `apps/agentsdr/README.md`).

## Database
On every start the pod runs `db:setup --if-empty` (creates the schema in an empty database) and then `beam/post-setup.sql` (idempotent fixes for upstream's lagging schema snapshot). A nightly `pg_dump` goes to `/data/backups` on the durable disk (newest 7 kept). Restore: `gunzip -c /data/backups/<file>.sql.gz | psql "$DATABASE_URL"`.
