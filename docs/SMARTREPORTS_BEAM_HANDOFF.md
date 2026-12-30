# SmartReports pod: hand-off for the Beam CLI coding agent

You have the Beam CLI (`beam login` done). This doc is all you need to roll out the SmartReports pod change. Do not change code. Do not touch other deployments (SMARTSALES, AgentSDR, anything else).
Background: `docs/SMARTREPORTS_NATIVE_STUDIO.md` (contract) and `docs/SMARTREPORTS_DEPLOYMENT.md` (settings). Work from the repository root, on the branch or commit you were given.

## What changes
The pod now has a signed server-to-server API (`/_api/v1/*`) that the two sites' Netlify functions call. The upstream Next.js dashboard is retired and no longer built or started. The old cookie and iframe routes (`/_gate/exchange`, `/_gate/key`, `/_gate/free-audit/*`) keep working until the host sites are merged.

## Order
1. Deploy the pod (this doc). It is safe first: it still answers the old iframe routes.
2. Then the two host PRs (remix-new-editor, OpenHiggsBolt) are merged by their owners. Not your job.

## Required secret and settings
- Beam secret: only `SMARTREPORTS_SSO_SECRET` (already exists; same value as `SMARTREPORTS_SSO_SECRET` on both sites). Do not create or rotate it. Check with `beam secret list`.
- Env (already in `apps/smartreports-brand/beam/app.py` or the image defaults, no edit needed): `HOST_ORIGINS` (still used only by the legacy iframe path), `SMARTREPORTS_UPSTREAM=0`, `SMARTREPORTS_SITES=smartvid,go` (default), `FREE_AUDIT_DIR=/data/free-audits` (default).
- Storage: the existing durable disk `smartreports-data` (5 Gi) at `/data`. Keep it. One instance, 1 CPU shared tier, 4 GiB, port 3000, keep warm 600 s. Do not change these.

## Deploy
The existing command (also in `beam/app.py` and `docs/SMARTREPORTS_DEPLOYMENT.md`):
```bash
beam deployment list                       # find the current smartreports deployment id
beam deployment stop <old-deployment-id>   # stop the old one first: one instance only, one SQLite-style disk
beam deploy apps/smartreports-brand/beam/app.py:pod
```
Keep the same deployment name (`smartreports`, set in `app.py`) so the stub address stays the same. Do NOT create a second deployment or a differently named one. Note the stub URL `beam deployment list` shows; it must equal the `SMARTREPORTS_URL` the sites already use (the Netlify proxy points at it). The image is built with `WITH_UPSTREAM=0` (the Dockerfile default), so the build is smaller and does not build the upstream dashboard.

## Endpoints (all under `/_api/v1/`, signed except health)

| Pod path | Maps to (free-audit routes) |
|---|---|
| `/_api/v1/<rest>` | `/_gate/free-audit/api/<rest>` (jobs, market, agency, recs, proposal, exports, handoff, voiceover, ...) |
| `/_api/v1/ai-config` | `/_gate/free-audit/ai-config` |
| `/_api/v1/health` | `200 ok`, needs no signature (used by the wake-up check) |

Only these are exposed. No HTML pages, no static files, no upstream proxy.

## Verify in production
Use the pod's public address in `POD` (from `beam deployment list`). The secret is read from an environment variable and never printed; set it from your secret store, for example `export SMARTREPORTS_SSO_SECRET=...` in the shell without echoing it.

1. Health, no signature: `curl -s -o /dev/null -w '%{http_code}\n' "$POD/_api/v1/health"` is `200` (the body is `ok`). The first call may take a few seconds while the pod wakes.
2. Missing signature: `curl -s -w '\n%{http_code}\n' "$POD/_api/v1/jobs"` is `401` with `{"error":"SIGNATURE_INVALID",...}` and the response has `Cache-Control: no-store`.
3. A signed request. This prints curl `-H` arguments for a test user, using `gateway/serverAuth.mjs`:
```bash
H=$(node -e "
import('./apps/smartreports-brand/gateway/serverAuth.mjs').then(({signRequest})=>{
  const h=signRequest({secret:process.env.SMARTREPORTS_SSO_SECRET,method:'GET',path:'/_api/v1/jobs',user:'beam_check_user',site:'smartvid',body:''});
  console.log(Object.entries(h).map(([k,v])=>'-H \"'+k+': '+v+'\"').join(' '));
})")
eval curl -s -w '\\n%{http_code}\\n' $H "$POD/_api/v1/jobs"
```
Expected: `200` and `{"jobs":[]}` (a new test user has no audits). Each signature works once and for 60 seconds, so generate headers again for every call (running the same `eval curl` twice must give `401` `REPLAY`).
4. Isolation: with a second user (change `user:` to `beam_check_user_2`) request `GET /_api/v1/jobs/<an id that belongs to the first user>`: expected `404` (`NOT_FOUND`). Do not create real customer audits to test this; a 32-hex id that does not exist also gives `404`, which is the same answer on purpose.
5. Legacy path still alive: `curl -s -o /dev/null -w '%{http_code}\n' "$POD/_gate/health"` is `200`; `curl -s -o /dev/null -w '%{http_code}\n' "$POD/audits"` is `401`.
6. Confirm B (the upstream dashboard) is off: there is no process on port 3001 inside the pod, and no upstream path is served. From outside: `curl -s -w '\n%{http_code}\n' "$POD/api/health"` is `401` without a session (never an upstream answer). In the pod logs the line `smartreports gateway on :3000` appears and there is no `next start` or "Ready in" line from Next.js.
7. Logs: check the pod logs for startup errors. No request body, key, signature or token should appear in them.

## Rollback
If the pod misbehaves and the old dashboard is needed again: the code supports it, but Beam builds the image from the Dockerfile, so you must change the defaults in a commit (ask the owner): set `ARG WITH_UPSTREAM=1` in `apps/smartreports-brand/Dockerfile` and add `"SMARTREPORTS_UPSTREAM": "1"` to `env` in `apps/smartreports-brand/beam/app.py`, then stop the old deployment and deploy again with the same command. The upstream data on `/data` is untouched either way. Simpler rollback of everything: redeploy the previous git commit with the same command.

## Do not
- Do not delete or modify anything on `/data` (the old upstream database and key stay as they are; `/data/free-audits` is live customer data).
- Do not delete the old Netlify project (`smartreports.smartvid.app`) or its DNS record. They are removed later, by the owner, after both sites are verified.
- Do not change SMARTSALES or any other deployment, and do not create a second SmartReports deployment.
- Do not create new Beam secrets, rotate `SMARTREPORTS_SSO_SECRET`, or print any secret or signature into logs or chat.
- Do not edit `netlify.toml` or any app code.
