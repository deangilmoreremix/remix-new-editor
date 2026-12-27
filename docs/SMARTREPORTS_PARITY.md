# SmartReports: feature parity with upstream

SmartReports runs the upstream project (calesthio/PhantomReach, AGPL-3.0) **unmodified** as `apps/smartreports`, behind a sign-in gateway,
and adds a keyless audit and market scan next to it. This is a feature-by-feature list of what upstream offers and what the hosted
service does with it. It is written from the code in `apps/smartreports` (source commit `e3e1c62e335e8676b3d0a6149fe7f4c4b3cfe725`)
and from a route-by-route run of the built app through the real gateway on 23 December 2026.

**How to read the status column**

| Status | Meaning |
|---|---|
| **Ran** | Exercised in a real browser or request through the gateway, against local test data. |
| **Present** | The code is there and the route exists, but it was not run with live data or keys. |
| **Needs key** | Works only with the named key. Without it the module is shown as unavailable (upstream never invents data). |
| **Off** | Upstream itself turns it off or redirects away. |
| **Differs** | Behaves differently in the hosted service. |
| **Not reachable** | Part of upstream's local or agent workflow; it cannot be used on a hosted pod. |

Nothing here was run with live Google, AI or public-API data (the build sandbox cannot reach them), and the Docker image, the Beam
deploy and a real Clerk sign-in have not been run. So "Ran" means "worked against test data", not "proven in production".

## 1. Pages

| Upstream feature | Status | Notes |
|---|---|---|
| Audit history `/audits` | Ran | Lists the stored reports. |
| New audit `/audits/new` | Ran (page) / Needs key (run) | The page loads. Running an audit needs `GOOGLE_PLACES_API_KEY`. No live audit was run. |
| Report page `/audits/{id}` | Ran | Rendered from stored reports. |
| Public share page `/r/{id}` | Ran | Loads for a stored report, but behind SmartReports here: the gateway requires a signed-in session, so the link answers 401 without one. Upstream's own app lets anyone with the link open it; this deployment does not. |
| Settings `/settings` | Ran | Data-source keys page, with Save and Test. Also holds the report-branding fields. |
| Scouts `/scouts`, `/scouts/new`, `/scouts/{id}` | Off | Upstream redirects all three to `/audits`. `POST /api/scout` still exists and needs a Google Places key and scout credits. |
| Pricing `/pricing` | Off | Upstream redirects to `/audits`. |
| Sign-in callback `/auth/callback` | Differs | Upstream redirects to `/audits`. Real sign-in is done by the SmartVideo gateway, not this route. |
| Sidebar: Audits, Settings | Ran | The theme hides the "Unlimited local use" badge. The Runtime box (Database: SQLite, Runs: Local) is still shown. |

## 2. Audit data modules

| Upstream module | Status | Notes |
|---|---|---|
| Business lookup and Google profile | Needs key | `GOOGLE_PLACES_API_KEY`. |
| Competitors | Needs key | `GOOGLE_PLACES_API_KEY`. |
| Reviews | Needs key | Google Places; Yelp (`yelp_api_key`) is an extra source. |
| Intent signals | Needs key | Google Places. |
| Site speed (PageSpeed) | Needs key | `GOOGLE_PAGESPEED_API_KEY`. A build patch makes a measured Web Vital of 0 count as passing. |
| Real-user speed (Chrome UX Report) | Needs key | `GOOGLE_CRUX_API_KEY`. |
| ZIP-level Census data | Needs key | `CENSUS_API_KEY`. |
| Business enrichment and filings | Needs key | OpenCorporates token, plus the keys above. |
| Technology stack detection | Present | Reads no key. Not run on a live site. |
| Social presence scan | Present | Reads no key. Not run on a live site. |
| Revenue model and citations | Present | Reads no key. Not run on live data. |
| Coverage section ("what was and was not checked") | Present | Upstream lists unavailable modules honestly. An audit with no keys can still show a middling score, so read the coverage section. |

## 3. AI analysis

| Upstream feature | Status | Notes |
|---|---|---|
| Executive summary and recommendations | Differs | Upstream reads one OpenAI, Anthropic or Google key from the pod's environment. A build patch makes the OpenAI path use **each person's own key** from the SmartVideo API settings; with no key the narrative is skipped. Anthropic and Google providers are present but are not wired to per-person keys, so they stay off. Ran against a stand-in OpenAI server only. |
| Keys typed into Settings used by the AI | Differs | In upstream, the Settings page tests AI keys but the summary never reads them. This is unchanged. |
| Codex credentials provider | Off | The patch never falls back to a platform or Codex credential. |

## 4. Exports

| Upstream feature | Status | Notes |
|---|---|---|
| PDF `/api/report/{id}/pdf` | Ran | Returned `application/pdf` with a PDF header. |
| Word `/docx` | Ran | Returned the Word content type, a ZIP file with `word/` parts. |
| PowerPoint `/pptx` | Ran | Returned the PowerPoint content type, a ZIP file with `ppt/` parts. |
| Excel `/xlsx` | Ran | Returned the Excel content type, a ZIP file with `[Content_Types].xml`. |
| Report JSON `/api/report/{id}` | Ran | Returns the stored report. |
| Report branding (company name, logo, colours) | Present | The settings API returns these fields; the form itself was not exercised. Upstream's default brand colour is purple, so exports are not in the SmartVideo colours until the person sets them. |

## 5. API and operations

| Upstream feature | Status | Notes |
|---|---|---|
| `GET /api/health` | Ran | Returns ok. |
| `POST /api/audit` | Present | Needs a Google Places key to be useful. The gateway adds the person's OpenAI key for this call only. |
| `GET /api/reports` | Ran | Lists the stored reports. |
| `GET/PUT /api/settings`, `/api/settings/data-sources`, `/{key}`, `/{key}/test` | Ran (list) / Present | The list and settings reads were run. Save and Test calls were not run against real keys. |
| City autocomplete | Ran | Answers without a key. |
| Business autocomplete | Needs key | Returns `missing_api_key` without Google Places. |
| `POST /api/scout` | Off (UI) | The API exists; the pages are redirected away. |
| `GET /api/debug` | Off | Answers 404 unless `ENABLE_DEBUG_API=true`, which the pod does not set. |
| Audit and scout credits | Differs | The local workspace has effectively unlimited credits. The "Uses 1 audit credit" and Pro/Agency wording is upstream text and is not changed. |

## 6. Local and agent workflow

| Upstream feature | Status | Notes |
|---|---|---|
| `npm run local` quick start | Not reachable | The pod runs a production build under the gateway, not the dev workflow. |
| SQLite storage | Differs | Kept, but on one shared workspace for everyone who uses the pod, so audit history and saved keys are shared. The Dockerfile links the data folder to the durable disk (untested, since the image has not been built). |
| Coding-assistant playbook (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `.cursor/`, `.continue/`, `.aider.conf.yml`) | Not reachable | Deliberately not vendored: they would conflict with this repository's own instructions. Upstream's repository still has them. |
| Agent-run audits from local files, `output/` folder, `testing_framework/` | Not reachable | Upstream's "your assistant runs it" flow assumes a local checkout. |
| In-app Settings key management without restart | Ran | |

## 7. What SmartReports adds that upstream does not have

| Feature | Status | Notes |
|---|---|---|
| Free site audit (no keys) | Ran | Crawl, SEO, content, links, accessibility, conversion, security, brand, domain, public footprint, Lighthouse and screenshots. |
| Annotated screenshots, ROI card | Ran | |
| Word, PowerPoint, Excel exports of the free audit | Ran | |
| Video report | Ran | Real MP4 rendered in Chromium. Safari and Firefox untested. |
| Market scan (Overpass, Census, BLS) | Ran | Against stand-in services only. |
| Per-person scoping of the free audit and scan | Ran | Each person sees only their own. |
| Optional keyed extras (YouTube, Census ZIP, GeoNames, FRED, BLS) | Present | Off unless the operator sets a key. |

## 8. Known gaps to close or accept

1. No live run of any keyed upstream module. After deploy, add a Google Places key and run one real audit end to end.
2. Upstream's agent and local workflow is not part of the hosted service.
3. The shared workspace means shared audit history and saved keys for upstream's own audits.
4. Leftover upstream wording (credits, Pro/Agency, the Runtime box) is not hidden.
5. Exported reports use upstream's brand colours until set in Report Branding.
6. Anthropic and Google AI providers are not tied to per-person keys.

## Keeping this list true

Upstream updates change this list. After a sync, run `npm run verify:smartreports -- <upstream clone>` (it fails if the vendored files drift or a
build patch no longer applies) and re-check the Scouts, Pricing and Debug rows, because those are upstream's own switches.
