# Director backend on Beam

Runs the vendored VideoDB Director (`apps/director/backend`, Flask + Socket.IO) as one Beam Pod, behind a shared-secret gate.

**Status: written, gate tested locally, not deployed.** What was checked: the gate (`serve.py`) was run against the real Director app under Python 3.13 and answered correctly for every case in the table below, and `app.py` was checked against the installed `beam-client` SDK signatures. What was not: the Docker image build (no Docker daemon was available), the deploy, cold-start behavior, and any real agent run with VideoDB or OpenAI keys.

## Why there is a gate
Director has no authentication and spends the server's OpenAI and VideoDB keys. A public Beam URL would let anyone use them. `serve.py` refuses to start without `DIRECTOR_GATE_SECRET` and answers `401` to everything except `GET /health` and CORS preflights, unless the request carries:

| Header | Who sends it |
|---|---|
| `x-nf-sign` (HS256 JWT, issuer `netlify`, signed with the secret) | Netlify, on a *signed proxy redirect* |
| `X-Director-Gate: <secret>` | The Express backend (`backend/services/directorProxy.js`, `agentActionsService.js`) when `DIRECTOR_GATE_SECRET` is set there |

`DIRECTOR_GATE_SECRET` must be at least 32 characters (the gate refuses to start otherwise), which is why it has no rate limit: a 256-bit secret cannot be guessed by trial.

Checked locally: no header, wrong secret, wrong-key JWT, expired JWT, JWT from another issuer, Socket.IO polling and a Socket.IO WebSocket upgrade without the header all get refused (`401`); the same WebSocket connects with the secret; the right secret, a valid Netlify-style JWT, `/health` and `OPTIONS` get `200`.

**Consequence:** a browser cannot hold the secret, so it cannot open the Director chat socket straight to Beam. Chat and agent calls must go through a server that adds the header (Netlify's signed proxy, or the Express backend). Netlify's proxy and WebSockets were not tested here; if the interactive Render-studio chat needs a live socket, expect to route it through the Express backend instead.

## Deploy
1. Create the secrets (values come from you; never paste them into a chat):
   ```bash
   beam secret create DIRECTOR_GATE_SECRET "$(openssl rand -hex 32)"   # at least 32 characters
   beam secret create VIDEO_DB_API_KEY <your VideoDB key>
   beam secret create OPENAI_API_KEY <your OpenAI key>
   beam secret create SERVER_SECRET_KEY "$(openssl rand -hex 32)"
   ```
   Other agent keys in `apps/director/backend/.env.sample` (`ANTHROPIC_API_KEY`, `ELEVENLABS_API_KEY`, `FAL_KEY`, ...) work the same way: create the secret and add its name to `SECRETS` in `app.py`.
2. From the repository root: `beam deploy apps/director/beam/app.py:pod`
3. Check it: `GET <url>/health` returns `200` and `{"status":"ok", ...}`; `GET <url>/config/check` without the header returns `401`.
4. The URL changes on every deploy. Update it wherever it is used (below).

Data (SQLite sessions) lives on the `director-data` disk at `/data`. The Pod scales to zero after 300 idle seconds; Beam's docs do not say how a request to a scaled-to-zero Pod behaves, so the first request after idle may fail or wait while it boots.

## Connect the host app
- **Express backend** (serves the 48 agents): set `DIRECTOR_API_URL` and `DIRECTOR_BASE_URL` to the Beam URL and `DIRECTOR_GATE_SECRET` to the same secret as Beam.
- **Netlify `/director-api/*`:** `netlify.toml` currently proxies straight to `${DIRECTOR_API_URL}` with no secret, which this gate would reject. After setting a Netlify environment variable `DIRECTOR_GATE_SECRET` (same value, scope including Runtime), change that rule to a signed proxy so Netlify sends `x-nf-sign` ([docs](https://docs.netlify.com/manage/routing/redirects/rewrites-proxies/)):
  ```toml
  [[redirects]]
    from = "/director-api/*"
    to = "${DIRECTOR_API_URL}/:splat"
    status = 200
    force = true
    signed = "DIRECTOR_GATE_SECRET"
  ```
  This was deliberately not changed in the repo: if the variable is missing the rule may fail the deploy.
