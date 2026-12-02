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

Email + password, sign-up, password reset, Google sign-in and the first-run `/setup` page are all switched off in the image (and the build fails if any of that did not apply), so a visitor who reaches the pod directly gets nothing. Details: `apps/agentsdr/host/README.md`.

## 1. Create the Beam secrets
Run these on a machine where you are logged in to Beam (`beam login`). The Beam CLI talks gRPC to `gateway.beam.cloud`, which the Claude Code cloud sandbox cannot reach. Generate the SSO secret once and **keep a copy: the SmartVideo servers need the same value** (step 4).
```bash
beam secret create BETTER_AUTH_SECRET "$(openssl rand -hex 32)"
beam secret create INTEGRATION_CREDENTIALS_KEY "$(openssl rand -hex 32)"
beam secret create UNSUBSCRIBE_SECRET "$(openssl rand -hex 32)"
beam secret create APP_URL "https://agentsdr.smartvid.app"
beam secret create SMARTAGENTSDR_SSO_SECRET "<the value from: openssl rand -hex 32>"
beam secret create SMARTAGENTSDR_OPERATOR_EMAILS "you@yourcompany.com"
beam secret list
```
- `APP_URL`: no trailing slash. Sign-in works only on this exact address.
- `SMARTAGENTSDR_OPERATOR_EMAILS`: comma-separated emails of the people who run this instance. They become owners of the **operator organization**, the only one that can see platform-wide system job logs. Customers are never added to it.
- **Back up `INTEGRATION_CREDENTIALS_KEY`**: it encrypts every customer's saved Gmail / Unipile / enrichment keys; losing it makes them unreadable.
- Only these six are listed in `beam/app.py`, because Beam requires every listed secret to exist. No email provider or Google keys are needed: nothing in the sign-in flow sends email. Optional extras (`RESEND_API_KEY` + `AUTH_EMAIL_FROM`, `CRON_SECRET`) are added by creating the secret, adding its name to `SECRETS`, and redeploying.

## 2. Deploy
```bash
beam deploy apps/agentsdr/beam/app.py:pod
```
Run from the repository root. Exactly one instance (the scheduled jobs run inside the app). `keep_warm_seconds` is 1800: jobs pause while the pod is scaled to zero.

## 3. Point the subdomain at it
Create `agentsdr.smartvid.app` (a CNAME to the pod's URL, or a proxy that forwards to it). It must be a subdomain of `smartvid.app` so the session cookie is first-party inside the frame. The pod only allows framing by `https://smartvid.app`, `https://www.smartvid.app` and `https://go.smartvid.app` (`apps/agentsdr/host/hosts.json`).

## 4. Tell SmartVideo (remix-new-editor) where it is and let it sign tokens
Netlify environment variables, then redeploy:
- `SMARTAGENTSDR_URL=https://agentsdr.smartvid.app` (https origin of the pod; `VITE_AGENTSDR_URL` is used if this is not set).
- `SMARTAGENTSDR_SSO_SECRET=<the same value as the Beam secret>` (at least 32 characters; server-only, never `VITE_`-prefixed).

Without them the page says "SmartAgentSDR is not set up yet" and nothing else breaks.

## 5. Sell it
In the Clerk dashboard create a Billing **feature** with the key `smartagentsdr` and add it to the plan (or a standalone plan) you sell. Customers who have it, and accounts with `legacy_access`, can open SmartAgentSDR; everyone else sees "SmartAgentSDR is not in your plan".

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
On every start the pod runs `db:setup --if-empty` (creates the schema in an empty database) and then `beam/post-setup.sql` (idempotent fixes for upstream's lagging schema snapshot, and the operator organization). A nightly `pg_dump` goes to `/data/backups` on the durable disk (newest 7 kept). Restore: `gunzip -c /data/backups/<file>.sql.gz | psql "$DATABASE_URL"`.

## Status
The Beam image and entrypoint (`Dockerfile.beam`, `beam/entrypoint.sh`) have **not been built or run as an image**: the sandbox they were written in has no Docker daemon. The entrypoint's boot sequence (first-time `initdb`, database creation, backups, clean stop) was run against a real PostgreSQL 16 on a fresh disk, and the build context is just `apps/agentsdr`. The application itself was built in production mode and tested locally against an empty database: every credential path is refused, and the only way in is a valid, single-use token from the SmartVideo frame. Expect to debug the first Beam build (it also needs the SheetJS CDN reachable).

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
