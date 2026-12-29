# SmartReports as a native studio (architecture and wire contract)

This is the single reference for the change "SmartReports becomes a studio inside both SmartVideo apps". Everything under `apps/smartreports-brand/`
is identical in `remix-new-editor` (smartvid.app) and `OpenHiggsBolt` (go.smartvid.app). Host glue differs per repo.

## Why

SmartReports was shipped as a separate site (a Netlify proxy project, `smartreports.smartvid.app`) framed inside each app with an iframe. The
product is meant to be a normal studio, like the others: part of each app's build, opened from the studio menu, same layout and sign-in.

## Shape

```
Browser (smartvid.app or go.smartvid.app)
  SmartReports studio = mountable UI, bundled into the app's own build (no iframe, no third site)
        |  same-origin fetch, Clerk session cookie, X-Requested-With: smartreports, user's OpenAI key header (BYOK)
        v
Netlify function  smartreports-api  (path /api/smartreports/v1/*, one per site; in the app's own deploy)
  - verifies the Clerk session and the paid access (the same check the other SmartVideo studios use)
  - signs the request (HMAC) with the person's id, and forwards it to the Beam pod
        |  HTTPS, server to server, signed; no cookies, no Beam credential in the browser
        v
Beam pod (ONE shared pod for both sites, sleeps after 10 idle minutes)
  gateway -> free-audit routes (the keyless audit, market scan, six reports, exports, proposal, history, agency logo, handoff, voiceover)
           -> browser worker (Chromium: screenshots, Lighthouse, contrast)
  The vendored upstream dashboard (apps/smartreports, Next.js + one shared SQLite) is RETIRED: not started, not reachable.
```

Scope decision (approved): keep everything the free-audit module ("A") does; retire the upstream dashboard ("B": Audits, Scouts, Settings,
public share pages) and its shared database. No new reports or features. A has no import from B (checked); B's data directory is never deleted.

## Pod: signed API (new, additive, in `apps/smartreports-brand/gateway/`)

Base path `/_api/v1/`. Anything else on the pod keeps working as before until phase 2 (see "Phases").

| Pod path | Maps to (free-audit routes) |
|---|---|
| `/_api/v1/<rest>` | `/_gate/free-audit/api/<rest>` (jobs, market, agency, recs, proposal, exports, handoff, voiceover, ...) |
| `/_api/v1/ai-config` | `/_gate/free-audit/ai-config` |
| `/_api/v1/health` | `200 ok`, needs no signature (used by the wake-up check) |

Only these are exposed. No HTML pages, no static files, no upstream proxy.

Identity: the owner is the signed `X-SR-User` (the Clerk user id, unchanged from the iframe flow so existing audits stay owned by the same
person; `ownerOf(sub)` in `free-audit/src/routes.mjs` hashes it). The pod never reads an identity from anywhere else.

Request headers the BFF sends (all required except the key ones):

- `X-SR-Site` (`smartvid` or `go`; checked against `SMARTREPORTS_SITES`, default `smartvid,go`; logged, not part of the owner id)
- `X-SR-User` (1 to 128 chars, `[A-Za-z0-9_.:-]`)
- `X-SR-Ts` (unix seconds; refused when more than 60 s from the pod's clock)
- `X-SR-Nonce` (32 hex chars; remembered for 180 s; a repeat is refused; the cache is bounded and refuses new nonces when full rather than forgetting)
- `X-SR-Body-Sha256` (hex SHA-256 of the exact request body; empty body = the SHA-256 of the empty string; the pod recomputes and compares)
- `X-SR-Openai-Key` (optional: the person's own OpenAI key, from their API modal) and `X-SR-Key-Sha256` (hex SHA-256 of that key, `-` when absent)
- `X-SR-Sig` = lowercase hex HMAC-SHA256 over the canonical string below

Signing key: `HMAC-SHA256(SMARTREPORTS_SSO_SECRET, "smartreports-api-v1")`. It is derived from the existing Beam secret so no new secret is needed
and an old iframe token can never be replayed as an API call (different key). Compare with `crypto.timingSafeEqual`.

Canonical string (lines joined with `\n`, no trailing newline):

```
v1
<METHOD upper-case>
<path and query exactly as sent to the pod, e.g. /_api/v1/jobs?limit=5>
<X-SR-Ts>
<X-SR-Nonce>
<X-SR-User>
<X-SR-Body-Sha256>
<X-SR-Key-Sha256>
```

On success every signed request states the person's CURRENT key: the pod puts `X-SR-Openai-Key` into the existing in-memory key store for that person
(`createKeyStore().set(sub, key)`; memory only, never logged, never written to disk, never returned) and, when the header is absent (`X-SR-Key-Sha256` is
`-`), REMOVES any key held for that person, so deleting the key in the API modal stops its use at the very next request. Then it runs the same route
handler with `{ sub }`. Hosts therefore send the key on every request (remix-new-editor: the studio's fetch adds the `x-openai-key` header to every call;
OpenHiggsBolt: the server reads the person's saved key, cached for 30 s per person) and never on a request that is not the person's own. The key header is removed
before anything else sees the request. Errors are JSON `{ "error": CODE, "message": "..." }` with `Cache-Control: no-store`:
`401 SIGNATURE_INVALID | STALE | REPLAY`, `403 SITE_NOT_ALLOWED`, `400 BAD_REQUEST`, `413 TOO_LARGE`, `404 NOT_FOUND`, `503 NOT_CONFIGURED`.
Bodies over the same limits the routes already enforce are refused; the BFF also caps requests at 5 MB (Netlify's own limit is 6 MB).

Downloads (Word, PowerPoint, Excel, ZIP, brand kit, sales text, screenshots, voiceover MP3) come back as the route already sends them:
`Content-Type`, `Content-Disposition`, `Content-Length`, `Cache-Control: no-store`.

## BFF: `smartreports-api` Netlify function (new, in each host repo, NOT in `apps/`)

- Path `/api/smartreports/v1/*` declared in the function (`export const config = { path: ... }`), so `netlify.toml` needs no redirect.
- Timeouts: `netlify.toml` has no per-function timeout key (it is a Netlify project setting), so nothing is added to `netlify.toml` for this function.
  The function gives the pod 24 s and answers a clear JSON error after that; the studio also pings `${api}/health` when it opens so a sleeping pod is
  already awake when the first audit starts. Audits return at once (the page polls); nothing here waits for a whole audit.
- Auth: Clerk session verified server-side and the paid-access check, both through the same helpers as `smartreports-session`. Anything that cannot be
  checked is refused (fail closed). Not signed in: `401 SIGN_IN_REQUIRED`. Not a buyer: `403 PAID_ACCESS_REQUIRED` (the page shows its Unlock prompt).
- CSRF: every non-GET/HEAD request needs `X-Requested-With: smartreports` and a same-site `Origin` (or none); otherwise `403`.
- Config: `SMARTREPORTS_URL` (https origin of the pod, already a Netlify env var) and `SMARTREPORTS_SSO_SECRET` (same value as the Beam secret).
  Missing or not https: `503 NOT_CONFIGURED` (a message the page shows plainly).
- Forwards method, query and body (max 5 MB), adds the signed headers, never forwards cookies or `Authorization`, strips every `X-SR-*` the browser sent,
  streams the pod's answer back and copies only: `content-type`, `content-disposition`, `content-length`, `cache-control` (forced to `no-store`),
  `content-language`. Never copies `set-cookie`. Pod unreachable or 5xx: `502 SERVICE_UNAVAILABLE` with a plain message ("The reporting service is
  waking up or unavailable. Try again in a moment."). One retry on connection errors only for GET.
- Never logs the body, the key, the signature or the token.
- Data isolation is enforced twice: the BFF only ever signs the verified Clerk user id, and the pod's routes only return what that owner owns.

## Studio UI: one shared, mountable module in `apps/smartreports-brand/studio/` (built into each host's own bundle)

`mountSmartReports(root, cfg)` returns `{ destroy() }`. It renders A's existing screens into `root` (no iframe, no `document` access outside `root`):

```
cfg = {
  api:       '/api/smartreports/v1',                // BFF base; the UI calls `${api}/jobs`, `${api}/market`, ...
  fetch:     (url, init) => Promise<Response>,      // optional; the host adds auth/BYOK headers here (default: global fetch with credentials)
  openaiKey: () => string,                          // the person's own key from the API modal; '' when none (sent only as a header to the BFF)
  view:      'audit' | 'market' | 'video' | 'ai',   // initial screen; the studio switches screens itself without leaving the host page
  params:    URLSearchParams | {},                  // ?audit=<website>&name=&place= prefill (the same checked values the gateway used to build)
  actions:   ['practice','thumbnail','video-page','personalize','outreach'],  // which handoff buttons the host can honour
  onAction:  async ({ action, payload }) => string, // host runs the handoff; returns '' or a short notice to show
  onNavigate:(view) => void,                        // so the host can keep its URL in step (optional)
  signIn:    () => void,                            // called when the BFF answers 401
}
```

The screens: free site audit (history, report, six reports, exports, proposal, ROI, brand kit, agency logo, recommendations), Market scan, Video report
(Remotion web renderer, in the person's own browser), optional Browser AI. Handoff stays text-only exactly as today: nothing is created, published or sent
by the studio; the host opens the other studio with the business filled in. CSS is scoped under `.sr-studio` so it cannot change the host page and the host
cannot break it; it uses the SmartVideo colour tokens already in `theme/`.

## Retiring the upstream dashboard (B)

- The pod starts only the gateway and the browser worker. The upstream Next.js server is not started (`SMARTREPORTS_UPSTREAM=0`, default), the gateway has
  no upstream proxy path, `UPSTREAM_URL` is ignored. The pod image no longer builds or patches upstream by default (Docker build arg `WITH_UPSTREAM=0`).
- Data is never deleted: the upstream SQLite file and anything under the data directory stay on the volume untouched. The doc says where they are and how
  to export or delete them later, as an explicit manual step.
- `apps/smartreports` (vendored upstream source), its notices and `verify-upstream.mjs` stay; only the customer-facing runtime path is retired.
- Settings keys, Google Places, Scouts, public `/r/<id>` share pages: gone from the customer experience. Nothing in A used them.

## Phases

1. This change (additive, safe to deploy in this order): Beam agent deploys the new pod image first (it still answers the old cookie routes), then the two
   host PRs are merged. Nothing is removed from the live iframe path yet except what B no longer serves.
2. After both production sites are verified and the owner approves: remove the legacy iframe routes (`/_gate/exchange`, `/_gate/key`, page routes), the old
   `smartreports-session` function and its `netlify.toml` redirect, the `SmartReports` entries in the frame-src / Permissions-Policy lists, and the
   proxy folder; then the owner deletes the separate Netlify project and its DNS record. No code in this change depends on `smartreports.smartvid.app`.

## Data isolation matrix (each row has a test with two different people)

| Data | Where it lives | Scoped by |
|---|---|---|
| Audit jobs, reports, screenshots, history list | `FREE_AUDIT_DIR/<id>.json` + files | `owner` field, checked on every read, list, delete, export |
| Six reports, exports, proposal, sales text, brand kit, handoff record | built from the job | the job's owner |
| Market scans | `market/store.mjs` | owner |
| Agency logo, service-name preferences | `agency-<owner>-*.png`, `prefs-<owner>.json` | owner |
| OpenAI key (BYOK) | memory only, key store | person id; never disk, never logged, never another person's |
| Background jobs and rate limits | in memory | owner |
