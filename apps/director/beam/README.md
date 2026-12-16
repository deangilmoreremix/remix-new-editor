# Director backend on Beam

Runs the vendored VideoDB Director (`apps/director/backend`, Flask + Socket.IO) as one Beam Pod. Only SmartVideo buyers
reach it, through the Netlify function `director-api`, which signs every request it forwards.

**Status: written and tested locally (pytest and node tests), not deployed.** `app.py` was checked against the installed
`beam-client` 0.2.243 SDK signatures. Not checked: the Docker image build (no Docker daemon was available), the deploy,
cold-start behaviour, and any real agent run with VideoDB or OpenAI keys.

## The gate
Director has no sign-in of its own and spends the server's OpenAI and VideoDB keys, so its public Beam address must not
answer anyone who finds it. The gate is part of the app (`director/entrypoint/api/gate.py`, WSGI middleware applied in
`create_app`, so it covers Flask routes and Socket.IO alike):

1. The browser calls `/director-api/*` on the SmartVideo site with its Clerk session.
2. `netlify/functions/director-api.mjs` (`_shared/directorProxy.mjs`) verifies the Clerk session and the purchase
   (`_shared/paidAccess.mjs`: `fea` holds `smartvideo_full_access`, or `public_metadata.legacy_access === true`).
   A visitor gets `401 SIGN_IN_REQUIRED` and a non-buyer `403 PAYMENT_REQUIRED` there, and Beam is never contacted.
   A non-buyer's `GET /health` is answered by Netlify itself.
3. Only then does it sign the request it forwards (`_shared/directorGate.mjs`):

   | Header | Value |
   |---|---|
   | `X-Director-User` | the verified Clerk user id |
   | `X-Director-Ts` | unix seconds now |
   | `X-Director-Sig` | hex `HMAC-SHA256(DIRECTOR_GATE_SECRET, "v1\n" + METHOD + "\n" + path + "\n" + ts + "\n" + user)` |

   `path` is the percent-decoded path without the query string. Any `x-director-*` header the browser sent is dropped.
4. Director refuses with `401 {"error":"DIRECTOR_GATE"}` anything unsigned, signed with another key, for another
   method, path or user, older than 90 s or more than 30 s in the future (constant-time comparison). Only `GET`/`HEAD
   /health` is open, and it touches no database.
5. The signed user id owns the sessions: Director stores it as `sessions.owner_id`, and lists, reads, writes and deletes
   only that user's sessions. Sessions from before this change have no owner and are invisible to everyone (kept, not
   deleted). The app adds the column on start (SQLite and Postgres); Postgres users can also run
   `director/db/postgres/migrations/001_sessions_owner.sql` by hand.

`DIRECTOR_GATE_SECRET` must be at least 32 characters, and the same value on Beam and Netlify. `serve.py` refuses to
start without it, and without `SERVER_ENV=production`. A long random secret cannot be guessed by trial, which is why the
gate has no rate limit. `DIRECTOR_GATE_DISABLED=1` opens the gate as user `local-dev` for local development only; it is
ignored when `SERVER_ENV=production`.

The old static `X-Director-Gate` header and Netlify's `x-nf-sign` are no longer accepted: neither says which user is
asking. A browser cannot hold the secret, so the Director chat socket cannot connect straight to Beam (`/_endpoint` on
the proxy now answers `410`).

## Cost shape
- CPU only, 1 CPU and 2 GiB, no GPU.
- Scales to zero: no minimum container. A Pod runs one container.
- `keep_warm_seconds=180`: it stops 3 minutes after the last request.
- Nothing wakes it for a visitor, a non-buyer, a page load or idle polling: the Netlify proxy answers those itself, and
  the Director page asks Beam nothing until a buyer acts.
- A Pod has no request-timeout or autoscaler setting. The Netlify proxy gives up after 24 s.

## Deploy
1. Create the secrets (values come from you; never paste them into a chat). Make the gate secret once and keep it in
   your password manager, because Netlify needs the same value:
   ```bash
   DIRECTOR_GATE_SECRET="$(openssl rand -hex 32)"
   beam secret create DIRECTOR_GATE_SECRET "$DIRECTOR_GATE_SECRET"
   beam secret create VIDEO_DB_API_KEY <your VideoDB key>
   beam secret create OPENAI_API_KEY <your OpenAI key>
   beam secret create SERVER_SECRET_KEY "$(openssl rand -hex 32)"
   ```
   Other agent keys in `apps/director/backend/.env.sample` (`ANTHROPIC_API_KEY`, `ELEVENLABS_API_KEY`, `FAL_KEY`, ...)
   work the same way: create the secret and add its name to `SECRETS` in `app.py`.
2. In Netlify, set `DIRECTOR_GATE_SECRET` (the same value, scope including Functions). Without it the proxy answers
   `503 DIRECTOR_GATE_NOT_CONFIGURED` and contacts nothing.
3. From the repository root: `beam deploy apps/director/beam/app.py:pod`
4. Record the new address in `public.service_endpoints` as `director-backend` (the proxy reads it at request time;
   `DIRECTOR_API_URL` in Netlify still wins when set). The address changes on every deploy.
5. The videoagent backend (`backend/server.js`, the agents the /director and /video-agent pages run) needs its own
   secret, `VIDEOAGENT_PASS_SECRET` (at least 32 characters, also made once with `openssl rand -hex 32`). Set the same
   value on that backend and in Netlify (scope including Functions). Netlify's `/api/director-pass` signs a 5-minute
   pass with it for buyers, and the backend refuses agent runs without one (503 when the secret is missing).
6. Check it: `GET <url>/health` returns `200 {"status":"ok", ...}`; `GET <url>/session` without the headers returns `401`.

Data (SQLite sessions) lives on the `director-data` disk at `/data`. Beam's docs do not say how a request to a
scaled-to-zero Pod behaves, so the first request after idle may wait while it boots, or fail after the proxy's 24 s.

## Next step (not done): asgi + task_queue
Long agent runs block a request, and a Pod cannot set a timeout, a container limit or retries. The installed SDK's
`beam.asgi` and `beam.task_queue` both take `timeout`, `keep_warm_seconds`, `retries`, `authorized` and
`autoscaler=QueueDepthAutoscaler(max_containers=..., tasks_per_container=..., min_containers=0)` (`asgi` also takes
`concurrent_requests`). The plan:

- Quick calls (`/session`, `/config`, `/health`) on a CPU `asgi` app wrapping the WSGI app, `min_containers=0`,
  `max_containers=1`, `keep_warm_seconds=120-180`, `timeout` about 60 s.
- Agent runs on a `task_queue`, `max_containers=1-2`, a `timeout` per run (for example 900 s), `retries=0` (a run spends
  provider credits), the signed user id passed in the task payload by the proxy, and the result written to the session
  store so the page can read it with a signed `GET`.
- This needs job persistence (today a run lives in one request) and a resume path for the page. That is why it was not
  done in this change: it is a rewrite of how Director runs agents, not a config change.
