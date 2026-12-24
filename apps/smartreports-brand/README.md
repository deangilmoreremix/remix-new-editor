# SmartReports: brand, access gateway, container and Beam pod

`apps/smartreports` is [PhantomReach](https://github.com/calesthio/PhantomReach) (AGPL-3.0), vendored **unmodified** (see its `UPSTREAM.md`).
This folder holds everything around it, so the vendored sources never change:

| File | What it is |
|---|---|
| `brand.json` | Product name, upstream commit and source link |
| `gateway/gateway.mjs`, `gateway/ssoToken.mjs`, `gateway/keyPush.mjs` | The access gate and the signed-token format. The gate lets a request through only with a session it set after verifying a 60-second token that SmartVideo's servers signed (tests: `npm run test:smartreports-gateway`). `keyPush.mjs` is what both sites' servers call to hand a signed-in person's own OpenAI key to the pod (see "Written summary") |
| `Dockerfile`, `start.sh`, `next.config.js` | Builds the upstream app and runs it behind the gateway in one container (build context: `apps/`). `next.config.js` wraps upstream's (see "Build-time adjustments") |
| `theme/build-theme.mjs`, `theme/theme.css` | The SmartVideo look for the vendored UI. The generator reads the vendored sources and writes `theme.css`; the gateway injects it into every page (`npm run test:smartreports-gateway` fails if it is out of date) |
| `free-audit/` | The **free site audit**: crawls a public website and checks it with no API keys (see "Free site audit" below). Its own `package.json` (cheerio, axe-core, jsdom, sharp, vader-sentiment, pixelmatch, playwright-core, lighthouse); the gateway loads it |
| `beam/app.py` | The Beam pod: `beam deploy apps/smartreports-brand/beam/app.py:pod` |
| `proxy/` | The Netlify proxy that serves `smartreports.smartvid.app` in front of the pod |
| `verify-upstream.mjs` | `npm run verify:smartreports -- <upstream clone>` fails on any difference from upstream |

## Free site audit (no API keys)

Upstream's audit needs Google keys for most of its data. The free site audit does not: enter any business website at **`/_gate/free-audit`** (a "Free site audit" entry is added to the sidebar) and the
pod reads its public pages and checks them. The gateway serves it behind the same session as the rest of SmartReports; the vendored sources are untouched.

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
every address a host name resolves to must be public (loopback, private, link-local, the cloud metadata address and the SmartReports server on `127.0.0.1:3001` are refused), the connection is made to
the address that was checked, every redirect is checked again, and time and size are capped. Whatever an audited site says is shown as text, never as HTML, under a strict content policy.
`robots.txt` is honoured for every page after the homepage.

**Browser layer.** The image also carries Chromium, and `start.sh` runs a small browser worker (`free-audit/src/browser/worker.mjs`, on `127.0.0.1:3002`) that renders each audited page
at desktop and phone size, takes screenshots, runs axe-core in the real page (colour contrast) and runs Lighthouse 12 (open source, no key). The worker runs as its own `browser` user with an empty
environment and `/data` private to the `node` user: Chromium needs `--no-sandbox` in a container, so a page that broke out of it would find no secret, no saved API key and no audit data. All of its traffic goes
through a guarded proxy (`browser/proxy.mjs`) that applies the same rules as `safeFetch` to every connection the page makes, so a page cannot reach the SmartReports server, the worker or the private network.
If the worker is missing or fails, the audit still completes without that layer and says so in its notes. `BROWSER_WORKER=0` turns it off; the pod then needs about 2Gi instead of 4Gi.
Screenshots are stored with the audit (`<id>.assets/`), served only to their owner, and deleted with it.

**Written summary.** Every report opens with an "In plain English" card built by rules from the audit itself (no model, no key): a headline, what is strong and weak, quick wins, the services each weak area points to for an agency, and a proposal outline.
When the signed-in person has saved their own OpenAI key (in SmartVideo's API settings), their server passes it to the pod over a signed request (`POST /_gate/key`, 60-second, single-use, signed with a key derived from the same secret, so it is not a sign-in token). The pod keeps it **in memory only**
(12 hours, at most 500 people, never on disk or in a log) and uses it only for that person's own audits to write a short narrative from the scores and findings. It sees nothing else from the site and is told to treat the data as data. There is no platform key and no fallback; without a key the card still appears, without the narrative. An operator can set `OLLAMA_URL` (and `OLLAMA_MODEL`) to a local model as a keyless alternative; `OPENAI_MODEL` changes the model. The key passes through the host site's server (Netlify, or OpenHiggsBolt's server) over TLS on its way to the pod.

**Changes since last time.** An audit of a site the person has audited before compares the first-screen screenshot with the previous one and shows what percentage differs, with the differences marked.

**Client deliverables.** A finished audit can be downloaded as a Word report, a PowerPoint deck or an Excel workbook (`free-audit/src/export/`, built with `docx`, `pptxgenjs` and `exceljs`, all MIT; owner-only, two at a time). The "How it looks" card shows
the desktop and phone first screens with **numbered markers** on the problems the browser found (images without alt text, small tap targets, tiny text, low-contrast text, sideways overflow), drawn with sharp, with a numbered key; the same pictures go into the Word and PowerPoint files.
An **ROI estimate** card (visitors, conversion rate, expected lift, close rate, sale value) works out extra enquiries and revenue in the page, sends nothing anywhere and is labelled illustrative; the Excel file carries it as live formulas.

**Market context (optional keys).** With an operator-set key on the pod the public footprint also shows YouTube channel figures (`YOUTUBE_API_KEY`, when the site links a channel), the US Census population and median household income for the business's ZIP (`CENSUS_API_KEY`, `CENSUS_ACS_YEAR`, default 2023),
the nearest named place (`GEONAMES_USERNAME`) and US unemployment, consumer sentiment and consumer-price change (`FRED_API_KEY`; the BLS inflation figure also works without `BLS_API_KEY`, with lower limits). These are shared pod settings, not per person
(SmartVideo's API settings have no slot for them). Each lookup is off without its key and says so; keys are checked for shape, travel only to their own service, and never enter a report or an error. Economic figures are cached for 12 hours.

**Business profile and the new audit form** (Task 02 of `docs/PHANTOMREACH_IMPLEMENTATION_PLAN.md`). The audit page starts from one form: website (required), and optionally business name, industry, area and radius (`cleanHint` in `audit.mjs` keeps a known industry, 1 to 25 km and plain text only). `free-audit/src/profile/extract.mjs` reads questions, booking and purchase links, photographs and headlines from the pages already crawled; `profile/build.mjs` assembles the normalised profile every report can reuse (`report.profile`, also `GET .../api/jobs/<id>/profile`): each field has a value, a source, the collection time, and an availability of found, not_found (looked for, absent) or unavailable (the check could not run). Nothing is filled in from outside the audit. Audits can be cancelled (`POST .../cancel`; the audit stops at its next step and requests already sent finish on their own), a failed homepage is retried once, and the same person asking for the same address and details within a day gets the finished audit unless they ask for a fresh one (`cacheMs`).

**Site analysis and competitor comparison** (Task 03 of `docs/PHANTOMREACH_IMPLEMENTATION_PLAN.md`). Every finding carries `collectedAt` and a `source`. `checks/experience.mjs` adds navigation, trust signals, service and town pages and internal-link advice; `checks/opportunities.mjs` adds the ten video types (evidence kept apart from suggestion), newsletter signup and email readiness. `benchmark.mjs` reads up to three nearby competitors that list a website on OpenStreetMap with a light audit (`runAudit(url, { light: true })`: three pages, page checks only, no browser, no public lookups) and builds `report.comparison`; a measure that could not be read is `not measured`, never zero. A DNS lookup that fails or a link check that times out is reported as could not be checked, not as a fault. `opts.competitors` is the number to compare (0 or `false` turns it off); `opts.competitorAudit` replaces the light audit in tests.

**Recommendations and written reasons** (Task 04 of `docs/PHANTOMREACH_IMPLEMENTATION_PLAN.md`). `free-audit/src/recommend.mjs` builds `report.recommendations` by fixed rules from the findings: eight sections, each recommendation with evidence (finding, source, time), estimated impact, effort and priority, and a service; plus strengths, weaknesses, competitive position, services and a 90-day plan. No model or key is involved. When a person's own OpenAI key or the operator's `OLLAMA_URL` model is available, `narrate.mjs` asks it for a JSON summary and short reasons for a few recommendations, and `validateAi` refuses the whole written part if it has a number, price, address or promise that is not in the audit (the rule-based list is unaffected). Nothing is bundled or downloaded; the operator is responsible for the licence of any local model they run.

**Six reports** (Task 05 of `docs/PHANTOMREACH_IMPLEMENTATION_PLAN.md`). `free-audit/src/reports/` turns one finished audit into six reports (business audit, competitor intelligence, website and conversion audit, marketing opportunities, 90-day plan, sales proposal) from a single block model: `model.mjs` reads only `report`, `report.profile`, `report.recommendations` and `report.comparison`, and `html.mjs`, `docx.mjs`, `pptx.mjs`, `xlsx.mjs` render it. Statements are marked verified (with a numbered source and the day it was read), recommendation or hypothetical; unavailable data says so. Routes: `GET /api/jobs/<id>/reports` and `GET /api/jobs/<id>/reports/<audit|competitors|website|opportunities|plan|proposal|all>.<html|docx|pptx|xlsx>` with optional `agency`, `contact`, `tagline`, `accent` and `view=1`. The web page has a strict policy with one hashed print script; PDF is that page printed. No new libraries and no credentials.

**Sales proposal and return illustration** (Task 06). `free-audit/src/proposal/` holds an editable proposal per audit: `catalog.mjs` turns the audit's own recommended services into a starting list (with Good, Better and Best and a timeline), `proposal.mjs` cleans and totals what the person types (prices start empty and a missing price is never zero), `roi.mjs` is the return illustration (plain arithmetic on seven typed numbers; empty or invalid input is missing, nothing is defaulted, every result is labelled hypothetical), `sales.mjs` writes the call questions, pitch, presentation script, objection answers, two emails and a video script from the audit's findings only, and `blocks.mjs` puts it into Report 6. Routes: `GET`/`POST /api/jobs/<id>/proposal` and `GET /api/jobs/<id>/sales.txt`. No new libraries and no credentials.

**Marketing package.** A "Marketing package" card on every finished audit (code in `free-audit/src/package/`) turns the audit's own findings into client-ready content with rules: no model, no key, no outside service. `GET /_gate/free-audit/api/jobs/<id>/package` returns it as JSON and `package.zip` as files: a Word proposal (findings, SWOT, 30, 60 and 90 day plan, three monthly packages with prices left blank, an illustrative ROI from numbers the person can change), a 30-day content calendar and blog ideas as CSV, video and sales scripts, an outreach email with follow-ups plus re-engagement, nurture and booking emails (HTML and text), two picture cards (PNG and SVG), a brand kit, a QR code of the website and a standalone audit page with no scripts. Items are marked "finding" (measured on the public site) or "recommendation" (a suggestion to edit); no number is invented and no private data is used. Everything written into a file is escaped for that format (HTML, SVG, CSV formulas, Word). A "Listen" button reads the summary aloud with the browser's own speech.

**Market scan.** "Market scan" in the sidebar (`/_gate/free-audit/market`, code in `free-audit/src/market/`) takes a town, a kind of business and a radius (2, 5, 10 or 25 km) and needs no keys. It geocodes the town (OpenStreetMap Nominatim), lists the businesses of that kind nearby (Overpass), draws a competitor map with an 8 by 8 density grid and marks the squares inside the circle that list none, flags the ones with no website, and (for US places) adds the area's demographics (US Census ACS: population, income, age mix, home values, poverty, education, purchasing power against the nation), how crowded the industry is (Census County Business Patterns, firms per head against the state), industry wages and growth (BLS QCEW), local unemployment (BLS LAUS) and, with `FRED_API_KEY`, FRED indicators. Outside the US the geography comes from GeoNames when `GEONAMES_USERNAME` is set. An optional business name is looked up in Wikidata, GLEIF and (with `SEC_EDGAR_CONTACT`) SEC EDGAR. The result is an **opportunity score** built from the listed factors ("an indicator, not a forecast"), data-driven recommendations, a prospect list as a spreadsheet-safe CSV (cells that start with `=`, `+`, `-` or `@` are neutralised) and a link from each prospect to a free site audit. Scans are background jobs, at most 10 an hour and one at a time per person, kept 60 days and shown only to their owner; every public source is spaced and cached (`public/api.mjs`) because the free servers are not for heavy use.

**Deeper site analysis.** Three more areas in every free audit, from pages already crawled: **Structured data** (JSON-LD and microdata validated per type, missing recommended properties, broken JSON, FAQ markup), **Services and products** (what the site offers, service pages, prices, offers, pricing link) and **Technology** (CMS and frameworks, CDN and host from headers, compression, outdated libraries). Extended checks: duplicate titles, descriptions and near-duplicate page text; how often the blog or feed publishes; video opportunities (explainer, demo, testimonial, a video call to action); `hreflang` validation; and the **Mozilla HTTP Observatory** grade for security headers (Mozilla runs that scan against the live site; skipped for private addresses).

**More public footprint.** Beyond the map and news, a business matched by name in Wikidata, GLEIF or SEC EDGAR gets a **Business identity** card (legal status and jurisdiction, founding date, parent and subsidiaries, listed ticker and latest annual revenue) with a note to check it is the same business; Bluesky and Mastodon profiles show **recent activity** (posts a month, average likes, replies and shares over the last 20 own posts, reposts excluded); and a **Research further** card links to Google Ads Transparency Center, Google Trends and Meta Ad Library, which have no free data feed, so they are links only and nothing is fetched.

**Search performance (Search Console export).** A card on every report reads a Queries or Pages CSV exported from the client's own Search Console (`src/ui/gsc.js`, in the browser, never uploaded): totals, the queries close to the top of page one, those on page two, ranked well but under-clicked, the most clicks, and the share of clicks that include the business name. This stands in for the Search Console API, which needs each client to sign in to Google with an approved OAuth app and is **not built**.

**Video report.** "Video report" on a finished audit opens `/_gate/free-audit/video?id=…`, which makes a short MP4 (score gauge, first screen, what is working, the top fixes, how to help, a call to action; the person can add their own name and closing line) **in their own browser** with Remotion's web renderer
(`free-audit/video/`, bundled by esbuild into `src/ui/video/video.js` while the image is built; no server compute, nothing stored on the pod). It needs WebCodecs (Chrome or Edge 94+, Firefox 130+, Safari 26+) and falls back to WebM when H.264 cannot be encoded. An optional **voiceover** is made by the pod with the person's own OpenAI key
(`POST …/voiceover`, owner-only, 10 an hour, spoken text always built from the audit itself, `OPENAI_TTS_MODEL` default `gpt-4o-mini-tts`); without a key the video is silent with the words on screen. The page has its own content policy: scripts only from our file (plus `wasm-unsafe-eval` for the MP3 decoder), inline styles
(Remotion injects them while drawing), and `connect-src` only `'self'`, `blob:` and `https://www.remotion.pro`, to which Remotion sends its licence key, the page's host name and whether the render worked (no audit data), so the licence is metered. **Licence:** Remotion is source-available under its own licence, not open source.
Set `REMOTION_LICENSE_KEY` to the operator's company-licence key; without it `free-license` is used, valid only for individuals and companies of up to three people. Verified in headless Chromium here (an H.264 MP4, and one with an AAC audio track).

**Upstream's own AI writing, per person.** SmartReports' executive summary and recommendations read one OpenAI credential from the pod's environment. `patches/per-person-openai.mjs` is applied to a **copy** of `apps/smartreports` inside the Docker build (the vendored folder stays byte-identical to upstream) so that provider takes the key

**Branding.** The vendored app calls itself by its upstream name in its sidebar, page titles, share image, report footers, the PDF, Word, PowerPoint and Excel exports, the instructions the AI writes under and the identity it fetches pages with. `patches/smartreports-branding.mjs` changes those strings to SmartReports on the same build-time **copy**, with an exact match count per edit, so it fails the build (and `npm run verify:smartreports`) if an update moves one or adds a new visible name. Code comments, the MCP server (not served here), database and key-file names and `PHANTOM_REACH_HOME` are upstream internals and are left alone. The licence files, `UPSTREAM.md` and the source link are never touched.

**Zero-value Web Vitals.** Upstream's PageSpeed tool (`src/lib/agents/tools/pagespeed.ts`) decides a Core Web Vital passes with `value ? value <= limit : false`, so a measured value of exactly 0, a perfect layout shift (CLS 0), was read as a failure and shown as one in the audit's Website Performance section. The same patch file (`patches/per-person-openai.mjs`, third edit) tests `typeof value === "number"` instead. A metric that was not measured at all still counts as not passed, and real failures still fail.

**Public addresses only.** SmartReports fetches web addresses from inside the pod, and upstream only checks that the text looks like a URL, so on a shared pod a signed-in person could point it at the pod's own services, the host's metadata service or the private network. Two layers stop that: the gateway refuses a private, loopback or non-web address typed into New audit (`gateway/auditInput.mjs`, the same rules as the free audit's fetch guard, with a 400 that names the field), and the build-time patch adds `src/lib/public-only-fetch.ts` and `src/instrumentation.ts` to the copy of upstream so that every `fetch` the service makes, and every redirect hop, is refused unless the host is public (names are resolved and every address must be public) and the port is an ordinary web port (80, 443, 8080 or 8443). One known gap: a name is resolved by the guard and again by the connection, so DNS rebinding can still slip past in the service itself; the free audit pins the address and has no such gap. The gateway also answers a malformed request target with a 400, cuts a request body off at 10 MB (64 KB for starting an audit) and gives up on a service that stays silent for 5 minutes.
of the person who started the audit from a per-request scope (`AsyncLocalStorage`), and never an environment key, OAuth token, organisation id or Codex login; `LLM_PROVIDER=openai` is set in the image. The gateway deletes every `x-pr-*` header a browser sends and adds `x-pr-openai-key` only on `POST /api/audit`, only from that person's own key in the in-memory store. With no saved key the audit still runs, with no AI.
`npm run verify:smartreports` also fails if the patch no longer fits an updated upstream. `patches/verify-person-key.mjs <patched build>` is a manual end-to-end check (two people's audits at once, a third with no key and a smuggled header, a stand-in OpenAI server): every AI call must carry its own person's key and none the pod's.

**Not included** (deliberate): in-browser or on-pod AI models (Transformers.js, ONNX, WebLLM, llama.cpp) and OCR, because they need model downloads at runtime; OpenCV.js and MediaPipe, which do not help a website audit; FFmpeg; editors for the annotated pictures (Konva, Fabric) and chart libraries (the report uses plain SVG and CSS bars and gauges); Crawlee, Scrapling, Linkinator, Pa11y, Unlighthouse and Web Vitals, whose jobs the crawler, axe-core and Lighthouse already do; Gemini, Groq and OpenRouter as extra narrators (there is no per-person key slot for them, and an operator key would break the no-platform-key rule); the Search Console, Analytics, Postmaster and YouTube Analytics APIs (each client's Google sign-in and an approved OAuth app); RankNibbler (its API was not checked, so nothing was built on a guess); and Google Trends, Google Ads Transparency Center and Meta Ad Library as data feeds (links only). Optional keys that are built: YouTube, Census, GeoNames, FRED and BLS, and upstream's Settings page covers PageSpeed and CrUX.
**Not verified against real services** from the sandbox: every public and keyed API above, the TLS, DNS and RDAP checks, and the OpenAI (summary, speech) and Ollama calls were tested with local fixtures and injected fakes only.
Tests: `npm run test:smartreports-free-audit` (285 tests: the fetch guard, the browser proxy, every check against fixture sites, the public-data sources, the summary and narrator, the job store and routes, the exports, the market-context lookups, the market scan and its store and routes, the new site checks, the public-data sources and register lookups, the Search Console reader, the video script and routes, and the browser worker and the video maker against real Chromium where one is installed).

## Why a separate service behind a gateway

- Upstream is a Node server (Next.js 15 + SQLite) with root-relative URLs (`fetch("/api/…")`), so it cannot be part of the static site build,
  run in a Netlify function, or live under a path of the site. It runs on its **own origin**, a sibling subdomain of the sites
  (`smartreports.smartvid.app`), the same way SmartAgentSDR does.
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
updating upstream run `node apps/smartreports-brand/theme/build-theme.mjs`; `--check` (part of `npm run test:smartreports-gateway`) fails if a new light class has no mapping or the file is stale.
Not themed: the exported PDF / Word / PowerPoint / Excel reports (they use the colors set under Settings > Report Branding, whose default is upstream's purple).

## Build-time adjustments (the vendored folder is not edited)

- **PDF export:** upstream's PDF route fails in a production build ("Minified React error #31": Next's app router uses its own React 19 while upstream pins React 18 for the PDF renderer). The
  Dockerfile installs `react@19` and `next.config.js` serves `@react-pdf/renderer` as an external package. Verified in a browser: without it the route answers 500, with it a valid multi-page PDF.
- **Data folder:** upstream keeps its SQLite files (audits, saved keys) in `<working directory>/data`, and only the encryption key under `PHANTOM_REACH_HOME`. The Dockerfile links
  `/app/service/data` to `/data`, so everything lives on the mounted disk. Without it a restart would lose the audits and the saved keys while the key file survived.

- **Per-person AI key:** `patches/per-person-openai.mjs` patches a copy of three upstream files during the image build (the AI key in two of them, see "Upstream's own AI writing, per person" above, and the zero-value Web Vitals fix in the third). It fails the build, writing nothing, if upstream moved the code it expects.
- **Video bundle:** a separate build stage runs esbuild over `free-audit/video` and copies only `video.js` into the image; the build tools do not ship.

## Deploying

Step by step (secret, deploy, proxy, DNS, the two sites' variables, first-run checks): [`docs/SMARTREPORTS_DEPLOYMENT.md`](../../docs/SMARTREPORTS_DEPLOYMENT.md).
To run the image anywhere else (any host with a persistent disk, not Netlify), build from the `apps/` folder:

```bash
docker build -f apps/smartreports-brand/Dockerfile -t smartreports apps
docker run -p 3000:3000 -v smartreports-data:/data \
  -e SMARTREPORTS_SSO_SECRET=<at least 32 random characters> \
  -e HOST_ORIGINS=https://smartvid.app,https://go.smartvid.app smartreports
```

| Variable | Meaning |
|---|---|
| `SMARTREPORTS_SSO_SECRET` | Verifies the sign-in token and signs the session cookie. At least 32 characters; the same value as on the sites. Without it the gate answers 503 and lets nothing through |
| `HOST_ORIGINS` | Comma-separated origins that may frame the service |
| `/data` volume | The SQLite databases (audits, saved keys) and the encryption key. Without a volume, everything is lost on restart |
| `GOOGLE_PLACES_API_KEY`, … | Upstream's data-source keys (`apps/smartreports/.env.example`); they can also be entered in the service's Settings page. **The AI narrative is different:** upstream's AI provider reads only environment variables (`LLM_PROVIDER`, default `anthropic`, with `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` or `GEMINI_API_KEY`). A key typed into Settings is tested there but never reaches it (checked in the sources). Without an environment key an audit still completes, without the written summary |
| `FREE_AUDIT=0`, `FREE_AUDIT_DIR` | Turn the free site audit off, or move where its finished audits are kept (default `/data/free-audits`, on the durable disk) |
| `SEC_EDGAR_CONTACT` | A contact the SEC requires in the User-Agent of its API (a name and an email, e.g. `SmartReports ops@example.com`). Without it SEC EDGAR is not called |
| `NOMINATIM_URL`, `OVERPASS_URL`, `OSM_GAP_MS` | The map servers for address lookups and nearby competitors. Default: OpenStreetMap's public Nominatim and Overpass servers, which allow light use only (about a call a second, no bulk work). For heavier use point these at a server you run (or one whose terms allow it) and set `OSM_GAP_MS` (pause in ms between calls to one server; `0` for your own). Only http(s) addresses are accepted. Every call still goes through the guarded fetcher, so a server on a private network address is refused: it must be reachable at a public address. |
| `YOUTUBE_API_KEY`, `CENSUS_API_KEY`, `CENSUS_ACS_YEAR`, `GEONAMES_USERNAME`, `FRED_API_KEY`, `BLS_API_KEY` | Optional free-tier keys for the free audit's market context. Each lookup is off without its key (BLS works without one). Shared by everyone using the pod |
| `REMOTION_LICENSE_KEY` | The operator's Remotion licence key for the video reports (default `free-license`, valid for individuals and companies of up to three people) |
| `OPENAI_TTS_MODEL`, `OPENAI_MODEL` | Speech model for the video voiceover (default `gpt-4o-mini-tts`) and the model for the written summary (default `gpt-4o-mini`; upstream's own AI writing uses `OPENAI_MODEL` too, default `gpt-4.1`) |

## Updating upstream

1. Clone upstream at the new commit and replace the contents of `apps/smartreports` with it, leaving out the paths listed in `UPSTREAM.md`.
2. Update the commit in `UPSTREAM.md` and `brand.json`.
3. `npm run verify:smartreports -- <clone>` (this also proves the per-person key patch still applies), then build and run the upstream tests in `apps/smartreports` (`npm ci && npm run verify:local`). Then build a patched copy, delete its `src/instrumentation.ts` (the public-only fetch guard refuses the loopback stand-in OpenAI server the check uses) and run `patches/verify-person-key.mjs` against it.
