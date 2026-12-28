# Scrapling worker: usage, FAQ, event and rating extraction

Slice branch: `claude/slice-worker-routes`. Nothing here was deployed, and nothing was run against the live worker. All tests below run offline against saved HTML.

## Audit: present versus missing

Present in source already (so the "live worker lacks it" report was about the deployed build, not the code):

- `GET /usage` with job counts, pages crawled, busy seconds, budget state; features list advertises `usage`, `faqs`, `events`, `rating_summary`.
- FAQ from FAQPage JSON-LD, `<details><summary>`, question headings and `<dt>`; events from JSON-LD `Event`; rating from JSON-LD `aggregateRating`. Fields `faqs`, `events`, `rating_summary` on `BusinessProfile`, with `source_url` on each.
- Client: `savedProfile.ts` sanitises `faqs`, `events`, `rating_summary`; `profile.js` normalised faqs only.

Truly missing, now added:

- Per-job usage (documents fetched, bytes, elapsed seconds, mode): `usage` on `/discover/status`, and `pages_fetched` / `bytes_fetched` totals on `/usage`.
- Microdata for FAQ (`Question`/`acceptedAnswer`), events (`Event`) and ratings (`AggregateRating`).
- Visible-HTML heuristics: faq-class question/answer pairs; events inside an events section that show a `<time datetime>` and a heading; a rating only when visible text labels itself a rating ("Rated 4.6 out of 5 based on 1,204 reviews", "4.8/5 (120 reviews)", "4.8 stars from 120 reviews").
- JSON-LD events: place falls back to the address, URL resolved to absolute and restricted to http(s), lengths capped.
- Client `profile.js`: `events` and `rating` now normalised (sourced, capped, unsafe links dropped, rating dropped without a source or outside its scale), merged and validated. `discoveryBeamClient.ts` types `usage` on the status.

Rules kept: JSON-LD first, then microdata, then visible text (lower confidence). Caps: 30 questions (200 / 800 chars), 20 events, one rating. Dates stay as published. A rating is never computed from reviews. The existing SSRF, robots and redirect code is untouched: usage counting only wraps the single read in `_http_get`.

Cancel, status and checkpoint flow: unchanged and compatible; `usage` is an added optional field, absent from interrupted-and-restored jobs.

## Files

Worker: `published_facts.py` (new), `business_extractor.py`, `crawler.py`, `app.py`, `schemas.py`, `PARITY_MANIFEST.json`, `tests/test_published_facts.py`, `tests/fixtures/*.html`. Client: `src/lib/outreach/research/profile.js`, `netlify/functions/_personalization/src/server/discoveryBeamClient.ts`, `src/lib/outreach/__tests__/research/publishedfacts.test.ts`.

## Tests run

- Worker: `python -m pytest tests` in `services/scrapling-worker`: 295 pass, 1 fails, 1 file does not collect. Both are present on the base branch and unrelated: `test_structured_facts` expects `BusinessProfile.jobs` (and menu items, listings, credentials) which the schema lacks; `test_scenario_fixtures_current` raises StopIteration at collection. No browser was needed.
- Client: vitest `src/lib/outreach/__tests__/research` (30 files, 295 tests) pass. `npx eslint` on the changed files: warnings only (existing style rules).
- Not run: full lint, build, full vitest, `docs:studios`, any live worker call.

## Deploy checklist for the lead

1. Only remix-new-editor. Nothing from OpenHiggsBolt is deployed.
2. The worker is one codebase shared with a second repo through `PARITY_MANIFEST.json`. This branch regenerated the manifest by hand (`scripts/worker-parity.mjs` is not in this branch). The same files must be copied to the other repo before its parity test passes; that is a copy, not a deploy.
3. Beam deploy of the worker is a separate decision (not done here). After it, `GET /health` should list `job_usage` and `microdata_facts` in features, and `GET /usage` should show `pages_fetched` and `bytes_fetched`.
4. Netlify: the client changes ship with a normal `develop` merge; they tolerate an older worker (missing fields give empty lists and a null rating).

## Gaps

- The base branch's `structured_facts` fields (jobs, menu items, listings, credentials) are read by `profile.js` but the worker schema does not carry them; its test fails on the base too.
- Visible-text rating and event heuristics are deliberately narrow and unverified on real sites; no live site was crawled.
- `pages_fetched` counts every HTTP document read (robots and sitemap included), not only crawled pages.
- No FAQ/event/rating route exists on its own: they are part of the profile in `/discover` results, which keeps one crawl.
