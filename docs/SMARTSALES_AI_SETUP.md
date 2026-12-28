# SmartSales AI — Setup

SmartSales AI is the vendored Décroche app (`apps/decroche/`) served from its own origin and framed by SmartVideo at
`#/smartsales`. Customers never create a Décroche account: they arrive through a signed handshake from their existing
SmartVideo (Clerk) session.

- Deployment, Beam, Netlify and rollback: `docs/SMARTSALES_AI_DEPLOYMENT.md`
- Licensing and corresponding source: `docs/SMARTSALES_AI_LICENSING.md`
- Feature inventory: `docs/SMARTSALES_AI_FEATURES.md`

## 1. Prerequisites

| For | Needs |
|---|---|
| The embedded app | Docker (local test) or PHP 8.5 + Composer 2 (no Docker), and an OpenAI-compatible API key |
| The SmartVideo side | Node 22+, the repo's `npm install`, a Clerk application, Netlify CLI for local functions |
| Production | Beam CLI (`python3 -m pip install --upgrade beam-client`), Netlify site access |

Node/PHP dependencies stay separate: `apps/decroche` is **not** part of the root npm workspace, and the root Vite build
does not compile it.

## 2. Run the original app locally (Docker, port 7077)

This is upstream's own procedure and the fastest way to see the untouched app.

```bash
cd apps/decroche
cp .env.docker.dist .env.docker
# put the key after AI_API_KEY= in .env.docker; for OpenAI also add the four lines from §3
docker compose up -d --build        # first build ~3 minutes
open http://localhost:7077
```

The container generates its own `APP_SECRET` and `MCP_STATE_KEY` on first boot and keeps them on the `decroche` volume
(`/var/decroche`), together with the SQLite database, sessions, generated voices and the Pocket TTS models. Migrations
run from `docker/entrypoint.sh` on every start.

First visit: the onboarding asks for a language, creates the manager account and reads your website. Until that account
exists, whoever opens the instance first becomes its manager — which is why `compose.yaml` binds to `127.0.0.1` by
default. **Never expose a fresh instance before its manager exists** (in production this path is disabled entirely, see
§6).

Useful checks:

```bash
docker compose logs -f decroche            # startup, migrations, voice server
docker compose exec decroche php bin/console doctrine:migrations:status
curl -sI http://localhost:7077/login | head -1
```

## 3. OpenAI as the provider

Décroche speaks to any OpenAI-compatible endpoint. For OpenAI, in `.env.docker` (Docker) or `.env.local` (no Docker):

```dotenv
AI_API_KEY=sk-...                                  # server-side only, never a VITE_ variable
AI_BASE_URL=https://api.openai.com/v1
AI_COMPLETIONS_PATH=/chat/completions

AI_PERSONA_MODEL=gpt-5.4-mini
AI_PERSONA_REASONING=low
AI_COACH_MODEL=gpt-5.4-mini
AI_COACH_REASONING=low
AI_WRITER_MODEL=gpt-5.4-mini
AI_WRITER_REASONING=low

DECROCHE_DEMO=0
DECROCHE_LANGUAGE=en
APP_TIMEZONE=America/New_York

AI_LIMIT_CALLS_PER_HOUR=20
AI_LIMIT_LINES_PER_MINUTE=40
```

Notes, all verified against `src/Ai/`:

- The three roles are separate on purpose: the persona streams and must start fast; the coach investigates and grades;
  the writer produces long scenario/workspace text. The same model three times is supported.
- `*_REASONING` is translated per model family (`none|low|medium|high`); it is ignored for models that do not take the
  parameter. `low` is the tested default.
- The provider is called server-side only. No key is ever exposed to the browser: there is no `VITE_AI_*` variable and
  must never be one.
- Hugging Face is only the upstream default; OpenAI needs no Hugging Face credential.
- Alternative providers stay supported by changing `AI_BASE_URL` + models (DeepSeek, Mistral, a local Ollama/vLLM).

Verify a key without a full call (real request, cheap):

```bash
docker compose exec decroche php bin/console app:language --no-interaction   # proves the app boots
docker compose exec decroche php -r '
  $k = getenv("AI_API_KEY");
  $ch = curl_init("https://api.openai.com/v1/models");
  curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_HTTPHEADER => ["Authorization: Bearer $k"]]);
  $r = curl_exec($ch); echo curl_getinfo($ch, CURLINFO_HTTP_CODE), "\n", substr($r, 0, 200), "\n";'
```

A `200` proves the key and the network path. It does not prove the model name exists on that account; the first real
scenario generation does (see `docs/SMARTSALES_AI_TEST_RESULTS.md` for what was actually executed).

## 4. Run without Docker

```bash
cd apps/decroche
composer install
cp .env .env.local                 # then set APP_SECRET, MCP_STATE_KEY, AI_API_KEY
php bin/console doctrine:migrations:migrate
symfony server:start --port=8000   # or: php -S 127.0.0.1:8000 -t public
```

`APP_SECRET` and `MCP_STATE_KEY` are required outside Docker (the container generates them). Pocket TTS and edge-tts
are optional; without them the browser's own voice speaks.

## 5. SmartVideo side (Clerk, Netlify, frontend)

### Clerk

1. Create the Billing feature **`smartsalesai`** (Clerk Dashboard → Billing → Features). The server checks the session
   token's `fea` claim for `u:smartsalesai` / `o:smartsalesai`; `legacy_access: true` in a user's public metadata also
   grants access (used by the QA accounts).
2. Buyers need a verified primary email — the function refuses unverified addresses (`email_not_verified`).
3. No new login screen: the studio reuses the existing SmartVideo Clerk session.

### Netlify environment

| Variable | What |
|---|---|
| `SMARTSALES_URL` | https origin of the Beam pod, e.g. `https://<id>-8080.app.beam.cloud` |
| `SMARTSALES_SSO_SECRET` | 32+ random characters, **the same** value as the Beam secret of that name |
| `CLERK_SECRET_KEY` | already set for the other studios |
| `VITE_SMARTSALES_URL` | optional build-time pin; normally unset |
| `SMARTSALES_PLATFORM_KEY_PLANS` | optional, comma-separated Clerk features whose plans include platform-funded AI usage. Empty = every buyer |

`netlify/functions/smartsales-session.js` verifies the Clerk session, the entitlement and the email, then returns
`{ url }` carrying a 60-second signed token. The app redeems it once at `/api/host/sso/exchange`.

Local function test:

```bash
npx netlify dev
npx vitest run netlify/functions/__tests__/smartsales-session.test.js
```

### Frontend

`src/components/SmartSalesPage.js` is the studio page (tabs: Free Practice, Local AI, Advanced AI, Academy, Library, Progress, Settings). It reads the
origin from `VITE_SMARTSALES_URL` or the value returned by the session function. Deep links it accepts:

```
#/smartsales?intent=practice&source=leadfinder&businessId=…
#/smartsales?intent=practice&source=video&videoId=…&businessId=…
#/smartsales?intent=lesson&lessonId=l04
#/smartsales?intent=industry&industryId=dentists&objectionId=too-expensive&difficulty=beginner
```

## 6. Production registration policy

| Setting | Effect |
|---|---|
| `SMARTSALES_HOSTED=1` | Production mode: the public manager sign-up and the onboarding's manager creation are refused; workspaces are created only by the signed handshake |
| `DECROCHE_DEMO=0` | No demo company in production |
| `SOURCE_URL` | Must point at our published corresponding source (AGPL), never at upstream — see the licensing doc |

The manager account for a workspace is provisioned automatically on first sign-in, from the verified Clerk identity.
There is no separate password, no invitation required to enter your own workspace, and no way to reach another
tenant's data (server-side enforcement, not just UI).

## 7. Database

Upstream default: SQLite at `/var/decroche/data.db` in Docker, `/data/decroche/data.db` on Beam. The host layer adds
the tenant tables and the tenant column through a new migration; the four upstream migrations are untouched and run
first.

```bash
php bin/console doctrine:migrations:migrate            # apply
php bin/console doctrine:migrations:migrate prev       # roll back one
php bin/console doctrine:migrations:status
```

SQLite is only safe with **one** running replica (Beam deploy is pinned to `--max-replicas 1`). For more than one
replica, use the PostgreSQL configuration in the deployment doc; do not put a shared SQLite file on a network disk.

## 8. Upstream updates

See `apps/decroche/UPSTREAM.md`. Short version: re-`rsync` the new upstream tree (excluding `.git`, `.github`), run
`node host/apply.mjs --check`, fix any anchor the overlay reports, run the PHP suite, update the recorded SHA.

## 9. Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `AI_API_KEY is empty` on start | The container refuses to boot without a model key; set it in `.env.docker` / Beam secrets |
| `not_configured` in the studio | `SMARTSALES_URL`, `SMARTSALES_SSO_SECRET` (>= 32 chars) or `CLERK_SECRET_KEY` missing on Netlify |
| `not_entitled` for a buyer | Clerk feature name must be exactly `smartsalesai` (not `smart-sales-ai`, not `smartsalesai_pro`) |
| `email_not_verified` | Clerk user has no verified primary email |
| Studio stuck on "Opening your workspace…" | Pod cold start; `curl https://<pod>/health`, then Retry. Check Beam logs |
| Sign-in loops | `SMARTSALES_SSO_SECRET` differs between Netlify and Beam, or the pod clock is far off (token lives 60 s) |
| No sound from the persona | Pocket TTS still downloading its model (~700 MB once), or edge-tts unavailable; the browser voice is the last fallback |
| Speech recognition unavailable | Firefox has no `SpeechRecognition`; the phone screen falls back to the keypad. Chrome/Edge/Safari supported |
| `frame-ancestors` blocks the page | The framing allow-list only includes the SmartVideo origins; add the new origin through the host overlay, not ad hoc |
| 500 after an upstream update | `host/apply.mjs --check` anchor drift; run `--apply` and fix the reported file |

Imported website content (Lead Finder, Scrapling) is untrusted input: it is never executed, only shown and fed to the
model as data.
