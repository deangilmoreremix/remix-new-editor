# SmartVidDownloader gate on Beam

The downloader pod (`smartvid-downloader`, the upstream VidBee web app) refuses every request that does not carry a shared secret, so the
browser never talks to it directly. This small service is the only thing that does: it checks the person's sign-in (any signed-in SmartVid
account, never a guest), hands out an 8-hour cookie, and forwards `/vidbee/*` to the pod with the secret added. The code is the host app's own
(`backend/services/vidbeeProxy.js`, `backend/middleware/auth.js`); `gate-server.mjs` just runs it on its own.

## Deploy
```bash
beam deploy backend/beam-gate/app.py:pod        # from the repository root
```
Secrets (Beam, all required before deploying): `VIDBEE_GATE_TOKEN` (**the same value the downloader pod was started with**),
`VIDBEE_SESSION_SECRET`, `VIDBEE_WEB_URL` (the pod's address, `https://<pod stub id>-3000.app.beam.cloud`; update it and redeploy the gate whenever
the pod is redeployed), `SUPABASE_URL`,
`SUPABASE_ANON_KEY` (the public key the web app already ships), `SUPABASE_JWT_SECRET` (**the same value as on the Netlify site**: the app's
sign-in token is minted by `netlify/functions/supabase-token.js` from the Clerk session and signed with it, and Supabase's own `/auth/v1/user`
answers 400 to it, so the gate checks the signature itself (`jwt-auth.mjs`, then `middleware/auth.js`); a gate without it answers
"Unauthorized" to every signed-in user).

The old `VIDBEE_ALLOWED_USERS` secret is no longer read and no longer listed in `app.py`; delete it from Beam
(`beam secret delete VIDBEE_ALLOWED_USERS`).

Who gets in: **every signed-in SmartVid account, free.** The gate accepts the app's sign-in token (minted by
`netlify/functions/supabase-token.js`) for any real account and refuses anonymous guest tokens (403, "Sign in with your SmartVid account").
It only lets anyone in with `VIDBEE_PER_USER=1`, so each person has a private library. The token still carries `sv_paid`, but the
downloader ignores it. Guests see the page's preview only; nothing on Beam starts until a signed-in person clicks "Open downloader".

## Settings (environment)
| Variable | Where | Default | What it does |
| --- | --- | --- | --- |
| `VIDBEE_DISABLED` | gate (`app.py` env) | off | `1`: the gate refuses new sessions with 503 and `X-SmartVid-Disabled: 1` (the page shows "switched off"). |
| `VIDBEE_SSE_IDLE_SECONDS` | gate | `600` | A live-update stream with no real event (only keep-alives) for this long is closed with a `smartvid-idle` event, so an idle tab stops holding the pods awake; the page reconnects on the next click or key. |
| `VIDBEE_RETENTION_DAYS` | downloader pod (`downloader_app.py` env) | `3` | Downloads older than this are deleted, when a person's downloader starts and hourly. |
| `VIDBEE_MAX_FILE_MB` | downloader pod | `2048` | yt-dlp `--max-filesize`. |
| `VIDBEE_MAX_DURATION_S` | downloader pod | `7200` | yt-dlp `--match-filter "duration<=N"`: longer videos are skipped. |
| `VIDBEE_MAX_CONCURRENT_PER_USER` | downloader pod | `2` | Downloads one person runs at once. |
| `VIDBEE_MAX_USER_MB` | downloader pod | `4096` | No new download starts for a person whose download folder already holds this much (checked before each attempt; downloads already running can pass it by up to their own size). |
| `VIDBEE_MIN_FREE_MB` | downloader pod | `2048` | No new download starts for anyone while the `smartvid-data` disk has less than this free. |
| `DOWNLOADER_DISABLED` | Netlify site | off | `1`: `netlify/edge-functions/vidbee-guard.js` answers every `/vidbee/*` and `/api/vidbee/*` request with 503, so nothing on Beam wakes. |

Both pods use `keep_warm_seconds=120`: they scale to zero two minutes after the last request.

## What a person can reach
Each person's downloader is locked to their own folder (see `apps/vidbee/UPSTREAM.md`, "Hosted lock-down"): the download folder, yt-dlp
config, cookies file and proxy are the server's and cannot be changed from the page; files are served, deleted, exported and transcribed only
from that person's own download folder; folder browsing and yt-dlp updates are off; links must reach a public http(s) host (no localhost,
private, link-local or cloud-metadata addresses). The server's own fetches (feeds, the image proxy) check every redirect and connect
only to an address checked at connect time. yt-dlp is checked on the link it is given only: it resolves the name again and follows
the remote site's redirects itself, so a public site can still redirect it to an internal address; closing that needs an egress
rule or filtering proxy on the pod (see Known limits).

## Route it from the site
Netlify forwards `/api/vidbee/*` and `/vidbee/*` to this service's address (a rule in `public/_redirects`), so the cookie stays first-party.
Each `beam deploy` of this service changes its address; update that rule. Before the rule applies, the edge function
`netlify/edge-functions/vidbee-guard.js` answers requests that carry neither the session cookie nor a sign-in token with 401 itself, so
bots and signed-out visitors never wake the gate.

## Private libraries
The pod and the gate both run with `VIDBEE_PER_USER=1`: each signed-in person gets their own downloads, history and settings (under `/data/users`
on the `smartvid-data` disk), and the gate tells the pod who is asking. Anything downloaded before this mode was switched on stays on the disk
but is not shown to anyone.

## Known limits
Netlify's proxy cuts a request at about 26 seconds. Normal use (adding links, the queue, transcripts) is unaffected, but burning subtitles into
a video (`/vidbee/export/video`) answers only when the encoding finishes, so a long one fails through the site, and retrying starts it again.
Fixing that needs a submit-and-poll flow in the downloader; it is not done here.

yt-dlp follows redirects and resolves names itself, after the server's check of the link it was given. A public site that redirects
(or whose DNS answer changes) to a loopback, private or cloud-metadata address can still be reached by yt-dlp from inside the pod,
including the per-user APIs on `127.0.0.1`. Plain `.mp4` links rely on yt-dlp's generic extractor and on redirects, so they are not
blocked in yt-dlp itself; the fix is a network rule on the pod that blocks those ranges for outgoing connections, or a filtering
proxy set as yt-dlp's (server-locked) `proxy` setting.

## Check it
`GET /health` returns `{"status":"ok"}`. Without a valid cookie `/vidbee/` answers 401 "Open SmartVidDownloader from the app…". A 401 reading
"Open this app from the host app." is the **pod** refusing the gate, which means the pod and the gate hold different `VIDBEE_GATE_TOKEN` values.
