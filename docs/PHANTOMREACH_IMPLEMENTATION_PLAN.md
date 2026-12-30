# PhantomReach (SmartReports) implementation plan and tracker

Single tracking document for the seven-task plan. The product is shipped to customers as **SmartReports**; "PhantomReach" is the upstream project (calesthio/PhantomReach, AGPL-3.0) and the file name you asked for.

**Where things stand:** Tasks 01 to 07 and the gap waves are built and merged or on their branches; see section 21.1 for the current status of every row. Sections 3, 4 and 6 are the Task 01 audit as it stood on 23 December and keep their original wording where the *Now* column says otherwise.

Audit date: 23 December 2026. Upstream pinned at `e3e1c62e335e8676b3d0a6149fe7f4c4b3cfe725`. Evidence is from reading the source in both repos and from the local runs recorded in `docs/SMARTREPORTS_PARITY.md`. Nothing here was run against live Google, OpenAI or public APIs (the build sandbox cannot reach them), and nothing has been deployed.

## 1. What exists today

Three layers, none of which should be rebuilt:

| Layer | Where | What it is |
|---|---|---|
| **A. Upstream PhantomReach** | `apps/smartreports/` (182 files, byte-identical, never hand-edited) | Local-first audit app: `POST /api/audit` pipeline, SQLite, six report-data modules, AI narrative, PDF/DOCX/PPTX/XLSX export, Settings page for keys. Changed only by build-time patches in `apps/smartreports-brand/patches/`. |
| **B. Our keyless audit ("free audit")** | `apps/smartreports-brand/free-audit/` (about 4,900 lines, 323 tests) | Crawl-based audit, public footprint, market scan, annotated screenshots, Lighthouse, exports, video report, marketing package. Runs in the same pod behind the sign-in gateway. |
| **C. SmartVideo's own studios** | OpenHiggsBolt `app/`, `src/`, `apps/video-outreach/`; remix `src/`, `netlify/functions/_personalization/` | Lead Finder, Personalization Modal, Video Outreach, Video Pages (Puck), Smart Speech, SmartSales, Scrapling/Beam discovery. Includes **an existing, separate site audit** (see 3.3). |

**AGENTS.md.** Upstream's `AGENTS.md` was read from a clone. Its rules that bind this work: audit reports are the primary workflow; **City Scout stays hidden**; local SQLite, no Supabase/Stripe/Resend/Inngest for normal use; **a missing key makes a module unavailable, never fake data**. We deliberately do not vendor `AGENTS.md`/`CLAUDE.md` (they would conflict with this repo's own instructions); this repo's `CLAUDE.md` and `AGENT_GUIDE.md` apply instead.

## 2. Existing functionality, mapped to your audit list

Status key: **Done** = built and tested locally; **Partial**; **Missing**; **Key** = needs an API key; **Paid**; **Licence** = licence condition.

| Area | Upstream (layer A) | Our keyless audit (layer B) | SmartVideo (layer C) | Overall |
|---|---|---|---|---|
| Business discovery | `tools/google-maps.ts`, `autocomplete/*` | `checks/footprint.mjs` + `public/intel.mjs` (Nominatim, Wikidata, GLEIF, SEC, GDELT, Bluesky, Mastodon) | `src/server/businessDiscovery/`, `app/api/bizintel/discovery/*`, Lead Finder | **Done** (keyless); upstream's own needs **Key** (Google Places) |
| Competitor discovery | `tools/competitors.ts` (**Key**) | `market/scan.mjs`, `public/sources.mjs` (Overpass; `checks/footprint.mjs` nearby list) | Lead Finder | **Partial**: names, distance, website only; competitors are **not audited** |
| Website crawling | none (API-based) | `crawl.mjs` (robots, sitemap, redirects, limits) | `app/api/bizintel/site-audit` (up to 8–12 pages) | **Done** |
| Performance | `tools/pagespeed.ts` (**Key**, patched zero-value fix) | `browser/lighthouse.mjs`, `checks/browser.mjs` (Chromium on pod) | `captureAuditShots` | **Done** (keyless) |
| SEO | partial | `checks/seo.mjs`, `content.mjs`, `structured.mjs` | `src/lib/bizintel/audit/runAudit.js` | **Done**; no search volume/rank (correct, cannot be measured) |
| Social | `tools/social-scan.ts` | `checks/social.mjs`, `public/intel.mjs` (Bluesky, Mastodon) | none found | **Done** (public only) |
| Reviews / reputation | `tools/reviews.ts` (**Key**: Google, Yelp) | `checks/reputation.mjs` (on-site quotes, VADER sentiment) | none | **Partial**: no third-party reviews without keys |
| Technology detection | `tools/tech-detect.ts` | `checks/technology.mjs` | partial in `runAudit.js` | **Done** |
| Enrichment | `tools/business-enrichment.ts` (**Key**: Census, CrUX, OpenCorporates) | `public/keyed.mjs`, `market/scan.mjs` (Census/BLS keyless) | `app/api/personalization/enrich-business` | **Done** |
| Offerings / pricing / offers | none | `checks/offerings.mjs` (services, products, offers, prices) | `discover-assets` (Scrapling) | **Partial**: collected, not shown as a reviewable profile |
| AI analysis | `ai/providers/*` (env-var key only; **per-person OpenAI patch** applied at build) | `narrate.mjs` (person's OpenAI key, or Ollama via `OLLAMA_URL`), `summary.mjs` (rules) | OpenAI key store | **Partial**: no Transformers.js/WebLLM; rule-based fallback exists |
| API configuration | `lib/config/provider-config.ts`, Settings page | env vars only (`YOUTUBE_API_KEY` etc.) | API modal (OpenAI, MuAPI, VideoDB, Pexels, Pixabay) | **Done** |
| Report generation | one report type: `reports/*`, `pdf/report-pdf.tsx` | one audit report page + `package/content.mjs` (proposal, plans, content) | `AuditReportView.tsx` | **Partial**: **no six-report model** |
| Exports | PDF, DOCX, PPTX, XLSX (`exports/*`, React PDF, docx, pptxgenjs, exceljs) | DOCX, PPTX, XLSX (`export/*`), proposal DOCX + ZIP (`package/render.mjs`), no PDF of our own (browser print) | none | **Partial**: not per-report; no combined package |
| Charts | none | SVG score ring/bars only | none | **Missing** (no Chart.js; upstream uses none) |
| UI | upstream's Next.js pages, themed by injected CSS | `ui/app.js` single page + market page + video page | many studios | **Done**, but **two entry points** (upstream's `/audits`, our free audit) |
| Database | SQLite (`lib/db/local-sqlite.ts`: users, reports, api_usage, widget) | JSON files on the pod disk, per person | Supabase + Clerk | **Done**; **no normalised business-profile model** |
| Tests | no unit tests in vendored copy (`testing_framework/` smoke only) | 323 node tests, gateway 22, patches 26 | many | **Done** |

Exact reusable files for tasks 02 to 07 are listed in section 5.

## 3. Findings that change the plan (Task 01 snapshot, 23 December)

*Historic: this is what the audit found before any code was written. What was done about each finding is in sections 9 to 21.*

### 3.1 Most proposed enhancements already exist
Of the Task 02 and 03 lists, only these are **missing**: a normalised **business profile** that can be reviewed before reporting, **per-competitor audits** for comparison, **per-finding source URL and timestamp**, **job cancellation/retry/partial results**, the **six-report model with a combined package and PDF**, **charts**, **Transformers.js/WebLLM**, **editable proposal pricing and a full ROI calculator** (our ROI has no margin, marketing investment or break-even), and the **links into SmartVideo studios**.

### 3.2 Libraries named in the plan versus what is installed
Do not install: **Playwright** (`playwright-core` in free-audit), **Cheerio**, **Lighthouse**, **axe-core**, **pixelmatch**, **Natural-equivalent** (our `util.mjs` keywords + VADER), **React PDF/DOCX/PptxGenJS/ExcelJS** (upstream, and docx/pptxgenjs/exceljs in free-audit), **Color Thief equivalent** (`checks/brand.mjs` reads CSS colours; `checks/images.mjs` reads image colours with sharp), **RSS Parser equivalent** (`checks/content.mjs` reads feeds). **Linkinator equivalent**: `checks/links.mjs`. **Node DNS**: `checks/domain.mjs`. Google Public DNS over HTTPS is not used, and is not needed.
Genuinely absent and **not worth adding without evidence**: Scrapling (Python; SmartVideo already has a Scrapling/Beam worker, see 3.4), Chart.js (only if a chart cannot be drawn as SVG, which it can), Transformers.js and WebLLM (Task 04).

### 3.3 Duplicate site audit in OpenHiggsBolt (decision needed before Task 07)
OpenHiggsBolt already ships `app/api/bizintel/site-audit/route.ts`, `src/lib/bizintel/audit/runAudit.js`, `src/server/bizintel/audit/*` and `AuditReportView.tsx`: a keyless, SSRF-guarded, robots-respecting audit wired to Lead Finder and Video Outreach. Our pod audit does the same job more deeply. Integration must pick one source of truth per field rather than build a third. Recommended: keep both engines; the pod is the **deep audit** for the SmartReports studio and `runAudit.js` stays the **quick prospect check** in Lead Finder. Task 07 only passes a selected lead into the pod audit and brings the results back. This is the single largest duplication risk.

### 3.4 Infrastructure already present
- **Scrapling + Beam** discovery with status, **cancel** and resume: `app/api/personalization/discover-assets/{route,status,cancel}`, `src/server/discoveryBeam*.ts`, mirrored in remix at `netlify/functions/_personalization/`. This is the existing example of progress/cancel/partial results; Task 02 should copy its job semantics, not invent new ones.
- **Beam pod for SmartReports** (`apps/smartreports-brand/beam/app.py`): one shared pod, 10-minute keep-warm, prepared but **not deployed**.
- **Auth/DB**: Clerk and Supabase in the host apps; the pod uses the signed SSO token and stores no accounts.

### 3.5 Behaviours that fail your rules today
| Rule | Gap |
|---|---|
| Source URL and collection timestamp for every verified finding | Findings carry text, severity and fix only (`util.mjs: finding()`); the package attaches one page URL, not the exact source, and no timestamp. **Missing.** |
| Unavailable data marked unavailable, not zero | Partly right (`score: null` when unmeasured; "provisional" label). Competitors, reputation and some checks still score 0 when nothing is found (e.g. Customer voice 0 with one neutral quote). **Partial.** |
| Cancellation, retries, partial results | Audits and scans are background jobs with progress, but **no cancel**, no retry of a failed source, and partial results exist only as "provisional". **Partial.** |
| Caching | Public API answers are cached in memory for an hour (`public/api.mjs`); crawl results and finished audits are not cached for repeat runs. **Partial.** |
| SSRF, size and time limits, robots | **Done**: `safeFetch.mjs`, `browser/proxy.mjs`, request caps, robots in `crawl.mjs`. |
| Do not fabricate | Rule-based text marks "finding" vs "recommendation"; ROI is labelled illustrative. **Done**, but needs an automated guard for the new reports. |
| No automatic paid fallback | **Done** (no platform key; per-person key only). |

### 3.6 Licensing
| Item | Status |
|---|---|
| PhantomReach AGPL-3.0 | Vendored unmodified, notice kept, source link in the app, credit in `THIRD_PARTY_NOTICES.md`. Both host repos are public. Network users can obtain the source from the "Source code (AGPL-3.0)" link. Any change to vendored files must also be published; patches live in the repo. **Satisfied while repos stay public; recheck if either goes private.** |
| Remotion | Company licence assumed by you; key supplied through `REMOTION_LICENSE_KEY`, otherwise `free-license`. **Unverified here.** |
| Transformers.js / WebLLM models | Not chosen. Each model has its own licence (some are non-commercial or gated); must be checked per model in Task 04. |
| Overpass/Nominatim public servers | Usage-policy limits (bulk use restricted). Configurable base URLs are not yet implemented. **Missing** (Task 02). |
| Lighthouse, axe-core, sharp, cheerio, docx, pptxgenjs, exceljs, jszip, qrcode | Permissive licences; no action. |

## 4. Status of every proposed enhancement (Task 01 snapshot, with today’s status added)

*The Status column is the Task 01 reading and is kept as it was. The **Now** column is where each row stands today (sections 9 to 21 hold the evidence).*

| # | Enhancement (your plan) | Status | Notes | Now |
|---|---|---|---|---|
| T02 | Business name + URL + industry + location + radius input | **Partial** | Audit takes a URL; market scan takes place, industry, radius, business. One form is missing. | **Done** (Task 02 form) |
| T02 | Website-only audit without Google key | **Done** | The free audit. | **Done** |
| T02 | Competitor discovery from OSM | **Done** (names/distance/website) | Not audited. | **Done**, and each competitor with a website is read lightly (Task 03) and measured for speed and phone layout (Gap A) |
| T02 | Extract name, description, industry, locations, contacts | **Done** | `checks/local.mjs`, `structured.mjs`. | **Done** (normalised profile) |
| T02 | Products, services, prices, offers | **Done** | `checks/offerings.mjs`. | **Done** |
| T02 | Photographs, product/service images, logos | **Partial** | Logo and share image only (`checks/images.mjs`, `brand.mjs`); no gallery. | **Done** in the profile (images found, logo, share picture); no gallery editor |
| T02 | Brand colours | **Done** | CSS and images. | **Done** |
| T02 | Headlines, CTAs, booking and purchase links | **Partial** | CTAs yes (`conversion.mjs`); booking/purchase links not separated. | **Done** (profile rows) |
| T02 | Testimonials, videos, social profiles, blog | **Done** | `reputation.mjs`, `content.mjs`, `social.mjs`. | **Done** |
| T02 | FAQ extraction | **Missing** | | **Done** (profile row) |
| T02 | Normalised profile with source URL, timestamp, availability | **Missing** | Core of Task 02. | **Done** (Task 02), and every finding now cites its own page and fetch time (fork 2) |
| T02 | Progress, cancellation, caching, retries, partial results | **Partial** | See 3.5. | **Done** (Task 02) |
| T02 | Configurable/self-hosted OSM endpoints | **Missing** | | **Done** (`NOMINATIM_URL`, `OVERPASS_URL`, `OSM_GAP_MS`) |
| T02 | User reviews collected data before reports | **Missing** | | **Done** (profile card) |
| T03 | Desktop/mobile performance, images, broken links, responsive, accessibility | **Done** | | **Done** |
| T03 | Navigation, trust signals, missing contact/booking/lead form/testimonials | **Partial** | Several covered inside `conversion.mjs`/`local.mjs`; navigation and trust signals not separate. | **Done** (Task 03 navigation and trust check) |
| T03 | SEO items (titles, meta, headings, sitemap, schema, alt text) | **Done** | | **Done** |
| T03 | Internal linking, duplicate/thin content, missing service/location pages | **Partial** | Duplicates and thin content yes; missing service/location pages and internal-link advice no. | **Done** (Task 03) |
| T03 | Marketing analysis (brand, content, social, video, offers, email readiness) | **Done** | `content.mjs`, `social.mjs`, `domain.mjs`. | **Done** |
| T03 | Video opportunities (ten types) | **Partial** | Boolean `videoOpportunity` plus script ideas; not classified into your ten types. | **Done** (ten types classified) |
| T03 | DNS (MX, SPF, DMARC, DKIM) with no "inbox placement" claim | **Done** | Wording to be re-checked. | **Done**, wording re-checked |
| T03 | Competitor comparison across indicators with evidence | **Missing** | Needs light audits of 3 to 5 competitors. | **Done** (Task 03 and Gap A) |
| T04 | Transformers.js / WebLLM | **Missing** | Large; hardware- and licence-dependent. | **Not built** (browser models; see 21.1) |
| T04 | Ollama optional | **Done** | `OLLAMA_URL`. | **Done** |
| T04 | Existing BYOK | **Done** | | **Done** |
| T04 | 15 recommendation outputs with evidence/impact/effort/priority/service | **Partial** | `summary.mjs` gives opportunities with priority and evidence; no effort/impact fields or video/social/email/reputation split. Rule-based fallback already exists. | **Done** (rules, Task 04), and the person can now edit them (fork 2) |
| T05 | Report 1 Comprehensive Business Audit | **Partial** | Exists as the audit page and exports; no profile section. | **Done** (Task 05) |
| T05 | Report 2 Competitor Intelligence | **Missing** | Depends on competitor audits. | **Done**, with the market scan folded in (Gap wave) |
| T05 | Report 3 Website and Conversion Audit | **Partial** | In the audit page. | **Done** |
| T05 | Report 4 Marketing Opportunity | **Partial** | `summary.opportunities`, `package/content.mjs`. | **Done** |
| T05 | Report 5 90-Day Action Plan | **Partial** | `package/content.mjs` `plans`; no effort or KPIs. | **Done**, with effort and indicators |
| T05 | Report 6 Sales Proposal | **Partial** | `package/render.mjs` `proposalDocx`; pricing not editable. | **Done** (Task 06) |
| T05 | PDF/PPTX/DOCX/XLSX per report, combined, branding, charts, HTML | **Partial** | DOCX/PPTX/XLSX of the audit, DOCX of the proposal, ZIP; **no per-report files, no PDF of our own, no charts, no agency branding**. | **Done**: per report and combined, in web page, **PDF (fork 2)**, Word, PowerPoint and Excel; agency name, contact, tagline, colour and logo; SVG charts |
| T06 | Service recommendation mapping | **Partial** | `summary.mjs` `PITCH` (18 areas), not configurable. | **Done**, and each person can rename a service and change its pitch (fork 2) |
| T06 | Editable packages, prices, retainers, Good-Better-Best | **Partial** | Three packages generated, prices left blank, not editable in the UI. | **Done** (Task 06) |
| T06 | ROI calculator with margin, investment, break-even | **Partial** | `ui/roi.js` has five inputs; missing margin, investment, break-even, annual. | **Done** |
| T06 | Sales content (discovery questions, pitch, scripts, emails, video script) | **Done** | `package/content.mjs`. | **Done** |
| T07 | Lead Finder → audit | **Done** | Audit website link in both repos' Lead Finder; fills the new-audit form only (section 14). | (see the Status column) |
| T07 | Personalization modal, image/thumbnail designers | **Done (Gap C)** | Thumbnail designer (which is also the Personalized Image Designer): done in both. Personalization modal: opens with no picture or video and its client form filled from the audit, in both. Nothing is generated. | (see the Status column) |
| T07 | Remotion audit video | **Done** | `ui/video/*`, web renderer, in the browser. | (see the Status column) |
| T07 | Smart Speech narration | **Partly (Gap C)** | Reached through the Personalization modal only: the modal's speech and overlay lines start from the website's own call to action and offer. The audit's longer video and outreach scripts stay in Sales content. | (see the Status column) |
| T07 | Video Pages (Puck) | **Partly** | OpenHiggsBolt opens Create from website with the address in the box. Remix: not offered (its picker has no such start). | (see the Status column) |
| T07 | Video Outreach, SmartSales | **Done (Gap C)** | SmartSales: done in both. Video Outreach: the audited business is added to the campaign draft as a prospect when the website published an email; nothing is sent. | (see the Status column) |

## 5. Reusable sources, by task

- **Task 02**: `free-audit/src/{crawl,audit,safeFetch,util}.mjs`, `checks/{local,offerings,brand,images,social,reputation,content,structured,footprint}.mjs`, `public/{api,intel,sources}.mjs`, `market/scan.mjs`. Job semantics to copy: OpenHiggsBolt `app/api/personalization/discover-assets/{status,cancel}`, `src/server/discoveryJobs.ts`.
- **Task 03**: `checks/*`, `browser/{render,lighthouse}.mjs`, `compare.mjs`; competitor audits reuse `runAudit` with a lower page cap.
- **Task 04**: `narrate.mjs`, `summary.mjs`, `gateway` key store; upstream `ai/providers/*`.
- **Task 05**: `export/{model,docx,pptx,xlsx}.mjs`, `package/{content,render}.mjs`, upstream `pdf/report-pdf.tsx` and `exports/*`.
- **Task 06**: `ui/roi.js`, `package/content.mjs`, `summary.mjs` (`PITCH`).
- **Task 07**: OpenHiggsBolt `app/api/personalization/leads/*`, `app/api/personalization/discover-assets/*`, `src/lib/bizintel/audit/runAudit.js`, `apps/video-outreach/src/components/{LandingPagesStudio,OutreachStudio}.js`, `.../modals/thumbnail-free/*`, `app/api/smartsales/{session,key}/route.ts`; remix `src/features/personalization/shared/personalization/*`, `src/cinegen/lib/occ/smart-speech.ts`, `netlify/functions/_personalization/*`.

## 6. Smallest practical plan for the remaining tasks (Task 01 snapshot)

*Historic: the plan as proposed on 23 December. Every task in it has since been built; section 7 and section 21.1 give the results.*

Principle: add **one data model and one report layer** on top of the existing pipeline; add no new service.

1. **Task 02 (small).**
   - Add `free-audit/src/profile/` that **assembles a normalised business profile** from data the audit already collects (no second crawl), each field `{ value, source, collectedAt, availability }`.
   - Add FAQ and booking/purchase-link extraction to `checks/offerings.mjs`/`conversion.mjs`; a small photo list to `images.mjs`.
   - Add cancel and one retry to the job store; cache a finished crawl for 24 hours by URL.
   - Add `OVERPASS_URL` and `NOMINATIM_URL` environment settings.
   - Add a single **New Business Audit** form (name, URL, industry, place, radius) and a **review profile** step before reports.
   - **No new libraries.**
2. **Task 03 (small).** Add per-finding `source` and `collectedAt` in `util.mjs: finding()`; add the missing modules only (navigation/trust signals, missing service and location pages, internal-link advice, classification of the ten video types); add **competitor light audits** (top 3 to 5 from the existing Overpass list that have a website; capped pages; same guards) and a comparison table; stop scoring "not found" as zero where the data is simply absent.
3. **Task 04 (decide first).** Ship the **structured recommendation layer** (evidence, impact, effort, priority, service) as rules, extending `summary.mjs`. Treat **Transformers.js/WebLLM as optional and last**, and only after you confirm the licence and size trade-off: browser models are large downloads, need WebGPU, and cannot be tested in this sandbox. Ollama stays optional.
4. **Task 05 (medium).** One `reports/` module with six builders over the same profile + audit + competitors + recommendations; reuse `export/*`, `package/render.mjs`; add **PDF through the existing Chromium** (print-to-PDF of the HTML report; no new PDF library) and a combined ZIP; draw charts as SVG, **no Chart.js** unless a chart type needs it.
5. **Task 06 (small).** Make packages, prices and retainers editable (stored with the audit); extend `ui/roi.js` with margin, investment, break-even and annual; make the `PITCH` map overridable per agency.
6. **Task 07 (medium, in OpenHiggsBolt first).** Thin links only: profile export to the Personalization Modal, Lead Finder → pod audit, video/thumbnail/Puck page/outreach/SmartSales deep-links with the profile as input. No new infrastructure. Port to remix afterward. Remix lists the Puck editor as a dependency (`@puckeditor/core`) but I found no Video Pages studio using it in `src/`, so confirm where Video Pages lives there first.

### Decisions I need from you before Task 02
1. **Duplicate audit (3.3):** keep both engines and link them (recommended), or retire OpenHiggsBolt's `bizintel` audit later.
2. **Transformers.js/WebLLM:** build, or defer and keep rules + Ollama + BYOK? (recommended: defer.)
3. **One entry point:** make the SmartReports free audit the main interface and hide upstream's `/audits` pages, or keep both.
4. **Chart.js:** accept SVG charts instead. (recommended)

## 7. Task tracker

| Task | Status | Verification | Commit |
|---|---|---|---|
| 01 Existing functionality audit | **Done (this document)** | Read-only. Source read in both repos; upstream `AGENTS.md` read; no tests needed. | this commit |
| 02 Business discovery and deep research | **Done (local, fixtures)** | free-audit suite 337/337 (new `test/profile.test.mjs`, 14 tests), gateway 22/22, theme check clean, Chromium run through the real gateway: form, cancel, profile card (27 rows), cached notice, fresh run, 0 px mobile overflow. Details in section 9. | this commit |
| 03 Website and marketing analysis | **Done (local, fixtures)** | free-audit suite 362/362 (new `test/analysis.test.mjs`, 25 tests), gateway and theme checks, Chromium run through the real gateway with three local competitor sites: comparison table, video opportunities, new navigation card, 0 px mobile overflow. Details in section 10. | this commit |
| 04 Free AI recommendations | **Done (rules, local model and own key; browser models deferred)** | free-audit suite 381/381 (new `test/recommend.test.mjs`, 19 tests), gateway and theme checks, Chromium run through the real gateway with a stand-in local model: Recommendations card, evidence, written reasons, 90-day plan, 0 px mobile overflow. Details in section 11. | this commit |
| 05 Six reports | **Done (local, fixtures)** | free-audit suite 402/402 (new `test/reports.test.mjs`, 21 tests), gateway and theme checks, every format re-read with its own library and converted by LibreOffice (Word 21 pages, PowerPoint 90 slides, Excel opens), the web page printed to PDF and checked on a phone-width screen, and a Chromium run through the real gateway that downloaded all 28 files and viewed and printed one. Details in section 12. | this commit |
| 06 Proposals and ROI | **Done (local, fixtures)** | free-audit suite 428/428 (new `test/proposal.test.mjs`, 26 tests), gateway and theme checks, and a Chromium run through the real gateway: edit services and prices, add a custom service, fill in the seven return numbers, save, see the labelled hypothetical results and package totals, open Report 6 as a web page, Word, PowerPoint and Excel with the edits, download the sales text and use a Copy button. Details in section 13. | this commit |
| 07 SmartVideo integration and final test | **Done (local, fixtures; thin links only)** | free-audit suite 442/442 (new `test/handoff.test.mjs`, 14 tests), gateway 23/23, theme check; OpenHiggsBolt vitest (new host-listener, handoff, Video Pages prefill and Audit-website tests; 1557 related tests pass), `tsc` only the 2 old errors; remix lint and build, new host tests; Chromium through the real gateway with the real OpenHiggsBolt and remix host components in a cross-origin frame. See section 14. | this commit |
| Gap A: competitor speed and phone layout | **Done (local, fixtures)** | free-audit suite 461/461 (new `test/benchmark-browser.test.mjs`, 19 tests, 6 of them in real Chromium), Chromium run through the real gateway with fixture competitors. Details in section 15. | this commit |

## 8. Known limitations of the Task 01 audit
- No live run against Google, OpenAI or public APIs; no Docker, Beam, Netlify proxy or real sign-in.
- OpenHiggsBolt and remix-new-editor were read by file search and the first lines of key files; I did not run the Lead Finder, Personalization or Video Pages studios.
- The OpenHiggsBolt full `next build` has not been run.
- "Done" means built and tested locally against fixtures, not proven in production.

## 9. Task 02 record

**Existing functionality reused:** the crawler and every check (`crawl.mjs`, `checks/*`), the guarded fetcher and public API client (`safeFetch.mjs`, `public/api.mjs`), the footprint check and `INDUSTRIES` list (`public/sources.mjs`), the job store and routes (`routes.mjs`), the audit page (`ui/app.js`). No new libraries and no new services.

**New functionality:**
- `profile/extract.mjs`: frequently asked questions (JSON-LD FAQPage and question-style `details`), booking links, purchase links, photographs and headlines, read from the pages already crawled (no extra requests; unsafe links and tiny, icon, inline and SVG images are dropped).
- `profile/build.mjs`: the normalised business profile, attached as `report.profile` (also `GET .../api/jobs/<id>/profile`). Every field has a value, a source (a URL, or "entered by you"), the collection time and an availability of `found`, `not_found` or `unavailable`. `REPORT_VERSION` is now 4.
- A new audit form: website (required) plus optional business name, industry, area and radius (1 to 25 km). They steer the OpenStreetMap lookup, so a website-only audit still works without them.
- Cancel (`POST .../cancel`), one retry of a failed homepage, and a one-day per-person cache with a "Run a fresh audit" button.
- `public/osm.mjs`: `NOMINATIM_URL`, `OVERPASS_URL` and `OSM_GAP_MS` choose the map servers (public servers by default).
- A "Business profile" review card at the top of every finished report.

**APIs and libraries:** OpenStreetMap Nominatim and Overpass (no key), cheerio (already installed). No credentials needed.

**Changed files:** `free-audit/src/{audit,routes}.mjs`, `checks/footprint.mjs`, `public/{api,sources}.mjs`, `ui/{app.js,app.css}`, new `public/osm.mjs`, `profile/{extract,build}.mjs`, `test/profile.test.mjs`, `test/browser-audit.test.mjs` (version 4), the brand README, `docs/SMARTREPORTS_DEPLOYMENT.md`, the studio guide `smartreports.json`.

**Known limitations:**
- Source URL and collection time are per profile field. Per-finding source and time on the scored findings is Task 03.
- Competitors are still names, distances and websites from OpenStreetMap; auditing each competitor is Task 03.
- A self-hosted Nominatim or Overpass must be reachable at a public address: the guarded fetcher refuses private network addresses and no allow-list was added.
- Cancelling stops the audit at its next step. Requests already sent finish within their own time limits.
- The same-address cache is per person and lasts a day; a different set of details counts as a different audit.
- Nothing ran against live OpenStreetMap or any live site. Docker, Beam, the Netlify proxy and a real sign-in are still unrun.

## 10. Task 03 record

**Existing functionality reused:** the crawler and all earlier checks, `runAudit` (reused for the light competitor audits), the footprint check's OpenStreetMap competitor list, the guarded fetcher, `summary.mjs` service mapping, the audit page. No new libraries, services or keys.

**New functionality:**
- **Per-finding source and time:** `finding()` takes an optional source; the audit stamps every finding with the collection time and, where a check names none, the address it read (DNS records and public sources are described in words). The fix list carries them too. `REPORT_VERSION` is now 5.
- **`checks/experience.mjs` (Navigation, trust and structure, weight 8):** menu size and contact link, menu on inner pages, six trust signals, services without a page of their own, a page for the town the business is in, generic link wording, inner pages that link to nothing.
- **`checks/opportunities.mjs` (Marketing opportunities, not scored):** the ten video types (on the site / opportunity / not applicable, with evidence kept separate from the suggestion), newsletter signup, email readiness.
- **`benchmark.mjs`:** up to three nearby competitors with a website (never the audited site, a social or directory page, or a duplicate host) get a light audit (`light: true`: three pages, page checks only, no browser, no public lookups), compared on ten measures with partial results, a 60 s stage limit and cancellation. Competitor addresses come from OpenStreetMap tags and go through the guarded fetcher, so private addresses are refused.
- **Absent data is not zero:** a DNS lookup that times out or is refused is "could not be checked" (not a failed SPF or DMARC); a link check that times out is "not verified" (not broken); a measure a competitor's site did not give is "not measured" and left out of the ranking. The email records say they show nothing about inbox placement.
- UI: provenance lines, a "How you compare" card, a video opportunities table.

**APIs and libraries:** OpenStreetMap (already used), cheerio and pixelmatch (already installed). No credentials.

**Changed files:** `free-audit/src/{audit,benchmark,summary,util}.mjs`, `checks/{domain,links,experience,opportunities}.mjs`, `ui/{app.js,app.css}`, `test/{analysis,audit,browser-audit}.test.mjs`, the brand README, the studio guide `smartreports.json`.

**Known limitations:**
- Competitors are read without a browser, so speed and mobile layout are not compared; a competitor's site that draws its content with JavaScript reads as thin.
- Only competitors that list a website on OpenStreetMap can be compared; coverage varies by area, and the list is a sample, not a market survey.
- "No page for a service or town" means none among the pages crawled (up to 8) and the links on them.
- Findings from the browser layer (speed, look) carry the homepage as their source; a few older checks give the homepage as the source for site-wide findings.
- Not changed in this task: the six reports, editable proposals, local AI. No review of Transformers.js or WebLLM yet.
- Nothing ran against live OpenStreetMap or any real competitor site. Docker, Beam, the Netlify proxy and a real sign-in are still unrun.

## 11. Task 04 record

**Existing functionality reused:** `summary.mjs` (headline, service mapping `PITCH`, now exported), `narrate.mjs` (OpenAI with the person's own key, optional Ollama, no platform key and no fallback), the job store's written-summary hook, the per-finding source and time from Task 03, the competitor comparison, the impact formula from the fix list (moved to `util.mjs` and shared).

**New functionality:**
- **`recommend.mjs`:** `report.recommendations`: eight sections (website, SEO, video, social, content, reputation, email, brand), each recommendation with its action, evidence (finding text, source address, collection time), estimated **impact**, **effort** and **priority** (a fixed matrix: high impact with low or medium effort first), and the **service** that would carry it out. Also strengths and weaknesses with their evidence, advantages and disadvantages against the competitors that were read (stated exactly, including when level with some), prioritised services, a 90-day plan with a measure for each task (never an invented target), and a note when there is nothing to compare. Pure and deterministic.
- **Model output is checked** (`validateAi` in `narrate.mjs`): the model is asked for JSON (`summary` plus a one-sentence `why` for up to five recommendation ids we list). The answer must have the expected shape; unknown ids are dropped; a number that is not in the audit, a price, a web or email address that is not in the audit, or a promise of results (guarantees, "will double revenue", rankings) causes the written part to be left out with a note, and the rule-based recommendations stand. Plain text answers are accepted as a summary and checked the same way.
- The model sees only the audit's facts and the top eight recommendations, never the page text. Cancelling an audit cancels the model request.
- UI: a Recommendations card (strengths, weaknesses, competitive position, services, each recommendation with chips and expandable evidence, written reasons, the 90-day plan).

**APIs and libraries:** none new. Optional: OpenAI (the person's own key) or Ollama (`OLLAMA_URL`, `OLLAMA_MODEL`, operator-run). No credentials are needed for the recommendations.

**Models and licences:** nothing is bundled or downloaded. A person's OpenAI use falls under their own OpenAI terms. A local model is chosen by the operator; the default name `llama3.2` is only a default: its licence (Meta's Llama community licence, with its acceptable-use policy and size conditions) and any other model's licence must be checked by whoever runs it.

**Changed files:** new `free-audit/src/recommend.mjs`, `test/recommend.test.mjs`; `narrate.mjs`, `summary.mjs`, `routes.mjs`, `audit.mjs`, `util.mjs`, `ui/{app.js,app.css}`, the brand README, the studio guide `smartreports.json`.

**Known limitations:**
- **Transformers.js and WebLLM are not built** (your plan item for browser models). They need model downloads of hundreds of megabytes to gigabytes, WebGPU hardware and a licence check per model, and cannot be run or tested in this sandbox. Download progress and unsupported-hardware detection belong to that work and do not exist here. The facts-only, validated pipeline is ready for it to plug into.
- Impact, effort and priority are estimates from fixed tables, not measured outcomes. Effort is by area (with a rule for rebuild-sized fixes), so a particular fix may be easier or harder.
- The validator cannot prove a model sentence is true; it blocks numbers, prices, addresses and promises that are not in the audit, but a model could still misstate a finding in words. The text is labelled as written by a model, to check before sending.
- The marketing package (`package/content.mjs`) still builds its own 30/60/90 plan and SWOT; Task 05 will make the reports and exports read the shared recommendations instead.
- Nothing ran against live OpenAI or a real local model; the Chromium run used a stand-in. Docker, Beam, the Netlify proxy and a real sign-in are still unrun.

## 12. Task 05 record

**Existing functionality reused:** the audit report, `report.profile` (Task 02), `report.recommendations` and its 90-day plan (Task 04), `report.comparison` (Task 03), the saved first-screen screenshots, the job store and its owner checks, the `docx`, `pptxgenjs`, `exceljs` and `sharp` libraries already in the package. The old one-file exports (`/export.docx|pptx|xlsx`) are unchanged.

**New functionality:**
- **One shared model** (`src/reports/model.mjs`): `buildReports(report, { agency, images })` returns the six reports (Business Audit, Competitor Intelligence, Website and Conversion Audit, Marketing Opportunity, 90-Day Action Plan, Sales Proposal), each a list of sections made of a few block types (paragraph, list, table, key-value rows, chart, image, colour palette). There is no second collection pipeline: the model only reads what the audit already holds.
- **Evidence rules built in:** every statement is marked verified, recommendation or hypothetical. Every verified statement carries at least one numbered source (address or record, what it covers, the day it was collected), and each report ends with its own Sources table. Fields that were not found say "Not found on the site", fields that could not be checked say "Could not be checked", competitor measures that were not read say "not measured"; nothing becomes a zero.
- **Five formats from the one model:** web page (`html.mjs`: responsive, print stylesheet, one hashed script for the print button, strict policy, pictures embedded), Word (`docx.mjs`), PowerPoint (`pptx.mjs`, long sections split over slides), Excel (`xlsx.mjs`, one sheet per report plus a cover) and PDF by printing the web page. SVG charts (`charts.mjs`: score ring, bars by area, you-against-competitors) are drawn as pictures in Word and PowerPoint. Chart.js was not added.
- **Branding:** cover pages carry the business (its own colours from the site) and the agency (name, contact, tagline, accent colour typed by the person, kept in their browser and sent with each download link; cleaned to length and a valid colour on the service).
- **Individual and combined downloads:** `GET /api/jobs/<id>/reports` and `GET /api/jobs/<id>/reports/<audit|competitors|website|opportunities|plan|proposal|all>.<html|docx|pptx|xlsx>`, owner-only. UI: a Reports and downloads card with View / PDF (filled), Word, PowerPoint and Excel for each report and for the complete package.
- **Shared plan:** the marketing package's 30/60/90 plan (`package/content.mjs`) now reads the same recommendations plan, so the package and the reports can no longer disagree.

**APIs and libraries:** none new. No credentials. Nothing is fetched while building a report.

**Changed files:** new `free-audit/src/reports/{model,charts,html,docx,pptx,xlsx,index}.mjs`, `test/reports.test.mjs`; `routes.mjs`, `package/content.mjs`, `ui/app.js`, `ui/app.css`, `test/package.test.mjs`, the brand README, the studio guide `smartreports.json`.

**Known limitations:**
- **Report 6 is a baseline here:** package prices are blank placeholders ("[set by you]") and the return-on-investment section tells the person to enter numbers. Editable pricing, Good-Better-Best packages and the calculator are Task 06.
- PDF is the browser's own print of the web page (a server-side PDF would need a second rendering path). The print stylesheet was checked in Chromium (a 30-page PDF for the whole package).
- Excel files hold the numbers behind each chart as tables, not drawn charts. Word and PowerPoint files were opened with LibreOffice, not Microsoft Office or Keynote.
- The agency's logo is not supported (only a name, contact line, tagline and colour), because adding a logo would mean uploading and storing a picture.
- Competitor prices are not collected, so the competitor report says so instead of comparing prices.
- Everything ran on fixtures: no live OpenStreetMap or real competitor sites.

## 13. Task 06 record

**Existing functionality reused:** the recommendations and their `service` names, the 90-day plan, the six-report model and its Report 6 (Task 05), the job store with its owner checks and saved files, the report download routes, the agency name and contact the person already types for the reports. The older marketing-package ROI card (`ui/roi.js`, `package/content.mjs`) is untouched.

**New functionality** (`free-audit/src/proposal/`):
- **Service recommendation mapping** (`catalog.mjs`): the audit already ties each recommendation to the service that covers it, so the services come from there, with the actions they cover as proposed deliverables and the reasons they were suggested. Every field is editable afterwards; the person can add custom services and remove or switch off any suggested one. Good, Better and Best start as the first two, four and all services, and the timeline starts as the three stages of the 90-day plan.
- **Proposal** (`proposal.mjs`): what the person typed is cleaned (lengths, control characters, one-time or monthly, prices from zero to ten million kept to cents, unique ids, only existing services in a package, at most 20 services, 8 deliverables each, 12 timeline rows) and saved with the audit. What the audit recommended is worked out again each time and never stored. Package totals add the one-off and monthly parts separately; a service with no price is counted as "price not set", never as zero.
- **Return illustration** (`roi.mjs`): the seven inputs (monthly visitors, current and target conversion rate, closing rate, average transaction value, gross margin, marketing investment), one-off or monthly investment, five currencies. Results: additional leads and sales a month, hypothetical monthly and yearly revenue, gross contribution, first-year investment and net, return on investment, sales and leads needed to break even, the conversion rate that would just cover the cost, and months to recover a one-off cost. An empty or invalid input is missing (never zero), nothing is defaulted, a partly filled form lists what is still needed, and bad scenarios (a target below the current rate, zero margin, a break-even rate over 100%) get a plain warning. Every result is labelled Hypothetical, with all assumptions listed.
- **Sales content** (`sales.mjs`): discovery call questions, a personalized pitch, an audit presentation script, objection handling, an outreach email, a follow-up email and a video script, built only from this audit (its score, top findings, strengths, comparison where one was made) and the services in the proposal. Placeholders ("[Your name]", "[Their first name]") are used instead of invented names; a sentence is left out when its fact is missing; there are no statistics, promised results or claims about the business beyond what was measured.
- **Report 6** now reads the saved proposal: packages with real prices, services in detail, optional monthly services, the return illustration, the saved timeline, the client's name and notes. Without a proposal it is the blank-price baseline from Task 05.
- **Routes:** `GET` and `POST /api/jobs/<id>/proposal` (owner-only; POST needs the same request header as other writes, JSON, up to 64 KB) and `GET /api/jobs/<id>/sales.txt`. **UI:** a Sales proposal card after Reports and downloads, with Save and update, a reset to the audit's suggestions, and a Copy button on each sales section.

**APIs and libraries:** none new. No credentials. Nothing is fetched.

**Changed files:** new `free-audit/src/proposal/{roi,catalog,proposal,sales,blocks}.mjs`, `test/proposal.test.mjs`; `reports/model.mjs`, `routes.mjs`, `ui/app.js`, `ui/app.css`, the brand README, the studio guide `smartreports.json`.

**Known limitations:**
- Prices, conversion rates and every other number are the person's own. The audit cannot know a business's visitors, closing rate or margin, so the illustration is only as good as what is typed, and it is labelled that way.
- The suggested billing (one-time or monthly) is a guess from the service's name; it is one dropdown to change.
- Good, Better and Best are a starting split, not a recommendation of what to charge.
- One proposal per audit; there are no saved templates across audits.
- The sales text is a starting draft. It is not reviewed by a model; a person should read it before sending.
- Everything ran on fixtures. Real OpenAI, live public sources and the usual deployment steps are untested.

## 14. Task 07 record

**Existing functionality reused:** the SmartSales briefing slot and deep link (`src/lib/smartsales/briefing.ts`, `smartsalesLinks.js`, SmartSales' own plan check), the thumbnail designer's `personalization` input, the Video Pages picker's Create from website flow, Lead Finder's existing rows, the `smartreports:reauth` frame-message pattern, the gateway's sign-in exchange, the saved proposal and recommendations from Tasks 04 and 06, and the audit video already rendered in the browser. Nothing in the studios was rebuilt, and no second audit engine, renderer, database table or deployment was added.

**New functionality:**
- **Pod** (`free-audit/src/handoff.mjs`, `ui/handoff.js`, `routes.mjs`, `ui/app.js`, `gateway.mjs`): `GET /api/jobs/<id>/handoff` (owner only) returns a text-only record: business name and https address, up to 12 sourced facts, up to 4 brand colours, an https logo address, services, offers, calls to action, the top five recommendations with one piece of evidence each, and saved proposal packages (price null when unpriced). A "Use this audit" card shows Create personalized video (the in-service video report page) and Create outreach message (jumps to Sales content) always, and Practice sales pitch, Create personalized thumbnail and Create video page only when the host announced them. The frame posts `smartreports:hello` to each https origin in `frameAncestors` (never `'*'`); a host answers `smartreports:host` with its actions; a click posts `smartreports:handoff` to that origin only. `?audit=&name=&place=` on the sign-in address makes the gateway land on `/_gate/free-audit?url=…` with the form filled in (nothing starts).
- **Host module** (`src/lib/smartreports/handoff.ts`, identical in both repos): validates source window, origin, type, version, size (24,000 characters) and every field (caps, control characters stripped, unknown keys dropped, https only, prototype keys ignored), maps a handoff to a SmartSales briefing (found facts `discovered`, recommendations `assumed`) and to thumbnail personalization, and holds a one-use session slot.
- **OpenHiggsBolt host:** listener in `SmartReports.jsx` (hello reply to the frame origin, ten handoffs a minute, a notice line); Practice sales pitch goes through SmartSales AI's own entitlement check; Create personalized thumbnail fills the one-use slot and asks the shell to open Thumbnail Studio; Create video page opens Video Pages on Create from website with the address in the box (nothing is read until Read my website is pressed); Lead Finder's guided step gets an Audit website link.
- **Remix host:** the same listener in `SmartReportsPage.js`; it offers Practice sales pitch (briefing saved, SmartSales opens and asks for its own plan) and Create personalized thumbnail (designer opens with the business as its personalization), not Video Pages (see limits); Lead Finder rows with a website get an Audit website button.
- Ported separately into each repo; `smartsalesLinks.js` and `smartsalesContext.ts` differ between the repos and were edited in place, not copied.

**APIs and libraries:** none new. No credentials. The message between the frame and the host is the only channel; no server-to-server call was added.

**Changed files:** pod (both repos, identical): `free-audit/src/{handoff.mjs,routes.mjs}`, `src/ui/{handoff.js,app.js,index.html}`, `gateway/{gateway.mjs,gateway.test.mjs}`, `free-audit/test/handoff.test.mjs`, brand README. OpenHiggsBolt: `src/lib/smartreports/handoff.ts`, `src/apps/smartreports/SmartReports.jsx`, `src/apps/video-pages/{LandingPagePicker.tsx,LandingPagePickerModal.tsx}`, `src/apps/thumbnail-studio/ThumbnailStudio.tsx`, `src/shared/personalization/guided/{SmartReportsAuditAction.tsx,StepFindBusiness.tsx}`, `src/lib/smartsales/briefing.ts`, `src/lib/smartsalesLinks.js`, tests under `tests/smartreports/` and beside the components, `docs/features/studio/smart-reports.md`. Remix: `src/lib/smartreports/handoff.ts`, `src/components/{SmartReportsPage.js,LeadFinderStudio.js}`, `src/lib/smartsales/briefing.ts`, `src/lib/smartsalesLinks.js`, tests, `src/data/askKb/smartreports.json` and the generated catalogs, `docs/SMARTREPORTS_DEPLOYMENT.md`.

**Licensing:** no upstream source was copied into either host. SmartReports and the sites stay separate programs that exchange one text-only message across an iframe, which is the lowest-risk design for an AGPL-3.0 service next to proprietary sites. This needs confirmation by counsel; it is not legal advice. Remotion needs your company licence key (`REMOTION_LICENSE_KEY`); the video stays inside SmartReports.

**The 13-step acceptance test** (everything ran against local fixtures; no live services):

| # | Step | Result |
|---|---|---|
| 1 | Enter a business website | **Verified** in Chromium through the gateway, including a prefilled form from a Lead Finder link. |
| 2 | Discover and review business information | **Verified** (Business profile card, 27 rows with source, time and availability). |
| 3 | Discover competitors | **Verified on fixtures** (OpenStreetMap stand-in); live coverage varies by area. |
| 4 | Website and marketing analysis | **Verified on fixtures** (crawl, browser, Lighthouse, DNS, TLS stand-ins). |
| 5 | Review verified weaknesses | **Verified** (findings carry source and time). |
| 6 | Review recommended services | **Verified** (rule-based, evidence behind each). |
| 7 | Generate the six reports | **Verified** (Task 05: each file re-read with its own library and converted). |
| 8 | Personalized sales proposal | **Verified** (Task 06). |
| 9 | Customize pricing and ROI | **Verified** in Chromium (Task 06). |
| 10 | Personalized audit video with existing video creation | **Partly:** the MP4 renders in the browser with Remotion (verified earlier in Chromium). It is not passed to another studio, because nothing hosts it. Your Remotion licence key is untested. |
| 11 | Interactive Video Page | **Partly:** OpenHiggsBolt opens Video Pages with the address ready (host message reached in Chromium; the picker prefill verified in a component test). No page is built or saved automatically. Remix does not offer it. |
| 12 | Personalized outreach message | **Verified inside the service** (Sales content: outreach and follow-up emails, scripts). **Gap C:** the business can also be added to the Video Outreach campaign draft as a prospect (verified in Chromium in both hosts); the message text itself is not copied into Video Outreach. |
| 13 | SmartSales practice scenario | **Verified up to the handoff:** the briefing is saved and SmartSales AI is opened for the business in both hosts (Chromium with the real host components); SmartSales' own page was not run with it. |

The audit and report workflow itself (steps 1 to 9, and the video) needs no API key, no third-party account and no paid AI. Reaching it through SmartVideo is different: the hosted service sits behind the host's sign-in and full access (`SmartReportsPage.js` / `SmartReports.jsx` open it only for a signed-in person with access), so a person needs a SmartVideo account to use it there. The optional OpenAI summary and voiceover use each person's own key.

**Known limitations:**
- No screenshot or video file travels to another studio: the pod's files are behind sign-in and nothing hosts the MP4. Video Pages starts from the business address and the person builds the page from there.
- Closed in Gap C (section 17): the Personalization modal, the image designer (it is the thumbnail action), Smart Speech lines and Video Outreach. Still not offered: Video Pages in the remix repo (its picker has no Create from website start; building one would rebuild a studio).
- A Video Pages "Create video page" button shows only on the OpenHiggsBolt site; smartvid.app does not announce it.
- Each action is entitled by the studio it opens; a person without that plan sees that studio's own prompt.
- Everything ran on fixtures; the real host pages were exercised with a stand-in for the Clerk and entitlement layer. Docker, Beam, the Netlify proxy and a real Clerk sign-in are untested.

## 15. Gap A record: competitors compared on speed and phone layout

**Gap:** competitors were read with the light audit only (three pages, no browser), so the comparison table said speed and mobile layout were "not compared".

**Existing functionality reused:** the browser worker (`browser/worker.mjs`, `render.mjs`, the guarded forward proxy `proxy.mjs` that refuses every non-public address, the client's single queue), `benchmark.mjs` (competitor picking, per-site and stage deadlines, cancellation), the comparison table, the recommendations and the six-report model that already read `report.comparison`.

**New functionality:**
- **A light probe** (`probeBoth` in `render.mjs`, `POST /v1/probe` on the worker, `render.probe(url)` on the client). It takes no screenshots and runs no axe or Lighthouse. Desktop size: the load-event time, the bytes that came over the network (Chromium's own transfer sizes) and the number of requests of the first page. Phone size: viewport tag, sideways scrolling, tap-target size and tiny text. One load each, so a figure is a sample, not an average. It runs behind the same guarded proxy as every render, so a competitor address (which comes from OpenStreetMap tags written by strangers) cannot reach a private address, and nothing from the page except these numbers is returned.
- **Four new measures** in the comparison table, after the original ten (which are unchanged): page load time (desktop), data downloaded by the first page, requests made by the first page (lower is better for all three), and a phone layout score out of 100 (viewport tag 40, no sideways scroll 40, tap targets 20, scaled to what could be measured). Figures close together (within 20 % or 400 ms for load time, 15 % or 60 KB for data, 3 requests, 5 points for phone layout) are called level, because one load is noisy.
- **Same method on both sides:** the business's own page is probed first, then each competitor whose light audit worked, one page at a time (the worker serves one page at a time). A site that did not answer, or whose address is private, is never probed. This is not the Lighthouse score in the business's own Speed category, and the notes say so.
- **Limits:** 40 s per site, 75 s for the stage, cancel stops it, and the probe waits at most 45 s for the browser; anything that does not finish is "not measured" with its reason (`comparison.probe`, `competitors[].probe`), never scored.
- **Where it shows:** the comparison card, the Competitor Intelligence report (a new "Website speed and phone layout comparison" section, or a line saying why there is none), the recommendations (advantages and disadvantages are worded correctly for lower-is-better measures) and the 90-day plan inputs.
- With no browser configured nothing changes except the note says speed and phone layout were not compared and why.

**APIs and libraries:** none new (playwright-core and Chromium were already in the image). No credentials.

**Changed files:** `free-audit/src/{benchmark,audit,recommend}.mjs`, `free-audit/src/browser/{render,worker,client}.mjs`, `free-audit/src/reports/model.mjs`, `free-audit/src/ui/app.js`, new `free-audit/test/benchmark-browser.test.mjs`, the studio guide, the brand README and the OpenHiggsBolt feature page. `REPORT_VERSION` is unchanged: the change only adds rows and fields.

**Known limitations:**
- A single load from the pod's own network position, with a cold browser and no throttling: it shows which site is lighter or slower from here, not what a visitor on a phone sees. It is not Lighthouse and not field data.
- Competitors are measured only when the light audit worked and the browser is free; a busy browser or a slow site leaves the measure out for that site.
- Each audit with competitors now makes up to eight page loads in the browser (the business and up to three competitors, one at desktop size and one at phone size each), which adds up to about a minute at worst.
- Only the first page is measured, as for the business itself.
- Ran only on fixtures; real competitor sites, Docker, Beam and a real sign-in are untested.

## 16. Gap B record: agency logo on the report covers

**Gap:** agency branding on the reports was a name, a contact line, a tagline and an accent colour; there was no logo.

**Existing functionality reused:** the six-report model (`reports/model.mjs`) and its four renderers (HTML, Word, PowerPoint, Excel), the job store's per-person owner id (`ownerOf`) and its data directory (`FREE_AUDIT_DIR`), the request guard (`X-Requested-With`), sharp (already a dependency, used for the report charts), and the existing CSP of the report page (it already allows `img-src data:`, so no policy change was needed).

**What was found:** the agency name, contact, tagline and colour were never stored on the pod. They live in the person's browser (localStorage) and travel in the download link. A picture cannot travel in a link, so the logo is the first branding item kept on the pod, per person, in the same data directory as the audits. No database or table was added.

**New functionality:**
- **`free-audit/src/logo.mjs`:** `processLogo` treats the upload as untrusted. The real type comes from the first bytes (PNG, JPEG or WebP only; SVG and GIF are refused by name of the format, not the file name or Content-Type). Refused: over 300 KB, under 16 or over 4000 pixels a side, animated, a PNG not ending at its end chunk, a JPEG not ending at its end marker, a WebP whose size field does not match the file (a polyglot with something attached), and any file with markup or script text (`<svg`, `<script`, `<html`, `javascript:`, `<?php`) anywhere in it. What is kept is a fresh PNG (or JPEG when the original had no transparency) that sharp re-encodes from the pixels at most 600 by 240, with the orientation applied and every metadata block (EXIF, profile, text) dropped. A kept file is at most 200 KB.
- **Routes** (owner only, same session as everything else): `PUT /_gate/free-audit/api/agency/logo` (raw bytes, `Content-Type: application/octet-stream`, the `X-Requested-With: smartreports` header, so another site's form cannot save one), `GET` (the saved copy; `?info=1` answers `{ has }`), `DELETE`. Refusals answer 413, 415 or 400 with a sentence a person can read, and a refused upload never replaces the saved logo.
- **Storage:** one file per person in the audits directory (`agency-<owner>-<w>x<h>.png|jpg`, owner id is a hash of the signed-in id, mode 600), or in memory when there is no directory. One logo per person, replaced by a new one, removed by the person. It is not tied to one audit, so deleting an audit does not delete it.
- **On the covers:** every one of the six reports and the combined package, in all four formats. Web page: a `data:` image with escaped alt text. Word: an image above the cover title. PowerPoint: an image at the top left of the cover slide. Excel: the cover sheet of the package, and the top of the sheet for a single report. With no logo nothing changes.
- **UI:** "Choose agency logo" (a filled lime button), a preview, a Remove button and a status line, in the Reports and downloads card. The text there now says what stays in the browser and what is kept on the service.

**APIs and libraries:** none new. No credentials.

**Changed files:** new `free-audit/src/logo.mjs`, `free-audit/test/agency-logo.test.mjs`; `free-audit/src/{routes}.mjs`, `free-audit/src/reports/{model,html,docx,pptx,xlsx}.mjs`, `free-audit/src/ui/{app.js,app.css}`, the brand README, the studio guide, the deployment guide, the feature page.

**Known limitations:**
- Only PNG, JPEG and WebP. A logo that exists only as SVG must be exported as a picture first; this is deliberate.
- One logo per person (no per-client logos), kept on the pod until removed. It is not deleted with an audit, and there is no age limit on it.
- The kept copy is at most 600 by 240 pixels, so it will look soft if blown up on a large print.
- On a pod with no data directory the logo is held in memory and is lost when the pod restarts.
- Ran only on fixtures; Word and PowerPoint were opened in LibreOffice, not in Microsoft Office or Keynote. Docker, Beam, the Netlify proxy and a real sign-in are untested.

## 17. Gap C record: the remaining studio handoffs

**Gap:** Task 07 left out the Personalization modal, the Personalized Image Designer, Smart Speech and Video Outreach, because the first designs needed a hosted picture or video and a saved client profile.

**Existing functionality reused:** the Task 07 message channel (`handoff.mjs`, `ui/handoff.js`, the host module and listeners, the ten-a-minute limit, the origin checks), the Personalization modal's own `openPersonalize` / `openPersonalization` entry with a prompt-only source (`initialClient`, `initialGuidedStep`), the thumbnail designer, Video Outreach's own campaign draft (`outreach-draft-v1`, `makeContact`'s contact shape, Lead Finder's lead-to-contact mapping) and its own add-on check.

**What changed from the first plan:** the first plan saved the business as a client in the Personalization store. That was wrong for Video Outreach: the audited business is a *prospect* and Outreach lists saved businesses as the *sender*. The final design adds a contact to the campaign draft instead.

**New functionality:**
- **Pod:** two new actions, `personalize` and `outreach`, in the record's action list and the page script; the record now carries the first well-formed business email the website published (empty otherwise). The card shows "Personalize with this business" and, only when an email exists, "Start a Video Outreach campaign". The card's buttons are now filled lime.
- **Host module** (`src/lib/smartreports/handoff.ts`, identical in both repos): `clientFromHandoff` (name, industry, place, one service, one offer, one call to action and headline, website, colours; no phone or email), `personalizeSourceFromHandoff` (prompt-only source, accepted by the modal's own normalizer), `prospectFromHandoff` and `addProspectToDraft` (adds one contact; never duplicates an email; never touches a campaign that already has a generated campaign; stops at 500 contacts; keeps every other field of the draft).
- **OpenHiggsBolt host:** `personalize` is entitled by the SmartVideo Go plan check, then opens the modal at step 1 with the colours; `outreach` adds the prospect and asks the shell to open Video Outreach (which keeps its own add-on check).
- **Remix host:** the same two actions in `SmartReportsPage.js`; the modal is opened through `openPersonalization`, Video Outreach through the router. Remix's modal has no brand-colour option, so colours reach it only through the client form.

**APIs and libraries:** none new. No credentials. Nothing is generated, scheduled, published or sent by either action; no network request is made by the host.

**Changed files:** pod (both repos, identical): `free-audit/src/handoff.mjs`, `src/ui/{handoff.js,app.js}`, `test/handoff.test.mjs`. OpenHiggsBolt: `src/lib/smartreports/handoff.ts`, `src/apps/smartreports/SmartReports.jsx`, `tests/smartreports/{handoff-targets.vitest.test.ts,handoff.vitest.test.ts,host-listener.vitest.test.tsx,account-switch.vitest.test.tsx}`. Remix: `src/lib/smartreports/handoff.ts`, `src/components/SmartReportsPage.js`, `src/components/__tests__/SmartReportsHandoff.test.js`, `src/lib/smartreports/__tests__/{handoff.test.ts,handoff-targets.test.ts}`, `src/data/askKb/smartreports.json` and the regenerated studio catalog.

**Verification (fixtures only):** free-audit 491/491 and gateway 23/23 in both repos; OpenHiggsBolt `tests/smartreports` 51/51 and `tsc` shows only the existing errors (`signing.ts`, one motion-director test); remix handoff tests pass, lint 0 errors and `npm run build` pass. In Chromium, through the real gateway with the real host components (stand-ins only for sign-in, plan checks and the modal itself): both hosts received the two actions, the modal received the prompt-only source and the filled client form, the Video Outreach draft gained exactly one prospect, a second press said it was already there, phone width overflow was 0 px, and no page errors were raised.

**13-step table, steps 10 to 13 after Gap C:**

| # | Step | Result |
|---|---|---|
| 10 | Personalized audit video with existing video creation | **Partly:** the MP4 still renders in the service. The Personalization modal now opens with the business filled in so the video is made there from the person's own picture or video; the audit's MP4 is not passed on. Remotion licence key untested. |
| 11 | Interactive Video Page | **Partly (unchanged):** OpenHiggsBolt only; remix has no Create from website start. |
| 12 | Personalized outreach message | **Verified in the service;** the business is added to the Video Outreach draft as a prospect (both hosts, Chromium). The message text is not copied. |
| 13 | SmartSales practice scenario | **Verified up to the handoff** (unchanged). |

**Known limitations:**
- The Personalization modal opens with text only. The person adds the picture or video, so no media comes from the audit.
- Smart Speech: only the website's own call to action and offer reach the modal's speech and overlay lines. The audit's long video and outreach scripts stay in Sales content.
- Video Outreach needs a published business email. Many sites publish none, and then the button is not shown. The contact has no first name, last name or job title, so the person fills those in before generating.
- Contacts without an `https` website keep an empty website field (the service accepts only https addresses).
- A draft that already has a generated campaign is never changed; the person has to finish or clear it first.
- Remix's modal has no brand-colour option, and remix still has no Video Pages action.
- Fixtures only. The real modal, the real Video Outreach studio and its add-on check, a real Clerk sign-in, Docker, Beam and the Netlify proxy were not run.

## 18. Review findings on the open pull requests (remix-new-editor 614, OpenHiggsBolt 469)

Reviewers (Kilo, Codex, CodeRabbit) left about 125 inline comments across the two pull requests. The findings the code still had were checked against the source, fixed, and each given a regression test (`free-audit/test/review-fixes.test.mjs`, plus two updated expectations in `test/proposal.test.mjs`).

**Fixed**
- **Competitor speed and phone probe starved behind the full render.** The probe waited in the browser queue and its 40 s clock ran while it waited, so with the browser layer on it usually ended "not measured". The clocks now start when the probe begins running (`onStart`), each probe is also capped to what is left of the stage budget (counted from the first start), the queue wait is allowed up to 210 s, and a queued probe is dropped if the audit is cancelled. `opts.competitors: 0` now switches the comparison off, and a missing home address no longer throws.
- **In-memory logo.** When the disk write failed the logo was saved in memory but never read back while a data folder was configured; the newest in-memory logo now wins, and a successful disk save clears it.
- **Excel comparison sheet.** Competitor columns are now fixed from the full set of competitors and an unmeasured value shows "not measured" in its own column (the chart rows carry every audited competitor, with an empty value where unmeasured).
- **Report text.** A published rating prints as "4.6 out of 5, from 120 reviews" (it printed "[object Object]"); the registered entity prints the GLEIF and Wikidata names (they were dropped); a saved proposal with every service removed stays empty instead of reinstating the audit's defaults; a missing nearby-business lookup says it did not run or could not be completed instead of "No nearby competitors were found"; a failed marketing-opportunities check is no longer reported as a verified absence of videos and newsletter.
- **Profile and handoff.** Opening hours found in page text are kept as found. A user-selected industry is no longer sent to other studios as something the website says about itself.
- **Sales content.** A missing counts object no longer reads "found 0 problems". Services the person excluded are no longer restored in the sales text.
- **Plan wording.** The plan now says most tasks come from a finding and a few are routine process steps; those steps are labelled "Routine step (not a finding)" and carry `routine: true`.
- **ROI.** Leads and sales are no longer rounded before they are multiplied by the sale value (small sales counts were distorted); each figure is rounded to cents only for display.
- **Proposal save.** An array body, or a `proposal` that is not an object, is refused with 400 instead of silently overwriting the saved proposal with an empty one.
- **Model text check.** Every price in a model's answer must appear in the audit, not just any price.
- **Tracker.** "up to four extra page loads" corrected to up to eight (the business and three competitors, desktop and phone each).

**Checked and not changed**
- **Oversize logo returns 500 (Kilo).** Not a bug: `readRaw` throws `Refusal(413)`, which the outer handler already maps to 413, and `agency-logo.test.mjs` asserts the 413.
- **Phone score ignores tiny text (Kilo).** A design choice: tiny text is shown in the probe data but the score is deliberately limited to the viewport tag, sideways scrolling and tap targets, and says so.
- **CDP listeners in the probe (Kilo).** Not a bug: they live on a browser context that is closed in `finally`.
- **Empty saved timeline (CodeRabbit).** Kept as designed: the proposal report shows the standard stage table when no stage is saved, so keeping it empty would change nothing visible.

**Second pass (pod side).** The findings that were left in the first pass are in the table below. Each is marked Fixed (with a regression test in `free-audit/test/review-fixes-2.test.mjs` or `review-fixes.test.mjs`), Not a bug (with the reason) or Host fork (outside `apps/smartreports-brand`, handled separately).

| Finding | Status | What was done or why not |
|---|---|---|
| Cancel during the summary or post-processing was overwritten with done | Fixed | The job checks for `cancelled` after the comparison and after the summary, and drops its report. |
| Files saved after a cancel | Fixed | `saveAsset` refuses once the audit is cancelled. |
| Retry delay ignored cancel | Fixed | The retry stops when the signal is aborted. |
| Cache only searched the 25 audits shown | Fixed | The cache looks through all of the person's audits. |
| Cancelled audits could not be deleted | Fixed | The history shows Delete for cancelled rows. |
| Late first logo response undid an upload or removal | Fixed | A request counter ignores the stale answer. |
| Proposal edits made while saving were overwritten | Fixed | The saved copy is kept, the newer edit stays and is flagged "unsaved". |
| "Price not set" mixed one-time and monthly | Fixed | `packageTotals` counts each period; the editor and the handoff use the per-period counts, and a package price is null while any service in that period has none. |
| Video outreach read the videos field as a list | Fixed | The handoff reads `{ embeds, files }`. |
| Package files ignored recorded sources and the profile | Fixed | The evidence keeps each finding's source and time; name, industry and place come from the normalised profile first. |
| Weak email authentication and "no quotes" inferred from unmeasured data | Fixed | Only reported when SPF or DMARC was measured and weak, and when the reputation check did not fail. |
| Provisional score hidden in package files | Fixed | The picture cards and the Word proposal say it is provisional. |
| Custom services described as audit-backed; renamed packages ignored | Fixed | The sales words say which services are extras and use the saved package names. |
| Recommendations counted level competitors as ahead or behind | Fixed | Each competitor row now records better, worse or level using the comparison's own tolerance, and the recommendations use it. |
| `[null]` source on saved audits | Fixed | Falls back to the audit's own address and start time. |
| Unchecked DNS shown as "Not found" | Fixed | Shown as "Could not be checked". |
| "Nearby lookup did not run" for any skipped source | Fixed | Only a skipped OpenStreetMap lookup counts. |
| Downloads used a blank proposal when none was saved | Fixed | Downloads use the same default proposal the editor shows. |
| Lower-is-better measures worded as "score higher" | Fixed | The wording no longer assumes a direction. |
| Competitors with the same name merged in Excel | Fixed | Columns are keyed by address and labelled with it when names collide. |
| Competitor whose address leads back to the same site was compared twice | Fixed | Skipped with a reason. |
| Blog "posts" when the feed could not be read | Fixed | Not measured. |
| Link check passed when no link could be verified | Fixed | Reported as "could not be verified", unscored. |
| Entered area worded as published by the site; user-entered name hidden when a check failed | Fixed | Entered values keep their own source and show even when a check fails. |
| Map lookup failed but competitors shown as "available" | Fixed | Marked unavailable. |
| Trust signals, video and landing-page checks | Fixed | A page with video and a form counts as a video landing page; zero trust signals warns; links to pages that failed to load are not counted as existing pages. |
| FAQ, link and photo extraction on pages that failed | Fixed | Unreadable pages are skipped; relative addresses resolve against their own page. |
| Configured map-server path and query dropped; `OSM_GAP_MS` ignored for public hosts | Fixed | URLs are built from the configured address; a set `OSM_GAP_MS` wins. |
| `$80` against `$80.00`; small numbers always allowed | Fixed | Equivalent amounts match; only plan and scale numbers (30/60/90 days, "out of 100", a short list of top fixes) need no source. |
| Package tests: numbers over three digits, CSV formulas, zero-count guard, disk failure, excluded services | Fixed | Tests tightened; the zero-count test fails when the count is 3 (checked). |
| Parity doc said shared reports are open to anyone | Fixed | States that the gateway requires a sign-in. |
| Empty saved timeline (CodeRabbit) | Not a bug | The report shows the standard stage table when none is saved. |
| Oversize logo 500, phone score ignoring tiny text, CDP listeners | Not a bug | See the first list above. |
| Apostrophe in an email address, Video Outreach lock coordination, host-side listeners and tests | Host fork | Outside the brand folder. |
| Editor race conditions beyond the proposal save, and remaining crawl-detail and wording suggestions | Left | Smaller than the fixes above and not user-visible; none changes a measured result. |

**Checks (second pass):** free-audit 514/514 in both repos, gateway 23/23, theme check clean; OpenHiggsBolt `tests/smartreports` 51/51 and `tsc` shows only the 2 existing errors; remix lint exit 0 and build run. A Chromium run through the real gateway cancelled an audit mid-run, deleted the cancelled row, and kept a second edit typed while a slow save was in flight. Live OpenStreetMap, real competitor sites, Docker, Beam, the Netlify proxy and a real sign-in were not run.

## 19. Host-side review findings (remix-new-editor 614, OpenHiggsBolt 469)

Section 18 covered the comments inside `apps/smartreports-brand`. This section covers every comment on the two pull requests that is about code or docs outside it (CodeRabbit, Kilo, Codex; 5 on remix 614, 8 on OpenHiggsBolt 469; no review body had outside-diff or nitpick sections; no check had failed). Each was checked against the code first. Fixed in OpenHiggsBolt first, then ported to remix (the shared `handoff.ts` module is now identical in both repos).

| Where | Comment | Result |
|---|---|---|
| OHB `handoff.ts:39` | An apostrophe in the local part (`o'brien@…`) is rejected, so the outreach action says no email was published | **Fixed** in both repos. The local part allows `'`; the domain still refuses it. The address is only stored and shown as text. |
| OHB `handoff.ts:183` | The draft write ignores Video Outreach's Web Lock, so another open tab can silently overwrite the added prospect | **Fixed** in both repos. New `addProspectToDraftLocked` takes the same lock Video Outreach uses (`smartvideo-outreach-draft`) with `ifAvailable`; if another tab is editing, nothing is written and the person is told (`busy`); after a write it posts `saved` on the studio's own channel so a waiting tab reloads. Without Web Locks the plain write stands (the studio does not block either). The write is now asynchronous, so its result reaches the person through a `notify` callback (OHB) or the awaited `runHandoff` (remix). A related bug in my first version of this fix (the caller's `setNotice('')` wiped the late notice) was found by the new test and fixed. |
| OHB `SmartReports.jsx:71`, remix `SmartReportsPage.js:38` | `saveBriefing` returns `null` (and keeps the previous briefing) when storage fails, but SmartSales was opened anyway and could practise with a stale briefing of the same name | **Fixed** in both repos. SmartSales opens only after a save; otherwise a notice, also when the plan check runs later. |
| remix `SmartReportsPage.js:43` | The designer promise was not awaited, so a failed load produced no notice | **Fixed** (awaited; the existing handler shows "Could not open that studio"). OpenHiggsBolt does not use a promise here: its thumbnail action opens through the shell event. |
| remix `handoff.ts:103` | The practice briefing keeps `category` but not `industryId`, which SmartSales practice reads; every audit starts on the first industry | **Fixed** in both repos (the OpenHiggsBolt consumer, `FreePractice.tsx`, reads `industryId` the same way). Same mapping as the other briefing adapters; no `industryId` when the category matches nothing. |
| OHB `ThumbnailStudio.tsx:276` (Kilo) | The one-use thumbnail hand-over slot is cleared on mount, not on use | **Fixed.** New `useConsumeHandoffSlot`: the slot is left alone until the designer tab shows it, read again when that tab opens (for a hand-over that arrived after mount), then cleared. Remix has no thumbnail slot (it passes the data straight to the designer). |
| OHB `ThumbnailStudio.tsx:1048` (Codex) | `PersonalizePanel` drops the handed-in location and accent colour | **Fixed** (OpenHiggsBolt only; remix's designer takes the data through its own dialog). `handedFields` keeps place (trimmed) and a valid hex accent; nothing changes when none is handed in. |
| OHB `handoff.ts:218` (Kilo) | Audit links accept `http://` although the payload sanitiser is https-only | **Partly.** `http` stays allowed on purpose: the address is only data for the audit form (the audit pod fetches it behind its own guard), never a link this app opens, and an http-only business is exactly what the audit exists to flag. Refusing it would stop Lead Finder auditing those businesses. The real part, credentials in the address (`user:pw@`), is **fixed** in both repos: such an address is refused. |
| OHB `docs/…PLAN.md:368` (Kilo) | "four extra page loads" should be up to eight | **Already fixed** in section 18 (verified: the sentence now says eight). |
| OHB `docs/SMARTREPORTS_PARITY.md:29`, remix `…:29` | The parity doc says anyone with the link can open a shared report; the gateway needs a sign-in | **Already fixed** in section 18 (verified in both repos: the row says the link answers 401 without a session). |
| remix `docs/…PLAN.md:403` | "needs no API key, account or paid AI" ignores that the hosted service needs SmartVideo sign-in and access | **Fixed** (both copies of the plan): the audit and reports need no key, third-party account or paid AI; reaching them through SmartVideo needs a signed-in person with access. |

Left: nothing from these 13 comments. Not touched: anything inside `apps/smartreports-brand` (section 18) and vendored upstream.

**Checks run.** OpenHiggsBolt: `tests/smartreports` 63/63 (new: busy/free lock, apostrophe address, channel notice only after a real write, briefing-save failure, industry id, credentials in audit links, the slot hook, handed-in fields), the thumbnail designer, free design tab and SmartSales suites 276 passed (3 skipped), `tsc` only the 2 existing errors (`signing.ts` and the motion-director test). Remix: the page, module and Lead Finder suites. Chromium through the real gateway with the real OpenHiggsBolt host component: a free lock writes the contact and opens Video Outreach; a held lock writes nothing and shows the notice; a failing briefing save shows the notice and opens nothing. Not run in a browser: the thumbnail slot hook and the designer's kept fields (unit tests only; the thumbnail studio is not part of the host bundle).

**Limits.** Web Locks are per browser profile, so this protects against another tab, not another browser. If the editing tab holds the lock the contact is not queued; the person adds it in that tab or closes it. The real Video Outreach studio was not run against the new write.

## 20. Final gaps wave: interface, market scan in the reports, leftover review items, free voice, brand kit

Scope: the pod and brand folder only (`apps/smartreports-brand`, identical in both repos). Branch `claude/smartreports-gaps-1798448384` in each repo; no pull request opened.

### 20.1 The eight sections (final interface)

**Audit of the page first.** The finished-audit view was one flat list of 20-odd cards with no grouping; the form was at the top and the history list at the bottom. All five direct actions existed (Reports and downloads, the "Use this audit" card).

**Change (smallest that fits).** `src/ui/app.js` and `app.css` only: existing cards were regrouped, not duplicated, under eight anchors in the order of the brief: `s-new` (the form: New business audit), `s-overview` (Business overview: summary, profile, snapshot, palette), `s-competitors` (comparison, public footprint, a link to the existing Market scan), `s-findings` (Website and marketing findings: fix-first list, scores, screenshots, changes, speed, search performance, every check, pages read), `s-opps` (Marketing opportunities: recommendations, opportunity card), `s-reports` (the direct actions, Reports and downloads, the marketing package), `s-proposal` (Sales proposal and the return illustration), `s-history` (Audit history). A sticky jump bar links to the eight; on a phone it is one row that scrolls sideways (it was 129 px tall wrapped). A jump that lands off target because content above it finished loading while the page moved is corrected once, straight away, when the scroll ends. Nothing was added to the side menu or the nav; the bar and headings are hidden when printing.

**Verified in Chromium through the real gateway.** All eight anchors and the eight bar links exist; the bar is `position: sticky`; at 1440 and 390 px every link lands the section at 110 px under the bar (History sits at the end of the page and cannot go higher), the section gets focus, and horizontal overflow is 0 px.

Test: `test/interface.test.mjs` (each card appears once and in order; the corrective scroll and the phone bar are in the source).

### 20.2 The market scan in the six reports

**Finding.** Before this change the market scan did not reach any report: `reports/model.mjs` had no market references and a scan was not linked to an audit.

**Change.** `buildReports(report, { market })` takes the person's newest finished scan of the same town and industry (new `matchFor` in `market/store.mjs`: the town as typed, compared without case or punctuation, and the industry chosen on the audit form, owner only, finished scans only; the job store gets a `market` lookup and `marketOf` fails soft). Report 2 (Competitors) gets "Local market: competitor density and saturation" and Report 4 (Marketing opportunities) gets "Local market opportunity".

What they say, each statement with its source and the scan's date in the source list: how many businesses OpenStreetMap lists within the radius and how many show no website (shown only from five listed businesses up; a truncated list says "at least" and that it was cut); the county's establishments per 10,000 residents against the state's (Census County Business Patterns); the area's population, households, median age, incomes and home value against the US figure (Census American Community Survey); industry change and local unemployment (BLS); and the scan's own opportunity reading, labelled a recommendation, not a measurement. A figure the scan could not reach is stated as unavailable and the scan's skipped sources are listed; it is never shown as zero. With no matching scan, both reports say so and tell the person what to do. The scan is not re-run on download and the section states its date.

Test: `test/market-in-reports.test.mjs` (sections and sources, no scan, unavailable, matching, newest scan, the download path, a failing lookup).

**Verified in Chromium.** An audit with a town and industry, then a market scan against the harness's stand-ins for the public services: Report 4 said no scan matched before it, and both reports carried the new sections after it, with sources. The figures were the stand-ins', not live data.

### 20.3 Leftover review comments

The 80 pod-side CodeRabbit comments on the two pull requests were re-read (their titles and first lines). About 35 of them, those on cancellation, crawl, extraction, report wording, the proposal and package code and the editor, were checked against the current code line by line; every one except the two below was already fixed in sections 18 and 19 (cancellation during post-processing and asset writes after cancel, the retry after a cancel, failed pages in extraction, base URL and path matching, the competitor's redirect host, unmeasured links and trust signals, the video landing page claim, deleting a cancelled audit, the stale logo reply, per-period unpriced totals, saved package names, source and time on priority findings, the provisional score in package files, the comparison's near-equality rule, competitor columns in Excel, package totals in the handoff). Fixed now, each with a regression test:

- **The "saved, but you changed something" notice was lost when the proposal editor redrew itself,** so the person saw only "unsaved changes". It now stays until the next save (`late` flag in `proposalCard`).
- **The comparison said a browser pass was made for every site** when one competitor could not be measured. The Competitor report's speed section and the page's comparison card now name each competitor that was not measured and why, and say it is left out of those rows, not counted as zero.

Not bugs, unchanged: the phone score ignoring tiny text (a stated design choice) and the CDP listener cleanup (closed in `finally`). The remaining comments (mostly repeats of these, or the narration, ROI and proposal-field checks that section 18 lists as fixed) were not re-checked one by one.

### 20.4 Free voice for the video report

**What was checked, not assumed.** A browser's Web Speech API (`speechSynthesis`) plays through the speakers. It gives a page no audio stream, and a page cannot record it with `MediaRecorder` or mix it into the file; capturing it would mean recording the tab or system audio by hand, which most browsers do not offer. So the downloaded video is never given a Web Speech voice, and the page says so.

**What was built** (`video/main.jsx`, new `src/video-speech.mjs`, `video.css`): a "Free browser voice (no key)" section on the Video report page. A voice picker (the person's language and on-device voices first; online voices are marked and the page says they may send the words to the browser maker's speech service), Hear the script (reads scene by scene), and, once the video is made, "Speak the script while the video plays" (each scene is spoken as it starts; pause, seek and the end stop it; speed is set per scene so a line ends about when its scene does). Downloads: the script as text and captions as SRT and WebVTT, with times that match the silent video. The OpenAI voiceover is unchanged and the sync option is off for a video that already has that voice.

**Verified in Chromium** through the real gateway, with a stand-in for the browser's speech service (headless Chromium here has no voices): the section, voice list and notices showed; Hear the script spoke six scenes at a rate of 0.9; the SRT, VTT and script downloaded with the expected content; the video rendered to an MP4 in 22 s; during playback each of the six scenes was spoken in order, and pausing cancelled the speech; 0 px overflow at 1440 and 390 px. Not verified: a real voice, and Safari or Firefox.

Tests: `test/video-speech.test.mjs` (timing, scene lookup, rate, caption cues stay inside their scene and use only the narration, SRT/VTT format, script text, voices, and that the page makes no recording claim).

### 20.5 Brand kit

`src/brandkit.mjs`, two routes (`GET /api/jobs/<id>/brand-kit.html` and `.json`, owner only, attachment, `no-store`, a locked-down content policy) and links in Reports and downloads. Made only from what the audit stored: logo address, the colours the site's own CSS uses most (hex, RGB, contrast against white and black), neutrals, fonts, description, main headline (the h1 preferred), share picture and photographs, each with its source and time in the JSON. Everything not found is listed under `notFound` and shown as not found; a tagline is never guessed. Labelled everywhere as detected from the site and not a published brand guideline. Only http and https addresses are kept (no `javascript:`, `data:` or addresses with a password); all text is escaped; the page has no script, and the page's own policy allows only inline styles and images. It loads the logo and pictures from the business's own site when opened.

This sits beside the small `brand-kit.svg` and `brand-kit.json` already in the marketing package zip (a picture card and a short palette); it does not replace them.

Test: `test/brandkit.test.mjs` (data, not-found, address filtering, escaping against a hostile site, the two routes, another person refused). Verified in Chromium: the JSON and the page came from a real audit and the page was viewed; the fixture site has no logo, fonts or photographs, so those states showed as not found.

### 20.6 Checks run and what is not verified

- free-audit tests 543/543 in both repos (new files: `market-in-reports`, `video-speech`, `brandkit`, `interface`).
- Remix: `npm run docs:studios` and `check:docs`, lint and `npm run build`. OpenHiggsBolt: `npx vitest run tests/smartreports` and `tsc` (only the two known errors).
- Chromium through the real gateway for each item above.
- **Not verified:** real browser voices, live OpenStreetMap, Census and BLS data, Safari and Firefox, the Docker image build (the video bundle builds here), Beam, the Netlify proxy and a real Clerk sign-in. The market figures in Chromium came from stand-ins.



## 21. Gaps wave 2: real PDF, per-finding provenance, editable recommendations, tracker cleanup

All of this is on the gap branch `claude/smartreports-gaps-1798448384` in both repos (no pull request opened). The same brand folder is in both repos.

### 21.1 Where every task stands now

| Item | Status | Where the evidence is |
|---|---|---|
| Task 01 audit | **Done** | Sections 1 to 8 (historic snapshot, with a *Now* column in section 4) |
| Task 02 discovery and profile | **Done** (fixtures) | Section 9 |
| Task 03 website and marketing analysis | **Done** (fixtures) | Section 10 |
| Task 04 recommendations | **Done** for rules, a local model, a person's own key and (optional, off by default) a model in the person's browser (section 22). Real run: sentiment. Text writing built but not run for real. | Sections 11 and 22 |
| Task 05 six reports | **Done**, now with a real PDF (21.2) | Section 12 |
| Task 06 proposal, ROI, sales content | **Done**, and the service names are configurable (21.4) | Section 13 |
| Task 07 SmartVideo handoffs | **Partly**: Lead Finder, SmartSales, thumbnail designer, Personalization modal (text only), Video Outreach prospect, Video Pages in OpenHiggsBolt. Remix Video Pages and passing the audit video on are not built. | Sections 14 and 17 |
| Gap A competitor speed and phone layout | **Done** | Section 15 |
| Gap B agency logo | **Done** | Section 16 |
| Gap C studio handoffs | **Done** as far as listed in section 17 | Section 17 |
| Review fixes on the open PRs | **Done**; leftovers listed | Sections 18 and 19 |
| Gaps wave 1 (eight sections, market scan in reports, free voice, brand kit) | **Done** | Section 20 |
| Real PDF download | **Done** | 21.2 |
| Per-finding source page and fetch time | **Done** | 21.3 |
| Editable recommendations and service names | **Done** | 21.4 |
| Browser AI (Transformers.js, WebLLM) | **Built** (sentiment run for real; text writing run with a stand-in) | Section 22 |
| Remaining studio handoffs, interactive audit page | **Interactive audit page built (section 23.2); the other handoffs stay out on purpose (23.3)** | Section 23 |
| Demo page refresh and deep-dive video | **Built from a local fixture run (section 23.4)** | Section 23 |

### 21.2 Real PDF downloads

- **What:** every one of the six reports and the combined package now downloads as a PDF (`…/reports/<id|all>.pdf`). The pod's own Chromium prints the same report page the web page shows, on A4, with the page's print styles, the agency name and logo on the cover and "n of m" in the foot.
- **How:** a new `POST /v1/pdf` route on the browser worker (`browser/worker.mjs`) and `printPdf` in `browser/render.mjs`; `render.pdf()` on the client (`browser/client.mjs`); a `pdf` entry in `FORMATS` and a `PdfUnavailable` error in `reports/index.mjs`; the route and the `pdf` flag in the reports list in `routes.mjs`; the PDF buttons in `ui/app.js`.
- **Safety:** the page is handed over as text and printed with its script off and every request except `data:` pictures refused, so it can load nothing; the guarded proxy is never asked. The request is capped at 12 MB, takes its turn in the same queue as other browser work (at most 4 waiting) and gives up after 60 seconds or when cancelled. Owner checks, the busy limit and `no-store` are the same as for the other formats.
- **No browser:** the PDF buttons stay hidden, the reports list says `pdf: false`, a PDF request answers 503 `PDF_UNAVAILABLE` ("no browser is configured… use Print / save as PDF"), and Word, PowerPoint, Excel and the web page are unaffected. A failing browser answers 503 `PDF_FAILED` with a plain message and no internal detail.
- **Files:** `test/pdf.test.mjs` (9 tests: package is 12+ pages A4 with the words, agency and a picture; each single report; no network and no script; refused bodies; queueing and cancellation; routes; no-browser and failing-browser behaviour).
- **Checked in Chromium through the real gateway:** the package PDF came back 39 pages, A4, 557 KB, with the business, agency and report titles in its text and "1 of 39" in the foot; the Proposal report as a separate PDF; seven filled PDF buttons beside View, Word, PowerPoint and Excel.
- **Limits:** the Remotion video page and the market scan page still use the browser's Print button. (The cover page was mostly empty here; it is fixed in 22.1.)

### 21.3 Each finding cites its own page and the moment that page was fetched

- **Before:** `audit.mjs` stamped one time on every finding and gave most of them the homepage as their source.
- **Now:** `crawl.mjs` stamps every page, `robots.txt` and the sitemap attempt with the time it was fetched (the `now` it is given, so tests are deterministic). `audit.mjs` gives a finding the fetch time of the page it cites, and the audit-wide time only when it cites something else. The checks cite the page they actually read: the first thin page, the first page of a duplicate title, description or near-duplicate pair, the first page with an image missing alt text, the first page with a form, a video or structured data, the page a broken link sits on (with the time the link was tried), `robots.txt` and the sitemap address.
- **Files:** `crawl.mjs`, `audit.mjs`, `checks/{seo,content,conversion,structured,links}.mjs`, `test/provenance.test.mjs` (7 tests with a clock that moves one second per look: thin page, alt text, form, robots.txt, sitemap, broken link tried after its page was read, every finding has a source and a real time, priority fixes carry the same page and time).
- **Checked in Chromium:** a real audit gave 97 findings, 14 of them citing a page other than the homepage, with 5 different fetch times (robots.txt and the sitemap attempt among them).
- **Limit:** findings that sum up several pages (for example "3 of 8 pages have no description") cite the first example page, not every page.

### 21.4 Editable recommendations and service names

- **What a person can change:** for one audit, reword a recommendation (title and what to do), change its priority or hide it; for every audit of theirs, rename a service and change what it says it does. Evidence (what was seen, where and when) cannot be edited.
- **Where:** a new *Edit recommendations and service names* section under the Recommendations card. Save keeps the edits; *Reset to the originals* clears them.
- **How it is applied:** `buildRecommendations(report, prefs)` lays the person's wording over the rule-built list before the services, counts and 90-day plan are worked out, so all of them agree. A hidden recommendation drops out of the sections, services, plan, counts and the id list; an edited one carries `edited: true` and its `original`; a renamed service keeps `serviceOriginal`. `store.effective(sub, job)` rebuilds this on demand and returns the stored report itself when there is nothing to apply. The main screen, reports, proposal, sales text, package and handoff all read the effective report. The AI's one-line reasons are kept only for recommendations still shown.
- **Marked in the files:** every report and the PDF show *[Edited by you; original wording: "…"; priority changed from …]* beside an edited item and in the prioritised table; the screen shows an *edited by you* chip with the original under it.
- **Storage:** per-audit edits live in the job record (`recEdits`); per-person service names in `prefs-<owner>.json` beside the logo (owner-only, mode 600). Both are cleaned in `recommend-edit.mjs` (known fields, valid priorities, ids the audit really has, length and count caps, control characters stripped) and never rendered as markup. The route is `GET|POST /api/jobs/<id>/recommendations/edit` and a write needs the same header as every other write.
- **Files:** `recommend-edit.mjs`, `recommend.mjs`, `reports/model.mjs`, `routes.mjs`, `ui/app.js`, `ui/app.css`, `test/recommend-edit.test.mjs` (18 tests).
- **Checked in Chromium:** renaming the first service, rewording and re-ranking the first recommendation and hiding the second showed one *edited by you* chip and the new service name on the screen, in the report (with the original wording) and in the PDF text; the proposal offered the renamed service; *Reset* brought back the rules' own list.
- **Limits:** the written AI summary was produced before an edit and is not rewritten; priority edits do not change the impact or effort estimates; a service renamed to the same name as another merges with it.

### 21.5 Tracker cleanup

Sections are in numeric order; sections 3, 4 and 6 are labelled as the Task 01 snapshot; section 4 has a *Now* column; section 8 is labelled as the Task 01 audit's limitations; the header points to 21.1. `docs/SMARTREPORTS_DEPLOYMENT.md` (4 GiB, the optional keys and settings table) is now on this branch in both repos; OpenHiggsBolt `main` still has the older guide from before that fix.

### 21.6 Checks run and what is not verified

- **Free-audit suite:** 579/579 in both repos (18 new in `recommend-edit`, 9 in `pdf`, 7 in `provenance`; the eight-sections test follows the new card signature). **Gateway:** 43/43 and the theme check clean (remix). **OpenHiggsBolt:** `tests/smartreports` 63/63; `tsc --noEmit` shows 4 errors, all in `src/apps/motion-director` and `src/shared/personalization` test files that are identical on `main`.
- **Remix:** lint and `npm run build` results are in the final report of this wave.
- **Not verified:** the Docker image, Beam deploy and idle stop, the Netlify proxy, a real Clerk sign-in, live OpenAI, keyed and public APIs (including live OpenStreetMap and real competitor sites), Safari and Firefox video, Word and PowerPoint in real Office or Keynote, OpenHiggsBolt's full `next build`, and `npm run verify:smartreports` (it needs a clone of upstream; the vendored folder was not touched).

## 22. Gaps wave 3: the PDF cover and Browser AI

All of this is on the gap branch `claude/smartreports-gaps-1798448384` in both repos (no pull request opened). The same brand folder is in both repos.

### 22.1 The PDF cover page

- **Before:** the cover was a short block at the top of page 1 with the rest of the page empty, and in the combined package the contents list sat alone on page 2 with the rest of that page empty.
- **Now:** the cover fills its page (content centred, score ring first), and in the combined package the contents list sits on the cover page, so the first report starts on page 2. A single report's cover stands alone before page 2 starts the report. Print CSS only (`reports/html.mjs`); the on-screen page is unchanged.
- **Checked:** pages rendered to images before and after (the combined package is 32 pages in the check, with the cover and contents on page 1), and `test/pdf.test.mjs` now reads page 1 and page 2 of real PDFs (cover and contents together on page 1; the first report on page 2; likewise for one report).
- **Also changed:** table cells use `overflow-wrap: break-word`, so a short word such as "Negative" no longer breaks mid-word in a narrow column.

### 22.2 Browser AI (optional, off by default)

- **What it is:** a page (`/_gate/free-audit/ai?id=<audit>`, linked from a finished audit only when the operator has turned it on) that runs a small model in the person's own browser tab. **Transformers.js** (Apache-2.0, with ONNX Runtime Web, MIT) reads the tone of the real wording the audit collected: customer quotes, the website description and headlines. **WebLLM** (Apache-2.0, WebGPU) rewords the audit's own facts into a short summary and one-line reasons. Ollama and the person's own OpenAI key are unchanged and separate.
- **Off by default:** with no `BROWSER_AI_MODEL_HOST` the page says "not turned on", its files are not served, the audit page shows no link, and the page's content-security policy has no outside host. The operator names one `https` host to load models from; the page may connect to that host, `self` and nothing else (`connect-src`), runs only its own scripts (`script-src 'self' 'wasm-unsafe-eval'`, no `unsafe-inline`), and a `blob:` worker.
- **Nothing downloads until asked:** a filled button asks, then the card names the size and the host and needs a second press (*Confirm and download*). *Not now* downloads nothing. A download shows progress and can be cancelled; *Free the memory* drops the model.
- **Model licences:** `src/ai-models.mjs` lists three models. Each licence was read on 2026-12-28 from the Hugging Face card of its **base** model (the converted browser copies have no licence field of their own, and the page says so): DistilBERT SST-2 (Apache-2.0), Qwen2.5-0.5B-Instruct (Apache-2.0), SmolLM2-360M-Instruct (Apache-2.0). Each entry pins a 40-character revision and links its licence source. A model whose licence is not Apache-2.0, MIT or BSD is never loaded, and one an operator adds must carry a permissive licence and a pinned revision (the licence is then the operator's own statement).
- **One thing the real run caught:** the library's `revision` option was not applied to every file (a second `config.json` request went to `main`), so the revision is written into the download path itself, and the page refuses a model with no 40-character revision.
- **Hardware:** the page tests WebAssembly (sentiment) and a WebGPU adapter plus about 4 GB where the browser reports memory (writing), says which is missing and why, and does not offer the download button when it cannot run.
- **What a model may say:** its answer goes through the same checks as the server's own summary, now one shared file (`src/ai-check.mjs`, used by `narrate.mjs` and the browser page): a number, price, web or email address, or promise that is not in the audit refuses the whole written part, and nothing is kept. A recommendation id it made up is dropped. A sentiment label is only POSITIVE or NEGATIVE with the model's own score; under 60% it is shown as UNCLEAR.
- **Never a finding:** every result is labelled *Model estimate* or *Written by a model in your browser, check before sending*. Nothing reaches the reports unless the person presses *Add to reports*; then Report 1 gets a section "Model estimates (not verified)" with that label, the model names and licences, and a note that no score or finding changes. The server re-checks what the page sends: the texts come from the stored audit and never from the request; labels, scores, model ids and the written part are validated again. *Remove from reports* takes the section out again. No other report changes.
- **Page copy caveat:** the sentiment model learned from movie reviews, so its tone for a headline or description is a rough guide. A neutral description was read as "negative 82%" in the real run. The page and the report both say so beside the table.
- **Files:** `browser-ai/{core.mjs,main.js,engine-transformers.mjs,engine-webllm.mjs,build-ai.mjs}`, `src/{ai-models.mjs,ai-check.mjs,browser-ai.mjs}`, `src/ui/{ai.html,ai.css}`, changes in `routes.mjs`, `reports/model.mjs`, `reports/html.mjs`, `narrate.mjs`, `gateway/gateway.mjs`, `ui/app.js` and the Dockerfile (the files are built in the existing `video` stage; the page script is 20 KB, the Transformers.js file 0.55 MB, the WebLLM file 6 MB, the WebAssembly runtime 14 MB, all loaded only on demand). Settings: `BROWSER_AI_MODEL_HOST`, `BROWSER_AI_MODELS` (see the deployment guide).
- **APIs, libraries and credentials:** `@huggingface/transformers` 4.3.2 (Apache-2.0), `onnxruntime-web` (MIT), `@mlc-ai/web-llm` 0.2.89 (Apache-2.0), dev dependencies only (they are not in the running image except as built files). No key and no account.
- **Tests:** `test/browser-ai.test.mjs` (21 tests: the allow-list, host parsing, hardware states, reading a classifier's answer, the runner with stand-in engines for loading, cancelling before, during and after a download, refusals of invented numbers, prices, addresses and promises, the save checks, Report 1 and the other reports, off-by-default and the content-security policy), plus the cover test in `test/pdf.test.mjs`.

### 22.3 Checked in Chromium through the real gateway

- **The real sentiment model ran.** DistilBERT SST-2 (the pinned files, 68 MB) was served from a local HTTPS stand-in for the model host and run on the CPU by the real Transformers.js and ONNX Runtime in headless Chromium, through the real page and CSP. It read "Great service…" as Positive 100% and "Terrible experience…" as Negative 100%.
- **Also checked, with that real run:** nothing is requested before *Confirm and download* (0 requests after the first press and after *Not now*); cancelling during a held-back download shows "Stopped. Nothing was kept from that run." and no table; a text model (a stand-in, see below) that says "You will gain 4000 new customers" is refused with "it used the number 4000, which is not in the audit" and nothing is shown; a good answer is labelled; *Add to reports* puts the labelled section in Report 1 and no other report; *Remove from reports* takes it out; the link on the audit page opens the page and *Back to the audit* returns to the finished audit (the real run found and fixed a wrong back-link address); a device with no WebGPU is told writing cannot run and why and is not offered the button; phone width has no sideways overflow.
- **Real WebLLM was not run.** This sandbox has no WebGPU adapter, and the model library address for text writing is the operator's to supply. The built WebLLM file does import in Chromium and exposes its loader; text generation was exercised with a stand-in engine that follows the same interface. Download progress and cancel for text models were also stand-in only.
- **Other limits:** a library cannot always abort a download in flight, so *Cancel* stops waiting, throws the result away and frees the model; a download may finish in the background and is then disposed. Hugging Face redirects downloads to a CDN under another name, so `BROWSER_AI_MODEL_HOST` needs `https://*.hf.co` as well, or (better) your own mirror; the local stand-in host used here does not redirect, so the redirect case was not run for real. Memory use and speed on real customer devices were not measured. The first real download of each model is large (69 MB, 290 MB, 207 MB).
- **Not verified:** the usual list (Docker build of the new stage, Beam, the Netlify proxy, a real Clerk sign-in, live public and keyed APIs, Safari and Firefox video, Word and PowerPoint in real Office, OpenHiggsBolt's full `next build`).

## 23. Final wave: audit page in Video Pages, handoff decisions, demo page and tour video, final status

All of this is on the gap branch `claude/smartreports-gaps-1798448384` in both repos (no pull request opened). The same brand folder is in both repos.

### 23.1 Final status

| Item | Status |
|---|---|
| Task 01 audit | **Done** |
| Task 02 discovery and profile | **Done** (fixtures). Own crawler, colour, feed and map code instead of Scrapling, Color Thief and RSS Parser. |
| Task 03 website and marketing analysis | **Done** (fixtures). Own checks instead of Linkinator, Natural and Transformers.js text analysis. |
| Task 04 recommendations | **Done** for rules, a local model, a person's own key and (optional, off by default) Browser AI. Text writing in the browser was run with a stand-in model only. |
| Task 05 six reports | **Done**, with a real PDF. SVG charts instead of Chart.js; PDF comes from the pod's Chromium instead of React PDF. |
| Task 06 proposal, ROI, sales content | **Done** |
| Task 07 SmartVideo handoffs | **Done as thin links** (23.2 and 23.3). Not built: the media handoffs listed in 23.3. |
| Gaps A, B, C and the review waves | **Done** (sections 15 to 22) |
| Demo page and tour video | **Built from a local fixture run** (23.4) |

### 23.2 Gap 1: the audit as an interactive Video Page

**Gap:** OpenHiggsBolt could open Video Pages for the business website, and remix had no Video Pages action because its picker has no "create from a website" start.

**Existing functionality reused:** the Video Pages picker and its Puck blocks (`Hero`, `TextBlock`), `createPage`, `sanitizePuck`, the shared handoff channel and the `video-page` action.

**New functionality:**
- `auditPageSeed` (same file in both repos, `src/lib/smartreports/auditPage.ts`) turns the handoff record into page copy: an eyebrow, headline, sub-headline, bullets, the site's own call to action as the button, a "Found on your website" section with where and when each fact was seen, recommendations, recommended services and, only when a proposal was saved with prices, package options. Website text is cleaned of template tokens and control characters. No business name means nothing is offered.
- `applyAuditSeedToPuck` fills the first block that has a headline and inserts text blocks after it. It copies the data and never changes the original.
- **OpenHiggsBolt:** the picker accepts an `auditSeed` on the open event, shows a notice, and applies it when a design is chosen.
- **Remix:** `openLandingPagePicker({ auditSeed })` applies it the same way and shows a note. `SmartReportsPage.js` now announces `video-page` to the pod.

**Credentials:** none. Nothing is created, published or sent until the person presses Save, and Save makes a draft. Save needs the person's own https video, exactly as before. Recommendations are labelled suggestions in the page note.

**Tests:** OpenHiggsBolt `audit-page.vitest.test.ts` (7), host-listener and picker-modal additions; remix `auditPage.test.ts`, `SmartReportsHandoff.test.js` and `pickerModal.test.js` additions. A new test parses every script in `free-audit/src/ui` (an apostrophe in a pod card once blanked the whole page).

### 23.3 Gap 2: handoffs that stay out, and why

- **Personalization modal media.** The modal opens with text only. A picture or video would have to be hosted by something, and nothing hosts the pod's files. The person adds their own media there.
- **Video Outreach contact fields.** The contact has no first name, last name or job title, because the audit does not know them and must not guess. The person fills them in.
- **The audit's MP4.** It is rendered in the person's browser and never stored, so it cannot be passed to another studio.
- **Image designer.** Covered by the thumbnail action; no extra code.
- **Smart Speech.** Reached only through the modal, with the site's call to action and offer as speech lines.
The pod's page never offers an action the host has not announced, so none of these appear as buttons.

### 23.4 Gaps 3 and 4: demo page and tour video

- **Screenshots:** 21 images (1440x900 webp) in `public/guides/smartreports/`, all from a local run on a made-up business (Acme Plumbing). Addresses in the images were replaced with `.example` names. The guide data (`guideScreenshots.json`, `askKb/smartreports.json`, `demoSteps.json`) now covers the eight sections, profile, competitors with speed and phone layout, recommendations and the 90-day plan, six reports and downloads, agency logo, proposal and return illustration, Use this audit, market scan in the reports, free browser voice, brand kit, Browser AI and the marketing package.
- **Tour:** `tour.mp4` (H.264, 70 seconds, under 1 MB) is a slide show of those screenshots with captions in `captions.vtt` and no sound, replacing the old captions about the original Google-key audit. Every frame carries a "Demo on a made-up business" label.
- **Honesty notes in the guide:** the guide's limitations table says the screenshots and tour are from a test run, and that the free browser voice cannot be recorded into the video.
- **The Use this audit screenshot** shows the host buttons with the host's answer simulated in the page, because the test gateway only accepts https host origins.

### 23.5 Checks run and what is not verified

- Free-audit 602/602 and gateway 43/43 in both repos; OpenHiggsBolt vitest (handoffs, Video Pages, landing pages) 139 files and 3768 tests pass; `tsc` shows only the four existing errors in files this work did not touch.
- Remix: handoff, picker, directory and guide tests pass; `npm run lint` (with `check:docs`) exits 0; `npm run build` exits 0 and the built guide page lists the new screenshots and the tour.
- Chromium through the real gateway against local fixture sites, for every screenshot.
- Not verified: Docker, Beam, the Netlify proxy, a real Clerk handoff, live APIs (including OpenStreetMap and real competitor sites), Safari and Firefox video, Word and PowerPoint in real Office or Keynote, real models and WebGPU, OpenHiggsBolt's full `next build`, the real Video Pages and Personalization studios with real accounts, and Remotion's free-licence check from a live page. `verify:smartreports` needs a clone of upstream and was not run here.

### 23.6 The 13-step test as it stands

| # | Step | Result |
|---|---|---|
| 1 to 9 | Website, profile, competitors, analysis, weaknesses, services, six reports, proposal, prices and return assumptions | **Verified on fixtures** |
| 10 | Personalized audit video | **Partly:** the MP4 renders in the person's browser; it is not passed on to another studio (23.3). |
| 11 | Interactive Video Page | **Built in both repos** as text only, a draft, needing the person's own video (23.2). |
| 12 | Outreach message | **Verified in the pod;** the business is added to the Video Outreach draft as a prospect. The message text is not copied. |
| 13 | SmartSales practice scenario | **Verified up to the handoff.** |

### 23.7 Known limitations, in one list

- Everything ran against local fixtures. Nothing ran against live public services, a deployed pod, or real accounts.
- Competitor comparison covers only competitors with a website on OpenStreetMap, and coverage varies by area.
- Impact, effort and priority of recommendations are estimates from fixed tables. Model-written text is labelled as such and cannot be proven true.
- Reports and saved keys in the original upstream audit are shared by everyone who can open SmartReports on both sites.
- The free browser voice cannot be recorded into the MP4.

## 24. QA pass: every pod-side feature tried in Chromium

Every feature below was used in a real Chromium window through the real gateway, at 1440 px and 390 px, against local fixture sites and fake public services. A stand-in local model answered the written-summary requests. Report files were opened with the tools that normally open them (`pdftotext`, JSZip, ExcelJS, LibreOffice, `ffprobe`).

### 24.1 Results

| Area | Result |
|---|---|
| New audit form (name, website, industry, place, 2/5/10/25 km), website-only audit, full audit | Works |
| Cancel (including while the model never answers), same-address cache and "Run a fresh audit", history list and delete | Works; cancel took 0.5 s |
| Eight sections and the jump bar | Works. Each link lands its section 110 px from the top, under the sticky bar; History is last, so it stops at the page bottom |
| Business profile (28 rows with found / not found / could not be checked), per-finding source and time | Works |
| Competitor comparison (14 indicators), a competitor answering 503, a Facebook-only listing | Works; "Not compared" and "skipped" are shown, nothing is scored as zero |
| Ten video types, newsletter and email readiness | Works |
| Recommendations: written summary, claims check ("37 percent" refused with the reason), edit, hide, rename a service, reset | Works after fix 1 below |
| Market scan page, and its figures in Reports 2 and 4 with source and date | Works |
| Six reports in HTML, PDF, Word, PowerPoint and Excel (35 files) plus the combined package | All open. LibreOffice converted `all.docx` (27 pages), `all.pptx` (109) and `all.xlsx` (92). PDF text has no `[object Object]`, `undefined` or `NaN` |
| Package zip (36 files) and brand kit (page and JSON) | Works |
| Agency name, contact, tagline, colour and logo on covers | Works. Logo: PNG accepted, 2500 px PNG and 900 KB upload 413, SVG and GIF 415, no same-origin header 403, removal works; the agency name is escaped in the page |
| Proposal: prices, monthly, remove, custom service, Good/Better/Best, ROI illustration, save, reload, start again | Works; the PDF shows an illustration with its assumptions and no guarantee wording |
| Sales content and the enquiry-rate calculator | Works |
| Direct actions inside a framed host (mock https host, same-site routing) | Thumbnail, Video Pages, Personalization and SmartSales practice are offered only when the host lists them; each press sends exactly one message with the action name and a payload with no email, token or secret; an unknown action is never offered; a host that lists none gets none; a page on an unlisted origin cannot frame the studio |
| Video report: script, SRT, VTT, MP4 | MP4 rendered in 24 s: H.264, 1280x720, 44.3 s, silent. Agency name and closing line are on the frames |
| Browser AI page | Shows licences, "no graphics adapter" on this machine, a consent step, and makes no outside request until the person confirms |
| No sign-in token | Pages and downloads answer 401 |
| Console errors | None, apart from the blocked `www.remotion.pro` licence check |

### 24.2 Defects found and fixed

1. **A reworded recommendation title was stored but never shown.** The card and the reports showed only the "what to do" text, so a title-only edit left "Original: …" with no new title. The card now shows the edited title above the action, and the reports add "new title: …" to the edit note (`src/ui/app.js`, `src/reports/model.mjs`).
2. **The contrast sentence read "4.5:1:1" and "1 piece of text are".** The check appended `:1` to a value that already ended in it, and did not singularise. Fixed in `src/checks/browser.mjs`.
3. **A failed model download showed the browser's "Failed to fetch".** It now says the model could not be downloaded and nothing was kept (`browser-ai/main.js`).

Each has a regression test. Several first-run failures during this pass were mistakes in the test script (a wrong endpoint, a missing same-origin header, a scroll that had not settled, a selector); each was re-run correctly and is not a product defect.

### 24.3 Not testable here

- A real model download, WebGPU, and the text-writing model.
- A real OpenAI summary or voiceover, and real keyed sources (YouTube, GeoNames, FRED, BLS, Census keys): the harness leaves them off. Unit tests cover them.
- The Video Outreach action, which appears only when the website published a business email; the fixture has none. Unit tests cover it.
- The real Personalization modal, thumbnail designer, Video Pages, SmartSales and Video Outreach studios; a mock host stood in for them.
- A real Clerk sign-in and the Netlify proxy, Docker, Beam, Safari, Firefox, and Word or PowerPoint in real Office (LibreOffice stood in).
- Remotion's licence check, which needs `www.remotion.pro` (blocked here). The video still rendered.
- The handoff leaves `website` and source links blank for pages that are not `https`, on purpose, so the local `http` fixtures show blanks there.

## 25. QA pass B: the host side, in both repos

Everything outside `apps/smartreports-brand/**` was tried: menus, the studio page and its paid-access gate, the Netlify and Next session endpoints, the five handoffs and the guide and demo files. In remix-new-editor this used a real Chromium window against the built site, with Clerk and the plan check replaced by stand-ins, the session endpoint answered by the test, and a stand-in frame on the service origin that sent valid and hostile messages. OpenHiggsBolt was checked through its unit tests and its menu definitions: its Next app was not run here.

### 25.1 Results

| Area | Result |
|---|---|
| Landing "Studios" dropdown (remix) | SmartReports is one link, under Marketing & Outreach, labelled Bonus; it appears once |
| Apps hub (remix) | Lists SmartReports |
| Menus (OpenHiggsBolt) | Listed once, in Sell & Outreach with Video Outreach, SmartWarmupAI, SmartAgentSDR and SmartSales |
| Signed out, or signed in without full access | Unlock note, no frame, and the session endpoint is never asked |
| Signed in with access | One POST to the session endpoint; the frame loads the exchange address on the service origin only |
| Session answers 401, 403, 503 not configured, 500 | "Unlock", "Unlock", "not set up on this site yet", "Try again"; never a frame |
| Session address `javascript:`, `data:`, plain `http` on another host, or carrying a username and password | Refused ("Could not open SmartReports"), no frame (the last one after fix 3) |
| Lead Finder prefill | Website, name and place ride in the frame address as `audit`, `name`, `place`; nothing starts |
| Hello from the frame | Answered to the frame's origin with exactly the five actions |
| Handoffs from anything but the frame, wrong version or type, unknown action, 30 000 characters, no business name | Ignored: no briefing, no draft, no navigation |
| Hostile content in a valid message | A business name holding `<img onerror>` never runs and creates no element; `__proto__` and `constructor` keys do not reach `Object.prototype`; a `javascript:` website is dropped |
| Practice sales pitch | Briefing saved with the audited industry, then SmartSales opens |
| Start a Video Outreach campaign | The business joins the draft once, with its email (an apostrophe is kept), then Video Outreach opens; a second press adds nothing; while another tab holds the draft lock nothing is added and the person is told; nothing is generated or sent |
| Create video page, thumbnail, Personalize | Each opens its own studio dialog with no page error; the video page makes no create or publish request |
| Guide and demo | 20 screenshots, poster, captions (14 cues) and tour present; guide text has no local address; README lists the studio once; `check:docs` is current; OpenHiggsBolt's feature index is up to date |

### 25.2 Defects found and fixed

1. **The Netlify session function was not the tested one (remix).** A later commit (`650f4b666`) replaced it with a version that used `randomBytes` without importing it, was written for the older event style that Netlify does not call a default-exported `.mjs` function with, and no longer checked paid access, so any signed-in person would have passed. Its tests no longer loaded. The tested version is back, importing the `_shared` token files, and two new tests keep those copies identical to the gateway's and check that a plain `Request` is answered.
2. **The Unlock and Try again buttons could not be read (remix).** `outline-buttons.css` makes every button transparent, so the lime fill was dropped and the dark label sat on a dark page: an empty lime box. Both are now outline buttons with neon text, as the stylesheet requires, and OpenHiggsBolt's matching button was changed to the same.
3. **A session address with a username or password was framed (remix).** It is now refused, with a test.

### 25.3 Found, not changed (needs a decision)

`netlify.toml` changed in commits `650f4b666`, `09576d4c0` and `79f2be0cb`, all already on `develop`:

- The file went from 475 lines to 126: headers 10 to 1, redirects 35 to 11, per-function settings (`external_node_modules`, schedules) 14 to 0, and the build command no longer runs lint and the studio smoke test.
- The security header gained `frame-src 'self'` plus the two Beam hostnames. Before, there was no `frame-src`, so nothing was restricted. With it, every other embedded frame is blocked (Video Pages embeds, the Watch page, `ai-vfx.smartvid.app`), and `https://smartreports.smartvid.app`, the address `docs/SMARTREPORTS_DEPLOYMENT.md` uses for `SMARTREPORTS_URL`, is not in the list.

I did not edit it: it is shared deploy configuration for every studio. The likely fix is to restore the file from `dadf0b5a9` and re-add only the session redirect, and to drop `frame-src` or list every framed origin.

Design note: the pod's own primary buttons (`.btn.primary`) are filled lime, while the site's rule is outline buttons. The host buttons now follow the site; the pod's were left as they are.

### 25.4 Not testable here

- OpenHiggsBolt's Next app, its real session route against Clerk and Supabase, and its Video Pages, Thumbnail, Personalization and Video Outreach studios with real accounts.
- Remix's real Clerk, Netlify function deployment, and Netlify's response headers (the preview server does not send them).
- The real Personalization modal's media step and Video Outreach's add-on check.

### 25.5 Test results

- remix-new-editor: related Vitest files 228 passed (29 files, including the session function tests and `SmartReportsPage`); lint 0 errors (185 warnings); `npm run build` exit 0; gateway 43 and theme current; free-audit 604 (none skipped); Chromium host test 33 of 33.
- OpenHiggsBolt: `tests/smartreports` and the audit-action test 72 passed; gateway 43 and theme current; free-audit 604 (none skipped); `tsc` shows only the 4 errors that are on `main` (`motion-director` and `personalization` tests).

## 26. Native studio integration (architecture correction)

SmartReports had been built as an iframe of a separate site (`smartreports.smartvid.app`, a Netlify proxy in front of the Beam pod). It is now a studio inside both SmartVideo apps. Decision recorded with the owner: **integrate A (our own screens), retire B (the upstream Next.js dashboard)**. Full design, wire format and data-isolation matrix: [`SMARTREPORTS_NATIVE_STUDIO.md`](SMARTREPORTS_NATIVE_STUDIO.md). Steps for the Beam CLI agent: [`SMARTREPORTS_BEAM_HANDOFF.md`](SMARTREPORTS_BEAM_HANDOFF.md).

### 26.1 What was done (Phase 1, additive)

| Part | Where | Status |
|---|---|---|
| One mountable UI module (`mountSmartReports`), all of A's screens, scoped CSS, no remote data in `innerHTML` | `apps/smartreports-brand/studio/` | Done; 25 tests |
| Pod: signed server-to-server API `/_api/v1/*` (HMAC, time window, one-time nonce, site allow-list, per-person owner, key in memory only) | `gateway/serverAuth.mjs`, `gateway/gateway.mjs` | Done; 63 gateway tests incl. a two-person isolation matrix against the real routes |
| Pod: upstream dashboard off by default (`SMARTREPORTS_UPSTREAM=0`, `WITH_UPSTREAM=0`), data left on disk | `Dockerfile`, `start.sh` | Done; rollback documented |
| Shared forwarding code (path allow-list, same-site writes, size and time limits, redirect refusal, safe answer) | `bff/bff.mjs` | Done |
| Host server: remix `netlify/functions/smartreports-api.mjs`; OpenHiggsBolt `app/api/smartreports/v1/[...path]/route.ts` | both repos | Done; 45 and 19 tests |
| Host page: the studio replaces the iframe; handoffs check the request shape (`parseHandoff`) before any studio opens | `src/components/SmartReportsPage.js`; `src/apps/smartreports/SmartReports.jsx` | Done; tests |
| Help guide, deployment guide, feature doc | `src/data/askKb/smartreports.json`, `docs/SMARTREPORTS_DEPLOYMENT.md`, OpenHiggsBolt `docs/features/studio/smart-reports.md` | Done |

### 26.2 Data isolation (what changed for customers)

Reports, audit history, market scans, exports, agency name and logo, saved preferences and jobs were already keyed by the signed person in A. B kept one shared SQLite file (shared history and saved keys); it is no longer started or reachable by customers. The person comes only from the server-side signature, never from anything the browser sends. The OpenAI key is the person's own, never a platform key, and a call without it removes it from the pod's memory.

### 26.3 Decisions and known limits

- **Browser AI is off on both sites** (`ai: false`): it needs an operator-named model host and the ONNX runtime files served by each site. The dependency (`@mlc-ai/web-llm`) is in place; enabling it is a later, separate step.
- **Report viewer** uses an inline frame (`srcdoc`), so no host policy needs `frame-src blob:` (OpenHiggsBolt's site policy lists only the SmartSales pod).
- **Remotion** needs no key here: the pod answers `free-license`, and the video renders in the person's own browser.
- **First call after idle is slow** (the pod sleeps and wakes on demand); the page pings `/health` when it opens.

### 26.4 Phase 2 (not done; needs the owner's approval after both sites are verified)

Remove the legacy iframe path: `/_gate/exchange`, `/_gate/key` and the page routes in the gateway; `netlify/functions/smartreports-session.mjs` with its `netlify.toml` redirect and baseline entry (remix); `app/api/smartreports/session` and the `SMARTREPORTS_FRAME` entries in `middleware.js` (OpenHiggsBolt); the `apps/smartreports-brand/proxy/` folder. Then the owner deletes the separate Netlify project and its DNS record. Nothing outside this repository was changed or deleted.

### 26.5 Verification (sandbox only)

- remix: studio 25, free-audit 606, gateway 63; `SmartReportsHandoff` 19; function tests 45; `npm run build` completed.
- OpenHiggsBolt: `tests/smartreports` 87.
- A browser run (Chromium) of a host page drawing the studio through the real shared forwarding code and the real signed gateway with a real audit of a local site: audit and report, inert report frame, Word download, a second person sees none of the first person's data (404 for her ids and exports), the key reaches only its owner, signed-out sign-in request, unsigned and cross-site calls refused, no console errors or policy violations.
- Not verified: Docker image build, real Beam, real Clerk, Netlify function platform limits, OpenHiggsBolt's full `next build`, Safari/Firefox video rendering, the studio on the live sites.
