# ChatCut (OpenChatCut) on Beam: one private editor per person

ChatCut is the vendored [OpenChatCut](https://github.com/0xsline/OpenChatCut) editor (`apps/video-agent-studio`, AGPL-3.0-or-later) shown at `#/chatcut`
(route `#/chatcut`; **not in the side menu yet**, see "Adding it to the menu" below). OpenChatCut is a **single-user, local-first** editor: one SQLite store, one settings file, one set of saved LLM keys. Running it as
one shared Beam pod would put every customer in the same workspace, so the pod runs a small **supervisor** in front of it.

## How it works

```
browser (smartvid.app, signed in with Clerk)
  │ POST /.netlify/functions/chatcut-session        netlify/functions/chatcut-session.js
  │   Clerk session checked, SmartVideo full access checked, email verified
  │   returns https://chatcut.smartvid.app/__sso?token=<60-second signed token>
  ▼
iframe → chatcut.smartvid.app  (Beam pod `chatcut`, port 8080)    apps/video-agent-studio/beam/supervisor.mjs
  │ /__sso     token verified once → 8-hour HttpOnly session cookie (never forwarded to the editor)
  │ every other request needs that cookie, else 401 (the frame asks the page for a new sign-in)
  ▼
one OpenChatCut editor per person on 127.0.0.1:<port>
  own folder  /data/users/<opaque id>/   (projects, uploads, settings.env with the person's saved keys)
  started on demand, stopped after CHATCUT_USER_IDLE_MINUTES idle, at most CHATCUT_MAX_ACTIVE_USERS at once
```

- **Isolation.** The folder id is `HMAC(CHATCUT_SSO_SECRET, "chatcut-user:" + Clerk user id)`: stable per person, unguessable, and no name or email is
  ever written to disk. Each editor runs as the unprivileged `node` user with a clean environment (no host secrets) and its own `HOME`.
- **Vendored source is untouched.** The editor trusts loopback requests, so the supervisor proxies to `127.0.0.1` and rewrites `Host` and `Origin`.
  The earlier deployment patched three upstream files; this design needs none.
- **Disk.** The old deployment ran with no disk because the Beam disk was not writable by uid 1000. `beam/entrypoint.sh` starts as root only to
  `chown` `/data/users` to `node`, then drops privileges. **Unverified on a real Beam disk**, see below.

## Known limits

- Every editor listens on loopback inside one container, so code running inside one person's editor (for example an agent tool) could reach another
  person's port. The ids are unguessable and few editors run at once, but this is **not a sandbox**. Do not give it away freely, and keep
  `CHATCUT_ACCESS` at `full` (paid accounts) unless you accept that.
- At most `CHATCUT_MAX_ACTIVE_USERS` (default 2) people edit at once; the next gets "busy, try again" (503). Size it to the pod memory (8 GiB).
- Editors stop when idle and the pod scales to zero two minutes after the last request, so a render or export needs the tab kept open.
- The Dockerfile is a host file written from what the old deployment recorded (the upstream Dockerfile is not vendored). It has **not been built**.
  Exports, renders and transcription may need system libraries it does not install yet.
- AGPL-3.0-or-later: the page links the source it runs. Keep that link, and keep the vendored tree's license files.

## Settings

| Where | Variable | Default | What it does |
|---|---|---|---|
| Beam secret + Netlify | `CHATCUT_SSO_SECRET` | none, required | At least 32 random characters, **the same value in both places**. Signs the sign-in token, keys the session cookie and the folder ids. Changing it signs everyone out and gives everyone a new, empty workspace (old folders stay on the disk). |
| Netlify | `CHATCUT_URL` | none, required | https origin of the pod, e.g. `https://chatcut.smartvid.app` (`VITE_CHATCUT_URL` is used if this is not set). |
| Netlify | `CHATCUT_ACCESS` | `full` | `full`: SmartVideo full access (Clerk Billing `smartvideo_full_access`, or `legacy_access`). `signed_in`: any signed-in, email-verified account. |
| Pod (`app.py` env) | `CHATCUT_MAX_ACTIVE_USERS` | `2` | Editors running at once. |
| Pod | `CHATCUT_USER_IDLE_MINUTES` | `15` | Stop a person's editor this long after their last request. |
| Pod | `CHATCUT_FRAME_ANCESTORS` | `'self' https://smartvid.app https://go.smartvid.app` | Who may frame the editor (CSP `frame-ancestors`). |
| Pod | `CHATCUT_DISABLED` | off | `1`: the supervisor answers 503 to everything and starts nothing (kill switch). |

## Deploy (from your own machine: the Beam CLI needs gRPC, which cloud sessions' proxy blocks)

1. **Secret and disk.** `beam secret create CHATCUT_SSO_SECRET $(openssl rand -hex 32)`. The disk `chatcut-data` is created by the first deploy.
2. **Deploy.** From the repository root: `beam deploy apps/video-agent-studio/beam/app.py:pod`. If the image build fails on a missing library, add it to
   `apps/video-agent-studio/Dockerfile.beam`.
3. **Domain.** Point `chatcut.smartvid.app` at the pod. Beam gives a new address on every deploy, so use the same approach as
   `agentsdr.smartvid.app` (`docs/AGENTSDR_DEPLOYMENT.md`).
4. **Netlify.** Set `CHATCUT_SSO_SECRET` (same value), `CHATCUT_URL=https://chatcut.smartvid.app`, and optionally `CHATCUT_ACCESS`; add `CHATCUT_SSO_SECRET`
   to `SECRETS_SCAN_OMIT_KEYS` in `netlify.toml` if the secrets scan flags it. Redeploy the site.
5. **Stop the old pod.** The previous `openchatcut` deployment (v5, 2 CPU, 8 GiB, always on, no disk, no sign-in) is public and bills around the clock.
   Once `chatcut` works, stop it: `beam deployment stop <id>` (find it with `beam deployment list`). Its data was never on a disk.
6. **Check.** Open `#/chatcut` signed out (Unlock card), signed in without access (Unlock card), and as a customer (editor opens, first start up to a minute).
   Open it as a second customer and confirm the projects are not shared. Then `beam container list` about 3 minutes after you stop: it should be empty.

## Adding it to the menu (not done yet, on purpose)

The route, sign-in function, page and pod are wired, but ChatCut is held out of `NAV_GROUPS`. Every menu studio must have real screenshots, a hover
clip and an Academy lesson (tests in `landing-apps`, `apps-guides`, `studioAcademy`, `studioGuides`), and those can only be captured from a running
editor. Once the pod works, in this order:

1. Capture the overview and per-feature screenshots from the live editor into `public/guides/chatcut/` and register them in `src/data/guideScreenshots.json`
   (see the `smartagentsdr` entry), plus a clip in `src/data/studioClips.json` and `guideVideos.json`.
2. Copy `apps/video-agent-studio/beam/draft/askKb.chatcut.json` to `src/data/askKb/chatcut.json` (guide text; set its verification date after you test it live).
3. Add `{ id: 'chatcut', label: 'ChatCut' }` under **Editors** in `NAV_GROUPS` (`src/lib/studioRoutes.js`), the card in `src/components/AppsHub.js`, and the
   entries `agentsdr` has in `askIntents.js`, `askAcademyMap.js`, `guideRoutes.js` and the landing `appsData.js` / `studioMenu.js`.
4. Remove `chatcut` from `NOT_IN_MENUS` and `video-agent-studio` from `NOT_IN_MENUS_APPS` in `scripts/generate-studio-docs.mjs`, then run
   `npm run docs:studios`, `npm run build:ask-index`, `node scripts/build-studio-guides.mjs`, `node scripts/gen-studio-academy.mjs`, and `npm run lint`.

## Tests

- `node --test apps/video-agent-studio/beam/supervisor.nodetest.mjs`: tokens, cookies, per-person folders and ports, the pool (cap, idle, failure), HTTP and WebSocket proxying, header rewriting.
- `npx vitest run netlify/functions/__tests__/chatcut-session.test.js src/test/chatcut-page.test.js`: the sign-in function (checked against the supervisor's own verifier) and the page.
