# Scrapling worker parity: OpenHiggsBolt (OHB) and remix-new-editor (RNE), worker 2026.12.28

Scope: `services/scrapling-worker/` only (source, tests, fixtures, `PARITY_MANIFEST.json`) and the worker docs. Nothing here ran on Beam, no site was
fetched, no paid API was called, no table or migration was added. Both copies are now byte-identical (checked by
`node scripts/worker-parity.mjs --compare <other repo>`), with no intentional differences inside the folder.

Branches: OHB `feat/vo-05-parity` (from `feat/vo-05-worker`, `62fe2da36`), RNE `claude/vo-05-worker-parity` (from `origin/develop`, `337ce975c`).

## How the divergence arose

RNE received the OHB worker in a series of "Port" / "synced from OpenHiggsBolt" commits (2026-12-11 to 2026-12-13, up to 2026.12.21), then one RNE-only commit,
`b2d6306be` (2026-12-16): microdata and labelled-text FAQ, event and rating extraction (`published_facts.py`), per-job usage, eight fixtures and a test.
OHB meanwhile moved on (Phase 26 `site_signals`, real challenge detection, usage metering, catalog/offer/contact/video/location work, then VO-05
provenance, result cache, host throttle, progress state, browser limit). Every RNE-side commit other than `b2d6306be` is already contained in OHB
(checked: the only RNE-side lines absent from OHB are lines OHB rewrote later).

## Decision per file (which side is newer or better)

| File | Decision | Why |
|---|---|---|
| `app.py` | OHB, plus RNE `job_usage`/`microdata_facts` features, live `usage` on the status route, `/usage` totals `pages_fetched`/`bytes_fetched` | OHB is newer (cache, throttle, progress, challenge). RNE's usage counters are additive. Accounting goes through `_usage_of()` so a crawler without `usage_snapshot` (test doubles) cannot fail a job. Version `2026.12.28` (neither side's number). |
| `crawler.py` | OHB, plus `_pages_fetched` counter and `usage_snapshot()` | OHB had `bytes_fetched` metering already (`_bytes_lock`); RNE's snapshot is built on the same lock instead of a second one. |
| `business_extractor.py` | OHB, plus RNE `published_facts` hook (`_published_extras`, microdata/labelled-text FAQ, events, one published rating) and RNE's hardened JSON-LD `_event_items` (field caps, relative link resolution, http(s) only, address fallback) | OHB is 600 lines richer; RNE's change is a self-contained extra pass after JSON-LD. Both video/contact passes and the extras run per page. |
| `schemas.py` | OHB, plus `RatingSummary.method`, `microdata`/`page-markup` in the FAQ and event method comments | Additive. |
| `JobUsage` (in `schemas.py`) | One model: OHB fields (`pages_crawled`, `bytes_fetched`, `duration_ms`, `pages_blocked`) plus RNE fields (`pages_fetched`, `elapsed_seconds`, `mode`) | The two repos defined different models with the same name. RNE's TypeScript `BeamJobStatus.usage` type reads the RNE names; OHB's finished result reads the OHB names. The superset serves both; the one OHB test that pinned the exact default dict was updated. |
| `published_facts.py` | RNE (new in OHB), unchanged | RNE-only. `provenance.py` already labels its methods: `microdata` extracted, `page-markup`/`page-text` inferred. |
| `provenance.py`, `result_cache.py`, `throttle.py`, `site_signals.py` | OHB (new in RNE), unchanged | OHB-only. |
| `security.py` | OHB | Newer (`detect_challenge`, with `is_captcha_or_block` kept as a wrapper); RNE's is the older heuristic. |
| `structured_facts.py` | OHB | Newer: JSON-LD FAQ rows carry `method`/`confidence`. |
| `beam_app.py` | OHB | Newer: documents the VO-05 pod settings; resources unchanged. |
| `README.md` | OHB, plus a "Parity" section | OHB documents Phase 26 and VO-05; RNE's is an older subset. |
| `tests/test_build_info.py`, `tests/test_structured_facts.py` | OHB | Follow the newer code (`unanswered_questions` feature, typed `FaqItem`). |
| `tests/test_challenge_and_usage.py` | OHB, default-dict assertion extended with the three RNE usage names | See `JobUsage`. |
| `tests/test_published_facts.py`, `tests/fixtures/*.html` (8) | RNE (new in OHB) | RNE-only. |
| OHB-only tests (`conftest.py`, `test_app_usage_and_signals.py`, `test_catalog_items.py`, `test_challenge_and_usage.py`, `test_locations_testimonials.py`, `test_logo_candidates.py`, `test_offers_contacts_v2.py`, `test_site_signals.py`, `test_videos_offers_contacts.py`, `test_vo05_worker.py`) | OHB (new in RNE) | OHB-only. |
| New `tests/test_parity_provenance.py` | both | Checks that the merged rows get the right `basis` and rating `method`. |
| `PARITY_MANIFEST.json` | regenerated, identical in both | `node scripts/worker-parity.mjs --write`. |

Also changed outside the folder (OHB): `src/shared/personalization/__tests__/fixtures/plumber-worker.json` gains `rating_summary.method: "json-ld"`
(saved worker output, checked by `tests/test_scenario_fixtures_current.py`); version references in `docs/personalization/SCRAPLING_BEAM_DEPLOYMENT.md`
and `docs/video-outreach/SCRAPLING_BEAM_ENHANCEMENTS.md`.

## Behaviour that must not regress, and how it is held

- RNE: microdata FAQ pair beats a heading-guess pair for the same question; JSON-LD events sanitised; one published rating, only when no JSON-LD one exists;
  rating text read only when it says it is a rating (`tests/test_published_facts.py`, 13 tests).
- OHB: provenance, result cache, throttle, progress, browser limit, site signals, challenge detection (the whole existing suite).
- Both: `/health` `features` is the union.

## Not in the folder, left different on purpose

RNE's TypeScript client (`netlify/functions/_personalization/src/server/discoveryBeamClient.ts`) and `src/lib/outreach/research/profile.js` read `events`,
`rating_summary` and `usage`; OHB's equivalents belong to branch `feat/vo-05-integration`. Not touched here. RNE's `docs/scrapling-worker/DEPLOY.md` and
`docs/personalization/SCRAPLING_BEAM_DEPLOYMENT.md` are repo-specific deploy docs and were only given the new version number where they state one.
