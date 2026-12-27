# Scrapling Beam Discovery Worker

On-demand Python service for SmartVideo GO AI personalization discovery. Runs on
Beam Cloud (CPU-only, scales to zero). Integrates with the existing Next.js /
Netlify personalization APIs as an optional **Deep Discovery** provider.

## What it does

- Native website crawling using the **Scrapling** Python library (CoreEngine).
- Static HTTP fetching first; Playwright-based JS rendering only when a page
  looks like an empty JS shell.
- Sitemap traversal, link classification, request fingerprinting, response
  caching, persistent checkpoints, controlled retries, per-domain throttling,
  crawl cancellation, failed-task recovery.
- SSRF safeguards: private/loopback/link-local/metadata addresses are blocked;
  real CAPTCHA / bot-challenge / auth-wall pages stop the crawl (see "Challenge detection" below). No proxy
  rotation, no fingerprint spoofing, no access-control bypass.
- CPU-only. No GPU.

## Layout

```
app.py            FastAPI entry point (Beam service)
schemas.py        Pydantic request/response models
security.py       SSRF safeguards
crawler.py        CoreEngine crawl loop, asset extraction, JS-shell escalation, usage metering
business_extractor.py  Contacts, hours, catalog, testimonials, offers, CTAs, brand
structured_facts.py    JSON-LD FAQs, jobs, menu items, listings, credentials
site_signals.py   Phase 26: FAQs, ratings/reviews, events, team, headlines, industry hints
published_facts.py  Microdata and labelled-text FAQ pairs, events and the one published rating (the remix-new-editor worker's addition)
checkpoints.py    File-based checkpoint store (resume / cancellation)
requirements.txt  Pinned dependencies
tests/            Unit tests
```

## Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/health` | Health check |
| POST | `/discover` | Start a discovery job (returns job id) |
| GET | `/discover/status?job_id=...` | Poll job status |
| POST | `/discover/cancel` | Cancel a running job |

## Deployment on Beam

```bash
beam deploy \
  --dockerfile Dockerfile \
  --name smartvideo-personalization-discovery \
  --cpu 2 --memory 4Gi \
  --min-replicas 0 --max-replicas 3 \
  --keep-warm-seconds 10 \
  --secrets BEAM_DISCOVERY_SECRET=<shared-secret>
```

See `docs/personalization/SCRAPLING_BEAM_DEPLOYMENT.md` (created after
verification) for the full deployment runbook.

## Phase 26 additions (REQUIRES REDEPLOY)

> **REQUIRES REDEPLOY.** Everything in this section is in the worker SOURCE only. The Beam deployment that is running
> today does not have it until someone redeploys. Until then the new keys are simply absent (the app treats absent
> keys as "nothing found"; it never invents values). Deploy command (run from the repo root, the same one used before):
>
> ```bash
> beam deploy services/scrapling-worker/beam_app.py:pod --name smartvideo-personalization-discovery
> ```
>
> The new module `site_signals.py` is picked up automatically (the image copies the whole folder).

All additions are **additive**: no existing key was renamed, removed or retyped. Everything is free and deterministic
(JSON-LD, microdata, OpenGraph, semantic HTML, Scrapling selectors); no AI and no paid calls. Every row carries
`source_url`, `method` and `confidence` (a heuristic, not a probability). Rows appear in `business_profile`, which is
built for `deep` and `complete_profile` depth (`result.business_profile` is filled for `complete_profile`).

| Key (in `business_profile`) | What | Methods (confidence) |
|---|---|---|
| `faqs[]` `{question, answer, source_url, method, confidence}` | FAQs. Existing key; JSON-LD rows now also carry `method`/`confidence`, and HTML FAQs are added. | `json-ld` (0.95), `microdata` (0.9), `details-summary` (0.75; `<details><summary>` that has an answer and is a question or sits in an FAQ/accordion block), `question-heading` (0.5; an h2-h5 ending in `?` followed by answer text; unanswered ones are dropped) |
| `unanswered_questions[]` `{question, source_url, method, confidence}` | Questions the site published (FAQPage / Question markup) **with no answer text**. A new, separate key: `faqs[]` keeps requiring an `answer`, so every reader of `faqs` is unchanged, and no answer is ever invented. The app shows these as "question found, answer needed". A question that also has an answer on any page is only in `faqs[]`. | `json-ld` (0.95) |
| `ratings[]` `{kind: aggregate\|review, rating_value, best_rating, worst_rating, review_count, rating_count, item_name, item_type, author, text, date, source_name, published_by: "site", source_url, method, confidence}` | Ratings and reviews the site itself publishes. Values outside their own scale, non-numeric values and aggregates with no count are dropped. Stars written in page text are NOT read. `source_name` is the review's own named publisher when the markup gives one. | `json-ld` (0.9 aggregate, 0.85 review), `microdata` (0.85) |
| `events[]` `{name, start_date, end_date, location, url, description, status, source_url, method, confidence}` | Published events. | `json-ld` (0.9; Event and its schema.org subtypes), `microdata` (0.85) |
| `team_members[]` `{name, role, profile_url, source_url, method, confidence}` | Public team members: **name and role only**. Email and phone are never read, `mailto:`/`tel:` links are never used as a profile URL. A Person that is only a review author is not a team member. | `json-ld` (0.9 with jobTitle, else 0.8; employee/member/founder or a Person with a jobTitle), `microdata` (0.85), `team-section` (0.65 with an explicit role class, 0.45 when the role is the short line under the name; needs a container that names itself a team with 2+ cards and a capitalised person-like name) |
| `ctas[]` (existing) gains `method` | Booking/purchase/CTA links with their visible text and `intent`. New: known booking platforms (Calendly, OpenTable, Resy, ...) count as booking, and links with an explicit `cta`/`btn-primary` class count as intent `other`. | `anchor-text`, `booking-platform` (<= 0.5), `cta-class` (<= 0.5) |
| `headlines[]` `{text, subtext, kind: h1\|hero, source_url, method, confidence}` | The page headline (first h1s) and the hero block heading plus its first paragraph, per page, homepage first. | `html-h1` (0.8), `hero-section` (0.7) |
| `industry_hints[]` `{value, label, kind, source_url, method, confidence}` | What the site says it is: schema.org `@type` (Plumber, Restaurant, HomeAndConstructionBusiness; generic types such as Organization/WebSite are ignored), `additionalType`/`category`/NAICS/ISIC on business nodes, `og:type` (only specific ones such as `business.business`), `article:section`, `meta name=category`. Nothing is inferred from page copy. `business_profile.category` is NOT filled from these. | `json-ld` (0.9 / 0.8), `microdata` (0.8), `opengraph` (0.7 / 0.5), `meta-tag` (0.6) |

`faqs[]` never contains a row without an answer (they used to be dropped silently by the merge; they now go to `unanswered_questions[]`). The merge splits answered and answerless rows before choosing the higher-confidence row, so a 0.95 answerless question cannot displace a 0.5 row that has an answer.

Caps per job: faqs 30, ratings 20, events 30, team members 40, headlines 20, industry hints 15. A bad page is skipped; the
signals can never fail a crawl.

### Challenge detection (CAPTCHA / auth wall)

The old check matched words such as `cloudflare`, `403` or `blocked` anywhere in a page, so ordinary pages that merely
mention them (a CDN script, "403 Forbidden Street", a blog about blocked drains) stopped the crawl. `security.detect_challenge(html, status)`
now returns a reason only for a real challenge:

1. markers only a vendor interstitial carries (`/cdn-cgi/challenge-platform/`, `cf_chl_opt`, `id="challenge-form"`, DataDome/PerimeterX/Incapsula/AWS WAF markers) on a small page;
2. a vendor challenge title ("Just a moment...", "Attention Required") on a short page;
3. HTTP 401, or 401/403/429/503 with a tiny body, or with a short body that says it is a block/auth page;
4. a tiny page (under 400 visible characters) that is a CAPTCHA widget, a block phrase, or a password form behind "sign in to continue".

A full page with a reCAPTCHA contact form, a login link or the word Cloudflare in its text is not a challenge.
`is_captcha_or_block(html, status=None)` still exists and now wraps it. When a challenge stops a crawl, the result has
`error: "Site blocks automated access (CAPTCHA / auth wall)"` (unchanged) plus the new `blocked_reason`. No bypass is attempted.

### Usage metering

`result.usage` (and `usage` on the status response) = `{pages_crawled, bytes_fetched, duration_ms, pages_blocked, pages_fetched, elapsed_seconds, mode}` per job (`pages_fetched`/`elapsed_seconds`/`mode` are the names the remix-new-editor worker used; `mode` is the depth, plus `+render` when a browser was allowed). While a crawl runs, the status route reports the live counts.
`bytes_fetched` is the response body bytes read from the network for the job (pages, sitemap, robots, CSS), capped per
response by the body limit. Metering only; there is no billing logic. A job resumed from a checkpoint meters only the
resumed run.

## What changed in this PR needs a Beam redeploy (OWNER ACTION)

Worker code changes take effect only after the owner redeploys the Beam worker (`beam deploy services/scrapling-worker/beam_app.py:pod --name smartvideo-personalization-discovery`). Until then:

- `unanswered_questions` is absent from `business_profile` (the app treats an absent key as "nothing found"), and answerless FAQs are still dropped as before;
- everything else in this PR is app-side (error wording, restart of a lost job) and works against the worker that is deployed today, because it reads the worker's existing error strings, `blocked_reason` and HTTP 404.

`WORKER_FEATURES` gains `unanswered_questions`, so `/health` reports whether the deployed worker has it.

## Jobs are kept in memory (a slow poll can lose its job)

The worker holds running jobs in process memory (`JOBS`) and `beam_app.py` scales it to zero after `keep_warm_seconds=10` idle seconds. A client that polls slowly can reach a worker that has restarted and answers `404 Job not found`. With a saved checkpoint the status says `interrupted` and the app resumes it; with none, the app now starts the same request again (same worker job id, request rebuilt from the saved job row), at most twice per job, and shows "restarting" in the meantime. After that the job ends with a plain "could not be restarted" message.

**Owner decision, not changed here:** raising `keep_warm_seconds` in `beam_app.py` would make a lost job rarer, but it is idle time Beam bills after the last request (see `docs/AGENTSDR_DEPLOYMENT.md` for the cost figures), so it is a cost decision for the owner. Nothing in this PR changes it.

## Security

- All outbound requests pass through `security.py` (SSRF gate).
- `robots.txt` is respected; disallowed sites are reported, not circumvented.
- No credentials, API keys, or secrets are embedded in responses.
- Worker tokens are never exposed to the browser.

## Testing

```bash
pip install -r requirements.txt
pip install pytest pytest-asyncio httpx
pytest tests/
```

`tests/test_security.py::test_validate_url_allows_public_https` and `::test_validate_redirect_blocks_private_target`
resolve real DNS and fail in a sandbox with no outbound network; they are unrelated to the Phase 26 work.

## Integration

The worker is called from the Next.js `/api/personalization/discover-assets`
route (and its Netlify mirror) when the client requests `depth: "deep"` or
`depth: "complete_profile"`. Quick discovery continues to use the existing
TypeScript engine unchanged.

## One crawl per site at a time
If a request arrives for a site (www ignored) that is already being read with the same settings (depth, page and asset limits, categories, sections), the worker does not start a second crawl. The new request gets its own job id, `shared_crawl: true`, and reads the running crawl's progress and result. It uses no concurrency slot and makes no extra requests to the site. Cancelling a shared request only detaches it; the crawl keeps running for the request that started it. A finished or cancelled crawl is never shared. This is in the worker code on the PR branch; the worker deployed today does not have it until it is redeployed.

## VO-05 additions (worker source only: REQUIRES REDEPLOY, nothing here has run on Beam)

Worker version `2026.12.28` (`2026.12.27` plus the parity merge below). All additive; no key was renamed or removed. Details and evidence level per category:
`docs/video-outreach/evidence/vo-05-worker-reconciliation.md`; what ran locally: `docs/video-outreach/evidence/vo-05-worker-local-runs.md`.

| Feature (`/health` features) | What it does |
|---|---|
| `provenance` | Every fact row carries `basis` (`extracted`: read as published from structured data, a meta tag, a link, a heading or a price field; `inferred`: a rule decided that ordinary text, a class name or a layout means something) next to its existing `source_url`. `business_profile.provenance` summarises 19 sections (business_name, description, logos, brand_colors, products, product_images, product_prices, services, service_images, people, locations, videos, offers, testimonials, contact, headlines, ctas, booking_purchase_links, other_assets) as `{count, basis: extracted/inferred/mixed/none, methods, source_urls}`. A section with nothing published says `none`. New: `name_source_url`/`name_method`, `about_method`. Rows with no `method` of their own (products, services, quotes) are labelled from the extractor's own confidence tier (0.85 or more = structured data = extracted); that rule is documented in `provenance.py`. Asset ids are now stable (a hash of the picture address) so a caller can keep an approval or rejection across a partial re-read. |
| `result_cache` | A finished, error-free, unblocked result is kept (memory, and the existing `scrapling_crawl_checkpoints` row `cache:<hash>` when Supabase is configured; no new table) for `SCRAPLING_RESULT_CACHE_TTL_SECONDS` (default 21600; 0 = off). The same crawl key (start page, depth, page budget, asset budget, categories, sections) is answered from it with `cache_hit: true` and `cached_at`, no site request, no concurrency slot. `cache_reuse: false` always reads the site and refreshes the entry. Previously `cache_reuse`/`cache_hit` existed in the contract but nothing was stored. |
| `host_throttle` | `throttle.py` hands out one time slot at a time per host across every job in the process (the old per-fetch sleep let a 4-wide pool fire four requests together and ignored other jobs on the same site). The interval is the larger of 500 ms, robots `Crawl-delay` and the 429/503 back-off. |
| `progress_state` | Every checkpoint save carries `payload.progress = {status running/complete/cancelled/timed_out, depth, pages_crawled, pages_known, max_pages, assets_found, updated_at}` in the existing checkpoint row, so a status screen can read job progress from Supabase instead of polling the worker (and a scaled-to-zero worker is not woken to answer). The app-side reader is not part of this change. |
| `browser_limit` | At most `SCRAPLING_MAX_BROWSERS` (default 1) headless browsers at once across all jobs; a page that cannot get a slot within 30 s is read from its static HTML. Each `StealthyFetcher.fetch` call opens and closes its own browser, so no Chromium outlives its page. |

Not changed: the Quick/Deep/Complete page budgets (8/24/40 default; caller maximum 50/24/40), robots handling, SSRF checks, challenge detection, retry rule (one retry after 429/503), the 300 s job limit, the concurrency gate (3 jobs), `beam_app.py` resources (2 shared CPUs, 4 GiB, no GPU, one container, `keep_warm_seconds=10`).

## Parity with the remix-new-editor worker (2026.12.28)

The two repositories had diverged: remix-new-editor `develop` carried one extra change (`b2d6306be`, 2026-12-16) that this copy lacked. It is merged here, and the folder is now byte-identical in both repositories (`node scripts/worker-parity.mjs --compare <other repo>`). Decisions per file are in `docs/scrapling-worker/VO-05-PARITY.md`.

| `/health` feature | What it adds |
|---|---|
| `microdata_facts` | `published_facts.py`: schema.org microdata FAQ pairs (`method: microdata`, kept ahead of a heading-guess pair for the same question), pairs marked by a `faq-question`/`faq-answer` class (`page-markup`), microdata and HTML events, and one published rating from an AggregateRating block or from text that says outright it is a rating (`RatingSummary.method`: `json-ld`, `microdata` or `page-text`; used only when no page's JSON-LD publishes one). Nothing is computed or averaged. JSON-LD events now cap field lengths, resolve relative links and refuse non-http links. |
| `job_usage` | `usage` on the status route while the crawl runs (live `pages_fetched`, `bytes_fetched`, `elapsed_seconds`, `mode`) and the same names added to the finished `JobUsage`. `/usage` also totals `pages_fetched` and `bytes_fetched`. |

`basis` rules (provenance.py) cover the new rows: `microdata` is extracted, `page-markup` and `page-text` are inferred.
