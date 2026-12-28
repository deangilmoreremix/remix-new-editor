# Personalization modal: final verification record

Written 2026-12-13 from commands that were actually run. The tracker (`COMPLETION_TRACKER.json`, rendered to `INVENTORY_CHECKLIST.md`) stays the single list of requirements; this file records the evidence behind its statuses and what is still open.

## Commands and results

| Repo | Command | Result |
|---|---|---|
| OpenHiggsBolt | `npx tsc --noEmit -p .` | exit 0 |
| OpenHiggsBolt | `pnpm run build` (placeholder Supabase/Clerk env, `packages/Open-Poe-AI` submodule initialised) | exit 0 |
| OpenHiggsBolt | `npx vitest run src/shared/personalization src/server` | 426 files passed, 1 skipped; 5,018 tests passed, 3 skipped; exit 0 |
| OpenHiggsBolt | `npx vitest run src/shared/personalization/guided` | 74 files, 659 tests passed |
| remix-new-editor | `npm run lint` | exit 0 |
| remix-new-editor | `npm run build` | exit 0 |
| remix-new-editor | `npm run check:docs` | up to date |
| remix-new-editor | `npx vitest run src/features/personalization/shared/personalization` (includes `guided/`) | 429 files passed; 4,681 tests passed, 10 skipped; exit 0 (an earlier run had the one order-dependent failure described below, 4,680 passed) |
| both | `python3 -m pytest services/scrapling-worker/tests` | 279 passed |
| both | `node scripts/worker-parity.mjs --compare <other repo>` | 60 files, 60 identical |
| both | `node scripts/completion-tracker.mjs check` | ok |

## The four skipped tests (none is missing app behaviour)
- `catalogBatch3d` (2 per repo): `skipIf(!HAS_BRITO_CLONE)`; needs a local clone of a template repository outside the repositories this session may read.
- remix-new-editor only: `toImageBlob` (2) and `providerErrorRecovery` (2) depend on jsdom 29 behaviour (Blob content type, 2D canvas image wait) that remix-new-editor's jsdom 27 lacks; `catalogBatch3a`/`3f` (4) need stylesheet-computed CSS from jsdom 29.

## One test fixed because it depended on request order
`DiscoveredAssets … an older discovery that finishes last does not replace the newer one` failed twice under full-suite load (once per repo): another request to the same route arrived and shifted the order the test used to pick which discovery to finish. It now keys each pending request by the website it is for. The assertions about what the app does are unchanged; it passes alone and in full runs.

## Requirements below behaviour-tested (16 rows in the tracker)
| ID | Status | Evidence | What is still missing |
|---|---|---|---|
| PM-05-15, PM-07-04 | export_verified | `evidence/personalized-export.json`, frames `export-oswald.png` / `export-default-font.png` | A real customer export; a headed-browser run. Fixture business. |
| PM-15-13, PM-15-19 | export_verified | `evidence/font-export-check.txt`, `personalized-export.json` | PM-15-19 compares code paths: preview and export use the same composition; no pixel diff of a live preview vs an export. |
| PM-15-02 … 11 | browser_verified | `evidence/image-prep.json` | Real website photos instead of generated ones. |
| PM-10-03 | unverified, blocked | `evidence/mux-audio.json` | The provider model takes only a video and a language, so dubbing from a script is impossible. The supported route (speech on the video, then dub) is built and tested with stand-in provider calls; no live dub run. |
| PM-16-33 | unverified | none | Needs the deployed Beam worker and Beam's own container list to show it scaling to zero. |

## Real runs done this round
- **Photo model** (`scripts/check-photo-model.mts`, `evidence/photo-model.md`): CLIP q8, 155.9 MB download, 27 of 46 photos agreed with file-name labels. Weak on storefronts, finished work and unrelated scenery. Node, not a browser.
- **Speech onto a video** (`scripts/check-mux-audio.mjs`, `evidence/mux-audio.json`): picture kept, sound replaced (440 Hz to 881 Hz), file decodes cleanly. Headless Chromium has no AAC encoder, so Opus was used in that run.
- **Personalized export** (`scripts/check-personalized-export.mjs`, `evidence/personalized-export.json`): 1080p H.264 + AAC, speech on the track, brand accent visible, Oswald clearly narrower than the default font (607 px vs 735 px headline).
- **Scene photo pick** (`DemoPersonalizeProvider.test.tsx`): Use places the picked photo, not the suggested one; a refresh keeps it.

## External gates (nothing below was run)
1. Beam redeploy of worker 2026.12.21 from remix-new-editor, then `/health`, `/openapi.json`, `/usage`, `/discover`, status, cancel and the new fields on the live worker; scale-to-zero evidence from `beam container list`.
2. Real-website runs (restaurant, plumber, dealership, listing, store, fitness, beauty, professional), including FAQs, events and reviews.
3. Two authenticated sessions and two accounts for approvals.
4. 100-business live campaign (250 and 500 by controlled tests), within an approved compute budget.
5. A live dubbing and a live lip-sync job on the real provider (spends credits).
6. A headed-browser walk through Simple and Advanced Mode with a real session. The jsdom scenario suites (`__tests__/scenarios/`) cover the flows; they are not a browser.
