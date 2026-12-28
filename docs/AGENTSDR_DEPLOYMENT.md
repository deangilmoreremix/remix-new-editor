# SmartAgentSDR deployment

SmartAgentSDR is the product name; the vendored upstream project is called AgentSDR (`apps/agentsdr`, Kandid-ai/AgentSDR, MIT). It is a Next.js + PostgreSQL server with in-process background jobs, so it does **not** run on Netlify and cannot be served under a path of this site (it uses root-relative URLs). It runs on its own origin and SmartVideo frames it.

```
SmartVideo (Clerk)  --iframe-->  https://agentsdr.smartvid.app  -->  Beam pod (PostgreSQL 16 + Next.js, data on a durable disk)
```

## There is no login page
Customers never sign in to SmartAgentSDR. They open it from inside SmartVideo, and **access follows what they bought**:

1. The Netlify function `smartagentsdr-session` checks the Clerk session, that the customer **bought SmartAgentSDR** (the Clerk Billing feature `smartagentsdr`, or `legacy_access`, which the QA test accounts have), and that Clerk has verified their email.
2. It returns a URL on the pod carrying a token signed for **60 seconds** with a secret only the SmartVideo servers and the pod share.
3. The page loads it in its iframe. The pod verifies the signature, expiry and that the token was not used before, checks the browser is loading it as an iframe from the same site, then finds or creates the customer's **own private workspace** and starts a session.
4. When the session ends, the frame asks SmartVideo for a new one.

Everyone can look at it. Visitors and signed-in customers who have not bought it see a **locked preview** of the app (`src/components/AgentSDRPage.js`: the real side menu with sample rows, and a small "Preview — unlock SmartAgentSDR to use it" line). Any click in it opens the shared `UpgradePrompt`, which signs them in with their SmartVideo account and shows the plans. Buyers see the same preview for the few seconds it takes to fetch their sign-in and wake the pod, then their workspace replaces it; signing in or buying later moves them in without a reload.

Email + password, sign-up, password reset, Google sign-in and the first-run `/setup` page are all switched off in the image (and the build fails if any of that did not apply), so a visitor who reaches the pod directly gets nothing. Details: `apps/agentsdr/host/README.md`.

## 1. Create the Beam secrets
Run these on a machine where you are logged in to Beam (`beam login`). The Beam CLI talks gRPC to `gateway.beam.cloud`, which the Claude Code cloud sandbox cannot reach. Generate the SSO secret once and **keep a copy: the SmartVideo servers need the same value** (step 4).
```bash
beam secret create BETTER_AUTH_SECRET "$(openssl rand -hex 32)"
beam secret create INTEGRATION_CREDENTIALS_KEY "$(openssl rand -hex 32)"
beam secret create UNSUBSCRIBE_SECRET "$(openssl rand -hex 32)"
beam secret create SMARTAGENTSDR_SSO_SECRET "<the value from: openssl rand -hex 32>"
beam secret create SMARTAGENTSDR_OPERATOR_EMAILS "you@yourcompany.com"
beam secret list
```
- **Five secrets**, all listed in `beam/app.py` (Beam requires every listed secret to exist). `APP_URL` is **not** a secret: Beam secrets are shared by the whole workspace and a generic `APP_URL` there can belong to another app, so `app.py` sets `APP_URL=https://agentsdr.smartvid.app` as an environment variable of this pod (no trailing slash; sign-in works only on this exact address).
- `SMARTAGENTSDR_OPERATOR_EMAILS`: comma-separated emails of the people who run this instance, matching the email they use in SmartVideo. They become owners of the **operator organization**, the only one that can see platform-wide system job logs. Customers are never added to it. **Do not leave a placeholder here.**
- **Back up `INTEGRATION_CREDENTIALS_KEY`** (`beam secret show INTEGRATION_CREDENTIALS_KEY`, in a terminal, into a password manager): it encrypts every customer's saved Gmail / Unipile / enrichment keys; losing it makes them unreadable.
- No email provider or Google keys are needed: nothing in the sign-in flow sends email. Optional extras (`RESEND_API_KEY` + `AUTH_EMAIL_FROM`, `CRON_SECRET`) are added by creating the secret, adding its name to `SECRETS`, and redeploying.

## 2. Deploy
```bash
beam deploy apps/agentsdr/beam/app.py:pod
```
Run from the repository root (the build context is just `apps/agentsdr`). The pod is 2 CPU on the **shared** CPU tier, 4 GiB, a 20 GiB durable disk at `/data`, port 3000, public, and **always on** (`keep_warm_seconds=-1`, owner decision of 2026-12-04) so scheduled sends, follow-ups and Gmail watch renewals keep running with no tab open. **Exactly one instance** (the scheduled jobs run inside the app): **to change anything, stop the old version before deploying the new one** (`beam deployment list`, then `beam deployment stop <id>`), so two never run at once. The public address `https://agentsdr-21fd813-latest-3000.app.beam.cloud` stays the same across redeploys.

## 3. Point agentsdr.smartvid.app at it
A plain CNAME to Beam **does not work** (Beam's TLS certificate only covers its own names). Use the Netlify proxy in `apps/agentsdr/proxy/` (README there: no new account, one deploy and one DNS record), or ask Beam for a custom domain. The address must be a subdomain of `smartvid.app` so the session cookie is first-party inside the frame. The pod only allows framing by `https://smartvid.app`, `https://www.smartvid.app` and `https://go.smartvid.app` (`apps/agentsdr/host/hosts.json`).

## Cost and sleeping
Beam bills compute only while the pod runs. As read from Beam's pricing page when this was deployed (check it, prices change): this pod on the shared CPU tier is about $0.044 for each hour it runs, roughly $32 a month if it never slept (the performance tier is about $0.14 an hour, about $102 a month), a sleeping pod costs nothing for compute, and each wake-up bills at least the 30-minute warm window. Storage was not billed yet. **Scheduled sends and follow-ups do not run while the pod sleeps**: a wake-up takes about 8 seconds, but nothing wakes it by itself. That is why the pod is now always on: budget for the always-on figure (about $32 a month on the shared tier) from the day it is deployed, whatever the customer count. SmartAgentSDR is sold on its own (Clerk feature `smartagentsdr`), and each customer connects their own Unipile, Google Workspace, Cal.com and enrichment accounts in Settings; the deployment holds no provider keys of its own.

## 4. Tell SmartVideo (remix-new-editor) where it is and let it sign tokens
Netlify environment variables, then redeploy:
- `SMARTAGENTSDR_URL=https://agentsdr.smartvid.app` (https origin of the pod; `VITE_AGENTSDR_URL` is used if this is not set).
- `SMARTAGENTSDR_SSO_SECRET=<the same value as the Beam secret>` (at least 32 characters; server-only, never `VITE_`-prefixed).

If the SmartAgentSDR page says it "is not set up on this site yet" (the session function answers `503 not_configured`), one of these is missing or too short. Netlify applies variable changes only from the next deploy. The secret must match the one the go.smartvid.app Netlify site uses.

Without them the page says "SmartAgentSDR is not set up yet" and nothing else breaks.

## 5. Sell it
In the Clerk dashboard create a Billing **feature** with the key `smartagentsdr` and add it to the plan (or a standalone plan) you sell. Customers who have it, and accounts with `legacy_access`, can open SmartAgentSDR; everyone else gets the locked preview.

## Optional: customers' Chrome call recorder (WhatsApp calling)
WhatsApp calls are dialed from the app and recorded by the **Call Recorder** Chrome extension. The image builds it, patched for this app's address and for running inside the SmartVideo frame (`host/README.md`), and the app serves it at `/downloads/call-recorder`. Each customer installs it once (Chrome, "Load unpacked" from the unzipped download) and needs a Cloudflare R2 bucket for recordings. If the address of the pod ever changes, edit `apps/agentsdr/host/hosts.json` and rebuild, so the extension is rebuilt with it.

## Optional: the WhatsApp calling worker
AI voice-agent calls, AgentSDR's own WhatsApp messaging (without Unipile), answering incoming calls and linking numbers run in a **separate service**, the call worker (upstream's `services/call-worker`). It is not deployed by default and is heavy: one real browser per WhatsApp number (about 1 GB of memory each), PulseAudio and a virtual screen, and a browser-profile provider (GoLogin, configured per organization, or the local launchers). Add it only if customers need those features.

```bash
docker build -f apps/agentsdr/Dockerfile.call-worker -t smartagentsdr-call-worker apps/agentsdr
docker run -d --restart unless-stopped --shm-size=1g \
  -e AGENTSDR_URL=https://agentsdr.smartvid.app -e CALL_WORKER_SECRET=<same value as the pod's> \
  -e WORKER_ID=worker-1 -e KEEP_OPEN=3 \
  -v agentsdr-profiles:/data -v agentsdr-gologin:/root/.gologin smartagentsdr-call-worker
```
Then create the Beam secrets `CALL_WORKER_SECRET` (and `GEMINI_API_KEY` for the AI voice agent), add their names to `SECRETS` in `beam/app.py`, and redeploy the pod. Run exactly one worker per WhatsApp number. The image has **not been built or run** (no Docker daemon in the sandbox), and the worker opens no port, so on Beam it would need a port or a different runner; any Docker host works. Redeploying the worker hangs up calls in progress.

Feature-by-feature status: `docs/SMARTAGENTSDR_FEATURES.md`.

## Database
On every start the pod runs `db:setup --if-empty` (creates the schema in an empty database) and then any migration in `beam/migrations.txt` this database has not had (a `pg_dump` is written to `/data/backups/pre-migrate-*.sql.gz` first; a failure stops the pod), then `beam/post-setup.sql` (idempotent fixes for upstream's lagging schema snapshot, and the operator organization). A `pg_dump` goes to `/data/backups` on the durable disk at start and every 2 hours while awake (newest 36 kept; the durable disk is Beam's only copy, so copy them off it if the data matters). Restore: `gunzip -c /data/backups/<file>.sql.gz | psql "$DATABASE_URL"`.

## Status
**Deployed and verified on Beam** (2026-12-02, by running the deployment): the build succeeded on the first attempt; `/sign-in` shows the SmartVideo notice and has no password field; `POST /api/setup` is `409`; email sign-in and sign-up are refused (`EMAIL_PASSWORD_DISABLED`, `EMAIL_PASSWORD_SIGN_UP_DISABLED`); Google is `404`; a bad sign-in token redirects to `/sign-in?sso=denied`; the CSP names only the SmartVideo origins; the database has 107 tables, the seeded operator organization and 0 users; the first backup was written; and the pod scaled to zero and woke in about 8 seconds with its data intact (Postgres reports an unclean shutdown on each sleep and recovers in under a second, so backups are taken while awake). Password reset and email verification are switched off in the image from this version on (they answered `200` before).

**Not yet tested:** a real sign-in from SmartVideo (it would create a user in the live database), the proxy in front of the pod, sending real email, LinkedIn through Unipile, and the call worker.

## Known limits
- Each customer has one private workspace; team invitations are not offered.
- AI assistants connecting over MCP need a SmartVideo session in the browser first.
- The pod is a single instance; its single-use token list is kept in memory.

## Local
```bash
npm run agentsdr:install
npm run agentsdr:typecheck
npm run agentsdr:build
bun test apps/agentsdr/host/ssoToken.test.ts
```
Running it needs Bun 1.2+ and PostgreSQL 16+ (see `apps/agentsdr/README.md`). Note: the host layer (`host/`) is applied by the Docker build, so a plain local `bun run build` of `apps/agentsdr` is upstream's app with its own login.
