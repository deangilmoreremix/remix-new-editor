# Running the SmartWarmupAI backend on Beam

Status: **the image has not been built or deployed from this change.** The boot scripts were checked locally against a throwaway Postgres 16 cluster: an old-style data directory converts in place with no data lost, a fresh one migrates as the non-superuser role, and the backend, started with exactly this `env.sh`, reaches `/health` and refuses password sign-in and sign-up. Beam itself was not contacted. Treat the first deploy as a trial and take a backup first (below).

## What it is
One Beam Pod (`app.py`) runs Postgres 16, Redis, NATS JetStream, `migrate`, the API (`backend`), the `consumer` (processes mailbox and job events) and the `worker` (connects to mailboxes and sends). Postgres, Redis, NATS streams and uploaded files live on a Beam `DurableDisk` at `/data`. Only port 8080 (the API) is exposed; the SmartVideo site forwards `https://smartvid.app/smartwarmupai-api/*` to it (`public/_redirects`), so the browser only ever talks to smartvid.app.

The pod is always on (`keep_warm_seconds=-1`, owner decision of 2026-12-04), because scheduled sends, warmup and mailbox sync run inside it and stop whenever it sleeps. It bills around the clock from the day it is deployed, about $102 a month on the performance tier whatever the customer count, and that cost is priced into what buyers pay. Workspaces without SmartVideo access stay held: the backend runs no sends, sync or warmup for them.

## Who can use it
There are no separate accounts. Everyone arrives through their SmartVideo (Clerk) login, and the backend itself checks SmartVideo full access, the same rule as the rest of SmartVideo: the Clerk feature `smartvideo_full_access` on the session, or `public_metadata.legacy_access = true` on the Clerk user.

- Every Clerk exchange (`POST /v1/auth/clerk`) looks the user up in Clerk and records the answer in `smartvideo_access`. Someone without access gets `403 not_entitled`, no account and no session; the studio then shows the demo with **Unlock**.
- Every authenticated request (dashboard session, API key, OAuth token, agency key) needs an entitled answer for the calling person that is at most 24 hours old (`SMARTVIDEO_ACCESS_MAX_AGE`). The dashboard re-exchanges on every load, so an active buyer never notices. API keys stop with their creator's access.
- Background work (sends, mailbox loading, warmup engagement) needs one at most 7 days old (`SMARTVIDEO_BACKGROUND_MAX_AGE`) for the owner of the mailbox's workspace, so warmup keeps running while nobody has the app open. Held tasks are retried every 5 minutes, not dropped.
- Each team member must pass the rule themselves to use the dashboard.
- Registration and password sign-in are off (`DISABLE_REGISTRATION`, `DISABLE_PASSWORD_LOGIN`).

## Secrets
Create these once with `beam secret create NAME "value"`. `entrypoint.sh` refuses to start when a required one is missing, malformed, or equal to a published development value; it names the secret, never its value.

| Secret | Required | Value | Notes |
|---|---|---|---|
| `KMS_LOCAL_MASTER_KEY` | yes | `openssl rand -base64 32` | Wraps every workspace's data key. **Losing or changing it makes all stored data keys unreadable.** |
| `CREDENTIALS_ENCRYPTION_KEY` | yes | `openssl rand -hex 32` (64 hex characters) | Seals mailbox passwords and OAuth tokens. **Losing or changing it disconnects every mailbox users added.** |
| `AUTH_SECRET` | yes | `openssl rand -hex 32` | Signs sessions; also the fallback for the 2FA, unsubscribe and domain-proof secrets. Changing it signs everyone out and breaks stored 2FA and old unsubscribe links. |
| `INTERNAL_API_TOKEN` | yes | `openssl rand -hex 32` | Worker to API; at least 32 characters. |
| `PORTAL_EDGE_TOKEN` | yes | `openssl rand -hex 32` | At least 32 characters. |
| `POSTGRES_APP_PASSWORD` | yes | `openssl rand -hex 24` | Password of the database role `warmbly` (letters and digits, at least 24). Can be changed: it is applied at every boot. |
| `CLERK_ISSUER` | yes | your Clerk Frontend API URL | Clerk dashboard > API keys. Must be `https://clerk.<domain>` or `https://<name>.clerk.accounts.dev`, with no path. |
| `CLERK_SECRET_KEY` | yes | `sk_live_...` | Reads each user's `public_metadata` (legacy access). If Clerk cannot be reached, sign-in fails closed. Must start `sk_live_` or `sk_test_`. |
| `CLERK_AUTHORIZED_PARTIES` | yes | `https://smartvid.app` | Origins allowed to present Clerk tokens: comma-separated `https://` origins, no path. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURITY`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `EMAIL_ADDRESS` | with `SWAI_SMTP=1` | your mail provider's | Platform mail (notices, alerts). Without them mail is written to the log only. |
| `BOX_GOOGLE_CLIENT_ID`, `BOX_GOOGLE_CLIENT_SECRET` | with `SWAI_GOOGLE=1` | Google Cloud OAuth client | Connecting Gmail mailboxes. Redirect URI: `https://smartvid.app/smartwarmupai-api/addresses/google/callback`. |
| `BOX_OUTLOOK_CLIENT_ID`, `BOX_OUTLOOK_CLIENT_SECRET` | with `SWAI_OUTLOOK=1` | Microsoft Entra app | Connecting Outlook mailboxes. Redirect URI: `https://smartvid.app/smartwarmupai-api/addresses/outlook/callback`. |
| `APP_URL`, `STUDIO_ORIGINS` | with `SWAI_ORIGINS=1` | | Only to override the smartvid.app defaults in `env.sh`. |
| `SMARTVIDEO_ACCESS_MAX_AGE`, `SMARTVIDEO_BACKGROUND_MAX_AGE` | with `SWAI_ACCESS=1` | Go durations, e.g. `12h` | Can only shorten the 24 hour / 7 day windows (minimum 1 minute); a longer value is ignored. |

Optional groups are only passed to the pod when their switch is set in the shell that runs `beam deploy` (Beam refuses a deploy that names a secret that does not exist), for example `SWAI_SMTP=1 SWAI_GOOGLE=1 beam deploy ...`.

The key rules:
- **Set `KMS_LOCAL_MASTER_KEY` and `CREDENTIALS_ENCRYPTION_KEY` once and never rotate them** unless someone first writes and tests a re-encryption plan. Users add their own mailboxes; a changed key silently loses all of them.
- **Back both keys up outside Beam** (a password manager or the company's secret store) before the first deploy that uses them. A deleted Beam secret or account cannot be recovered, and neither can the data without the keys.
- If the pod already ran with these two keys, keep the same values: do not create new ones.

## AI features and your users' own OpenAI key

The AI features (drafts, reply classification, the assistant, lead research, automation AI steps run from a request) use the OpenAI key the signed-in person saved in SmartVideo's API keys settings. `apps/smartwarmupai-brand/live-config.js` sends it with every call to this backend as `X-OpenAI-Key`; the backend (`middleware.UserAIKey`, `generation.NewUserKeyProvider`) keeps it only in that request, removes the header before anything else sees it, and sends it only to `api.openai.com`.

- No key from the person and no `AI_API_KEY` secret: the AI feature answers "add your OpenAI key in the API keys settings".
- `AI_API_KEY` (optional) is the fallback for requests that carry no key, and the only key background work can use: work that runs later with no request (campaign AI variables, automation steps, the inbox agent, the warmup content generator) cannot use a person's key, so it stays off unless you set `AI_API_KEY`.
- The browser keeps that key (SmartVideo stores it obfuscated, not encrypted), so a script running on smartvid.app can read it.

## Settings (`env.sh`, no secrets)
`APP_ENV=prod` (forced by `entrypoint.sh`), `SMARTVIDEO_ENTITLEMENT=required` (forced; `off` is refused outside development), `API_PUBLIC_URL=https://smartvid.app/smartwarmupai-api`, `BLOB_PUBLIC_BASE_URL=https://smartvid.app/smartwarmupai-api/public`, `APP_URL=https://smartvid.app/smartwarmupai-app`, `APP_ORIGIN` and `CORS_ALLOW_ORIGINS=https://smartvid.app`, `SSO_AUTO_PROVISION=true`, `DISABLE_REGISTRATION=true`, `DISABLE_PASSWORD_LOGIN=true`, `AUTH_LOGIN_CODE=off`, `MAIL_TRANSPORT=log` unless `SMTP_HOST` is set (then `smtp`), `UPDATE_CHECK_ENABLED=false`, local tasks, local KMS, filesystem blobs on `/data/blobs`, NATS JetStream on `/data/nats`. `WEBSOCKET_URL`, `FORMS_DOMAIN`, `PORTAL_DOMAIN` and `TRACKING_DOMAIN` are unset, so live updates, hosted forms, the client portal and open/click tracking are off.

## Before redeploying an existing pod
The new image changes how Postgres is accessed, so take a backup first, from a shell in the running pod (`beam shell` or Beam's dashboard):
```bash
# On the old image (before this change):
pg_dump -h 127.0.0.1 -p 15432 -U postgres -Fc warmbly_dev > /data/warmbly-$(date +%F).dump
# On the new image:
runuser -u postgres -- pg_dump -h /tmp -p 15432 -Fc warmbly_dev > /data/warmbly-$(date +%F).dump
```
Then copy the dump off the pod; a copy on the same disk does not protect against losing the disk.

What the first boot of the new image does to an existing `/data/pg` (checked against a copy made the old way):
- the role `warmbly` keeps owning everything, but loses superuser and gets `POSTGRES_APP_PASSWORD` as its password;
- `pg_hba.conf` is rewritten: only the `postgres` OS user over the local socket, and `warmbly` with its password from loopback to `warmbly_dev`; the old "trust everyone local" rule is gone;
- any table someone created as `postgres` in `warmbly_dev` is handed to `warmbly`;
- nothing is dropped or rewritten, and the next boot changes nothing more;
- NATS starts with empty streams on `/data/nats` (the old image kept them in `/tmp`, so they were lost on every restart anyway).

## Deploy
1. Install the Beam CLI and log in (`beam configure`).
2. Create the secrets above (once). Generate fresh values; never reuse the dev keys in `../native-stack/env.sh`.
3. Back up (previous section) if the pod has run before.
4. From the repository root: `beam deploy apps/smartwarmupai-brand/beam/app.py:pod` (with any `SWAI_*=1` switches you need).
5. If Beam gives the pod a new address, update the `/smartwarmupai-api/*` line in `public/_redirects` and deploy the site.
6. Check `https://smartvid.app/smartwarmupai-api/health` returns 200, then sign in to SmartVideo with an account that has full access and open SmartWarmupAI. An account without access should see the demo with Unlock.

There is no first-user step any more: Clerk creates each account on its first visit. Do not run `cmd/seed` here (it creates accounts with a published password, and refuses to run outside `APP_ENV=dev` anyway).

## Checks
`boot-lib.sh` holds the secret checks and the Postgres setup, so they can be run on their own: `bash -c '. boot-lib.sh; swai_check_secrets'` with the secrets in the environment prints what is wrong and exits non-zero. `npm run test:smartwarmupai-beam` (from the repo root) checks those refusals, including that every development default in `../native-stack/env.sh` is still on the published-value list.

## Still needed from the owner
- **Tracking hostname.** Open and click tracking needs a hostname (for example `t.smartvid.app`) and upstream's separate tracking service (`apps/warmbly-server/tracking`) running behind it; neither exists yet. Until then mail goes out without a pixel and with unwrapped links. Do not set `TRACKING_DOMAIN` before the service answers on it: it would break every link in sent mail.
- **SMTP** for platform mail (`SWAI_SMTP=1` and its secrets). Until then notices only appear in the log. Mailbox sending and warmup do not depend on it.
- **OAuth apps** for Gmail and Outlook mailboxes (`SWAI_GOOGLE=1`, `SWAI_OUTLOOK=1`) with the redirect URIs above. Without them only SMTP/IMAP mailboxes can be connected, and existing Gmail or Outlook mailboxes cannot refresh their tokens.
- **Proxy addresses.** Requests arrive through Netlify, so the API sees Netlify's addresses; per-IP rate limits and audit rows record those. `TRUSTED_PROXIES` can be set once Netlify's egress ranges are known.

## Cautions
- The pod's own URL is public (`authorized=False`) because the browser reaches it through Netlify. Postgres, Redis and NATS listen on localhost only.
- Beam notes that writes since the last disk snapshot can be lost if the machine is lost. Take your own `pg_dump` regularly.
- Revoked access stops interactive use within 24 hours (immediately at the next exchange) and background work within 7 days. Mailboxes already loaded on the worker are dropped at their next reconciler turn, within about 30 minutes.
- Cold start: the first request after scale-to-zero may time out while everything boots. If requests fail, start the pod first and retry.
