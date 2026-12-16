# Phantom Reach deployment (Beam)

Phantom Reach is the vendored upstream [PhantomReach](https://github.com/calesthio/PhantomReach) (`apps/phantomreach`, AGPL-3.0, unmodified). It is a Next.js + SQLite server with root-relative URLs and no sign-in, so it does **not** run on Netlify and cannot live under a path of the site. It runs on its own origin, as **one Beam pod shared by both sites** (smartvid.app and go.smartvid.app), and SmartVideo frames it. It follows the same pattern as SmartAgentSDR (`docs/AGENTSDR_DEPLOYMENT.md`).

```
smartvid.app  / go.smartvid.app  --(Clerk + paid check, 60 s signed token)-->  iframe -->  phantomreach.smartvid.app (Netlify proxy) --> Beam pod
                                                                                                                                       gateway :3000 -> PhantomReach :3001 (127.0.0.1), data on a durable disk
```

## There is no login page
1. The page (`src/components/PhantomReachPage.js` here, `src/apps/phantomreach/PhantomReach.jsx` in OpenHiggsBolt) asks its own site's server for a way in.
2. The server (`netlify/functions/phantomreach-session.mjs`, or `app/api/phantomreach/session/route.ts` in OpenHiggsBolt) checks the Clerk session and the paid access (Clerk Billing feature `smartvideo_full_access`, or `legacy_access`), then returns `https://phantomreach.smartvid.app/_gate/exchange?token=…`. The token is signed for **60 seconds** with a secret only the two sites' servers and the pod share (`apps/phantomreach-brand/gateway/ssoToken.mjs` is the one signer both import).
3. The frame loads it. The gateway in the pod verifies signature, audience, expiry and that the token was not used before, sets its own `HttpOnly` session cookie (12 hours) and redirects to `/audits`.
4. Every other request to the pod needs that cookie. Without it the pod answers 401. When the session ends, the frame asks the page for a new one (at most 3 times a minute).

The pod holds **no Clerk keys**. Its only secret is `PHANTOMREACH_SSO_SECRET`. Upstream's own Google and AI keys are entered once in Phantom Reach's **Settings** page and kept on the durable disk.

## 1. Create the Beam secret
Run on a machine where you are logged in to Beam (`beam login`; the Beam CLI talks gRPC to `gateway.beam.cloud`, which the Claude Code sandbox cannot reach). Generate the value once and **keep a copy: both sites' Netlify/Next servers need the same value** (step 4).
```bash
beam secret create PHANTOMREACH_SSO_SECRET "$(openssl rand -hex 32)"
beam secret list
```
Beam secrets are shared by the whole workspace, which is why the name is specific to this app. Do not reuse a generic name.

## 2. Deploy
```bash
beam deploy apps/phantomreach-brand/beam/app.py:pod
```
Run from the repository root. The build context is `apps/` and `apps/.dockerignore` lets only `phantomreach` and `phantomreach-brand` through. The pod: 1 CPU on the **shared** tier, 2 GiB, a 5 GiB durable disk at `/data`, port 3000, `keep_warm_seconds=600`. **Exactly one instance** (the data is one SQLite file): to change anything, stop the old deployment before deploying the new one (`beam deployment list`, then `beam deployment stop <id>`).

An audit keeps running **inside the server** after the request that started it returns. Closing the tab does not stop it, but the pod must stay up: if it scales to zero mid-audit, that report stays "processing" (upstream does not recover it). The 10-minute warm window covers normal audits; raise `keep_warm_seconds` if yours run longer.

## 3. Point phantomreach.smartvid.app at it
A plain CNAME to Beam does not work (Beam's TLS certificate covers only its own names). Use the Netlify proxy in `apps/phantomreach-brand/proxy/` (its README: put the pod address in `public/_redirects`, deploy the folder, add the domain alias and the DNS record). The hostname must stay a subdomain of `smartvid.app` so the session cookie is first-party inside the frames of both sites.

## 4. Tell both sites where it is and let them sign tokens
Set these on **both** sites, then redeploy each (they must be the **same values** on both):
- **smartvid.app (remix-new-editor, Netlify):** `PHANTOMREACH_URL=https://phantomreach.smartvid.app` and `PHANTOMREACH_SSO_SECRET=<the Beam secret value>` (at least 32 characters; server-only, never `VITE_`-prefixed).
- **go.smartvid.app (OpenHiggsBolt):** the same two variables.

Without them the page says "Phantom Reach is not set up on this site yet" and nothing else breaks. OpenHiggsBolt also needs `PHANTOMREACH_URL` at build/run time for its CSP `frame-src`.

## 5. First-run checks
1. `curl -sI https://phantomreach.smartvid.app/_gate/health` is `200` with a `content-security-policy` naming `frame-ancestors` and the SmartVideo sites.
2. `curl -s -o /dev/null -w '%{http_code}\n' https://phantomreach.smartvid.app/audits` is `401`.
3. Signed in as a buyer, open `#/phantomreach`: Audits opens. Signed out or without access: the Unlock button, never the service.
4. In Phantom Reach **Settings**, add upstream's keys (Google Places, an AI provider), run one audit, and download a PDF.

## Cost and sleeping
Beam bills compute only while the pod runs (check Beam's pricing page; the AgentSDR doc quotes about $0.044 an hour on the shared tier at the time). The pod sleeps after 10 idle minutes and wakes on the next request in a few seconds. Nothing else wakes it.

## Limits
- **One shared workspace.** Everyone with access, on both sites, sees the same audit history and the same saved API keys. Separate workspaces per person would need changes to upstream and are not done. If the two products ever need separate data, run a second pod from the same image with its own secret and subdomain.
- The Netlify proxy cuts a response after about 26 seconds and does not proxy WebSockets. Upstream uses neither: audits return at once and the page polls.
- The single-use token list is kept in memory, so a restart forgets it; tokens live 60 seconds, which bounds the window.

## Look and feel
The service is shown in the SmartVideo scheme (dark, lime accent, Inter) by a stylesheet the gateway injects into every page, so nothing in `apps/phantomreach` is edited. Details and how to refresh it after an upstream update: `apps/phantomreach-brand/README.md` ("The look"). Exported PDF, Word, PowerPoint and Excel reports are not themed; they use the colors under Settings > Report Branding (default: upstream's purple).

## Status
**Not deployed.** What has been checked from the sandbox: the gateway, token and theme tests, the session functions' tests, the page's tests, the app's lint and build, and a browser run (Chromium) of the built upstream behind the real gateway: sign-in handoff, an audit with no keys, the report, DOCX / PPTX / XLSX / PDF exports, Settings, and audits and saved keys surviving a restart. That run found and fixed two defects in upstream as shipped: the PDF export failed in a production build, and its data folder was outside the mounted disk (both fixed in the Dockerfile). **Not checked:** the Docker build (no Docker daemon in the sandbox), whether Beam honors `apps/.dockerignore`, the Beam deploy itself, the Netlify proxy, and a real Clerk sign-in handoff. Treat the first deploy as the test of those.

## Local
```bash
npm run test:phantomreach-gateway
npm run verify:phantomreach -- <path to a clone of upstream at the pinned commit>
```
