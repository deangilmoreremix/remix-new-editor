# Scrapling discovery worker: deploy and verify

One shared worker serves both apps (SmartVideo AI and SmartVideo GO AI). Its source is `services/scrapling-worker/` in this
repository, and **this repository is where it is deployed from**. OpenHiggsBolt keeps an identical copy only so its own tests run;
never deploy from there. Both apps call it through the server only (`BEAM_DISCOVERY_URL` and `BEAM_DISCOVERY_SECRET`).

Beam gives a service a new address on every deploy. `scripts/beam-deploy-registered.mjs` writes it to `public.service_endpoints`
under the name `smartvideo-personalization-discovery`. The apps' discovery client currently reads `BEAM_DISCOVERY_URL` from the
environment (not the registry), so after a deploy that prints a new address, update that variable in both Netlify sites.

## Before deploying
1. Worker tests: `cd services/scrapling-worker && python -m pytest tests` (the two security tests that resolve DNS fail offline; they pass on a networked machine).
2. Supabase migrations `20261210000000` (crawl checkpoints) and `20261210000300` (adaptive elements) are applied (they are, on the production project).
3. Put the settings in a file outside the repo, one `KEY=VALUE` per line: `BEAM_DISCOVERY_SECRET` (the same value as in both Netlify sites), `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `SCRAPLING_RENDER_JS=1` if you want JavaScript-rendered pages. Never commit it.

## Deploy
Needs `SUPABASE_URL` and `SUPABASE_SERVICE_KEY` in the shell (only to write the registry row) and a signed-in `beam` CLI.

```bash
bash services/scrapling-worker/stamp_build.sh
node scripts/beam-deploy-registered.mjs --name smartvideo-personalization-discovery --port 8000 \
  --cwd services/scrapling-worker --env-file ~/.scrapling-worker.env -- \
  --dockerfile Dockerfile --cpu 2 --memory 4Gi --scale-to-zero --min-replicas 0 --max-replicas 1 --keep-warm-seconds 10
```

`stamp_build.sh` records the commit being deployed so `/health` can report it. Keep `--max-replicas 1`: job state is held in memory, so a
second replica could not answer status polls for jobs the first one started. This command line follows the repository's other
registered deploys and has not been run for this service: if `beam deploy` rejects a flag, `services/scrapling-worker/beam_app.py`
describes the same service as a Beam Pod (`beam deploy services/scrapling-worker/beam_app.py:pod`), which is the form the first deploy used.

## Verify (read-only, starts no crawl)
```bash
node scripts/verify-scrapling-worker.mjs https://<id>-8000.app.beam.cloud --expect-sha "$(git rev-parse HEAD)"
BEAM_DISCOVERY_SECRET=... node scripts/verify-scrapling-worker.mjs https://<id>-8000.app.beam.cloud
```
It checks `/health` (version, build commit, features), `/openapi.json` (every route and the response fields the apps read: FAQs, events,
ratings, asset detail, catalog detail) and, with the secret, `/usage` and that `/usage` refuses a caller without the token. It exits 1 if
anything is missing, so it can gate a rollout. Paste its output into the pull request.

Last run against the address in use before this change (`…8000.app.beam.cloud`, the build from `main`): **7 of 29 checks passed** — no `/usage`,
no version, no FAQ, event or rating fields. That worker has not been redeployed from this code.

## Cost and safety
Scales to zero; one container; CPU only. Keep `keep_warm_seconds` small: it is the idle time you pay for. Discovery uses free tools first and
never calls a paid scraping provider. `/usage` and the crawl routes need the service token; `/health` and `/openapi.json` are public and hold no secret.
