# Deploying the OpenGrab services on Beam

Beam gives a service a **new address on every deploy**. So the apps do not keep these addresses in environment variables:
a deploy writes the new address to `public.service_endpoints` (Supabase), and the apps read it at runtime and cache it for
30 to 60 seconds. After a deploy there is nothing else to update and no site rebuild.

```
node scripts/beam-deploy-registered.mjs  ->  beam deploy  ->  wait for /health  ->  write the address to service_endpoints
apps (backend, browser, Next route)      ->  read service_endpoints with the public key  ->  call the service
```

## Deploy

Keep each service's settings in a file outside the repo (never committed), one `KEY=VALUE` per line. The script passes them to Beam
as `--env`, so secrets never appear in your shell history.

```bash
export SUPABASE_URL=https://<project>.supabase.co
export SUPABASE_SERVICE_KEY=<service-role key>     # used only to write the registry row
```

The shared worker (`~/opengrab-worker.env` holds `PORT=8000`, `MAX_FILE_MB=48`, `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `WORKER_APP_SECRETS=remix:<secret>,ohb:<secret>`):

```bash
node scripts/beam-deploy-registered.mjs --name opengrab-worker --port 8000 --cwd services/opengrab-worker \
  --env-file ~/opengrab-worker.env -- \
  --dockerfile Dockerfile.beam --cpu 1 --memory 2Gi --disk opengrab-data:/data:10Gi \
  --scale-to-zero --min-replicas 0 --max-replicas 1 --keep-warm-seconds 600
```

The Express backend (`~/videoagent-backend.env` holds `NODE_ENV=production`, `PORT=3001`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_JWT_SECRET` (same value as Netlify's; without it signed-in users get "Unauthorized"), `MEDIA_DOWNLOADER=opengrab`, `MEDIA_WORKER_SECRET=<the remix secret>`, plus the existing `VIDBEE_*` values):

```bash
node scripts/beam-deploy-registered.mjs --name videoagent-backend --port 3001 --cwd backend \
  --env-file ~/videoagent-backend.env -- \
  --dockerfile Dockerfile.beam --cpu 1 --memory 2Gi \
  --scale-to-zero --min-replicas 0 --max-replicas 1 --keep-warm-seconds 300
```

Do **not** set `MEDIA_WORKER_URL` on the backend or in OpenHiggsBolt, and do not set `VITE_VIDBEE_BACKEND_URL` in Netlify: each of those
*pins* an address and overrides the registry, which brings back the problem. Set one only to run against a local service.

Add `--dry-run` to see the `beam` command (values hidden), and `--skip-health` when the machine you deploy from cannot reach new Beam addresses.

## What the apps do

- **Backend and OpenHiggsBolt's route:** use `MEDIA_WORKER_URL` if set; otherwise read `opengrab-worker` from the registry (30 s cache). If the worker cannot be reached they look it up again and retry once, so a redeploy during use heals itself.
- **Browser (remix-new-editor):** `VITE_VIDBEE_BACKEND_URL` if set; otherwise reads `videoagent-backend` from the registry (60 s cache) and, on a network failure, looks it up again and retries once.
- Only `https://<id>.app.beam.cloud` addresses are accepted from the registry, so a bad row cannot send credentials elsewhere.

## Security

The registry holds addresses only, which are not secrets: each service still needs its own credentials (the worker needs the app secret and a user id, the backend needs a signed-in user).
Clients can read the table and nothing else (insert, update and delete are refused); only the service-role key writes it. If that key leaks, rotate it; it is as sensitive as before.

## If it does not work

- `select * from service_endpoints;` shows what the apps will use. Re-run the deploy script, or fix the row by hand with the service key.
- The first request after idle takes a few seconds (the services scale to zero).
- A pinned address overrides the registry: check `MEDIA_WORKER_URL` / `VITE_VIDBEE_BACKEND_URL` are unset.
