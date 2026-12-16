# Phantom Reach: brand, access gateway, container and Beam pod

`apps/phantomreach` is [PhantomReach](https://github.com/calesthio/PhantomReach) (AGPL-3.0), vendored **unmodified** (see its `UPSTREAM.md`).
This folder holds everything around it, so the vendored sources never change:

| File | What it is |
|---|---|
| `brand.json` | Product name, upstream commit and source link |
| `gateway/gateway.mjs`, `gateway/ssoToken.mjs`, `gateway/keyPush.mjs` | The access gate and the signed-token format. The gate lets a request through only with a session it set after verifying a 60-second token that SmartVideo's servers signed (tests: `npm run test:phantomreach-gateway`). `keyPush.mjs` is what both sites' servers call to hand a signed-in person's own OpenAI key to the pod (see "Written summary") |
| `Dockerfile`, `start.sh`, `next.config.js` | Builds the upstream app and runs it behind the gateway in one container (build context: `apps/`). `next.config.js` wraps upstream's (see "Build-time adjustments") |
| `theme/build-theme.mjs`, `theme/theme.css` | The SmartVideo look for the vendored UI. The generator reads the vendored sources and writes `theme.css`; the gateway injects it into every page (`npm run test:phantomreach-gateway` fails if it is out of date) |
| `free-audit/` | The **free site audit**: crawls a public website and checks it with no API keys (see "Free site audit" below). Its own `package.json` (cheerio, axe-core, jsdom, sharp, vader-sentiment, pixelmatch, playwright-core, lighthouse); the gateway loads it |
| `beam/app.py` | The Beam pod: `beam deploy apps/phantomreach-brand/beam/app.py:pod` |
| `proxy/` | The Netlify proxy that serves `phantomreach.smartvid.app` in front of the pod |
| `verify-upstream.mjs` | `npm run verify:phantomreach -- <upstream clone>` fails on any difference from upstream |

## Free site audit (no API keys)

Upstream's audit needs Google keys for most of its data. The free site audit does not: enter any business website at **`/_gate/free-audit`** (a "Free site audit" entry is added to the sidebar) and the
pod reads its public pages and checks them. The gateway serves it behind the same session as the rest of Phantom Reach; the vendored sources are untouched.

| Category | What it checks |
|---|---|
| Search visibility | title, description, h1/h2, canonical, language, mobile viewport, noindex, image alt text, structured data, word count, robots.txt, sitemap, favicon |
| Social presence | Open Graph and Twitter tags, the social profiles the site links to |
| Security and trust | https and the http-to-https redirect, security headers, the TLS certificate (validity, protocol), mixed content, version disclosure |
| Email and domain health | MX, SPF, DMARC, DKIM (common selectors) over public DNS; domain age and expiry from RDAP |
| Broken links | up to 45 links across the crawled pages, soft-404 detection |
| Accessibility | axe-core on the homepage inside jsdom (page scripts are never run), plus colour contrast measured in a real browser when the browser layer is on |
| Conversion | calls to action, tap-to-call, forms, contact page, chat/booking widgets, social proof, analytics and ad pixels |
| Content and video | thin pages, reading ease, keyword/title match, blog activity from the feed, copyright year, video present or not |
| Brand | logo, icons, share image, colour palette and fonts read from the site's CSS |
| Local business | name, phone, email, address, hours, map, LocalBusiness structured data |
| Images and logo | share picture size, shape and weight, logo sharpness, page images that are too heavy, in an old format or without dimensions, broken pictures (read with sharp; decode-bomb limits) |
| Customer voice | sentiment of the testimonials and quotes on the site (VADER, runs locally) and any star rating in structured data; not scored when the site shows none |
| Public footprint | the address on a map (OpenStreetMap), nearby competitors of the same kind, public records (Wikidata, GLEIF), news from the last 3 months (GDELT), and the business's public Bluesky and Mastodon profiles when the site links them. Every source is keyless, rate-limited and cached; one that is down is skipped and noted |
| Speed & performance *(browser layer)* | Lighthouse on a phone for the homepage and up to two more pages (scores, Largest Contentful Paint, layout shift, blocking time, biggest savings), page weight, request count, console errors, failed files |
| Look & mobile experience *(browser layer)* | desktop and phone screenshots, whether visitors see the content once scripts have run, sideways scrolling on a phone, small tap targets, tiny text, a call to action on the first screen |

The result is a 0 to 100 score with a letter grade, a ranked "Fix these first" list (each with how to fix it), a printable report (browser Print saves a PDF) and a JSON download.
Audits run as background jobs (the Netlify proxy cuts requests at about 26 seconds) and the page polls; finished audits are kept 60 days under `FREE_AUDIT_DIR`, and each person sees only their own.
At most 12 audits an hour and 2 running at once per person, 2 at once overall.

**Safety.** The pod fetches addresses people type in, so `free-audit/src/safeFetch.mjs` is the only way it touches the network: only http/https on web ports, no credentials in the address,
every address a host name resolves to must be public (loopback, private, link-local, the cloud metadata address and the Phantom Reach server on `127.0.0.1:3001` are refused), the connection is made to
the address that was checked, every redirect is checked again, and time and size are capped. Whatever an audited site says is shown as text, never as HTML, under a strict content policy.
`robots.txt` is honoured for every page after the homepage.

**Browser layer.** The image also carries Chromium, and `start.sh` runs a small browser worker (`free-audit/src/browser/worker.mjs`, on `127.0.0.1:3002`) that renders each audited page
at desktop and phone size, takes screenshots, runs axe-core in the real page (colour contrast) and runs Lighthouse 12 (open source, no key). The worker runs as its own `browser` user with an empty
environment and `/data` private to the `node` user: Chromium needs `--no-sandbox` in a container, so a page that broke out of it would find no secret, no saved API key and no audit data. All of its traffic goes
through a guarded proxy (`browser/proxy.mjs`) that applies the same rules as `safeFetch` to every connection the page makes, so a page cannot reach the Phantom Reach server, the worker or the private network.
If the worker is missing or fails, the audit still completes without that layer and says so in its notes. `BROWSER_WORKER=0` turns it off; the pod then needs about 2Gi instead of 4Gi.
Screenshots are stored with the audit (`<id>.assets/`), served only to their owner, and deleted with it.

**Written summary.** Every report opens with an "In plain English" card built by rules from the audit itself (no model, no key): a headline, what is strong and weak, quick wins, the services each weak area points to for an agency, and a proposal outline.
When the signed-in person has saved their own OpenAI key (in SmartVideo's API settings), their server passes it to the pod over a signed request (`POST /_gate/key`, 60-second, single-use, signed with a key derived from the same secret, so it is not a sign-in token). The pod keeps it **in memory only**
(12 hours, at most 500 people, never on disk or in a log) and uses it only for that person's own audits to write a short narrative from the scores and findings. It sees nothing else from the site and is told to treat the data as data. There is no platform key and no fallback; without a key the card still appears, without the narrative. An operator can set `OLLAMA_URL` (and `OLLAMA_MODEL`) to a local model as a keyless alternative; `OPENAI_MODEL` changes the model. The key passes through the host site's server (Netlify, or OpenHiggsBolt's server) over TLS on its way to the pod.

**Changes since last time.** An audit of a site the person has audited before compares the first-screen screenshot with the previous one and shows what percentage differs, with the differences marked.

**Not included** (deliberate): in-browser or on-pod AI models (Transformers.js, ONNX, WebLLM, llama.cpp) and OCR, because they need model downloads at runtime; OpenCV.js and MediaPipe, which do not help a website audit; video reports (Remotion has commercial licence conditions); FFmpeg; annotated-report editors (Konva, Fabric) and chart libraries (the report uses plain SVG and CSS bars and gauges); Crawlee, Scrapling, Linkinator, Pa11y, Unlighthouse and Web Vitals, whose jobs the crawler, axe-core and Lighthouse already do; and the optional keyed integrations (YouTube, PageSpeed, CrUX, Census, GeoNames, FRED, BLS, Gemini, Groq, OpenRouter, Search Console, Analytics), which upstream's Settings page and Audits already cover in part.
**Not verified against real services** from the sandbox: every public API above, the TLS, DNS and RDAP checks, and the OpenAI and Ollama calls were tested with local fixtures and injected fakes only.
Tests: `npm run test:phantomreach-free-audit` (132 tests: the fetch guard, the browser proxy, every check against fixture sites, the public-data sources, the summary and narrator, the job store and routes, and the browser worker against real Chromium where one is installed).

## Why a separate service behind a gateway

- Upstream is a Node server (Next.js 15 + SQLite) with root-relative URLs (`fetch("/api/…")`), so it cannot be part of the static site build,
  run in a Netlify function, or live under a path of the site. It runs on its **own origin**, a sibling subdomain of the sites
  (`phantomreach.smartvid.app`), the same way SmartAgentSDR does.
- Upstream has **no sign-in** and its Settings page stores API keys; audits spend Google and AI quota. So the public port is the gateway.
  Each site's server checks the Clerk session and the paid-access rule (Clerk Billing feature `smartvideo_full_access`, or `legacy_access`) and hands the
  browser a URL with a token signed for 60 seconds. The pod holds no Clerk keys, so **one pod serves both smartvid.app and go.smartvid.app**. The upstream
  server only listens on `127.0.0.1` inside the container.
- Upstream keeps one shared SQLite database per deployment. Everyone with access, on both sites, shares the same audit history and saved keys.
  Separate workspaces per person would need changes to upstream and are not done.

## The look (theme)

Upstream draws a light UI with a purple accent. `theme/theme.css` restyles it to the SmartVideo scheme (app `#050505`, panel `#0a0a0a`, card `#141414`, border `#27272a`, primary `#d9ff00`, Inter,
the repo's radii) **without editing the vendored sources**: the gateway serves it at `/_gate/theme.css` (behind the same session) and adds a `<link>` to the head of every HTML page.
It works in two layers: upstream's shadcn-style CSS variables (`--background`, `--primary`, ...) are set to the SmartVideo values, and every hard-coded light Tailwind color the vendored
sources use (`bg-white`, `text-slate-600`, the pastel badge pairs, the gradients) is remapped for the dark page. The generator finds those classes by scanning the sources, so after
updating upstream run `node apps/phantomreach-brand/theme/build-theme.mjs`; `--check` (part of `npm run test:phantomreach-gateway`) fails if a new light class has no mapping or the file is stale.
Not themed: the exported PDF / Word / PowerPoint / Excel reports (they use the colors set under Settings > Report Branding, whose default is upstream's purple).

## Build-time adjustments (the vendored folder is not edited)

- **PDF export:** upstream's PDF route fails in a production build ("Minified React error #31": Next's app router uses its own React 19 while upstream pins React 18 for the PDF renderer). The
  Dockerfile installs `react@19` and `next.config.js` serves `@react-pdf/renderer` as an external package. Verified in a browser: without it the route answers 500, with it a valid multi-page PDF.
- **Data folder:** upstream keeps its SQLite files (audits, saved keys) in `<working directory>/data`, and only the encryption key under `PHANTOM_REACH_HOME`. The Dockerfile links
  `/app/service/data` to `/data`, so everything lives on the mounted disk. Without it a restart would lose the audits and the saved keys while the key file survived.

## Deploying

Step by step (secret, deploy, proxy, DNS, the two sites' variables, first-run checks): [`docs/PHANTOMREACH_DEPLOYMENT.md`](../../docs/PHANTOMREACH_DEPLOYMENT.md).
To run the image anywhere else (any host with a persistent disk, not Netlify), build from the `apps/` folder:

```bash
docker build -f apps/phantomreach-brand/Dockerfile -t phantomreach apps
docker run -p 3000:3000 -v phantomreach-data:/data \
  -e PHANTOMREACH_SSO_SECRET=<at least 32 random characters> \
  -e HOST_ORIGINS=https://smartvid.app,https://go.smartvid.app phantomreach
```

| Variable | Meaning |
|---|---|
| `PHANTOMREACH_SSO_SECRET` | Verifies the sign-in token and signs the session cookie. At least 32 characters; the same value as on the sites. Without it the gate answers 503 and lets nothing through |
| `HOST_ORIGINS` | Comma-separated origins that may frame the service |
| `/data` volume | The SQLite databases (audits, saved keys) and the encryption key. Without a volume, everything is lost on restart |
| `GOOGLE_PLACES_API_KEY`, … | Upstream's data-source keys (`apps/phantomreach/.env.example`); they can also be entered in the service's Settings page. **The AI narrative is different:** upstream's AI provider reads only environment variables (`LLM_PROVIDER`, default `anthropic`, with `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` or `GEMINI_API_KEY`). A key typed into Settings is tested there but never reaches it (checked in the sources). Without an environment key an audit still completes, without the written summary |
| `FREE_AUDIT=0`, `FREE_AUDIT_DIR` | Turn the free site audit off, or move where its finished audits are kept (default `/data/free-audits`, on the durable disk) |

## Updating upstream

1. Clone upstream at the new commit and replace the contents of `apps/phantomreach` with it, leaving out the paths listed in `UPSTREAM.md`.
2. Update the commit in `UPSTREAM.md` and `brand.json`.
3. `npm run verify:phantomreach -- <clone>`, then build and run the upstream tests in `apps/phantomreach` (`npm ci && npm run verify:local`).
