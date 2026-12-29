# SmartReports deployment (Beam)

> **Current architecture (native studio).** SmartReports is a studio inside smartvid.app and go.smartvid.app. Each site's Netlify function (`smartreports-api`, path `/api/smartreports/v1/*`) checks the Clerk session and paid access, signs the request and calls the pod server to server at `/_api/v1/*`. There is no iframe, no third Netlify project and no Google Places key. The upstream dashboard described further down (Audits, Scouts, Settings, share pages, the shared SQLite and the 60-second iframe token) is **retired**: it is not built, started or reachable by default. Contract: `docs/SMARTREPORTS_NATIVE_STUDIO.md`. Exact steps for the Beam CLI agent: `docs/SMARTREPORTS_BEAM_HANDOFF.md`. The older sections below still describe the legacy iframe path, which keeps working until phase 2 of the contract.

## Pod settings after the change

| Name | Where | Meaning |
|---|---|---|
| `SMARTREPORTS_SSO_SECRET` | Beam secret (exists), at least 32 characters, same value as on both sites | Signs and verifies everything: the signed API (through a derived key) and the legacy token. |
| `SMARTREPORTS_SITES` | env, default `smartvid,go` | Site names the signed API accepts in `X-SR-Site`. |
| `SMARTREPORTS_UPSTREAM` | env, default `0` | `1` starts and proxies the retired upstream dashboard (rollback only; needs an image built with `WITH_UPSTREAM=1`). |
| `WITH_UPSTREAM` | Docker build argument, default `0` | `1` copies, patches and builds upstream into the image (rollback only). |
| `HOST_ORIGINS` | env | Only the legacy iframe path uses it now; the signed path ignores it. |
| `FREE_AUDIT_DIR` | env, default `/data/free-audits` | Audits, market scans, agency logos and service-name preferences, on the durable disk. |
| `UPSTREAM_URL` | env, default `http://127.0.0.1:3001` | Ignored unless `SMARTREPORTS_UPSTREAM=1`. |

The pod stays at 1 CPU (shared tier), 4 GiB and one instance, with the 5 GiB disk at `/data`. `beam/app.py` needs no change: both defaults (`0`) are set in the Dockerfile.

## Old upstream data (kept, never deleted by this change)
The upstream dashboard keeps its data on the same disk. From the Dockerfile and `apps/smartreports/src/lib/db/local-sqlite.ts`: the SQLite database is `/data/phantom-reach.db` (plus `-wal` and `-shm` files; the image links `/app/service/data` to `/data`, and upstream's default path is `./data/phantom-reach.db`), and the encryption key for its saved API keys is `/data/.phantom-reach/instance.key` (`PHANTOM_REACH_HOME=/data`). The free audit's files are separate, in `/data/free-audits/`. Nothing in this change reads, moves or deletes the upstream files, and nothing in the free audit uses them. It holds the old shared audit history and any saved keys, so treat it as sensitive.
- **Export (human, optional):** with a shell on a running pod, copy `/data/phantom-reach.db*` and the key file out (for example `beam` shell or a one-off pod mounting the same disk), or run `sqlite3 /data/phantom-reach.db .dump` for a text copy.
- **Delete (human, only after the owner approves and has an export if wanted):** remove those files by hand from `/data`. Do not remove `/data/free-audits`, which is live customer data.

SmartReports is built on the open-source [PhantomReach](https://github.com/calesthio/PhantomReach) (vendored in `apps/smartreports`, AGPL-3.0, unmodified). It is a Next.js + SQLite server with root-relative URLs and no sign-in, so it does **not** run on Netlify and cannot live under a path of the site. It runs on its own origin, as **one Beam pod shared by both sites** (smartvid.app and go.smartvid.app), and SmartVideo frames it. It follows the same pattern as SmartAgentSDR (`docs/AGENTSDR_DEPLOYMENT.md`).

```
smartvid.app  / go.smartvid.app  --(Clerk + paid check, 60 s signed token)-->  iframe -->  smartreports.smartvid.app (Netlify proxy) --> Beam pod
                                                                                                                                       gateway :3000 -> SmartReports :3001 (127.0.0.1), data on a durable disk
```

## There is no login page
1. The page (`src/components/SmartReportsPage.js` here, `src/apps/smartreports/SmartReports.jsx` in OpenHiggsBolt) asks its own site's server for a way in.
2. The server (`netlify/functions/smartreports-session.mjs`, or `app/api/smartreports/session/route.ts` in OpenHiggsBolt) checks the Clerk session and the paid access (Clerk Billing feature `smartvideo_full_access`, or `legacy_access`), then returns `https://smartreports.smartvid.app/_gate/exchange?token=…`. The token is signed for **60 seconds** with a secret only the two sites' servers and the pod share (`apps/smartreports-brand/gateway/ssoToken.mjs` is the one signer both import).
3. The frame loads it. The gateway in the pod verifies signature, audience, expiry and that the token was not used before, sets its own `HttpOnly` session cookie (12 hours) and redirects to `/audits`.
4. Every other request to the pod needs that cookie. Without it the pod answers 401. When the session ends, the frame asks the page for a new one (at most 3 times a minute).

The pod holds **no Clerk keys**. Its only secret is `SMARTREPORTS_SSO_SECRET`. Upstream's Google and other data-source keys are entered once in SmartReports' **Settings** page and kept on the durable disk. Upstream's own **AI narrative is the exception**: it reads only environment variables on the pod (`LLM_PROVIDER`, default `anthropic`, plus `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` or `GEMINI_API_KEY`); keys typed into Settings are tested but never used by it. Without one, audits still complete, with no written summary. (The free site audit's summary is separate and uses each person's own OpenAI key, below.)

## 1. Create the Beam secret
Run on a machine where you are logged in to Beam (`beam login`; the Beam CLI talks gRPC to `gateway.beam.cloud`, which the Claude Code sandbox cannot reach). Generate the value once and **keep a copy: both sites' Netlify/Next servers need the same value** (step 4).
```bash
beam secret create SMARTREPORTS_SSO_SECRET "$(openssl rand -hex 32)"
beam secret list
```
Beam secrets are shared by the whole workspace, which is why the name is specific to this app. Do not reuse a generic name.

## 2. Deploy
```bash
beam deploy apps/smartreports-brand/beam/app.py:pod
```
Run from the repository root. The build context is `apps/` and `apps/.dockerignore` lets only `smartreports` and `smartreports-brand` through. The pod: 1 CPU on the **shared** tier, **4 GiB** (Chromium, used for screenshots and Lighthouse, needs room next to the server; 2 GiB is enough only with `BROWSER_WORKER=0`), a 5 GiB durable disk at `/data`, port 3000, `keep_warm_seconds=600`. **Exactly one instance** (the data is one SQLite file): to change anything, stop the old deployment before deploying the new one (`beam deployment list`, then `beam deployment stop <id>`).

An audit keeps running **inside the server** after the request that started it returns. Closing the tab does not stop it, but the pod must stay up: if it scales to zero mid-audit, that report stays "processing" (upstream does not recover it). The 10-minute warm window covers normal audits; raise `keep_warm_seconds` if yours run longer.

## 3. Point smartreports.smartvid.app at it
A plain CNAME to Beam does not work (Beam's TLS certificate covers only its own names). Use the Netlify proxy in `apps/smartreports-brand/proxy/` (its README: put the pod address in `public/_redirects`, deploy the folder, add the domain alias and the DNS record). The hostname must stay a subdomain of `smartvid.app` so the session cookie is first-party inside the frames of both sites.

## 4. Tell both sites where it is and let them sign tokens
Set these on **both** sites, then redeploy each (they must be the **same values** on both):
- **smartvid.app (remix-new-editor, Netlify):** `SMARTREPORTS_URL=https://smartreports.smartvid.app` and `SMARTREPORTS_SSO_SECRET=<the Beam secret value>` (at least 32 characters; server-only, never `VITE_`-prefixed).
- **go.smartvid.app (OpenHiggsBolt):** the same two variables.

Without them the page says "SmartReports is not set up on this site yet" and nothing else breaks. OpenHiggsBolt also needs `SMARTREPORTS_URL` at build/run time for its CSP `frame-src`.

## 5. First-run checks
1. `curl -sI https://smartreports.smartvid.app/_gate/health` is `200` with a `content-security-policy` naming `frame-ancestors` and the SmartVideo sites.
2. `curl -s -o /dev/null -w '%{http_code}\n' https://smartreports.smartvid.app/audits` is `401`.
3. Signed in as a buyer, open `#/smartreports`: Audits opens. Signed out or without access: the Unlock button, never the service.
4. In SmartReports **Settings**, add upstream's data-source keys (Google Places is the main one) and run one audit. Then open **Free site audit** in the sidebar, audit a real business site (it needs no keys), and download a PDF with Print. Set an AI key as a Beam secret only if you want the written summary (see above).

## Cost and sleeping
Beam bills compute only while the pod runs (check Beam's pricing page; the AgentSDR doc quotes about $0.044 an hour on the shared tier at the time). The pod sleeps after 10 idle minutes and wakes on the next request in a few seconds. Nothing else wakes it.

## Limits
- **One shared workspace.** Everyone with access, on both sites, sees the same audit history and the same saved API keys. Separate workspaces per person would need changes to upstream and are not done. If the two products ever need separate data, run a second pod from the same image with its own secret and subdomain.
- The Netlify proxy cuts a response after about 26 seconds and does not proxy WebSockets. Upstream uses neither: audits return at once and the page polls.
- The single-use token list is kept in memory, so a restart forgets it; tokens live 60 seconds, which bounds the window.

## Each person's own OpenAI key (free site audit)
The free site audit writes its summary with the **signed-in person's own OpenAI key**, never a platform key. Before returning the sign-in URL, each site's server pushes that person's key to the pod over a signed, 60-second, single-use request (`POST /_gate/key`, built by `apps/smartreports-brand/gateway/keyPush.mjs`, which both sites import). On remix-new-editor the key comes from the `X-OpenAI-Key` header the page already sends (the key lives in the browser, as for the other BYOK features); on OpenHiggsBolt the server reads it from the person's encrypted account record and it never goes to the browser. The pod holds keys **in memory only** (12 hours, 500 people, nothing on disk or in logs); a restart forgets them and the next sign-in pushes it again. No key means no narrative, and the built-in summary still appears. A failed push never blocks the sign-in. No new secret or Beam setting is needed: the push is signed with a key derived from `SMARTREPORTS_SSO_SECRET`. Optional pod env: `OLLAMA_URL`, `OLLAMA_MODEL` (a local model as a keyless alternative) and `OPENAI_MODEL` (default `gpt-4o-mini`). The key travels from the site's server to the pod over TLS, through Netlify on remix-new-editor.

## Public addresses only, and request limits
The pod fetches web addresses on people's behalf, and upstream only checks that a typed address looks like a URL. Two layers keep a signed-in person from reaching the pod's own services (including `127.0.0.1:3001`), the host's metadata service or the private network:
1. **The gateway** refuses a private, loopback, link-local or non-web address (and credentials in the address) typed into New audit, before it reaches the service: `gateway/auditInput.mjs`, answering 400 with the field named.
2. **The build-time patch** adds `src/lib/public-only-fetch.ts` and `src/instrumentation.ts` to the copy of upstream, so every `fetch` in the service, and every redirect hop, is refused unless the host is public and the port is an ordinary web port (80, 443, 8080 or 8443). It fails the build rather than overwrite an `instrumentation.ts` upstream ships itself.

Known gap: in the service a name is resolved by the guard and again by the connection, so DNS rebinding can still slip past; the free audit pins the address and has none. The gateway also answers a malformed request target with 400, cuts a request body off at 10 MB (64 KB for starting an audit) and abandons a service that stays silent for 5 minutes.

## Upstream's own AI writing, per person
SmartReports' own executive summary and recommendations also use the signed-in person's OpenAI key, through a **build-time patch** (`apps/smartreports-brand/patches/per-person-openai.mjs`, applied by the Dockerfile to a copy of `apps/smartreports`; the vendored folder stays identical to upstream). The gateway deletes any `x-pr-*` header a browser sends and adds `x-pr-openai-key` on `POST /api/audit` only, from the person's own in-memory key; the patched server uses it for that audit alone. The pod never uses an environment key, OAuth token, organisation id or Codex login for AI (the image sets `LLM_PROVIDER=openai`, and no `OPENAI_API_KEY` should be set on the pod). With no saved key the audit still runs, without the AI sections. The same patch file also fixes one upstream bug: PageSpeed's Core Web Vitals check counted a measured value of 0 (a perfect layout shift) as a failure; it now passes. After every upstream update run `npm run verify:smartreports -- <clone>` (it fails if the patch no longer fits), then build the patched copy and run `node apps/smartreports-brand/patches/verify-person-key.mjs <patched build>` (two people's audits at once, a third with no key; every AI call must carry its own person's key and none the pod's).

A second build-time patch (`apps/smartreports-brand/patches/smartreports-branding.mjs`) shows the SmartReports name wherever the vendored app shows its own, in the sidebar, page titles, share image and the PDF, Word, PowerPoint and Excel exports. It has an exact match count per edit, so an upstream update that moves a string fails the build and `npm run verify:smartreports` instead of leaving the old name in a client's report.

## Optional keys and settings for the pod
**Nothing here is needed for the core audit, the free site audit or the six reports.** The pod only sees what `apps/smartreports-brand/beam/app.py` hands it: today the secret list is exactly `SMARTREPORTS_SSO_SECRET`, and the environment is `HOST_ORIGINS`. Creating a Beam secret is not enough: **to use an optional one, create the Beam secret and also add its name to `SECRETS` in `app.py` (or a fixed value to `env`) before `beam deploy`.** Do not list a name in `SECRETS` until you have created that secret, or the deploy fails. All of these are shared by everyone using the pod, off when unset, and none could be called from the sandbox. Each service's own terms and quotas apply.

| Name | Kind | What it adds | Without it |
|---|---|---|---|
| `SMARTREPORTS_SSO_SECRET` | Beam secret, **required** | Verifies the sign-in token. At least 32 characters, the same value on both sites. | Sign-in tokens cannot be verified, so nobody gets in. |
| `YOUTUBE_API_KEY` | Beam secret | Channel stats when the audited site links a YouTube channel. | Card skipped. |
| `CENSUS_API_KEY` | Beam secret | ZIP population and income (US only). Optional `CENSUS_ACS_YEAR` (plain setting). | Census figures that need no key still work, at lower limits. |
| `GEONAMES_USERNAME` | Beam secret | Nearest place and region details. | Skipped. |
| `FRED_API_KEY` | Beam secret | US unemployment and consumer sentiment. | Skipped. |
| `BLS_API_KEY` | Beam secret | Higher limits for the inflation figure. | Works with no key at lower limits. |
| `SEC_EDGAR_CONTACT` | Plain setting (not a key) | A name and an email in the form the SEC requires, to read SEC EDGAR filings. | The SEC source stays off. |
| `REMOTION_LICENSE_KEY` | Beam secret | Your company's Remotion licence for the video report. | The video page uses `free-license`. |
| `OLLAMA_URL`, `OLLAMA_MODEL` | Plain settings | An operator-run local model for the written summary. Must be reachable at a public address. | Only a person's own OpenAI key can write summaries. |
| `BROWSER_AI_MODEL_HOST` | Plain setting | Turns the optional **Browser AI** page on: one to four `https` sources, space separated. The **first** is a plain origin and is where models are downloaded from (`https://huggingface.co`, or better your own mirror); the others may be a plain origin or `https://*.name`, because a host can redirect a download to a CDN under another name (Hugging Face does: its files arrive from a `*.hf.co` host, so use `https://huggingface.co https://*.hf.co`). Nothing else is reachable from that page. | Off: the page says it is not turned on and its files are not served. |
| `BROWSER_AI_MODELS` | Plain setting (JSON) | Optional. A JSON array. An entry with a built-in model's id supplies the compiled library address that **text writing** needs (`{"id":"llm-qwen25-05b","lib":"https://…/….wasm"}`, on a host in the list above; it is code your visitors' browsers will run, so host it yourself) or `"enabled":false`. A new id must carry `task`, `engine`, `repo`, a 40-character `revision`, a permissive `licence` (Apache-2.0, MIT, BSD) and `downloadMB`; the licence is then your own statement. | Sentiment only; text writing needs the library address. |
| `OPENAI_MODEL`, `OPENAI_TTS_MODEL` | Plain settings | Model names for the summary (default `gpt-4o-mini`) and the voiceover (default `gpt-4o-mini-tts`). The key is always the signed-in person's own; there is no platform key. | Defaults. |
| `NOMINATIM_URL`, `OVERPASS_URL`, `OSM_GAP_MS` | Plain settings | Your own or a permitted OpenStreetMap server and request spacing (see "Market scan and public data"). | Public OpenStreetMap servers, light use only. |
| `FREE_AUDIT_DIR` | Plain setting | Where audits, agency logos and each person’s service names are kept (default `/data/free-audits`). | Default. |
| `BROWSER_WORKER=0` | Plain setting | Turns off Chromium (no screenshots, Lighthouse, competitor speed and phone comparison or PDF downloads; the web page’s Print button still works); 2 GiB then suffices. | Chromium on. |

## Market scan and public data
**Map servers.** Address lookups and nearby competitors use OpenStreetMap's public Nominatim and Overpass servers by default, which allow light use only. For more, set `NOMINATIM_URL`, `OVERPASS_URL` and `OSM_GAP_MS` on the pod to a server you run (or one whose terms allow it). The server must be reachable at a public address (the pod refuses private network addresses for every outside call).

The sidebar's **Market scan** and the free audit's identity, social-activity and security-grade cards call free public services (OpenStreetMap Nominatim and Overpass, US Census, BLS, Wikidata, GLEIF, GDELT, Bluesky, Mastodon, Mozilla Observatory, and SEC EDGAR when `SEC_EDGAR_CONTACT` is set to a name and email, which the SEC requires). They are cached and spaced, but they are shared public servers with their own usage policies: for heavy use, put your own Nominatim and Overpass behind them or expect rate limits. Optional keys (`FRED_API_KEY`, `GEONAMES_USERNAME`, `CENSUS_API_KEY`, `BLS_API_KEY`, `YOUTUBE_API_KEY`) add more and are off when unset. None of these could be called from the sandbox, so the first live scan is the real test.

## Video reports and downloads
A finished audit offers **Word, PowerPoint and Excel** files (built on the pod) and a **Video report** page that makes an MP4 **in the person's own browser** with Remotion's web renderer, so it uses no pod compute and stores nothing. The bundle is built in its own Docker stage. A voiceover is optional and is made on the pod with the person's own OpenAI key (`OPENAI_TTS_MODEL`, default `gpt-4o-mini-tts`, 10 an hour per person). **Remotion licence:** set `REMOTION_LICENSE_KEY` to your company licence key (default `free-license`, valid only for individuals and companies of up to three people). While rendering, Remotion's code contacts `https://www.remotion.pro` with the licence key, the page's host name and whether the render worked (no audit data); the video page's content policy allows exactly that host and no other. The visitor's browser needs WebCodecs (Chrome or Edge 94+, Firefox 130+, Safari 26+).

## Look and feel
The service is shown in the SmartVideo scheme (dark, lime accent, Inter) by a stylesheet the gateway injects into every page, so nothing in `apps/smartreports` is edited. Details and how to refresh it after an upstream update: `apps/smartreports-brand/README.md` ("The look"). Exported PDF, Word, PowerPoint and Excel reports are not themed; they use the colors under Settings > Report Branding (default: upstream's purple).

## Free site audit
The pod also serves a keyless website audit at `/_gate/free-audit` (a "Free site audit" sidebar entry), from `apps/smartreports-brand/free-audit`. It crawls a few pages of any public site and checks search visibility, security, accessibility, broken links, email domain setup, conversion, content and video, brand, local details, images and logo, customer voice (review sentiment) and public footprint (map location, nearby competitors, public records, news and social profiles from keyless public sources), and opens with a plain-English summary and proposal outline (list and safety notes in `apps/smartreports-brand/README.md`). It adds no secret and no Beam setting; finished audits are kept 60 days in `/data/free-audits` on the durable disk. Set `FREE_AUDIT=0` to turn it off. The image carries Chromium for the audit's browser layer (screenshots, Lighthouse, colour contrast), which runs as a separate, secret-less `browser` user; the pod is set to **4Gi** for it (`BROWSER_WORKER=0` skips it and 2Gi is enough). If Chromium cannot start, the audit still completes and the report's notes say the browser checks were skipped and why. First-deploy checks: confirm a report shows the **How it looks** screenshots and the **Lighthouse** card (the image installs Debian's Chromium, which could not be built or run from the sandbox; if the notes say the browser was skipped, read the pod's logs for `[browser-worker]`); run an audit of a real site and confirm the TLS and email-domain sections fill in (they use DNS, port 443 and rdap.org from the pod, none of which could be exercised from the sandbox).

## Status
**Agency logo.** A person's agency logo for the report covers is kept in the same data directory as the audits (`FREE_AUDIT_DIR`, default `/data/free-audits`) as `agency-<owner>-<w>x<h>.png|jpg`, mode 600, one per signed-in person, re-encoded on upload and removed by the person. It needs nothing new on the pod; with no data directory it is held in memory only. The name, contact, tagline and colour stay in the person's browser.

**Not deployed.** What has been checked from the sandbox: the gateway, token and theme tests, the session functions' tests, the page's tests, the app's lint and build, and a browser run (Chromium) of the built upstream behind the real gateway: sign-in handoff, an audit with no keys, the report, DOCX / PPTX / XLSX / PDF exports, Settings, and audits and saved keys surviving a restart. That run found and fixed two defects in upstream as shipped: the PDF export failed in a production build, and its data folder was outside the mounted disk (both fixed in the Dockerfile). The free site audit was also run end to end in Chromium (sidebar entry, refused private addresses, a full audit of a fixture site, history, reload, print layout, a hostile site that tried to inject script, mobile width) and its 132 tests pass. The newer parts (public-data sources, images, customer voice, summary, the per-person OpenAI key push, change detection) were tested with local fixtures and injected fakes, and the summary card was run in Chromium through the real gateway with a key pushed over `/_gate/key` and a stand-in for OpenAI. Its browser layer (screenshots, Lighthouse, colour contrast, run as a separate empty-environment user) was run through the real gateway with Chromium. **Not checked:** the free audit against real sites on the internet (the sandbox cannot reach them), the public APIs (OpenStreetMap, Wikidata, GLEIF, GDELT, Bluesky, Mastodon) and real OpenAI or Ollama calls, the Docker build and the Debian Chromium it installs (no Docker daemon in the sandbox), whether Beam honors `apps/.dockerignore`, the Beam deploy itself, the Netlify proxy, and a real Clerk sign-in handoff. Treat the first deploy as the test of those.

## Local
```bash
npm run test:smartreports-gateway
npm run verify:smartreports -- <path to a clone of upstream at the pinned commit>
```

## Hand-off to the studios on each site (Task 07)

The pod announces nothing by itself: the "Use this audit" buttons that open a studio appear only after the page around the frame answers a `smartreports:hello`. The pod takes the origins it will talk to from `frameAncestors` (the same value as its CSP `frame-ancestors`, for example `'self' https://smartvid.app https://go.smartvid.app`; only https origins, no wildcards, at most 8), so a new site needs no extra setting beyond being listed there. The message is text only and travels between the page and its frame; SmartReports and the host site stay separate programs. **Licence note for counsel:** this message boundary between separately served programs is the lowest-risk way to connect an AGPL-3.0 service to the sites around it, but I am not a lawyer; have it confirmed before relying on it. Video Pages is offered only on go.smartvid.app; smartvid.app does not announce it. Both sites also announce **Personalize with this business** (opens the Personalization modal with no media and the client form filled) and **Start a Video Outreach campaign** (adds the audited business to the Video Outreach campaign draft as a prospect, only when the website published a business email; nothing is sent).
